using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Serilog;
using XayNha.Identity.Api.Api;
using XayNha.Identity.Api.Auth;
using XayNha.Identity.Api.Data;
using XayNha.Identity.Api.Domain;
using XayNha.Identity.Api.Tokens;
using XayNha.Shared.Errors;
using XayNha.Shared.Security;

var builder = WebApplication.CreateBuilder(args);

// Tắt header "Server: Kestrel". Phải đặt ở đây chứ không gỡ được trong
// middleware: Kestrel ghi header này ở tầng HTTP, SAU khi middleware chạy
// xong, nên Headers.Remove("Server") không bao giờ với tới.
builder.WebHost.ConfigureKestrel(options => options.AddServerHeader = false);

// --- Nhật ký ---------------------------------------------------------------
builder.Host.UseSerilog((context, config) => config
    .ReadFrom.Configuration(context.Configuration)
    .Enrich.FromLogContext()
    .WriteTo.Console(formatProvider: CultureInfo.InvariantCulture));

// --- Cơ sở dữ liệu ---------------------------------------------------------
// Database RIÊNG. Ba database đang có (keycloak, xaynha_expenses,
// xaynha_planning) không bị đụng tới.
var connectionString = builder.Configuration.GetConnectionString("Identity")
    ?? throw new InvalidOperationException(
        "Thieu chuoi ket noi 'Identity'. Service xac thuc khong duoc phep chay khi chua biet "
        + "noi luu tai khoan nguoi dung.");

builder.Services.AddDbContext<XayNhaIdentityDbContext>(options =>
{
    options.UseNpgsql(connectionString, npgsql => npgsql.EnableRetryOnFailure(3));

    if (builder.Environment.IsDevelopment())
    {
        options.EnableDetailedErrors();
    }
});

builder.Services.AddSingleton(TimeProvider.System);

// --- Khoá ký ---------------------------------------------------------------
builder.Services.AddOptions<JwtOptions>()
    .Bind(builder.Configuration.GetSection(JwtOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();

// Đọc khoá NGAY tại đây, không đợi request đầu tiên. Thiếu khoá hoặc khoá
// hỏng thì tiến trình phải chết lúc khởi động, lúc người triển khai còn đang
// nhìn màn hình — chứ không phải vào ba giờ sáng khi ai đó thử đăng nhập.
builder.Services.AddSingleton(sp =>
    KhoaKyJwt.DocTuPem(sp.GetRequiredService<IOptions<JwtOptions>>().Value.PrivateKeyPem));

builder.Services.AddScoped<BoPhatToken>();
builder.Services.AddScoped<BoRefreshToken>();

// --- ASP.NET Core Identity -------------------------------------------------
builder.Services.AddIdentityCore<AppUser>(options =>
{
    // Chính sách mật khẩu giữ đúng bằng realm Keycloak đang chạy. Hạ xuống ở
    // đây nghĩa là người đang dùng app sẽ đổi sang một mật khẩu YẾU HƠN mật
    // khẩu họ đang có, mà không ai báo cho họ biết.
    options.Password.RequiredLength = 12;
    options.Password.RequireUppercase = true;
    options.Password.RequireLowercase = true;
    options.Password.RequireDigit = true;
    options.Password.RequireNonAlphanumeric = true;

    // Khoá tài khoản sau nhiều lần sai. Đây là thứ duy nhất chặn được việc dò
    // mật khẩu bằng danh sách: giới hạn tần suất chỉ làm chậm kẻ dò, còn khoá
    // tài khoản thì dừng hẳn.
    options.Lockout.AllowedForNewUsers = true;
    options.Lockout.MaxFailedAccessAttempts = 5;
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);

    options.User.RequireUniqueEmail = true;

    // Identity mặc định tìm mã người dùng ở claim ClaimTypes.NameIdentifier —
    // cái tên dài ngoằng kiểu http://schemas.xmlsoap.org/... mà nó tự gán khi
    // dựng cookie. Token ở đây là JWT thuần với MapInboundClaims = false, nên
    // mã người dùng nằm ở "sub" đúng chuẩn OIDC.
    //
    // Không sửa dòng này thì UserManager.GetUserAsync luôn trả null, và mọi
    // endpoint cần đăng nhập trả 401 — trong khi token hoàn toàn hợp lệ và
    // nhật ký không nói gì cả.
    options.ClaimsIdentity.UserIdClaimType = "sub";

    // Chưa gửi được email xác minh (chưa nối SMTP ở service này), nên không
    // bắt buộc — bật lên mà không có đường gửi thư là khoá cửa rồi vứt chìa.
    options.SignIn.RequireConfirmedAccount = false;
})
    .AddRoles<AppRole>()
    .AddEntityFrameworkStores<XayNhaIdentityDbContext>()
    .AddSignInManager()
    .AddErrorDescriber<MoTaLoiTiengViet>()
    .AddDefaultTokenProviders();

// --- Xác thực --------------------------------------------------------------
builder.Services.AddOptions<EntraOptions>()
    .Bind(builder.Configuration.GetSection(EntraOptions.SectionName))
    .Validate(
        o => !o.KhaiNuaVoi,
        "Cau hinh Entra khai nua voi: can DU ca Entra__TenantId, Entra__ClientId va "
        + "Entra__ClientSecret, hoac de trong CA BA de tat han duong dang nhap bang Microsoft.")
    .ValidateOnStart();

var entra = builder.Configuration.GetSection(EntraOptions.SectionName).Get<EntraOptions>()
    ?? new EntraOptions();

var xacThuc = builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme);

xacThuc.AddJwtBearer(options =>
{
    options.MapInboundClaims = false;

    // Service này tự kiểm token của chính nó bằng khoá đang cầm trong bộ nhớ,
    // KHÔNG đặt Authority. Đặt Authority là bảo nó gọi HTTP về chính mình để
    // hỏi một thứ nó đã biết — và lần gọi đó xảy ra lúc khởi động, khi cổng
    // còn chưa mở. Bộ tham số kiểm token được nối ngay bên dưới.
    options.Events = new JwtBearerEvents
    {
        OnAuthenticationFailed = context =>
        {
            context.NoResult();
            return Task.CompletedTask;
        },
    };
});

// Nối khoá công khai vào tham số kiểm token sau khi container đã dựng xong —
// KhoaKyJwt là singleton, không lấy được trong lúc đang cấu hình.
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<KhoaKyJwt, IOptions<JwtOptions>>((options, khoaKy, jwt) =>
    {
        options.TokenValidationParameters = TokenValidation.Tao(
            new IdentityServiceOptions
            {
                Authority = jwt.Value.Issuer,
                Audience = jwt.Value.Audiences.Length > 0 ? jwt.Value.Audiences[0] : string.Empty,
                RequireHttpsMetadata = false,
            },
            [khoaKy.LayKhoaCongKhai()]);
    });

// Cookie tạm cho đường đăng nhập ngoài. Nó chỉ sống đúng quãng từ lúc
// Microsoft gọi ngược lại tới lúc mình phát token của app, nên đặt đời ngắn.
xacThuc.AddCookie(IdentityConstants.ExternalScheme, options =>
{
    options.Cookie.Name = "xaynha.ngoai";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Lax;   // phải Lax: Microsoft gọi ngược lại từ tên miền khác
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
        ? CookieSecurePolicy.SameAsRequest
        : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromMinutes(10);
});

if (entra.DaCauHinh)
{
    xacThuc.AddOpenIdConnect(EntraOptions.TenNhaCungCap, options =>
    {
        options.Authority = entra.Authority;
        options.ClientId = entra.ClientId;
        options.ClientSecret = entra.ClientSecret;
        options.CallbackPath = entra.CallbackPath;

        // Authorization code có PKCE. Implicit flow trả token thẳng trên URL,
        // nơi nó nằm lại trong lịch sử trình duyệt và trong nhật ký proxy.
        options.ResponseType = "code";
        options.UsePkce = true;
        options.SaveTokens = false;   // token của Microsoft xong việc là bỏ, không giữ

        options.Scope.Clear();
        options.Scope.Add("openid");
        options.Scope.Add("profile");
        options.Scope.Add("email");

        // Kết quả của Microsoft rơi vào cookie tạm ở trên, KHÔNG tạo phiên
        // đăng nhập cho app. Phiên của app chỉ sinh ra từ token do chính
        // service này phát.
        options.SignInScheme = IdentityConstants.ExternalScheme;

        options.GetClaimsFromUserInfoEndpoint = true;
        options.TokenValidationParameters.NameClaimType = "name";
    });
}

builder.Services.AddXayNhaAuthorization();
builder.Services.AddXayNhaProblemDetails();

// --- Giới hạn tần suất -----------------------------------------------------
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    // Ở đây đếm theo ĐỊA CHỈ IP chứ không theo danh tính, ngược với Expenses
    // và Planning — vì cả điểm của service này là phục vụ người CHƯA có danh
    // tính. Gateway cũng chặn tần suất, nhưng gateway có thể bị đi vòng: cổng
    // 8003 nằm trong cùng mạng nội bộ.
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http =>
    {
        var ip = http.Connection.RemoteIpAddress?.ToString() ?? "khong-ro";

        // Đăng nhập và đăng ký là hai cửa tốn kém nhất: mỗi lần gọi là một lần
        // băm mật khẩu, và đó cũng chính là hai cửa người ta mang danh sách
        // mật khẩu rò rỉ tới thử.
        var laCuaDangNhap = HttpMethods.IsPost(http.Request.Method)
            && (http.Request.Path.StartsWithSegments("/identity/dang-nhap")
                || http.Request.Path.StartsWithSegments("/identity/dang-ky"));

        return RateLimitPartition.GetFixedWindowLimiter(
            $"{(laCuaDangNhap ? "cua" : "chung")}:{ip}",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = laCuaDangNhap ? 10 : 120,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
            });
    });
});

builder.Services.AddHealthChecks()
    .AddNpgSql(connectionString, name: "postgres");

var app = builder.Build();

// --- Thứ tự middleware: đổi chỗ là hở bảo mật ------------------------------
app.UseXayNhaExceptionHandling();
app.UseXayNhaSecurityHeaders();
app.UseSerilogRequestLogging();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

// Không yêu cầu đăng nhập: đây là thứ bộ điều phối container gọi.
app.MapHealthChecks("/health").AllowAnonymous();

app.MapAuthEndpoints();
app.MapKhoaCongKhaiEndpoints();

// Chạy migration lúc khởi động cho tiện trên máy lập trình. Môi trường thật
// thì migration phải là một bước riêng trong quy trình triển khai.
if (app.Environment.IsDevelopment())
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<XayNhaIdentityDbContext>()
        .Database.MigrateAsync().ConfigureAwait(false);
}

// Gieo vai trò thì chạy ở MỌI môi trường, không riêng máy lập trình. Thiếu ba
// dòng trong bảng roles thì tài khoản đầu tiên không nhận được vai trò chủ
// nhà, và chuyện đó hỏng một cách im lặng: đăng ký vẫn trả 200, chỉ là người
// ta không mở được gì.
await GieoVaiTro.ChayAsync(app.Services).ConfigureAwait(false);

await app.RunAsync().ConfigureAwait(false);

/// <summary>Lộ ra cho dự án kiểm thử tích hợp dùng WebApplicationFactory.</summary>
public partial class Program;

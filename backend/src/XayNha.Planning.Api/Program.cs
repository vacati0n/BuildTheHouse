using System.Globalization;
using System.Threading.RateLimiting;
using MassTransit;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Serilog;
using XayNha.Planning.Api.Api;
using XayNha.Planning.Api.Messaging;
using XayNha.Planning.Api.Data;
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
    // Văn hoá bất biến: máy này chạy Windows tiếng Việt, mà nhật ký phải đọc
    // được như nhau ở mọi nơi — ngày tháng và số không đổi dạng theo máy chủ.
    .WriteTo.Console(formatProvider: CultureInfo.InvariantCulture));

// --- Cơ sở dữ liệu ---------------------------------------------------------
var connectionString = builder.Configuration.GetConnectionString("Planning")
    ?? throw new InvalidOperationException(
        "Thieu chuoi ket noi 'Planning'. Service khong duoc phep chay khi chua biet noi luu du lieu.");

builder.Services.AddDbContext<PlanningDbContext>(options =>
{
    options.UseNpgsql(connectionString, npgsql => npgsql.EnableRetryOnFailure(3));

    // Chỉ bật ở máy lập trình: hai thứ này in giá trị tham số và nội dung lỗi
    // chi tiết ra nhật ký, tức là in cả dữ liệu thật của người dùng.
    if (builder.Environment.IsDevelopment())
    {
        options.EnableDetailedErrors();
    }
});

// --- Xác thực và phân quyền ------------------------------------------------
builder.Services.AddXayNhaAuthentication(builder.Configuration);
builder.Services.AddXayNhaProblemDetails();

// --- Hàng đợi tin nhắn -----------------------------------------------------
builder.Services.AddMassTransit(bus =>
{
    // Outbox trên chính cơ sở dữ liệu của service: tin nhắn được ghi cùng giao
    // dịch với dữ liệu, rồi mới đẩy sang RabbitMQ. Không có bước này thì ghi
    // xong khoản chi mà RabbitMQ sập là tin nhắn bốc hơi vĩnh viễn.
    bus.AddEntityFrameworkOutbox<PlanningDbContext>(outbox =>
    {
        outbox.UsePostgres();
        outbox.UseBusOutbox();
        outbox.QueryDelay = TimeSpan.FromSeconds(1);
    });

    bus.SetKebabCaseEndpointNameFormatter();

    // Consumer nghe sự kiện từ Expenses. Dùng inbox nên cùng một tin gửi lại
    // sẽ không được xử lý hai lần.
    bus.AddConsumer<ExpenseRecordedConsumer>();

    bus.UsingRabbitMq((context, cfg) =>
    {
        var rabbit = builder.Configuration.GetConnectionString("RabbitMq")
            ?? throw new InvalidOperationException("Thieu chuoi ket noi 'RabbitMq'.");
        cfg.Host(new Uri(rabbit));
        cfg.ConfigureEndpoints(context);
    });
});

// --- Giới hạn tần suất -----------------------------------------------------
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    // Đếm theo danh tính người dùng, không theo địa chỉ IP: sau gateway thì mọi
    // request đều đến từ cùng một IP, nên đếm theo IP là đếm nhầm thành một người.
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http =>
    {
        var who = http.User.Identity?.IsAuthenticated == true
            ? http.User.Identity.Name ?? "da-dang-nhap"
            : $"nac-danh:{http.Connection.RemoteIpAddress}";

        return RateLimitPartition.GetFixedWindowLimiter(who, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 120,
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

app.MapPlanEndpoints();

// Chạy migration lúc khởi động cho tiện trên máy lập trình. Môi trường thật thì
// migration phải là một bước riêng trong quy trình triển khai: service tự sửa
// lược đồ khi khởi động là cách hay gặp nhất để hai bản chạy song song đánh nhau.
if (app.Environment.IsDevelopment())
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<PlanningDbContext>()
        .Database.MigrateAsync().ConfigureAwait(false);
}

await app.RunAsync().ConfigureAwait(false);

/// <summary>Lộ ra cho dự án kiểm thử tích hợp dùng WebApplicationFactory.</summary>
public partial class Program;

using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Serilog;
using XayNha.Shared.Errors;
using XayNha.Shared.Security;

var builder = WebApplication.CreateBuilder(args);

// Tắt header "Server: Kestrel". Phải đặt ở đây chứ không gỡ được trong
// middleware: Kestrel ghi header này ở tầng HTTP, SAU khi middleware chạy
// xong, nên Headers.Remove("Server") không bao giờ với tới.
builder.WebHost.ConfigureKestrel(options => options.AddServerHeader = false);

builder.Host.UseSerilog((context, config) => config
    .ReadFrom.Configuration(context.Configuration)
    .Enrich.FromLogContext()
    .WriteTo.Console(formatProvider: CultureInfo.InvariantCulture));

// Gateway cũng tự kiểm token. Nó là lớp chặn ĐẦU TIÊN, không phải lớp duy nhất:
// hai service phía sau vẫn kiểm lại, vì bất cứ thứ gì trong cùng mạng nội bộ
// đều gọi thẳng vào chúng được mà không đi qua đây.
builder.Services.AddXayNhaAuthentication(builder.Configuration);
builder.Services.AddXayNhaProblemDetails();

builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));

// Giới hạn tần suất ở biên: chặn trận dội request trước khi nó chạm tới cơ sở
// dữ liệu. Phần nặng tay hơn dành cho endpoint ghi tiền.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http =>
    {
        var who = http.User.Identity?.IsAuthenticated == true
            ? http.User.Identity.Name ?? "da-dang-nhap"
            : $"nac-danh:{http.Connection.RemoteIpAddress}";

        // Request ghi hiếm hơn và tốn kém hơn, nên trần thấp hơn hẳn.
        var isWrite = !HttpMethods.IsGet(http.Request.Method)
                      && !HttpMethods.IsHead(http.Request.Method);

        return RateLimitPartition.GetFixedWindowLimiter(
            $"{(isWrite ? "ghi" : "doc")}:{who}",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = isWrite ? 20 : 200,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
            });
    });
});

builder.Services.AddHealthChecks();

var app = builder.Build();

app.UseXayNhaExceptionHandling();
app.UseXayNhaSecurityHeaders();
app.UseSerilogRequestLogging();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapHealthChecks("/health").AllowAnonymous();

// Mọi tuyến đi qua gateway đều đòi đăng nhập; tuyến nào mở phải khai rõ trong
// cấu hình bằng AuthorizationPolicy "anonymous".
app.MapReverseProxy();

await app.RunAsync().ConfigureAwait(false);

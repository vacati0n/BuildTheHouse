using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace XayNha.Shared.Errors;

public static partial class ProblemDetailsSetup
{
    // LoggerMessage sinh mã sẵn: không hộp hoá tham số, không dựng chuỗi khi
    // mức ghi nhật ký đang tắt. Ở đường xử lý lỗi thì càng nên nhẹ, vì lúc hệ
    // thống đang hỏng là lúc nó bị gọi nhiều nhất.
    [LoggerMessage(
        EventId = 5000,
        Level = LogLevel.Error,
        Message = "Loi chua xu ly tai {Path} (traceId {TraceId})")]
    private static partial void LogUnhandled(
        ILogger logger, Exception? exception, string path, string traceId);

    public static IServiceCollection AddXayNhaProblemDetails(this IServiceCollection services)
    {
        ArgumentNullException.ThrowIfNull(services);

        services.AddProblemDetails(options =>
        {
            options.CustomizeProblemDetails = ctx =>
            {
                // Mã lần gọi để người dùng báo lỗi còn lần ra được trong nhật ký,
                // mà không phải phơi nội dung lỗi ra ngoài.
                ctx.ProblemDetails.Extensions["traceId"] = ctx.HttpContext.TraceIdentifier;
                ctx.ProblemDetails.Extensions.Remove("exception");
            };
        });

        return services;
    }

    /// <summary>
    /// Bắt mọi lỗi chưa xử lý và trả về đúng một câu chung chung.
    ///
    /// Thông điệp ngoại lệ của .NET hay kèm chuỗi kết nối, tên bảng, đường dẫn
    /// file — vừa đủ để người dò tìm vẽ lại sơ đồ hệ thống. Chi tiết đi vào
    /// nhật ký máy chủ; người gọi chỉ nhận mã lỗi và traceId.
    /// </summary>
    public static WebApplication UseXayNhaExceptionHandling(this WebApplication app)
    {
        ArgumentNullException.ThrowIfNull(app);

        app.UseExceptionHandler(branch => branch.Run(async context =>
        {
            var feature = context.Features.Get<IExceptionHandlerFeature>();
            var logger = context.RequestServices
                .GetRequiredService<ILoggerFactory>()
                .CreateLogger("XayNha.UnhandledException");

            LogUnhandled(logger, feature?.Error,
                context.Request.Path.ToString(), context.TraceIdentifier);

            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            await context.Response.WriteAsJsonAsync(new
            {
                type = "https://datatracker.ietf.org/doc/html/rfc9110#section-15.6.1",
                title = "Có lỗi phía máy chủ",
                status = 500,
                detail = "Yêu cầu không hoàn tất được. Báo mã bên dưới để tra nhật ký.",
                traceId = context.TraceIdentifier,
            }).ConfigureAwait(false);
        }));

        return app;
    }
}

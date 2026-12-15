using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace XayNha.Shared.Security;

public static class SecurityHeadersMiddleware
{
    /// <summary>
    /// Gắn các header bảo mật và gỡ header khoe công nghệ.
    ///
    /// Đây là API trả JSON, không phải trang web, nên phần lớn header chống
    /// kịch bản chéo không áp dụng. Nhưng hai thứ vẫn cần: chặn trình duyệt
    /// đoán kiểu nội dung, và chặn trang khác nhúng phản hồi vào khung.
    /// </summary>
    public static IApplicationBuilder UseXayNhaSecurityHeaders(this IApplicationBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);

        return app.Use(async (context, next) =>
        {
            var headers = context.Response.Headers;
            headers["X-Content-Type-Options"] = "nosniff";
            headers["X-Frame-Options"] = "DENY";
            headers["Referrer-Policy"] = "no-referrer";
            headers["Cross-Origin-Resource-Policy"] = "same-origin";

            // Trả lời tiền bạc thì không cho cache ở bất cứ đâu trên đường đi.
            headers["Cache-Control"] = "no-store, no-cache, must-revalidate";

            // Nói cho người dò biết mình chạy nền tảng nào là tặng họ danh sách
            // lỗ hổng cần thử. Lưu ý: header "Server" KHÔNG gỡ được ở đây —
            // Kestrel ghi nó ở tầng HTTP sau khi middleware đã chạy xong, nên
            // phải tắt bằng ConfigureKestrel(o => o.AddServerHeader = false)
            // trong Program.cs của từng service.
            headers.Remove("X-Powered-By");

            await next().ConfigureAwait(false);
        });
    }
}

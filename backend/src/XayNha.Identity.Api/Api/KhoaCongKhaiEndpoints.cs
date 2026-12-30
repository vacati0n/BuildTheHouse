using XayNha.Identity.Api.Tokens;

namespace XayNha.Identity.Api.Api;

public static class KhoaCongKhaiEndpoints
{
    /// <summary>
    /// Hai endpoint cho các service khác lấy khoá công khai.
    ///
    /// Đây là lý do chọn RSA: Expenses và Planning kiểm được chữ ký mà không
    /// cần giữ thứ gì bí mật. Không ai phải chép khoá đi đâu, và ngày xoay
    /// khoá chỉ cần khởi động lại một service chứ không phải ba.
    /// </summary>
    public static void MapKhoaCongKhaiEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);

        // Thư viện OIDC chuẩn tìm tài liệu discovery ở đúng đường dẫn này, và
        // JwtBearer bên Expenses/Planning cũng vậy. Không đổi được.
        app.MapGet("/.well-known/openid-configuration",
            (BoPhatToken boPhatToken) => Results.Ok(boPhatToken.TaoTaiLieuDiscovery()))
            .AllowAnonymous()
            .WithTags("Khoá công khai");

        app.MapGet("/.well-known/jwks.json", Jwks)
            .AllowAnonymous()
            .WithTags("Khoá công khai");

        // Bản sao dưới tiền tố /identity để đi qua gateway được: gateway cắt
        // "/api" khỏi "/api/identity/..." nên chỉ những đường bắt đầu bằng
        // "/identity" mới tới được đây. Các service .NET gọi thẳng cổng 8003
        // và dùng đường gốc ở trên; đường này dành cho trình duyệt.
        app.MapGet("/identity/.well-known/jwks.json", Jwks)
            .AllowAnonymous()
            .WithTags("Khoá công khai");
    }

    private static IResult Jwks(KhoaKyJwt khoaKy, HttpContext http)
    {
        // Khoá công khai thì cho cache được — nhưng không lâu, vì xoay khoá mà
        // bộ nhớ đệm giữ bản cũ nửa ngày là nửa ngày không ai đăng nhập được.
        // SecurityHeadersMiddleware đặt "no-store" cho mọi phản hồi (đúng với
        // dữ liệu tiền bạc), nên phải ghi đè đúng ở đây.
        http.Response.Headers.CacheControl = "public, max-age=300";

        return Results.Content(khoaKy.TaoJwksJson(), "application/jwk-set+json");
    }
}

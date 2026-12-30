using Microsoft.IdentityModel.Tokens;

namespace XayNha.Shared.Security;

/// <summary>
/// Một chỗ duy nhất quyết định "token thế nào thì được nhận".
///
/// Tách ra khỏi <see cref="AuthenticationExtensions"/> không phải để gọn mã,
/// mà để bài kiểm thử dùng được ĐÚNG bộ tham số mà service thật dùng. Nếu bài
/// kiểm thử tự dựng một bản sao, thì nó kiểm bản sao đó — và ngày ai đó nới
/// lỏng tham số thật, bộ kiểm thử vẫn xanh.
/// </summary>
public static class TokenValidation
{
    /// <summary>
    /// Vai trò nằm ở claim "roles", dạng MẢNG PHẲNG — khác Keycloak gói trong
    /// "realm_access". Phẳng nên ASP.NET Core đọc thẳng được, không cần một
    /// lớp IClaimsTransformation dịch giữa đường.
    /// </summary>
    public const string ClaimVaiTro = "roles";

    /// <summary>
    /// Tên hiển thị của người dùng. Giữ đúng tên claim của OIDC vì bộ giới hạn
    /// tần suất trong Expenses/Planning chia ngăn theo User.Identity.Name —
    /// đổi tên claim ở đây là âm thầm dồn mọi người vào chung một ngăn.
    /// </summary>
    public const string ClaimTenHienThi = "preferred_username";

    /// <summary>
    /// ClockSkew mặc định của .NET là 5 PHÚT, dài hơn cả đời access token ở
    /// đây — tức token hết hạn vẫn xài được thêm 5 phút nữa. Siết còn 30 giây,
    /// vừa đủ bù lệch giờ giữa máy phát và máy kiểm.
    /// </summary>
    public static readonly TimeSpan DoLechDongHoChoPhep = TimeSpan.FromSeconds(30);

    /// <summary>
    /// Thuật toán ký được chấp nhận. Khoá cứng RS256: không khoá lại thì token
    /// ký bằng "alg: none" hay HMAC với khoá đoán được có cửa lọt.
    /// </summary>
    public static readonly IReadOnlyList<string> ThuatToanChoPhep =
        [SecurityAlgorithms.RsaSha256];

    /// <summary>
    /// Dựng bộ tham số kiểm token.
    /// </summary>
    /// <param name="options">Cấu hình trỏ vào Identity.Api.</param>
    /// <param name="khoaCongKhai">
    /// Khoá công khai để kiểm chữ ký. Lúc chạy thật để trống: JwtBearer tự lấy
    /// qua JWKS của Identity.Api và tự làm mới khi khoá xoay. Bài kiểm thử thì
    /// đưa khoá vào thẳng, vì không có service nào đang chạy để hỏi.
    /// </param>
    public static TokenValidationParameters Tao(
        IdentityServiceOptions options,
        IEnumerable<SecurityKey>? khoaCongKhai = null)
    {
        ArgumentNullException.ThrowIfNull(options);

        var thamSo = new TokenValidationParameters
        {
            // Người cấp: chặn token do một hệ thống khác phát.
            ValidateIssuer = true,
            ValidIssuer = options.Authority,

            // Người nhận: chặn token cấp cho ứng dụng khác dùng nhầm ở đây.
            ValidateAudience = true,
            ValidAudience = options.Audience,

            // Chữ ký.
            ValidateIssuerSigningKey = true,
            RequireSignedTokens = true,

            // Hạn dùng.
            ValidateLifetime = true,
            ClockSkew = DoLechDongHoChoPhep,
            RequireExpirationTime = true,

            ValidAlgorithms = [.. ThuatToanChoPhep],

            NameClaimType = ClaimTenHienThi,
            RoleClaimType = ClaimVaiTro,
        };

        if (khoaCongKhai is not null)
        {
            thamSo.IssuerSigningKeys = [.. khoaCongKhai];
        }

        return thamSo;
    }
}

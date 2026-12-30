using System.Globalization;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using XayNha.Identity.Api.Domain;
using XayNha.Shared.Security;

namespace XayNha.Identity.Api.Tokens;

/// <summary>Access token vừa phát, kèm lúc nó hết hiệu lực.</summary>
public sealed record AccessToken(string GiaTri, DateTimeOffset HetHanLuc);

/// <summary>
/// Nơi duy nhất trong cả hệ thống đúc ra access token.
///
/// Người đăng nhập bằng mật khẩu và người đăng nhập bằng tài khoản Microsoft
/// đều đi qua đúng hàm này và nhận token có hình dạng y hệt nhau. Đó là cả
/// mục đích của thiết kế: Expenses và Planning không bao giờ phải biết — và
/// không bao giờ có cơ hội xử lý khác đi — người dùng đã vào bằng đường nào.
/// </summary>
public sealed class BoPhatToken(
    IOptions<JwtOptions> options,
    KhoaKyJwt khoaKy,
    TimeProvider dongHo)
{
    private readonly JwtOptions _cauHinh = options?.Value
        ?? throw new ArgumentNullException(nameof(options));

    private readonly JsonWebTokenHandler _boDuc = new();

    public AccessToken Phat(AppUser nguoiDung, IEnumerable<string> vaiTro)
    {
        ArgumentNullException.ThrowIfNull(nguoiDung);
        ArgumentNullException.ThrowIfNull(vaiTro);

        var bayGio = dongHo.GetUtcNow();
        var hetHan = bayGio.AddMinutes(_cauHinh.AccessTokenPhut);

        var moTa = new SecurityTokenDescriptor
        {
            Issuer = _cauHinh.Issuer,
            IssuedAt = bayGio.UtcDateTime,
            NotBefore = bayGio.UtcDateTime,
            Expires = hetHan.UtcDateTime,
            SigningCredentials = new SigningCredentials(
                khoaKy.KhoaKy, SecurityAlgorithms.RsaSha256),

            Claims = new Dictionary<string, object>(StringComparer.Ordinal)
            {
                // "sub" là khoá người dùng trong database của app. Các service
                // khác lưu nó làm khoá ngoại, nên nó phải ổn định suốt đời tài
                // khoản — kể cả khi người ta đổi email.
                [JwtRegisteredClaimNames.Sub] = nguoiDung.Id.ToString(),

                // Mã riêng từng token, để nhật ký lần được một token cụ thể.
                [JwtRegisteredClaimNames.Jti] = Guid.NewGuid().ToString(),

                [TokenValidation.ClaimTenHienThi] = nguoiDung.UserName ?? nguoiDung.Email ?? string.Empty,
                [JwtRegisteredClaimNames.Email] = nguoiDung.Email ?? string.Empty,
                [JwtRegisteredClaimNames.EmailVerified] = nguoiDung.EmailConfirmed,

                // MẢNG PHẲNG. Keycloak gói trong "realm_access": { "roles": [...] }
                // và vì vậy mỗi service phải chạy một lớp dịch claim. Ở đây bỏ
                // được lớp đó — nhưng chỉ khi chỗ này luôn ghi ra mảng, kể cả
                // khi chỉ có một vai trò. Ghi ra chuỗi thì bên kiểm sẽ coi đó
                // là một vai trò tên là `["owner"]`, và mọi người bị 403.
                [TokenValidation.ClaimVaiTro] = vaiTro.ToArray(),
            },
        };

        foreach (var audience in _cauHinh.Audiences)
        {
            moTa.Audiences.Add(audience);
        }

        return new AccessToken(_boDuc.CreateToken(moTa), hetHan);
    }

    /// <summary>Số giây còn lại, đúng dạng trường "expires_in" của OAuth 2.</summary>
    public static long GiaySongSot(AccessToken token, TimeProvider dongHo)
    {
        ArgumentNullException.ThrowIfNull(token);
        ArgumentNullException.ThrowIfNull(dongHo);

        return (long)Math.Max(0, (token.HetHanLuc - dongHo.GetUtcNow()).TotalSeconds);
    }

    /// <summary>
    /// Tài liệu discovery tối thiểu. Các service .NET chỉ đọc "issuer" và
    /// "jwks_uri" trong này; phần còn lại có mặt để một thư viện OIDC chuẩn
    /// (ví dụ bên web sau này) không từ chối vì thiếu trường bắt buộc.
    /// </summary>
    public object TaoTaiLieuDiscovery()
    {
        var goc = _cauHinh.Issuer.TrimEnd('/');

        return new
        {
            issuer = _cauHinh.Issuer,
            jwks_uri = goc + "/.well-known/jwks.json",
            token_endpoint = goc + "/identity/lam-moi",
            authorization_endpoint = goc + "/identity/dang-nhap",
            response_types_supported = new[] { "token" },
            subject_types_supported = new[] { "public" },
            id_token_signing_alg_values_supported = TokenValidation.ThuatToanChoPhep,
            grant_types_supported = new[] { "password", "refresh_token" },
            claims_supported = new[]
            {
                "sub", "iss", "aud", "exp", "iat", "jti",
                TokenValidation.ClaimTenHienThi, "email", "email_verified",
                TokenValidation.ClaimVaiTro,
            },
            token_endpoint_auth_methods_supported = new[] { "none" },
            access_token_lifetime_seconds =
                (_cauHinh.AccessTokenPhut * 60).ToString(CultureInfo.InvariantCulture),
        };
    }
}

using System.Security.Cryptography;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using XayNha.Identity.Api.Tokens;
using XayNha.Shared.Security;

namespace XayNha.Identity.Tests;

/// <summary>
/// Dựng sẵn những thứ lặp đi lặp lại trong bộ kiểm thử: khoá RSA, cấu hình,
/// bộ phát token.
/// </summary>
internal static class XuongDungThu
{
    public const string Issuer = "http://localhost:8003";
    public const string AudienceChinh = "identity-api";

    /// <summary>
    /// 2048 bit là mức tối thiểu KhoaKyJwt chấp nhận. Dùng đúng mức tối thiểu
    /// trong kiểm thử vì sinh khoá RSA tốn thời gian thật, và bộ kiểm thử sinh
    /// khoá nhiều lần.
    /// </summary>
    public static string SinhPem(int bit = 2048)
    {
        using var rsa = RSA.Create(bit);
        return rsa.ExportPkcs8PrivateKeyPem();
    }

    public static JwtOptions CauHinh(string? issuer = null, params string[] audiences) => new()
    {
        Issuer = issuer ?? Issuer,
        PrivateKeyPem = "khong-dung-o-day",
        Audiences = audiences.Length > 0 ? audiences : [AudienceChinh],
        AccessTokenPhut = 15,
        RefreshTokenNgay = 14,
    };

    public static BoPhatToken BoPhat(KhoaKyJwt khoaKy, TimeProvider dongHo, JwtOptions? cauHinh = null)
        => new(Options.Create(cauHinh ?? CauHinh()), khoaKy, dongHo);

    /// <summary>
    /// Bộ tham số kiểm token mà Expenses và Planning THẬT SỰ dùng — lấy thẳng
    /// từ XayNha.Shared chứ không chép lại. Nếu ai đó nới lỏng tham số ở đó,
    /// những bài kiểm thử dưới đây phải đổi màu.
    /// </summary>
    public static TokenValidationParameters ThamSoKiem(
        KhoaKyJwt khoaKy, string audience = AudienceChinh)
        => TokenValidation.Tao(
            new IdentityServiceOptions
            {
                Authority = Issuer,
                Audience = audience,
                RequireHttpsMetadata = false,
            },
            [khoaKy.LayKhoaCongKhai()]);
}

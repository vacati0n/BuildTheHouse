using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.IdentityModel.Tokens;

namespace XayNha.Identity.Api.Tokens;

/// <summary>
/// Khoá RSA dùng để ký token, cộng với bản công khai của nó ở dạng JWKS.
///
/// Dựng một lần lúc khởi động và dùng chung cả vòng đời tiến trình: đọc PEM và
/// nhập khoá RSA là việc tốn hàng chục mili giây, làm mỗi lần đăng nhập thì
/// chính đường xác thực trở thành chỗ nghẽn.
/// </summary>
public sealed class KhoaKyJwt : IDisposable
{
    private readonly RSA _rsa;

    private KhoaKyJwt(RSA rsa, string kid)
    {
        _rsa = rsa;
        Kid = kid;
        KhoaKy = new RsaSecurityKey(rsa) { KeyId = kid };
    }

    /// <summary>Mã khoá, ghi vào header "kid" của token và vào JWKS.</summary>
    public string Kid { get; }

    /// <summary>Khoá dùng để KÝ. Có phần riêng — không bao giờ ra khỏi tiến trình này.</summary>
    public RsaSecurityKey KhoaKy { get; }

    /// <summary>
    /// Đọc khoá riêng từ chuỗi PEM.
    /// </summary>
    /// <exception cref="InvalidOperationException">
    /// PEM rỗng, méo, hoặc khoá ngắn hơn 2048 bit.
    /// </exception>
    public static KhoaKyJwt DocTuPem(string pem)
    {
        if (string.IsNullOrWhiteSpace(pem))
        {
            throw new InvalidOperationException(
                "Thieu khoa ky JWT (Jwt:PrivateKeyPem). Service xac thuc khong duoc phep chay "
                + "khi chua co khoa ky — chay `bash infra/sinh-khoa-jwt.sh` roi nap lai infra/.env.");
        }

        var rsa = RSA.Create();
        try
        {
            // Biến môi trường trong .env hay bị gói lại thành một dòng với "\n"
            // viết theo kiểu lập trình. Mở ra trước, nếu không ImportFromPem
            // nhìn thấy một dòng duy nhất và báo lỗi khó hiểu.
            rsa.ImportFromPem(pem.Replace("\\n", "\n", StringComparison.Ordinal));
        }
        catch (ArgumentException ex)
        {
            rsa.Dispose();
            throw new InvalidOperationException(
                "Khoa ky JWT khong doc duoc: PEM sai dinh dang. Can PEM PKCS#8 "
                + "(bat dau bang '-----BEGIN PRIVATE KEY-----').", ex);
        }

        if (rsa.KeySize < 2048)
        {
            var kichThuoc = rsa.KeySize.ToString(CultureInfo.InvariantCulture);
            rsa.Dispose();
            throw new InvalidOperationException(
                $"Khoa ky JWT chi dai {kichThuoc} bit. Toi thieu 2048 bit — khoa ngan hon "
                + "la khoa be gay duoc, va token ky bang no mo duoc toan bo so chi.");
        }

        return new KhoaKyJwt(rsa, TinhKid(rsa));
    }

    /// <summary>
    /// Bộ khoá công khai cho endpoint /.well-known/jwks.json.
    ///
    /// Chỉ có modulus và số mũ công khai — đủ để kiểm chữ ký, không đủ để ký.
    /// Đây chính là lý do chọn RSA thay vì HMAC.
    /// </summary>
    public JsonWebKeySet TaoJwks()
    {
        var thamSo = _rsa.ExportParameters(includePrivateParameters: false);

        var khoa = new JsonWebKey
        {
            Kty = "RSA",
            Use = "sig",
            Alg = SecurityAlgorithms.RsaSha256,
            Kid = Kid,
            N = Base64UrlEncoder.Encode(thamSo.Modulus),
            E = Base64UrlEncoder.Encode(thamSo.Exponent),
        };

        var bo = new JsonWebKeySet();
        bo.Keys.Add(khoa);
        return bo;
    }

    /// <summary>
    /// Khoá công khai tương ứng, để bài kiểm thử kiểm chữ ký mà không cần gọi
    /// JWKS qua HTTP.
    /// </summary>
    public RsaSecurityKey LayKhoaCongKhai()
    {
        var rsa = RSA.Create();
        rsa.ImportParameters(_rsa.ExportParameters(includePrivateParameters: false));
        return new RsaSecurityKey(rsa) { KeyId = Kid };
    }

    /// <summary>
    /// Mã khoá tính theo RFC 7638: băm SHA-256 của JWK rút gọn gồm đúng ba
    /// trường e, kty, n xếp theo thứ tự chữ cái.
    ///
    /// Tính ra chứ không đặt tay, vì kid phải trùng giữa header token và JWKS.
    /// Đặt tay thì ngày xoay khoá mà quên đổi kid, các service vẫn lấy được
    /// khoá cũ theo kid và từ chối mọi token mới — triệu chứng là "tự nhiên cả
    /// nhà không ai đăng nhập được".
    /// </summary>
    private static string TinhKid(RSA rsa)
    {
        var thamSo = rsa.ExportParameters(includePrivateParameters: false);
        var jwkRutGon = string.Concat(
            "{\"e\":\"", Base64UrlEncoder.Encode(thamSo.Exponent),
            "\",\"kty\":\"RSA\",\"n\":\"", Base64UrlEncoder.Encode(thamSo.Modulus), "\"}");

        var bam = SHA256.HashData(Encoding.UTF8.GetBytes(jwkRutGon));
        return Base64UrlEncoder.Encode(bam);
    }

    /// <summary>JWKS ở dạng JSON thô, đúng thứ endpoint trả ra.</summary>
    public string TaoJwksJson()
    {
        var khoa = TaoJwks().Keys[0];
        return JsonSerializer.Serialize(new
        {
            keys = new[]
            {
                new { kty = khoa.Kty, use = khoa.Use, alg = khoa.Alg, kid = khoa.Kid, n = khoa.N, e = khoa.E },
            },
        });
    }

    public void Dispose() => _rsa.Dispose();
}

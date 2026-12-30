using System.ComponentModel.DataAnnotations;

namespace XayNha.Identity.Api.Tokens;

/// <summary>
/// Cấu hình phát token. Mọi trường bắt buộc đều kiểm lúc khởi động: một
/// service xác thực chạy lên với khoá ký rỗng còn tệ hơn một service không
/// chạy, vì nó vẫn trả 200 và mọi thứ phía sau vẫn tin.
/// </summary>
public sealed class JwtOptions
{
    public const string SectionName = "Jwt";

    /// <summary>
    /// Giá trị "iss" của token, cũng là địa chỉ gốc mà các service khác gọi để
    /// lấy khoá công khai. Phải khớp từng ký tự với IdentityServiceOptions.
    /// Authority bên Expenses/Planning, kể cả dấu gạch chéo cuối.
    /// </summary>
    [Required(AllowEmptyStrings = false)]
    public string Issuer { get; init; } = string.Empty;

    /// <summary>
    /// Khoá riêng RSA dạng PEM PKCS#8. Đọc từ cấu hình (thực tế là biến môi
    /// trường Jwt__PrivateKeyPem lấy từ infra/.env), KHÔNG bao giờ nằm trong
    /// appsettings.json — file đó được commit.
    ///
    /// Vì sao RSA chứ không phải HMAC: với HMAC thì khoá kiểm cũng là khoá ký,
    /// nên mỗi service muốn kiểm token đều phải giữ khoá phát được token. Ba
    /// bản sao của quyền phát token là ba chỗ để mất nó.
    /// </summary>
    [Required(AllowEmptyStrings = false)]
    public string PrivateKeyPem { get; init; } = string.Empty;

    /// <summary>
    /// Những "aud" được ghi vào token. Một token mang cả danh sách, nên người
    /// đăng nhập không phải xin riêng token cho từng service.
    ///
    /// Chỗ này là một nhượng bộ có ý thức: token của Expenses cũng mở được
    /// Planning. Giữ nguyên hành vi của Keycloak trước đây, và ở một app
    /// một-gia-chủ thì hai service đó vốn cùng một vòng tin cậy. Ngày nào tách
    /// quyền thật sự thì phải phát token riêng cho từng audience.
    /// </summary>
    [Required]
    [MinLength(1, ErrorMessage = "Phai khai it nhat mot audience, neu khong token khong mo duoc service nao.")]
    public string[] Audiences { get; init; } = [];

    /// <summary>
    /// Đời access token. Ngắn vì nó không huỷ được: đã phát ra thì mọi service
    /// sẽ nhận cho tới lúc hết hạn, kể cả khi người dùng đã bị khoá. Refresh
    /// token mới là thứ huỷ được, và đó là lý do nó tồn tại.
    /// </summary>
    [Range(1, 60)]
    public int AccessTokenPhut { get; init; } = 15;

    /// <summary>Đời refresh token, tính từ lúc phát ra chứ không gia hạn vô hạn.</summary>
    [Range(1, 90)]
    public int RefreshTokenNgay { get; init; } = 14;
}

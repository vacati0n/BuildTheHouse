using System.ComponentModel.DataAnnotations;

namespace XayNha.Shared.Security;

/// <summary>
/// Cấu hình nối với XayNha.Identity.Api — nơi DUY NHẤT phát token cho cả hệ
/// thống. Mọi trường đều bắt buộc: thà service không khởi động được còn hơn
/// chạy lên với phần xác thực hở.
///
/// Vì sao chỉ có một người cấp token, dù có hai đường đăng nhập (mật khẩu và
/// tài khoản Microsoft): nếu để Entra ID phát token thẳng cho Expenses và
/// Planning thì mỗi service phải chấp nhận hai issuer, hai bộ khoá, hai cách
/// gói vai trò. Hai nhánh kiểm tra song song là hai chỗ để sót, và chỗ sót
/// trong khâu xác thực thì không ai nhìn thấy cho tới lúc đã muộn. Ở đây Entra
/// chỉ trả lời đúng một câu — "người đang gõ cửa là ai" — rồi Identity.Api
/// đổi câu trả lời đó thành token của app, giống hệt token của người đăng nhập
/// bằng mật khẩu.
/// </summary>
public sealed class IdentityServiceOptions
{
    public const string SectionName = "XayNhaIdentity";

    /// <summary>
    /// Gốc địa chỉ của Identity.Api, ví dụ http://localhost:8003. Đây vừa là
    /// nơi lấy khoá công khai (qua /.well-known/openid-configuration), vừa là
    /// giá trị "iss" bắt buộc phải khớp trong token.
    /// </summary>
    [Required(AllowEmptyStrings = false)]
    public string Authority { get; init; } = string.Empty;

    /// <summary>
    /// Tên của chính API này. Token phải có nó trong "aud" mới được nhận.
    /// Thiếu bước kiểm này thì BẤT KỲ token nào Identity.Api cấp — kể cả token
    /// cấp cho một ứng dụng khác chẳng liên quan — cũng mở được API.
    /// </summary>
    [Required(AllowEmptyStrings = false)]
    public string Audience { get; init; } = string.Empty;

    /// <summary>
    /// Chỉ được đặt false trên máy lập trình. Môi trường thật mà tắt cái này là
    /// mời người ta đứng giữa đường đổi khoá công khai.
    /// </summary>
    public bool RequireHttpsMetadata { get; init; } = true;
}

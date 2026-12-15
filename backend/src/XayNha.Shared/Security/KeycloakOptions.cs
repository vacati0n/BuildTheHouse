using System.ComponentModel.DataAnnotations;

namespace XayNha.Shared.Security;

/// <summary>
/// Cấu hình nối với Keycloak. Mọi trường đều bắt buộc: thà service không khởi
/// động được còn hơn chạy lên với phần xác thực hở.
/// </summary>
public sealed class KeycloakOptions
{
    public const string SectionName = "Keycloak";

    /// <summary>Địa chỉ realm, ví dụ http://localhost:8080/realms/xaynha</summary>
    [Required(AllowEmptyStrings = false)]
    public string Authority { get; init; } = string.Empty;

    /// <summary>
    /// Tên client của chính API này. Token phải có nó trong "aud" mới được nhận.
    /// Thiếu bước kiểm này thì BẤT KỲ token nào do realm cấp — kể cả token của
    /// một ứng dụng khác chẳng liên quan — cũng mở được API.
    /// </summary>
    [Required(AllowEmptyStrings = false)]
    public string Audience { get; init; } = string.Empty;

    /// <summary>
    /// Chỉ được đặt false trên máy lập trình. Môi trường thật mà tắt cái này là
    /// mời người ta đứng giữa đường đổi khoá công khai.
    /// </summary>
    public bool RequireHttpsMetadata { get; init; } = true;
}

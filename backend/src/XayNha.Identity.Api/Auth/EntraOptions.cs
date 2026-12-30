namespace XayNha.Identity.Api.Auth;

/// <summary>
/// Cấu hình đăng nhập bằng tài khoản Microsoft (Entra ID).
///
/// Cố ý KHÔNG có [Required] trên trường nào, trái với mọi lớp options khác
/// trong dự án này. Lý do: chủ dự án chưa dựng tenant Azure, nên trạng thái
/// MẶC ĐỊNH là ba trường này rỗng và đường Microsoft tắt hẳn. Service vẫn chạy
/// đầy đủ bằng email + mật khẩu.
///
/// Nếu đánh [Required] thì chỉ còn hai lựa chọn tồi: hoặc service không khởi
/// động được cho tới khi có tenant, hoặc ai đó nhét giá trị giả vào .env cho
/// nó chạy — và giá trị giả đó sẽ theo lên môi trường thật.
///
/// Ngược lại, khai NỬA VỜI thì phải chết ngay lúc khởi động: một cấu hình có
/// ClientId mà thiếu ClientSecret là người ta đang tưởng đường Microsoft đã
/// bật, trong khi nó im lặng không hoạt động.
/// </summary>
public sealed class EntraOptions
{
    public const string SectionName = "Entra";

    /// <summary>Mã tenant, hoặc "common" / "organizations" cho tenant lực lượng lao động.</summary>
    public string? TenantId { get; init; }

    public string? ClientId { get; init; }

    public string? ClientSecret { get; init; }

    /// <summary>
    /// Gốc địa chỉ của Microsoft. Tenant ngoài (External ID) dùng địa chỉ
    /// riêng dạng https://&lt;ten&gt;.ciamlogin.com/ chứ không phải
    /// login.microsoftonline.com — DECISIONS-ENTRA.md mục 3 chốt là sẽ dùng
    /// External ID, nên trường này phải đổi được mà không sửa mã.
    /// </summary>
    public string Instance { get; init; } = "https://login.microsoftonline.com/";

    /// <summary>
    /// Đường dẫn Microsoft gọi ngược lại. Phải khai y hệt trong phần
    /// "Redirect URI" của app registration, sai một ký tự là lỗi AADSTS50011.
    /// </summary>
    public string CallbackPath { get; init; } = "/signin-oidc";

    /// <summary>
    /// Tên hiển thị của nhà cung cấp, ghi vào bảng user_logins. Đổi giá trị này
    /// sau khi đã có người liên kết tài khoản là làm đứt liên kết của họ.
    /// </summary>
    public const string TenNhaCungCap = "Entra";

    /// <summary>Đủ ba trường thì bật; thiếu cả ba thì tắt.</summary>
    public bool DaCauHinh =>
        !string.IsNullOrWhiteSpace(TenantId)
        && !string.IsNullOrWhiteSpace(ClientId)
        && !string.IsNullOrWhiteSpace(ClientSecret);

    /// <summary>Có khai một phần — trạng thái nguy hiểm, phải chặn lúc khởi động.</summary>
    public bool KhaiNuaVoi =>
        !DaCauHinh
        && (!string.IsNullOrWhiteSpace(TenantId)
            || !string.IsNullOrWhiteSpace(ClientId)
            || !string.IsNullOrWhiteSpace(ClientSecret));

    /// <summary>Địa chỉ authority đầy đủ cho handler OpenID Connect.</summary>
    public string Authority =>
        $"{Instance.TrimEnd('/')}/{TenantId}/v2.0";
}

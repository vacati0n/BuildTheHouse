using Microsoft.AspNetCore.Identity;

namespace XayNha.Identity.Api.Domain;

/// <summary>
/// Người dùng của app. Dùng Guid làm khoá chứ không phải string mặc định của
/// ASP.NET Core Identity: khoá này đi thẳng vào claim "sub" của token và sẽ là
/// khoá ngoại ở các service khác khi dữ liệu tách theo từng gia chủ. Guid
/// không đoán được và không tiết lộ số lượng người đã đăng ký, còn một chuỗi
/// tự sinh thì tuỳ phiên bản Identity mà đổi dạng.
/// </summary>
public sealed class AppUser : IdentityUser<Guid>
{
    /// <summary>Tên gọi để hiển thị, không dùng để đăng nhập.</summary>
    public string? DisplayName { get; set; }

    /// <summary>Lúc tạo tài khoản, để lần lại khi có chuyện.</summary>
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Vai trò nằm trong database của app, KHÔNG nằm trong Entra ID.
///
/// Lý do đã ghi trong DECISIONS-ENTRA.md mục 4: app role của Entra gán cho cặp
/// (người dùng, ứng dụng) nên không có chỗ nhét "của nhà nào", và mỗi app
/// registration chỉ chứa được 700 định nghĩa quyền — tức khoảng 350 gia chủ là
/// hết chỗ. Giữ vai trò ở đây thì câu hỏi "ai xem được sổ nào" trả lời được
/// bằng một câu SQL, và rời nhà cung cấp danh tính thì mang theo được.
/// </summary>
public sealed class AppRole : IdentityRole<Guid>
{
}

/// <summary>
/// Một refresh token đã phát. Lưu BĂM của token, không lưu token.
///
/// Khác với mật khẩu, refresh token là chuỗi ngẫu nhiên 256 bit do máy sinh ra
/// nên không có gì để đoán — SHA-256 là đủ, không cần hàm băm chậm. Điều quan
/// trọng là bảng này lộ ra thì kẻ đọc được cũng không đăng nhập thay ai được.
/// </summary>
public sealed class RefreshToken
{
    public Guid Id { get; set; }

    /// <summary>
    /// Mã chuỗi: mọi token sinh ra từ MỘT lần đăng nhập đều mang cùng giá trị
    /// này. Đây là thứ cho phép huỷ cả chuỗi khi phát hiện tái dụng — không có
    /// nó thì chỉ huỷ được đúng cái token bị bắt gặp, còn cái kẻ trộm đang
    /// cầm vẫn sống.
    /// </summary>
    public Guid ChainId { get; set; }

    public Guid UserId { get; set; }

    /// <summary>SHA-256 của token, mã base64.</summary>
    public required string TokenHash { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    /// <summary>
    /// Lúc token này được đổi lấy token mới. Đã có giá trị mà còn bị trình ra
    /// lần nữa nghĩa là có hai bên cùng cầm một token — một trong hai là kẻ
    /// trộm, mà không phân biệt được ai, nên huỷ cả chuỗi.
    /// </summary>
    public DateTimeOffset? ConsumedAt { get; set; }

    /// <summary>Lúc bị huỷ: đăng xuất, hoặc cả chuỗi bị huỷ vì tái dụng.</summary>
    public DateTimeOffset? RevokedAt { get; set; }

    /// <summary>Vì sao bị huỷ — để đọc nhật ký còn hiểu chuyện gì đã xảy ra.</summary>
    public string? RevokedReason { get; set; }
}

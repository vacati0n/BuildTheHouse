namespace XayNha.Shared.Security;

/// <summary>
/// Tên chính sách phân quyền, gom một chỗ để không ai gõ sai chuỗi. Gõ sai tên
/// chính sách trong .NET không làm vỡ build — nó ném lỗi lúc chạy, hoặc tệ hơn
/// là lặng lẽ cho qua nếu ai đó lỡ đăng ký một chính sách rỗng.
/// </summary>
public static class Policies
{
    /// <summary>Đọc dữ liệu: chủ nhà, người xem, hoặc tài khoản máy.</summary>
    public const string Read = "xaynha.read";

    /// <summary>Ghi dữ liệu tiền bạc: CHỈ chủ nhà.</summary>
    public const string Write = "xaynha.write";

    /// <summary>Chỉ dành cho tài khoản máy gọi giữa các service.</summary>
    public const string Service = "xaynha.service";
}

public static class Roles
{
    public const string Owner = "owner";
    public const string Viewer = "viewer";
    public const string ServicePlanning = "service-planning";
}

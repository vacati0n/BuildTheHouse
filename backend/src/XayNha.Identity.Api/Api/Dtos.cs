namespace XayNha.Identity.Api.Api;

/// <summary>Đăng ký bằng email + mật khẩu.</summary>
public sealed record DangKyRequest
{
    public required string Email { get; init; }
    public required string MatKhau { get; init; }
    public string? TenHienThi { get; init; }
}

/// <summary>Đăng nhập bằng email + mật khẩu.</summary>
public sealed record DangNhapRequest
{
    public required string Email { get; init; }
    public required string MatKhau { get; init; }
}

/// <summary>Đổi refresh token lấy cặp token mới, hoặc đăng xuất.</summary>
public sealed record RefreshTokenRequest
{
    public required string RefreshToken { get; init; }
}

/// <summary>Gán vai trò cho một tài khoản. Chỉ chủ nhà gọi được.</summary>
public sealed record DatVaiTroRequest
{
    public required string[] VaiTro { get; init; }
}

/// <summary>
/// Cặp token trả về. Hình dạng này GIỐNG HỆT nhau dù người dùng vừa đăng nhập
/// bằng mật khẩu, bằng tài khoản Microsoft, hay vừa làm mới token — đó là cả
/// điểm của việc chỉ có một nơi phát token.
/// </summary>
public sealed record TokenResponse
{
    public required string AccessToken { get; init; }
    public string TokenType { get; } = "Bearer";

    /// <summary>Số giây còn sống của access token, như trường expires_in của OAuth 2.</summary>
    public required long ExpiresIn { get; init; }

    public required string RefreshToken { get; init; }
    public required DateTimeOffset RefreshTokenHetHanLuc { get; init; }
}

/// <summary>Thông tin tài khoản đang đăng nhập.</summary>
public sealed record ThongTinToiResponse
{
    public required Guid Id { get; init; }
    public required string Email { get; init; }
    public string? TenHienThi { get; init; }
    public required string[] VaiTro { get; init; }

    /// <summary>Tài khoản này đã liên kết với những nhà cung cấp nào.</summary>
    public required string[] NhaCungCapNgoai { get; init; }
}

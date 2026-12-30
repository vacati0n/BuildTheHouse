using System.Globalization;
using Microsoft.AspNetCore.Identity;

namespace XayNha.Identity.Api.Auth;

/// <summary>
/// Thông báo lỗi của ASP.NET Core Identity, viết lại bằng tiếng Việt.
///
/// Không phải chuyện làm đẹp. Mặc định Identity trả về những câu như
/// "Passwords must have at least one non alphanumeric character" — người dùng
/// của app này là gia chủ đang ghi khoản chi, không phải lập trình viên. Câu
/// không hiểu được thì người ta thử bừa, và thử bừa đủ năm lần là bị khoá tài
/// khoản vì một lỗi dịch thuật.
///
/// Chỉ viết lại những lỗi NGƯỜI DÙNG nhìn thấy. Phần còn lại giữ nguyên bản
/// gốc: chúng chỉ xuất hiện khi mã gọi sai, và lúc đó tiếng Anh nguyên văn dễ
/// tra hơn.
/// </summary>
public sealed class MoTaLoiTiengViet : IdentityErrorDescriber
{
    public override IdentityError PasswordTooShort(int length) => new()
    {
        Code = nameof(PasswordTooShort),
        Description = $"Mật khẩu phải dài ít nhất {length.ToString(CultureInfo.InvariantCulture)} ký tự.",
    };

    public override IdentityError PasswordRequiresUpper() => new()
    {
        Code = nameof(PasswordRequiresUpper),
        Description = "Mật khẩu phải có ít nhất một chữ hoa (A–Z).",
    };

    public override IdentityError PasswordRequiresLower() => new()
    {
        Code = nameof(PasswordRequiresLower),
        Description = "Mật khẩu phải có ít nhất một chữ thường (a–z).",
    };

    public override IdentityError PasswordRequiresDigit() => new()
    {
        Code = nameof(PasswordRequiresDigit),
        Description = "Mật khẩu phải có ít nhất một chữ số (0–9).",
    };

    public override IdentityError PasswordRequiresNonAlphanumeric() => new()
    {
        Code = nameof(PasswordRequiresNonAlphanumeric),
        Description = "Mật khẩu phải có ít nhất một ký tự đặc biệt, ví dụ ! @ # $ %.",
    };

    public override IdentityError PasswordRequiresUniqueChars(int uniqueChars) => new()
    {
        Code = nameof(PasswordRequiresUniqueChars),
        Description = $"Mật khẩu phải có ít nhất {uniqueChars.ToString(CultureInfo.InvariantCulture)} ký tự khác nhau.",
    };

    public override IdentityError DuplicateEmail(string? email) => new()
    {
        Code = nameof(DuplicateEmail),
        Description = "Email này đã có tài khoản.",
    };

    public override IdentityError DuplicateUserName(string? userName) => new()
    {
        Code = nameof(DuplicateUserName),
        Description = "Email này đã có tài khoản.",
    };

    public override IdentityError InvalidEmail(string? email) => new()
    {
        Code = nameof(InvalidEmail),
        Description = "Email không hợp lệ.",
    };

    public override IdentityError LoginAlreadyAssociated() => new()
    {
        Code = nameof(LoginAlreadyAssociated),
        Description = "Tài khoản Microsoft này đã liên kết với một tài khoản khác.",
    };
}

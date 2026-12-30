using System.Runtime.CompilerServices;

// Phần phát token, băm refresh token và đọc khoá RSA đều là chi tiết bên trong,
// không phải API cho ai gọi. Nhưng đó cũng chính là chỗ sai thì không ai thấy:
// một token ký sai vẫn trông y hệt token ký đúng. Nên bộ kiểm thử phải chạm
// thẳng vào chúng được, thay vì chỉ đoán qua mã trạng thái HTTP.
[assembly: InternalsVisibleTo("XayNha.Identity.Tests")]

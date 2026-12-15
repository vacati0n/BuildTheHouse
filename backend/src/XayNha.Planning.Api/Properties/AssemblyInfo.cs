using System.Runtime.CompilerServices;

// Fold và Tokenize là internal có chủ ý: chúng là chi tiết bên trong của thuật
// toán đối chiếu, không phải API cho người ngoài. Nhưng chúng cũng chính là chỗ
// dễ sai nhất (bỏ dấu tiếng Việt, lọc từ chung), nên phải kiểm thử trực tiếp
// được thay vì chỉ kiểm gián tiếp qua Match.
[assembly: InternalsVisibleTo("XayNha.Planning.Tests")]

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace XayNha.Identity.Api.Data;

/// <summary>
/// Chỉ dùng cho lệnh `dotnet ef`, không bao giờ chạy trong ứng dụng thật.
///
/// Program.cs cố ý ném lỗi khi thiếu chuỗi kết nối và thiếu khoá ký — đó là
/// điều mình muốn lúc chạy thật. Nhưng công cụ sinh migration cũng đi qua
/// đường đó và chết theo, trong khi nó chỉ cần biết hình dạng của mô hình chứ
/// không cần nối vào đâu, càng không cần khoá ký. Chuỗi dưới đây vì thế là
/// chuỗi giả, và không có mật khẩu nào trong đó.
/// </summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<XayNhaIdentityDbContext>
{
    public XayNhaIdentityDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<XayNhaIdentityDbContext>()
            .UseNpgsql("Host=localhost;Database=xaynha_identity")
            .Options;

        return new XayNhaIdentityDbContext(options);
    }
}

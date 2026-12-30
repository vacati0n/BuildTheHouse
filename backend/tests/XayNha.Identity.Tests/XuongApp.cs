using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using XayNha.Identity.Api.Data;

namespace XayNha.Identity.Tests;

/// <summary>
/// Dựng cả XayNha.Identity.Api trong bộ nhớ rồi gọi nó qua HTTP thật.
///
/// Vì sao không gọi thẳng các hàm trong AuthEndpoints: phần lớn chốt an toàn
/// của một service xác thực không nằm trong thân hàm. Chúng nằm ở thứ tự
/// middleware, ở chính sách phân quyền dự phòng, ở chỗ endpoint nào có
/// AllowAnonymous. Gọi thẳng hàm thì đi vòng qua đúng những thứ đó, và bài
/// kiểm thử sẽ xanh trong khi service thật mở toang.
///
/// Mỗi bài kiểm thử dựng một bản riêng, với một cơ sở dữ liệu SQLite riêng
/// trong bộ nhớ. Dùng chung thì bài "người đầu tiên là chủ nhà" phụ thuộc vào
/// thứ tự chạy — và xUnit không hứa thứ tự nào cả.
/// </summary>
internal sealed class XuongApp : WebApplicationFactory<Program>
{
    private readonly SqliteConnection _ketNoi;

    public XuongApp(bool batDuongMicrosoft = false)
    {
        _ketNoi = new SqliteConnection("DataSource=:memory:");
        _ketNoi.Open();
        BatDuongMicrosoft = batDuongMicrosoft;

        // Dựng lược đồ TRƯỚC khi host khởi động, bằng một DbContext rời chứ
        // không qua container của host. Lý do: Program.cs gieo vai trò ngay
        // trong lúc khởi động, và phần đó chạy thật trong kiểm thử — nếu đợi
        // tới sau khi host chạy xong mới tạo bảng thì việc gieo vai trò chết
        // với "no such table: roles".
        //
        // Nhờ vậy bài kiểm thử đi qua ĐÚNG đoạn gieo vai trò của Program.cs,
        // chứ không phải một bản chép trong mã kiểm thử.
        using var db = new XayNhaIdentityDbContext(
            new DbContextOptionsBuilder<XayNhaIdentityDbContext>().UseSqlite(_ketNoi).Options);
        db.Database.EnsureCreated();
    }

    private bool BatDuongMicrosoft { get; }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // "Testing" chứ không phải "Development": ở Development thì Program
        // chạy migration của Npgsql lúc khởi động, mà ở đây là SQLite.
        builder.UseEnvironment("Testing");

        builder.UseSetting(
            "ConnectionStrings:Identity",
            "Host=localhost;Database=xaynha_identity_khong_dung;Username=x;Password=y");

        // Khoá ký thật, sinh mới cho mỗi lần dựng. Không dùng một khoá cố định
        // nhúng trong mã kiểm thử: khoá nhúng trong mã là khoá sớm muộn ai đó
        // chép sang chỗ thật.
        builder.UseSetting("Jwt:PrivateKeyPem", XuongDungThu.SinhPem());
        builder.UseSetting("Jwt:Issuer", XuongDungThu.Issuer);
        builder.UseSetting("Jwt:Audiences:0", XuongDungThu.AudienceChinh);

        if (BatDuongMicrosoft)
        {
            // Giá trị giả, chỉ đủ để handler OpenID Connect được đăng ký. Không
            // gọi tới Microsoft thật ở bất kỳ bài kiểm thử nào.
            builder.UseSetting("Entra:TenantId", "khong-co-that");
            builder.UseSetting("Entra:ClientId", "khong-co-that");
            builder.UseSetting("Entra:ClientSecret", "khong-co-that");
        }

        builder.ConfigureServices(services =>
        {
            ThayCoSoDuLieuBangSqlite(services);

            // Tắt giới hạn tần suất trong kiểm thử. Cửa đăng nhập chỉ cho 10
            // lần mỗi phút, mà riêng bài kiểm thử khoá tài khoản đã gõ sai sáu
            // lần — để nguyên thì các bài sau nhận 429 và đỏ vì một lý do
            // chẳng liên quan gì tới thứ chúng đang kiểm.
            services.AddRateLimiter(options => options.GlobalLimiter = null);
        });
    }

    /// <summary>
    /// Gỡ đăng ký Npgsql rồi cắm SQLite vào. Phải gỡ cả phần cấu hình options
    /// chứ không chỉ gỡ DbContext: EF Core gom các cấu hình lại, nên để sót
    /// một cái là nhận "chỉ được đăng ký một nhà cung cấp cơ sở dữ liệu".
    /// </summary>
    private void ThayCoSoDuLieuBangSqlite(IServiceCollection services)
    {
        var boDi = services.Where(d =>
            d.ServiceType == typeof(DbContextOptions<XayNhaIdentityDbContext>)
            || d.ServiceType == typeof(DbContextOptions)
            || d.ServiceType == typeof(XayNhaIdentityDbContext)
            || (d.ServiceType.IsGenericType
                && d.ServiceType.GetGenericTypeDefinition().Name
                    .StartsWith("IDbContextOptionsConfiguration", StringComparison.Ordinal)))
            .ToList();

        foreach (var d in boDi)
        {
            services.Remove(d);
        }

        services.AddDbContext<XayNhaIdentityDbContext>(o => o.UseSqlite(_ketNoi));
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing)
        {
            _ketNoi.Dispose();
        }
    }
}

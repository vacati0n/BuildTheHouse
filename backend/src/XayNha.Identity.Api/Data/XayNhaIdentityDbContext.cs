using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using XayNha.Identity.Api.Domain;

namespace XayNha.Identity.Api.Data;

/// <summary>
/// Database riêng của service xác thực: xaynha_identity.
///
/// Không dùng chung database với Expenses hay Planning, và không phải chỉ cho
/// gọn. Bảng người dùng là bảng nhạy cảm nhất trong cả hệ thống; để nó nằm
/// cạnh bảng khoản chi nghĩa là một lỗi SQL injection ở phần sổ chi cũng với
/// tới được băm mật khẩu.
/// </summary>
public sealed class XayNhaIdentityDbContext(DbContextOptions<XayNhaIdentityDbContext> options)
    : IdentityDbContext<AppUser, AppRole, Guid>(options)
{
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);
        base.OnModelCreating(builder);

        // Đặt tên bảng theo kiểu chữ thường có gạch dưới, giống hai service kia.
        // Mặc định của Identity là "AspNetUsers" — viết hoa lẫn lộn, mà Postgres
        // thì phải bọc nháy kép mỗi lần gõ tay trong psql.
        builder.Entity<AppUser>(e =>
        {
            e.ToTable("users");
            e.Property(x => x.DisplayName).HasMaxLength(200);
        });
        builder.Entity<AppRole>(e => e.ToTable("roles"));
        builder.Entity<Microsoft.AspNetCore.Identity.IdentityUserRole<Guid>>(e => e.ToTable("user_roles"));
        builder.Entity<Microsoft.AspNetCore.Identity.IdentityUserClaim<Guid>>(e => e.ToTable("user_claims"));
        builder.Entity<Microsoft.AspNetCore.Identity.IdentityUserLogin<Guid>>(e => e.ToTable("user_logins"));
        builder.Entity<Microsoft.AspNetCore.Identity.IdentityRoleClaim<Guid>>(e => e.ToTable("role_claims"));
        builder.Entity<Microsoft.AspNetCore.Identity.IdentityUserToken<Guid>>(e => e.ToTable("user_tokens"));

        builder.Entity<RefreshToken>(e =>
        {
            e.ToTable("refresh_tokens");
            e.HasKey(x => x.Id);

            // Băm là duy nhất. Đây không phải chuyện tối ưu tra cứu: nó là chốt
            // cuối chặn chuyện hai bản ghi cùng một token lọt vào bảng, thứ sẽ
            // làm việc phát hiện tái dụng nhìn nhầm thành "token lạ".
            e.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.TokenHash).IsUnique();

            // Huỷ cả chuỗi là thao tác chạy trên đường nóng mỗi lần phát hiện
            // tái dụng, nên ChainId phải có chỉ mục.
            e.HasIndex(x => x.ChainId);
            e.HasIndex(x => x.UserId);

            e.Property(x => x.RevokedReason).HasMaxLength(200);

            // Xoá người dùng thì refresh token của họ đi theo. Để lại là để lại
            // chìa khoá của một cánh cửa không còn nhà.
            e.HasOne<AppUser>()
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}

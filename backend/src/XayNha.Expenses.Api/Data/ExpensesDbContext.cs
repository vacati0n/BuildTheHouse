using MassTransit;
using Microsoft.EntityFrameworkCore;
using XayNha.Expenses.Api.Domain;

namespace XayNha.Expenses.Api.Data;

public sealed class ExpensesDbContext(DbContextOptions<ExpensesDbContext> options)
    : DbContext(options)
{
    public DbSet<ItemGroup> ItemGroups => Set<ItemGroup>();
    public DbSet<Item> Items => Set<Item>();
    public DbSet<Vendor> Vendors => Set<Vendor>();
    public DbSet<Expense> Expenses => Set<Expense>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        ArgumentNullException.ThrowIfNull(modelBuilder);
        base.OnModelCreating(modelBuilder);

        // Ba bảng của MassTransit phải nằm trong CHÍNH cơ sở dữ liệu này. Đó là
        // cốt lõi của outbox: tin nhắn và dữ liệu nghiệp vụ cùng một giao dịch,
        // nên không thể có chuyện ghi được khoản chi mà tin nhắn thì mất.
        modelBuilder.AddInboxStateEntity();
        modelBuilder.AddOutboxMessageEntity();
        modelBuilder.AddOutboxStateEntity();

        modelBuilder.Entity<ItemGroup>(e =>
        {
            e.ToTable("item_groups");
            e.HasKey(x => x.Id);
            e.Property(x => x.Code).HasMaxLength(16).IsRequired();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
        });

        modelBuilder.Entity<Item>(e =>
        {
            e.ToTable("items");
            e.HasKey(x => x.Id);
            e.Property(x => x.Code).HasMaxLength(16).IsRequired();
            e.Property(x => x.Name).HasMaxLength(300).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.HasOne(x => x.Group).WithMany(g => g.Items)
                .HasForeignKey(x => x.GroupId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Vendor>(e =>
        {
            e.ToTable("vendors");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(300).IsRequired();
            e.Property(x => x.Phone).HasMaxLength(32);
            e.Property(x => x.Note).HasMaxLength(1000);
            e.HasIndex(x => x.Name).IsUnique();
        });

        modelBuilder.Entity<Expense>(e =>
        {
            e.ToTable("expenses");
            e.HasKey(x => x.Id);

            e.Property(x => x.Description).HasMaxLength(500).IsRequired();
            e.Property(x => x.Note).HasMaxLength(2000);
            e.Property(x => x.CreatedBy).HasMaxLength(200).IsRequired();
            e.Property(x => x.UpdatedBy).HasMaxLength(200);
            e.Property(x => x.IdempotencyKey).HasMaxLength(100);

            // Lưu enum thành chuỗi: đọc thẳng trong cơ sở dữ liệu hiểu ngay, và
            // chèn thêm một giá trị enum ở giữa sau này không làm lệch dữ liệu cũ.
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);

            // xmin: Postgres tự tăng mỗi lần hàng bị sửa.
            e.Property(x => x.Version).IsRowVersion().HasColumnName("xmin");

            e.HasOne(x => x.Item).WithMany(i => i.Expenses)
                .HasForeignKey(x => x.ItemId)
                .OnDelete(DeleteBehavior.Restrict);

            e.HasOne(x => x.Vendor).WithMany()
                .HasForeignKey(x => x.VendorId)
                .OnDelete(DeleteBehavior.SetNull);

            // Chống ghi trùng ở tầng cơ sở dữ liệu, không phải chỉ ở tầng mã.
            // Hai request song song cùng khoá sẽ có đúng một cái thắng — kiểm
            // tra bằng câu lệnh SELECT trước rồi mới INSERT là chống hụt.
            e.HasIndex(x => x.IdempotencyKey)
                .IsUnique()
                .HasFilter("\"IdempotencyKey\" IS NOT NULL");

            e.HasIndex(x => x.Date);
            e.HasIndex(x => new { x.ItemId, x.Date });

            // Số tiền: hoặc chưa có giá, hoặc phải nằm trong khoảng hợp lý.
            // Khoản thu hồi mang giá trị âm nên biên dưới mở sang phía âm.
            e.ToTable(t => t.HasCheckConstraint(
                "ck_expenses_amount_range",
                "\"Amount\" IS NULL OR (\"Amount\" > -1000000000000 AND \"Amount\" < 1000000000000)"));

            // Chưa có giá thì bắt buộc là chưa trả: không thể trả một số tiền
            // mà mình còn chưa biết là bao nhiêu.
            e.ToTable(t => t.HasCheckConstraint(
                "ck_expenses_unknown_amount_is_unpaid",
                "\"Amount\" IS NOT NULL OR \"Status\" = 'Unpaid'"));
        });
    }
}

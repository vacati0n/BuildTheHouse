using MassTransit;
using Microsoft.EntityFrameworkCore;
using XayNha.Planning.Api.Domain;

namespace XayNha.Planning.Api.Data;

public sealed class PlanningDbContext(DbContextOptions<PlanningDbContext> options)
    : DbContext(options)
{
    public DbSet<PlanLine> PlanLines => Set<PlanLine>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        ArgumentNullException.ThrowIfNull(modelBuilder);
        base.OnModelCreating(modelBuilder);

        // Inbox: MassTransit ghi lại tin nhắn đã xử lý, nên cùng một tin gửi lại
        // lần nữa (RabbitMQ bảo đảm "ít nhất một lần", không phải "đúng một lần")
        // sẽ không đánh dấu đã mua hai lượt.
        modelBuilder.AddInboxStateEntity();
        modelBuilder.AddOutboxMessageEntity();
        modelBuilder.AddOutboxStateEntity();

        modelBuilder.Entity<PlanLine>(e =>
        {
            e.ToTable("plan_lines");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(300).IsRequired();
            e.Property(x => x.ItemCode).HasMaxLength(16);
            e.Property(x => x.MatchReason).HasMaxLength(500);
            e.Property(x => x.Phase).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Version).IsRowVersion().HasColumnName("xmin");

            e.HasIndex(x => x.Phase);
            e.HasIndex(x => x.ItemCode);

            // Một khoản chi chỉ được khớp với đúng một dòng kế hoạch. Thiếu ràng
            // buộc này thì một lần chi bị trừ khỏi dự báo nhiều lần, và số "còn
            // phải chi" tụt xuống thấp hơn sự thật.
            e.HasIndex(x => x.MatchedExpenseId)
                .IsUnique()
                .HasFilter("\"MatchedExpenseId\" IS NOT NULL");

            e.ToTable(t => t.HasCheckConstraint(
                "ck_plan_lines_estimated_amount",
                "\"EstimatedAmount\" >= 0 AND \"EstimatedAmount\" < 1000000000000"));
        });
    }
}

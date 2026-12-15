using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace XayNha.Planning.Api.Data;

/// <summary>Chỉ cho lệnh `dotnet ef`. Xem ghi chú ở bản cùng tên của Expenses.</summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<PlanningDbContext>
{
    public PlanningDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<PlanningDbContext>()
            .UseNpgsql("Host=localhost;Database=xaynha_planning")
            .Options);
}

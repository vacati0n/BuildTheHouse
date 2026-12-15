using Microsoft.EntityFrameworkCore;
using XayNha.Planning.Api.Data;
using XayNha.Planning.Api.Domain;
using XayNha.Shared.Security;

namespace XayNha.Planning.Api.Api;

public sealed record PlanLineResponse(
    Guid Id, string Name, string? ItemCode, long EstimatedAmount,
    string Phase, bool IsPurchased, Guid? MatchedExpenseId,
    DateTimeOffset? MatchedAt, string? MatchReason);

public sealed record ForecastResponse(
    long AlreadyPlannedAndBought,
    long StillToBuy,
    long TotalPlan,
    int LineCount,
    int BoughtCount,
    int SuggestedCount);

public static class PlanEndpoints
{
    public static void MapPlanEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);

        var group = app.MapGroup("/plan").WithTags("Kế hoạch mua");

        group.MapGet("/", ListAsync).RequireAuthorization(Policies.Read);
        group.MapGet("/forecast", ForecastAsync).RequireAuthorization(Policies.Read);

        // Xác nhận đã mua: đổi con số dự báo, nên chỉ chủ nhà được bấm.
        group.MapPost("/{id:guid}/confirm-purchase", ConfirmAsync)
            .RequireAuthorization(Policies.Write);
    }

    private static async Task<IResult> ListAsync(PlanningDbContext db, CancellationToken ct)
    {
        var rows = await db.PlanLines.AsNoTracking()
            .OrderBy(x => x.Phase).ThenBy(x => x.Name)
            .ToListAsync(ct).ConfigureAwait(false);

        return Results.Ok(rows.Select(x => new PlanLineResponse(
            x.Id, x.Name, x.ItemCode, x.EstimatedAmount, x.Phase.ToString(),
            x.IsPurchased, x.MatchedExpenseId, x.MatchedAt, x.MatchReason)));
    }

    private static async Task<IResult> ForecastAsync(PlanningDbContext db, CancellationToken ct)
    {
        // "Đã mua" chỉ tính dòng NGƯỜI DÙNG đã xác nhận. Dòng mới chỉ được hệ
        // thống đề nghị vẫn nằm ở phần còn phải chi — nếu không thì một đề nghị
        // sai làm dự báo tụt xuống thấp hơn sự thật, và người ta tiêu lố lúc nào
        // không hay.
        var bought = await db.PlanLines.Where(x => x.IsPurchased)
            .SumAsync(x => (long?)x.EstimatedAmount, ct).ConfigureAwait(false) ?? 0L;

        var remaining = await db.PlanLines.Where(x => !x.IsPurchased)
            .SumAsync(x => (long?)x.EstimatedAmount, ct).ConfigureAwait(false) ?? 0L;

        var total = await db.PlanLines.CountAsync(ct).ConfigureAwait(false);
        var boughtCount = await db.PlanLines.CountAsync(x => x.IsPurchased, ct)
            .ConfigureAwait(false);
        var suggested = await db.PlanLines
            .CountAsync(x => !x.IsPurchased && x.MatchedExpenseId != null, ct)
            .ConfigureAwait(false);

        return Results.Ok(new ForecastResponse(
            bought, remaining, bought + remaining, total, boughtCount, suggested));
    }

    private static async Task<IResult> ConfirmAsync(
        Guid id, PlanningDbContext db, CancellationToken ct)
    {
        var line = await db.PlanLines.FirstOrDefaultAsync(x => x.Id == id, ct)
            .ConfigureAwait(false);
        if (line is null)
        {
            return Results.NotFound();
        }

        line.IsPurchased = true;

        try
        {
            await db.SaveChangesAsync(ct).ConfigureAwait(false);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Người khác vừa sửa dòng này. Báo xung đột để người gọi tải lại,
            // thay vì lặng lẽ đè mất thay đổi của họ.
            return Results.Conflict(new { detail = "Dòng kế hoạch vừa bị người khác sửa. Tải lại rồi thử lại." });
        }

        return Results.Ok(new PlanLineResponse(
            line.Id, line.Name, line.ItemCode, line.EstimatedAmount, line.Phase.ToString(),
            line.IsPurchased, line.MatchedExpenseId, line.MatchedAt, line.MatchReason));
    }
}

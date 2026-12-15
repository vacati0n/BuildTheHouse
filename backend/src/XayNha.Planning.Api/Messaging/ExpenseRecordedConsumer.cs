using MassTransit;
using Microsoft.EntityFrameworkCore;
using XayNha.Contracts;
using XayNha.Planning.Api.Data;
using XayNha.Planning.Api.Domain;

namespace XayNha.Planning.Api.Messaging;

/// <summary>
/// Nghe tin "vừa ghi một khoản chi" và tìm xem nó ứng với dòng kế hoạch nào.
///
/// Chỉ ĐỀ NGHỊ chứ không tự quyết: dòng kế hoạch được đánh dấu đã khớp kèm lý
/// do, nhưng việc xác nhận vẫn thuộc về người dùng. Một thuật toán đối chiếu
/// chuỗi không bao giờ nên tự ý xoá một món khỏi danh sách phải mua.
/// </summary>
public sealed partial class ExpenseRecordedConsumer(
    PlanningDbContext db,
    ILogger<ExpenseRecordedConsumer> logger)
    : IConsumer<ExpenseRecorded>
{
    public async Task Consume(ConsumeContext<ExpenseRecorded> context)
    {
        ArgumentNullException.ThrowIfNull(context);
        var message = context.Message;

        // Khoản tạm tính chưa chắc là đã mua thật, nên không đụng vào kế hoạch.
        if (message.IsEstimate)
        {
            LogSkippedEstimate(logger, message.ExpenseId);
            return;
        }

        // Đã khớp rồi thì thôi — chặn thêm một lớp ngoài inbox của MassTransit.
        var already = await db.PlanLines
            .AnyAsync(x => x.MatchedExpenseId == message.ExpenseId, context.CancellationToken)
            .ConfigureAwait(false);
        if (already)
        {
            return;
        }

        var candidates = await db.PlanLines
            .Where(x => !x.IsPurchased && x.MatchedExpenseId == null)
            .ToListAsync(context.CancellationToken).ConfigureAwait(false);

        PlanLine? best = null;
        var bestScore = 0;
        var bestReason = string.Empty;

        foreach (var line in candidates)
        {
            var (matched, reason, score) =
                PlanMatcher.Match(message.Description, message.ItemCode, line);
            if (matched && score > bestScore)
            {
                best = line;
                bestScore = score;
                bestReason = reason;
            }
        }

        if (best is null)
        {
            LogNoMatch(logger, message.ExpenseId, message.Description);
            return;
        }

        best.MatchedExpenseId = message.ExpenseId;
        best.MatchedAt = DateTimeOffset.UtcNow;
        best.MatchReason = bestReason;

        await db.SaveChangesAsync(context.CancellationToken).ConfigureAwait(false);
        LogMatched(logger, message.ExpenseId, best.Id, bestScore);
    }

    [LoggerMessage(EventId = 6001, Level = LogLevel.Debug,
        Message = "Bo qua khoan tam tinh {ExpenseId}")]
    private static partial void LogSkippedEstimate(ILogger logger, Guid expenseId);

    [LoggerMessage(EventId = 6002, Level = LogLevel.Information,
        Message = "Khoan chi {ExpenseId} khong khop dong ke hoach nao: {Description}")]
    private static partial void LogNoMatch(ILogger logger, Guid expenseId, string description);

    [LoggerMessage(EventId = 6003, Level = LogLevel.Information,
        Message = "Khoan chi {ExpenseId} khop dong ke hoach {PlanLineId} (diem {Score})")]
    private static partial void LogMatched(
        ILogger logger, Guid expenseId, Guid planLineId, int score);
}

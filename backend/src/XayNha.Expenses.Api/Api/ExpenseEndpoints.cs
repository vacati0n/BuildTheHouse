using System.Security.Claims;
using FluentValidation;
using MassTransit;
using Microsoft.EntityFrameworkCore;
using XayNha.Contracts;
using XayNha.Expenses.Api.Data;
using XayNha.Expenses.Api.Domain;
using XayNha.Shared.Security;

namespace XayNha.Expenses.Api.Api;

public static class ExpenseEndpoints
{
    /// <summary>Tên header mang khoá chống ghi trùng.</summary>
    public const string IdempotencyHeader = "Idempotency-Key";

    public static void MapExpenseEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);

        var group = app.MapGroup("/expenses").WithTags("Khoản chi");

        group.MapGet("/", ListAsync).RequireAuthorization(Policies.Read);
        group.MapGet("/{id:guid}", GetAsync).RequireAuthorization(Policies.Read);
        group.MapGet("/summary", SummaryAsync).RequireAuthorization(Policies.Read);

        // Ghi tiền: CHỈ chủ nhà. Người xem qua link chia sẻ chạm vào là 403.
        group.MapPost("/", CreateAsync).RequireAuthorization(Policies.Write);
    }

    private static async Task<IResult> ListAsync(
        ExpensesDbContext db,
        CancellationToken ct,
        int page = 1,
        int pageSize = 50)
    {
        // Chặn trần trang: không có nó thì một request pageSize=1000000 đủ để
        // kéo sập service, mà người gọi vẫn đang đăng nhập hợp lệ.
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var rows = await db.Expenses
            .AsNoTracking()
            .Include(x => x.Item)
            .Include(x => x.Vendor)
            .OrderByDescending(x => x.Date).ThenByDescending(x => x.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(ct).ConfigureAwait(false);

        return Results.Ok(rows.Select(ToResponse));
    }

    private static async Task<IResult> GetAsync(
        Guid id, ExpensesDbContext db, CancellationToken ct)
    {
        var row = await db.Expenses.AsNoTracking()
            .Include(x => x.Item).Include(x => x.Vendor)
            .FirstOrDefaultAsync(x => x.Id == id, ct).ConfigureAwait(false);

        return row is null ? Results.NotFound() : Results.Ok(ToResponse(row));
    }

    private static async Task<IResult> SummaryAsync(ExpensesDbContext db, CancellationToken ct)
    {
        // Cộng ngay trong cơ sở dữ liệu. Kéo cả bảng về rồi cộng bằng C# là
        // cách chắc chắn để trang tổng quan chậm dần theo thời gian.
        var paid = await db.Expenses
            .Where(x => x.Amount != null && x.Kind != ExpenseKind.Loss)
            .SumAsync(x => (long?)x.Amount, ct).ConfigureAwait(false) ?? 0L;

        var unpaid = await db.Expenses
            .Where(x => x.Amount != null && x.Status == ExpenseStatus.Unpaid)
            .SumAsync(x => (long?)x.Amount, ct).ConfigureAwait(false) ?? 0L;

        var loss = await db.Expenses
            .Where(x => x.Amount != null && x.Kind == ExpenseKind.Loss)
            .SumAsync(x => (long?)x.Amount, ct).ConfigureAwait(false) ?? 0L;

        var count = await db.Expenses.CountAsync(ct).ConfigureAwait(false);
        var unknown = await db.Expenses.CountAsync(x => x.Amount == null, ct)
            .ConfigureAwait(false);

        return Results.Ok(new SummaryResponse(paid, unpaid, loss, count, unknown));
    }

    private static async Task<IResult> CreateAsync(
        CreateExpenseRequest request,
        HttpContext http,
        ExpensesDbContext db,
        IValidator<CreateExpenseRequest> validator,
        IPublishEndpoint publish,
        CancellationToken ct)
    {
        var result = await validator.ValidateAsync(request, ct).ConfigureAwait(false);
        if (!result.IsValid)
        {
            return Results.ValidationProblem(result.ToDictionary());
        }

        var idempotencyKey = http.Request.Headers[IdempotencyHeader].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(idempotencyKey))
        {
            if (idempotencyKey.Length > 100)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    [IdempotencyHeader] = ["Khoá chống ghi trùng dài quá 100 ký tự."],
                });
            }

            // Gửi lại y hệt thì trả về bản ghi cũ, không tạo thêm.
            var existing = await db.Expenses.AsNoTracking()
                .Include(x => x.Item).Include(x => x.Vendor)
                .FirstOrDefaultAsync(x => x.IdempotencyKey == idempotencyKey, ct)
                .ConfigureAwait(false);
            if (existing is not null)
            {
                return Results.Ok(ToResponse(existing));
            }
        }

        var item = await db.Items.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == request.ItemId, ct).ConfigureAwait(false);
        if (item is null)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(request.ItemId)] = ["Không có hạng mục này."],
            });
        }

        if (request.VendorId is { } vendorId
            && !await db.Vendors.AnyAsync(v => v.Id == vendorId, ct).ConfigureAwait(false))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(request.VendorId)] = ["Không có nhà cung cấp này."],
            });
        }

        var expense = new Expense
        {
            Id = Guid.CreateVersion7(),
            ItemId = request.ItemId,
            VendorId = request.VendorId,
            Description = request.Description.Trim(),
            Amount = request.Amount,
            Date = request.Date ?? DateOnly.FromDateTime(DateTime.UtcNow),
            // Chưa có giá thì luôn là chưa trả, bất kể người gọi gửi gì lên.
            Status = request.Amount is null ? ExpenseStatus.Unpaid : request.Status,
            IsDeposit = request.IsDeposit,
            IsEstimate = request.IsEstimate,
            Kind = request.Kind,
            Note = request.Note?.Trim(),
            CreatedAt = DateTimeOffset.UtcNow,
            // Người ghi lấy từ token đã kiểm chữ ký, KHÔNG lấy từ thân request.
            CreatedBy = CurrentUser(http.User),
            IdempotencyKey = string.IsNullOrWhiteSpace(idempotencyKey) ? null : idempotencyKey,
        };

        db.Expenses.Add(expense);

        // Publish đi qua outbox của MassTransit: tin nhắn nằm cùng giao dịch với
        // bản ghi. Hoặc cả hai cùng vào, hoặc không cái nào vào — không có cảnh
        // ghi được khoản chi mà Planning không bao giờ nghe thấy.
        await publish.Publish(new ExpenseRecorded
        {
            ExpenseId = expense.Id,
            ItemId = item.Id,
            ItemCode = item.Code,
            Description = expense.Description,
            Amount = expense.Amount,
            Date = expense.Date,
            IsEstimate = expense.IsEstimate,
            RecordedAt = expense.CreatedAt,
        }, ct).ConfigureAwait(false);

        await db.SaveChangesAsync(ct).ConfigureAwait(false);

        var saved = await db.Expenses.AsNoTracking()
            .Include(x => x.Item).Include(x => x.Vendor)
            .FirstAsync(x => x.Id == expense.Id, ct).ConfigureAwait(false);

        return Results.Created($"/expenses/{expense.Id}", ToResponse(saved));
    }

    private static string CurrentUser(ClaimsPrincipal user) =>
        user.FindFirstValue("preferred_username")
        ?? user.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? "khong-ro";

    private static ExpenseResponse ToResponse(Expense x) => new(
        x.Id, x.ItemId, x.Item?.Code ?? string.Empty, x.Item?.Name ?? string.Empty,
        x.VendorId, x.Vendor?.Name,
        x.Description, x.Amount, x.Date, x.Status.ToString(),
        x.IsDeposit, x.IsEstimate, x.Kind.ToString(), x.Note,
        x.CreatedAt, x.CreatedBy);
}

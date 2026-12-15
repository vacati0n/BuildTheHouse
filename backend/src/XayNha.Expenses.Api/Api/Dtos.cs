using FluentValidation;
using XayNha.Expenses.Api.Domain;
using XayNha.Shared.Domain;

namespace XayNha.Expenses.Api.Api;

/// <summary>
/// Dữ liệu người gọi gửi lên để ghi một khoản chi.
///
/// Đây là kiểu RIÊNG, không dùng lại entity. Nhận thẳng entity từ thân request
/// là mở đường cho gán tràn: người gọi chỉ cần thêm "createdBy" hay "id" vào
/// JSON là ghi đè được thứ họ không có quyền đụng tới.
/// </summary>
public sealed record CreateExpenseRequest
{
    public Guid ItemId { get; init; }
    public Guid? VendorId { get; init; }
    public string Description { get; init; } = string.Empty;

    /// <summary>Số tiền bằng ĐỒNG. null = chưa có giá.</summary>
    public long? Amount { get; init; }

    public DateOnly? Date { get; init; }
    public ExpenseStatus Status { get; init; } = ExpenseStatus.Paid;
    public bool IsDeposit { get; init; }
    public bool IsEstimate { get; init; }
    public ExpenseKind Kind { get; init; } = ExpenseKind.Normal;
    public string? Note { get; init; }
}

public sealed record ExpenseResponse(
    Guid Id,
    Guid ItemId,
    string ItemCode,
    string ItemName,
    Guid? VendorId,
    string? VendorName,
    string Description,
    long? Amount,
    DateOnly Date,
    string Status,
    bool IsDeposit,
    bool IsEstimate,
    string Kind,
    string? Note,
    DateTimeOffset CreatedAt,
    string CreatedBy);

public sealed record SummaryResponse(
    long TotalSpent,
    long TotalUnpaid,
    long TotalLoss,
    int ExpenseCount,
    int UnknownPriceCount);

public sealed class CreateExpenseRequestValidator : AbstractValidator<CreateExpenseRequest>
{
    public CreateExpenseRequestValidator()
    {
        RuleFor(x => x.ItemId)
            .NotEmpty().WithMessage("Phải chọn hạng mục.");

        RuleFor(x => x.Description)
            .NotEmpty().WithMessage("Phải có diễn giải.")
            .MaximumLength(500).WithMessage("Diễn giải dài quá 500 ký tự.");

        RuleFor(x => x.Note)
            .MaximumLength(2000).WithMessage("Ghi chú dài quá 2000 ký tự.");

        // Khoản thu hồi mang giá trị âm, nên luật số tiền tách theo loại.
        When(x => x.Kind == ExpenseKind.Recovery, () =>
        {
            RuleFor(x => x.Amount)
                .NotNull().WithMessage("Khoản thu hồi phải có số tiền.")
                .Must(a => a < 0 && a > -Money.Max)
                .WithMessage("Khoản thu hồi phải là số âm và trong khoảng cho phép.");
        }).Otherwise(() =>
        {
            RuleFor(x => x.Amount)
                .Must(Money.IsValidAmount)
                .WithMessage("Số tiền phải là số dương hợp lý, hoặc bỏ trống nếu chưa có giá.");
        });

        // Chưa biết giá thì không thể đã trả.
        RuleFor(x => x.Status)
            .Equal(ExpenseStatus.Unpaid)
            .When(x => x.Amount is null)
            .WithMessage("Khoản chưa có giá phải để ở trạng thái chưa trả.");

        RuleFor(x => x.Date)
            .Must(d => d is null || d.Value <= DateOnly.FromDateTime(DateTime.UtcNow.AddDays(1)))
            .WithMessage("Ngày chi không được ở tương lai.")
            .Must(d => d is null || d.Value >= new DateOnly(2000, 1, 1))
            .WithMessage("Ngày chi không hợp lệ.");
    }
}

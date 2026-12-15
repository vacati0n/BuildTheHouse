namespace XayNha.Contracts;

/// <summary>
/// Expenses service vừa ghi một khoản chi vào sổ.
///
/// Đây là hợp đồng giữa hai service, nên nó phải ổn định: thêm trường thì được,
/// đổi tên hay đổi kiểu trường cũ thì không — lúc nâng cấp sẽ có hai phiên bản
/// service chạy song song, và tin nhắn cũ còn nằm trong hàng đợi.
///
/// Số tiền là ĐỒNG, kiểu long. Null nghĩa là chưa có giá, không phải bằng 0.
/// </summary>
public sealed record ExpenseRecorded
{
    public required Guid ExpenseId { get; init; }
    public required Guid ItemId { get; init; }
    public required string ItemCode { get; init; }
    public required string Description { get; init; }
    public long? Amount { get; init; }
    public required DateOnly Date { get; init; }
    public required bool IsEstimate { get; init; }
    public required DateTimeOffset RecordedAt { get; init; }
}

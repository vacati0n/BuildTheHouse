namespace XayNha.Expenses.Api.Domain;

public enum ExpenseStatus
{
    /// <summary>Đã trả tiền.</summary>
    Paid = 0,

    /// <summary>Chưa trả — đây là công nợ.</summary>
    Unpaid = 1,
}

public enum ExpenseKind
{
    /// <summary>Khoản chi bình thường.</summary>
    Normal = 0,

    /// <summary>Thất thoát: tiền mất mà không ra hạng mục nào.</summary>
    Loss = 1,

    /// <summary>Thu hồi: tiền lấy lại được. Số tiền ghi ÂM.</summary>
    Recovery = 2,
}

public sealed class ItemGroup
{
    public Guid Id { get; set; }
    public required string Code { get; set; }
    public required string Name { get; set; }
    public int SortOrder { get; set; }
    public ICollection<Item> Items { get; } = [];
}

public sealed class Item
{
    public Guid Id { get; set; }
    public required string Code { get; set; }
    public required string Name { get; set; }
    public Guid GroupId { get; set; }
    public ItemGroup? Group { get; set; }
    public ICollection<Expense> Expenses { get; } = [];
}

public sealed class Vendor
{
    public Guid Id { get; set; }
    public required string Name { get; set; }
    public string? Phone { get; set; }
    public string? Note { get; set; }
}

public sealed class Expense
{
    public Guid Id { get; set; }

    public Guid ItemId { get; set; }
    public Item? Item { get; set; }

    public Guid? VendorId { get; set; }
    public Vendor? Vendor { get; set; }

    public required string Description { get; set; }

    /// <summary>
    /// Số tiền tính bằng ĐỒNG. null = chưa có giá; nó khác hẳn 0 và không được
    /// cộng vào bất kỳ tổng nào. Khoản Recovery mang giá trị âm.
    /// </summary>
    public long? Amount { get; set; }

    public DateOnly Date { get; set; }
    public ExpenseStatus Status { get; set; }
    public bool IsDeposit { get; set; }
    public bool IsEstimate { get; set; }
    public ExpenseKind Kind { get; set; }
    public string? Note { get; set; }

    // --- Dấu vết kiểm toán: tiền của người ta thì phải biết ai động vào ------
    public DateTimeOffset CreatedAt { get; set; }
    public required string CreatedBy { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public string? UpdatedBy { get; set; }

    /// <summary>
    /// Khoá chống ghi trùng. Người gọi gửi kèm một chuỗi duy nhất cho mỗi thao
    /// tác; gửi lại y hệt (mạng chập chờn, bấm hai lần) sẽ KHÔNG tạo thêm bản
    /// ghi. Thiếu cái này thì một lần thử lại là một lần tiền bị đếm hai lượt.
    /// </summary>
    public string? IdempotencyKey { get; set; }

    /// <summary>
    /// Cột hệ thống xmin của Postgres, dùng làm thẻ chống ghi đè. Hai người
    /// cùng sửa một khoản chi thì người sau nhận lỗi xung đột thay vì lặng lẽ
    /// xoá mất thay đổi của người trước.
    /// </summary>
    public uint Version { get; set; }
}

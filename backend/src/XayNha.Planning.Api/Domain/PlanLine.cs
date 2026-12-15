namespace XayNha.Planning.Api.Domain;

/// <summary>Đợt mua: chia kế hoạch theo tiến độ xây.</summary>
public enum Phase
{
    /// <summary>Đợt 1 — phần thô.</summary>
    Structure = 1,

    /// <summary>Đợt 2 — hoàn thiện.</summary>
    Finishing = 2,

    /// <summary>Đợt 3 — nội thất, thiết bị.</summary>
    Furnishing = 3,
}

public sealed class PlanLine
{
    public Guid Id { get; set; }
    public required string Name { get; set; }

    /// <summary>Mã hạng mục bên Expenses, ví dụ "3.3". Dùng để đối chiếu.</summary>
    public string? ItemCode { get; set; }

    /// <summary>Giá dự kiến, tính bằng ĐỒNG.</summary>
    public long EstimatedAmount { get; set; }

    public Phase Phase { get; set; }

    /// <summary>Đã mua rồi: không còn cộng vào phần "còn phải chi" của dự báo.</summary>
    public bool IsPurchased { get; set; }

    /// <summary>Khoản chi bên Expenses đã khớp với dòng này.</summary>
    public Guid? MatchedExpenseId { get; set; }

    public DateTimeOffset? MatchedAt { get; set; }

    /// <summary>Ghi lại vì sao hệ thống cho là khớp, để người dùng kiểm lại được.</summary>
    public string? MatchReason { get; set; }

    public uint Version { get; set; }
}

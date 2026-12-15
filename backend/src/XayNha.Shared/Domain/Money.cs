namespace XayNha.Shared.Domain;

/// <summary>
/// Tiền trong hệ thống này luôn là số nguyên ĐỒNG, kiểu <see cref="long"/>.
///
/// Không dùng double/float: 0.1 + 0.2 không bằng 0.3 trong dấu phẩy động, và
/// một ngân sách 2,5 tỷ cộng dồn qua vài nghìn khoản chi sẽ lệch dần. Không
/// dùng decimal vì đồng Việt Nam không có đơn vị nhỏ hơn 1 đồng — số nguyên
/// vừa đúng vừa nhanh, và long chứa được tới hơn 9 tỷ tỷ đồng.
/// </summary>
public static class Money
{
    /// <summary>Trần phòng hờ: 1000 tỷ. Số lớn hơn gần như chắc chắn là gõ nhầm.</summary>
    public const long Max = 1_000_000_000_000L;

    public static bool IsValidAmount(long? amount) =>
        amount is null || (amount.Value > 0 && amount.Value < Max);

    /// <summary>
    /// Cộng an toàn. Tổng của nhiều khoản vẫn phải nằm trong kiểu long; tràn số
    /// ở phép cộng tiền là loại lỗi âm thầm đổi dấu cả bản báo cáo.
    /// </summary>
    public static long SumChecked(IEnumerable<long> amounts)
    {
        ArgumentNullException.ThrowIfNull(amounts);
        checked
        {
            long total = 0;
            foreach (var a in amounts) total += a;
            return total;
        }
    }
}

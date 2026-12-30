namespace XayNha.Identity.Tests;

/// <summary>
/// Đồng hồ giả, chỉnh tay được.
///
/// Không có nó thì bài kiểm thử "token hết hạn bị từ chối" phải chờ thật —
/// mà access token sống 15 phút. Bài kiểm thử nào cần chờ thì sẽ bị ai đó
/// đánh dấu Skip vào một ngày vội vàng.
/// </summary>
public sealed class DongHoGia(DateTimeOffset batDau) : TimeProvider
{
    private DateTimeOffset _bayGio = batDau;

    public override DateTimeOffset GetUtcNow() => _bayGio;

    public void TuaToi(TimeSpan khoang) => _bayGio = _bayGio.Add(khoang);
}

using FluentAssertions;
using XayNha.Planning.Api.Domain;

namespace XayNha.Planning.Tests;

/// <summary>
/// Phần lớn test ở đây kiểm thứ KHÔNG được xảy ra.
///
/// Bản đối chiếu dễ dãi trước đây khớp sai 6 trên 9 dòng thử, và cái giá của
/// một lần khớp sai là một món vẫn phải mua biến mất khỏi dự báo — người ta
/// tưởng còn tiền trong khi thật ra là không.
/// </summary>
public sealed class PlanMatcherTests
{
    private static PlanLine Line(string name, string? itemCode = null) => new()
    {
        Id = Guid.NewGuid(), Name = name, ItemCode = itemCode,
        EstimatedAmount = 1_000_000, Phase = Phase.Finishing,
    };

    [Theory]
    [InlineData("sơn chống thấm", "Máy nước nóng NLMT 180L (Sơn Hà / Đại Thành)")]
    [InlineData("đèn ốp trần phòng khách", "Rèm cửa 2 lớp (4 PN + phòng khách)")]
    [InlineData("foam chèn khe", "Bếp từ đôi (Bosch serie 4 / Hafele)")]
    [InlineData("mua ống nước", "Sofa + bàn trà")]
    [InlineData("thi công sơn nhà", "Sofa + bàn trà")]
    public void Khong_khop_khi_chi_trung_tu_chung_chung(string chi, string dongKeHoach)
    {
        var (matched, _, _) = PlanMatcher.Match(chi, null, Line(dongKeHoach));
        matched.Should().BeFalse(
            "khớp nhầm làm một món vẫn phải mua biến mất khỏi dự báo");
    }

    [Theory]
    [InlineData("Vật tư điện nước Thiên Phát đợt 8–10", "Vật tư điện nước Thiên Phát đợt 8–10")]
    [InlineData("rèm cửa 2 lớp cho 4 phòng ngủ", "Rèm cửa 2 lớp (4 PN + phòng khách)")]
    [InlineData("mua sofa và bàn trà phòng khách", "Sofa + bàn trà")]
    public void Van_khop_khi_that_su_cung_mot_mon(string chi, string dongKeHoach)
    {
        var (matched, reason, score) = PlanMatcher.Match(chi, null, Line(dongKeHoach));
        matched.Should().BeTrue();
        score.Should().BeGreaterThan(0);
        reason.Should().NotBeEmpty("người dùng phải kiểm lại được vì sao hệ thống cho là khớp");
    }

    [Fact]
    public void Cung_ma_hang_muc_thi_mot_tu_trung_la_du()
    {
        // Mã hạng mục là bằng chứng mạnh hơn nhiều so với trùng chữ, nên luật
        // "phải trùng 2 từ" được nới ở trường hợp này.
        var (matched, reason, _) = PlanMatcher.Match("đèn ốp trần", "3.3", Line("Đèn trang trí", "3.3"));
        matched.Should().BeTrue();
        reason.Should().Contain("3.3");
    }

    [Fact]
    public void Khac_ma_hang_muc_thi_khong_duoc_noi_long()
    {
        var (matched, _, _) = PlanMatcher.Match("đèn ốp trần", "3.3", Line("Đèn trang trí", "7.1"));
        matched.Should().BeFalse();
    }

    [Theory]
    [InlineData("", "Sofa + bàn trà")]
    [InlineData("mua sofa", "")]
    [InlineData("   ", "Sofa")]
    public void Chuoi_rong_khong_bao_gio_khop(string chi, string dongKeHoach)
    {
        PlanMatcher.Match(chi, null, Line(dongKeHoach)).Matched.Should().BeFalse();
    }

    [Theory]
    [InlineData("Đèn", "den")]
    [InlineData("ĐIỆN NƯỚC", "dien nuoc")]
    [InlineData("Rèm cửa", "rem cua")]
    [InlineData("Bếp từ đôi", "bep tu doi")]
    public void Bo_dau_tieng_Viet_dung(string vao, string mongDoi)
    {
        PlanMatcher.Fold(vao).Should().Be(mongDoi);
    }

    [Fact]
    public void Tu_qua_ngan_va_tu_qua_chung_bi_loai()
    {
        var words = PlanMatcher.Tokenize("mua 2 cái đèn cho phòng khách");
        words.Should().NotContain("mua", "'mua' có mặt ở gần như mọi dòng");
        words.Should().NotContain("cho");
        words.Should().NotContain("cai");
        words.Should().NotContain("phong");
        words.Should().Contain("den");
        words.Should().Contain("khach");
    }

    [Fact]
    public void Diem_cao_hon_khi_trung_nhieu_tu_hon()
    {
        var itTrung = PlanMatcher.Match("rèm cửa 2 lớp", null, Line("Rèm cửa 2 lớp (4 PN + phòng khách)"));
        var nhieuTrung = PlanMatcher.Match(
            "rèm cửa 2 lớp 4 phòng ngủ phòng khách", null,
            Line("Rèm cửa 2 lớp (4 PN + phòng khách)"));

        nhieuTrung.Score.Should().BeGreaterThan(itTrung.Score,
            "consumer chọn dòng điểm cao nhất, nên thang điểm phải phản ánh độ chắc chắn");
    }
}

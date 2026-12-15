using FluentAssertions;
using XayNha.Expenses.Api.Api;
using XayNha.Expenses.Api.Domain;
using XayNha.Shared.Domain;

namespace XayNha.Expenses.Tests;

public sealed class MoneyTests
{
    [Theory]
    [InlineData(null, true)]        // chưa có giá — hợp lệ
    [InlineData(1L, true)]
    [InlineData(2_500_000L, true)]
    [InlineData(999_999_999_999L, true)]
    [InlineData(0L, false)]         // 0 đồng không phải một khoản chi
    [InlineData(-1L, false)]
    [InlineData(1_000_000_000_000L, false)]
    public void Chan_so_tien_vo_ly(long? amount, bool hopLe)
    {
        Money.IsValidAmount(amount).Should().Be(hopLe);
    }

    [Fact]
    public void Cong_tien_tran_so_thi_nem_loi_chu_khong_doi_dau()
    {
        // Tràn số im lặng ở phép cộng tiền sẽ đổi một tổng khổng lồ thành số âm,
        // và bản báo cáo trông vẫn "bình thường".
        var act = () => Money.SumChecked([long.MaxValue, 1L]);
        act.Should().Throw<OverflowException>();
    }

    [Fact]
    public void Cong_nhieu_khoan_cho_dung_tong()
    {
        Money.SumChecked([2_500_000L, 65_000_000L, 10_342_762L])
            .Should().Be(77_842_762L);
    }
}

public sealed class CreateExpenseValidatorTests
{
    private static readonly CreateExpenseRequestValidator Validator = new();

    private static CreateExpenseRequest Req(
        long? amount = 1000, ExpenseStatus status = ExpenseStatus.Paid,
        ExpenseKind kind = ExpenseKind.Normal, string description = "Thử",
        DateOnly? date = null) => new()
    {
        ItemId = Guid.NewGuid(), Description = description, Amount = amount,
        Status = status, Kind = kind, Date = date,
    };

    [Fact]
    public void Chua_co_gia_thi_bat_buoc_chua_tra()
    {
        Validator.Validate(Req(amount: null, status: ExpenseStatus.Paid))
            .IsValid.Should().BeFalse("không thể đã trả một số tiền còn chưa biết là bao nhiêu");

        Validator.Validate(Req(amount: null, status: ExpenseStatus.Unpaid))
            .IsValid.Should().BeTrue();
    }

    [Fact]
    public void Khoan_thu_hoi_phai_la_so_am()
    {
        Validator.Validate(Req(amount: 5000, kind: ExpenseKind.Recovery))
            .IsValid.Should().BeFalse();

        Validator.Validate(Req(amount: -5000, kind: ExpenseKind.Recovery))
            .IsValid.Should().BeTrue();

        Validator.Validate(Req(amount: null, kind: ExpenseKind.Recovery))
            .IsValid.Should().BeFalse("thu hồi mà không biết thu bao nhiêu thì vô nghĩa");
    }

    [Fact]
    public void Khong_cho_ghi_ngay_o_tuong_lai()
    {
        var mai_kia = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30));
        Validator.Validate(Req(date: mai_kia)).IsValid.Should().BeFalse();
    }

    [Fact]
    public void Dien_giai_rong_bi_tu_choi()
    {
        Validator.Validate(Req(description: "   ")).IsValid.Should().BeFalse();
    }

    [Fact]
    public void Dien_giai_qua_dai_bi_tu_choi()
    {
        Validator.Validate(Req(description: new string('a', 501))).IsValid.Should().BeFalse();
    }
}

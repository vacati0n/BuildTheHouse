using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using XayNha.Identity.Api.Data;
using XayNha.Identity.Api.Domain;
using XayNha.Identity.Api.Tokens;

namespace XayNha.Identity.Tests;

/// <summary>
/// Refresh token xoay vòng và phát hiện tái dụng.
///
/// Chạy trên SQLite trong bộ nhớ chứ không phải provider InMemory của EF Core:
/// InMemory không ép chỉ mục duy nhất, mà chỉ mục duy nhất trên cột băm chính
/// là một trong những thứ đang được kiểm ở đây.
/// </summary>
public sealed class RefreshTokenTests : IDisposable
{
    private readonly SqliteConnection _ketNoi;
    private readonly XayNhaIdentityDbContext _db;
    private readonly DongHoGia _dongHo = new(new DateTimeOffset(2026, 12, 30, 10, 0, 0, TimeSpan.Zero));
    private readonly BoRefreshToken _bo;
    private readonly Guid _nguoiDungId = Guid.NewGuid();

    public RefreshTokenTests()
    {
        // ":memory:" sống đúng bằng đời kết nối, nên phải giữ kết nối mở.
        _ketNoi = new SqliteConnection("DataSource=:memory:");
        _ketNoi.Open();

        _db = new XayNhaIdentityDbContext(
            new DbContextOptionsBuilder<XayNhaIdentityDbContext>()
                .UseSqlite(_ketNoi).Options);
        _db.Database.EnsureCreated();

        _db.Users.Add(new AppUser
        {
            Id = _nguoiDungId,
            UserName = "chu-nha@xaynha.local",
            Email = "chu-nha@xaynha.local",
            CreatedAt = _dongHo.GetUtcNow(),
        });
        _db.SaveChanges();

        _bo = new BoRefreshToken(
            _db,
            Options.Create(XuongDungThu.CauHinh()),
            _dongHo,
            NullLogger<BoRefreshToken>.Instance);
    }

    [Fact]
    public async Task Doi_token_thi_ra_token_moi_va_token_cu_chet()
    {
        var (token1, chuoiId, _) = await _bo.MoChuoiAsync(_nguoiDungId);

        var lan1 = await _bo.DoiAsync(token1);
        lan1.ThanhCong.Should().BeTrue();
        lan1.TokenMoi.Should().NotBe(token1, "xoay vòng nghĩa là mỗi lần ra một giá trị khác");
        lan1.ChuoiId.Should().Be(chuoiId, "token mới vẫn thuộc cùng một lần đăng nhập");

        // Token mới dùng được.
        var lan2 = await _bo.DoiAsync(lan1.TokenMoi!);
        lan2.ThanhCong.Should().BeTrue();

        // Và token ĐẦU TIÊN phải chết hẳn. Không có dòng này thì "xoay vòng"
        // chỉ là phát thêm token: token cũ vẫn sống song song, và một bản sao
        // bị đánh cắp dùng được tới tận ngày hết hạn.
        var dungLaiCaiCu = await _bo.DoiAsync(token1);
        dungLaiCaiCu.ThanhCong.Should().BeFalse();
    }

    [Fact]
    public async Task Tai_dung_refresh_token_thi_ca_chuoi_bi_huy()
    {
        // Kịch bản thật: kẻ trộm chép được token1. Người dùng thật đổi trước,
        // nên token1 chết và token2 ra đời. Rồi kẻ trộm mang token1 tới.
        var (token1, chuoiId, _) = await _bo.MoChuoiAsync(_nguoiDungId);

        var cuaNguoiThat = await _bo.DoiAsync(token1);
        cuaNguoiThat.ThanhCong.Should().BeTrue();
        var token2 = cuaNguoiThat.TokenMoi!;

        // Kẻ trộm trình token1 — token đã chết.
        var cuaKeTrom = await _bo.DoiAsync(token1);
        cuaKeTrom.ThanhCong.Should().BeFalse();
        cuaKeTrom.LyDo.Should().Be(LyDoTuChoi.TaiDung);

        // VÀ ĐÂY LÀ PHẦN QUAN TRỌNG: token2 — thứ người dùng thật đang cầm và
        // chưa hề dùng — cũng phải chết theo. Không huỷ cả chuỗi thì không ai
        // biết trong hai bên ai là kẻ trộm, và bên kia vẫn vào được.
        var sauDo = await _bo.DoiAsync(token2);
        sauDo.ThanhCong.Should().BeFalse();
        sauDo.LyDo.Should().Be(LyDoTuChoi.DaHuy);

        _db.ChangeTracker.Clear();
        var caChuoi = await _db.RefreshTokens.AsNoTracking()
            .Where(x => x.ChainId == chuoiId).ToListAsync();

        caChuoi.Should().HaveCount(2);
        caChuoi.Should().OnlyContain(x => x.RevokedAt != null);
        caChuoi.Should().OnlyContain(x => x.RevokedReason != null);
    }

    [Fact]
    public async Task Tai_dung_khong_lam_chet_chuoi_cua_nguoi_khac()
    {
        // Huỷ quá tay cũng là một lỗi: đăng nhập trên điện thoại bị lộ thì
        // không có lý do gì để đá người ta ra khỏi máy tính ở nhà.
        var (tokenDienThoai, _, _) = await _bo.MoChuoiAsync(_nguoiDungId);
        var (tokenMayTinh, _, _) = await _bo.MoChuoiAsync(_nguoiDungId);

        await _bo.DoiAsync(tokenDienThoai);
        var taiDung = await _bo.DoiAsync(tokenDienThoai);
        taiDung.LyDo.Should().Be(LyDoTuChoi.TaiDung);

        var mayTinh = await _bo.DoiAsync(tokenMayTinh);
        mayTinh.ThanhCong.Should().BeTrue("chuỗi của thiết bị khác không liên quan");
    }

    [Fact]
    public async Task Refresh_token_het_han_bi_tu_choi()
    {
        var (token, _, _) = await _bo.MoChuoiAsync(_nguoiDungId);

        // Cấu hình cho 14 ngày; nhảy qua 15.
        _dongHo.TuaToi(TimeSpan.FromDays(15));

        var ketQua = await _bo.DoiAsync(token);
        ketQua.ThanhCong.Should().BeFalse();
        ketQua.LyDo.Should().Be(LyDoTuChoi.HetHan);
    }

    [Fact]
    public async Task Token_bia_ra_thi_bi_tu_choi_ma_khong_sap()
    {
        var ketQua = await _bo.DoiAsync("day-la-mot-chuoi-bia-ra");
        ketQua.ThanhCong.Should().BeFalse();
        ketQua.LyDo.Should().Be(LyDoTuChoi.KhongTonTai);
    }

    [Fact]
    public async Task Bang_chi_luu_bam_chu_khong_luu_token()
    {
        // Bản sao lưu bị bỏ quên là chuyện xảy ra thật. Lúc đó cái bảng này
        // không được là một xâu chìa khoá dùng ngay được.
        var (token, _, _) = await _bo.MoChuoiAsync(_nguoiDungId);

        _db.ChangeTracker.Clear();
        var banGhi = await _db.RefreshTokens.AsNoTracking().SingleAsync();

        banGhi.TokenHash.Should().NotBe(token);
        banGhi.TokenHash.Should().NotContain(token);
        banGhi.TokenHash.Should().Be(BoRefreshToken.Bam(token));
    }

    [Fact]
    public async Task Dang_xuat_huy_ca_chuoi()
    {
        var (token, _, _) = await _bo.MoChuoiAsync(_nguoiDungId);

        (await _bo.DongChuoiAsync(token)).Should().BeTrue();

        var ketQua = await _bo.DoiAsync(token);
        ketQua.ThanhCong.Should().BeFalse();
        ketQua.LyDo.Should().Be(LyDoTuChoi.DaHuy);
    }

    [Fact]
    public async Task Huy_moi_chuoi_cua_mot_nguoi_thi_moi_thiet_bi_deu_mat_quyen()
    {
        var (t1, _, _) = await _bo.MoChuoiAsync(_nguoiDungId);
        var (t2, _, _) = await _bo.MoChuoiAsync(_nguoiDungId);

        await _bo.HuyMoiChuoiCuaNguoiAsync(_nguoiDungId, "vai tro thay doi");

        (await _bo.DoiAsync(t1)).LyDo.Should().Be(LyDoTuChoi.DaHuy);
        (await _bo.DoiAsync(t2)).LyDo.Should().Be(LyDoTuChoi.DaHuy);
    }

    public void Dispose()
    {
        _db.Dispose();
        _ketNoi.Dispose();
    }
}

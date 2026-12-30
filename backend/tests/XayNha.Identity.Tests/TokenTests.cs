using System.Text.Json;
using FluentAssertions;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using XayNha.Identity.Api.Domain;
using XayNha.Identity.Api.Tokens;
using XayNha.Shared.Security;

namespace XayNha.Identity.Tests;

/// <summary>
/// Phần lớn bài ở đây kiểm thứ KHÔNG được xảy ra.
///
/// Một token hỏng và một token tốt trông giống hệt nhau: cùng ba đoạn
/// base64url, cùng dấu chấm. Khác biệt duy nhất nằm ở chỗ bên kiểm có thật sự
/// kiểm hay không — và một bên kiểm hỏng thì im lặng nhận hết.
///
/// Đồng hồ giả ở đây luôn đặt LÙI so với giờ thật, chứ không tua tới. Bộ kiểm
/// chữ ký dùng đồng hồ thật của máy, nên muốn thử một token hết hạn thì phải
/// phát nó ra từ quá khứ — tua đồng hồ giả tới tương lai chỉ làm token sống
/// lâu hơn.
/// </summary>
public sealed class TokenTests
{
    /// <summary>Một mốc trong quá khứ, cách giờ thật đúng <paramref name="truocDay"/>.</summary>
    private static DongHoGia DongHoLui(TimeSpan truocDay) =>
        new(DateTimeOffset.UtcNow - truocDay);

    private static AppUser NguoiDung() => new()
    {
        Id = Guid.Parse("11111111-2222-3333-4444-555555555555"),
        UserName = "chu-nha@xaynha.local",
        Email = "chu-nha@xaynha.local",
        EmailConfirmed = true,
    };

    [Fact]
    public async Task Phat_token_roi_kiem_lai_thi_qua()
    {
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        var token = XuongDungThu.BoPhat(khoaKy, DongHoLui(TimeSpan.Zero))
            .Phat(NguoiDung(), [Roles.Owner]);

        var ketQua = await new JsonWebTokenHandler()
            .ValidateTokenAsync(token.GiaTri, XuongDungThu.ThamSoKiem(khoaKy));

        ketQua.IsValid.Should().BeTrue();
        ketQua.ClaimsIdentity.Name.Should().Be("chu-nha@xaynha.local");
        new System.Security.Claims.ClaimsPrincipal(ketQua.ClaimsIdentity)
            .IsInRole(Roles.Owner).Should().BeTrue(
                "vai trò phải tới được tầng phân quyền, không chỉ nằm trong token");
    }

    [Fact]
    public void Vai_tro_ra_claim_roles_dang_mang_phang()
    {
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        var token = XuongDungThu.BoPhat(khoaKy, DongHoLui(TimeSpan.Zero))
            .Phat(NguoiDung(), [Roles.Owner, Roles.Viewer]);

        var payload = DocPayload(token.GiaTri);

        payload.TryGetProperty(TokenValidation.ClaimVaiTro, out var vaiTro).Should().BeTrue();
        vaiTro.ValueKind.Should().Be(JsonValueKind.Array,
            "phẳng là điều kiện để bỏ được lớp dịch claim kiểu Keycloak");
        vaiTro.EnumerateArray().Select(x => x.GetString())
            .Should().BeEquivalentTo([Roles.Owner, Roles.Viewer]);

        payload.TryGetProperty("realm_access", out _).Should().BeFalse(
            "token của app không được mang hình dạng của Keycloak nữa");
    }

    [Fact]
    public void Mot_vai_tro_van_ra_mang_chu_khong_ra_chuoi()
    {
        // Đây là cái bẫy thật: nhiều thư viện tự "gọn hoá" mảng một phần tử
        // thành chuỗi. Lúc đó bên kiểm đọc được một vai trò tên là ["owner"],
        // và chủ nhà bị 403 trên chính sổ chi của mình.
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        var token = XuongDungThu.BoPhat(khoaKy, DongHoLui(TimeSpan.Zero))
            .Phat(NguoiDung(), [Roles.Owner]);

        DocPayload(token.GiaTri)
            .GetProperty(TokenValidation.ClaimVaiTro).ValueKind
            .Should().Be(JsonValueKind.Array);
    }

    [Fact]
    public async Task Token_het_han_thi_bi_tu_choi()
    {
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());

        // Phát ra từ một tiếng trước; access token chỉ sống 15 phút.
        var token = XuongDungThu.BoPhat(khoaKy, DongHoLui(TimeSpan.FromHours(1)))
            .Phat(NguoiDung(), [Roles.Owner]);

        var ketQua = await new JsonWebTokenHandler()
            .ValidateTokenAsync(token.GiaTri, XuongDungThu.ThamSoKiem(khoaKy));

        ketQua.IsValid.Should().BeFalse();
        ketQua.Exception.Should().BeOfType<SecurityTokenExpiredException>();
    }

    [Theory]
    [InlineData(20, true)]    // trong khoảng lệch đồng hồ cho phép
    [InlineData(90, false)]   // quá 30 giây thì hết cửa
    public async Task Do_lech_dong_ho_dung_30_giay(int giaySauKhiHetHan, bool conQua)
    {
        // Mặc định của .NET là 5 PHÚT — dài hơn cả đời access token ở đây, tức
        // là token hết hạn vẫn mở được API thêm 5 phút nữa. Bài này ghim con
        // số 30 giây lại để không ai lỡ tay trả nó về mặc định.
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());

        var dongHo = DongHoLui(TimeSpan.FromMinutes(15) + TimeSpan.FromSeconds(giaySauKhiHetHan));
        var token = XuongDungThu.BoPhat(khoaKy, dongHo).Phat(NguoiDung(), [Roles.Owner]);

        var ketQua = await new JsonWebTokenHandler()
            .ValidateTokenAsync(token.GiaTri, XuongDungThu.ThamSoKiem(khoaKy));

        ketQua.IsValid.Should().Be(conQua);
    }

    [Fact]
    public async Task Token_ky_bang_khoa_khac_thi_bi_tu_choi()
    {
        using var khoaThat = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        using var khoaGia = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());

        // Token hoàn toàn đúng hình dạng — đúng issuer, đúng audience, còn
        // hạn. Chỉ sai mỗi chữ ký. Đây là thứ một kẻ tự dựng Identity.Api của
        // riêng mình sẽ gửi tới.
        var token = XuongDungThu.BoPhat(khoaGia, DongHoLui(TimeSpan.Zero))
            .Phat(NguoiDung(), [Roles.Owner]);

        var ketQua = await new JsonWebTokenHandler()
            .ValidateTokenAsync(token.GiaTri, XuongDungThu.ThamSoKiem(khoaThat));

        ketQua.IsValid.Should().BeFalse();
        ketQua.Exception.Should().BeAssignableTo<SecurityTokenException>();
    }

    [Fact]
    public async Task Token_cua_audience_khac_thi_bi_tu_choi()
    {
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        var token = XuongDungThu.BoPhat(
                khoaKy, DongHoLui(TimeSpan.Zero), XuongDungThu.CauHinh(null, "mot-app-khac"))
            .Phat(NguoiDung(), [Roles.Owner]);

        var ketQua = await new JsonWebTokenHandler()
            .ValidateTokenAsync(token.GiaTri, XuongDungThu.ThamSoKiem(khoaKy));

        ketQua.IsValid.Should().BeFalse();
        ketQua.Exception.Should().BeOfType<SecurityTokenInvalidAudienceException>();
    }

    [Fact]
    public async Task Token_cua_issuer_khac_thi_bi_tu_choi()
    {
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        var cauHinhLa = XuongDungThu.CauHinh("https://ke-xau.example");

        var token = XuongDungThu.BoPhat(khoaKy, DongHoLui(TimeSpan.Zero), cauHinhLa)
            .Phat(NguoiDung(), [Roles.Owner]);

        var ketQua = await new JsonWebTokenHandler()
            .ValidateTokenAsync(token.GiaTri, XuongDungThu.ThamSoKiem(khoaKy));

        ketQua.IsValid.Should().BeFalse();
        ketQua.Exception.Should().BeOfType<SecurityTokenInvalidIssuerException>();
    }

    [Fact]
    public async Task Chi_nhan_RS256_chu_khong_nhan_thuat_toan_khac()
    {
        // Một token ký bằng HMAC với khoá đoán được là token ai cũng đúc được.
        // Nếu bên kiểm không khoá danh sách thuật toán, nó sẽ ngoan ngoãn thử
        // đúng thuật toán mà kẻ gửi khai trong header.
        var khoaHmac = new SymmetricSecurityKey(new byte[32]);
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = XuongDungThu.Issuer,
            Audience = XuongDungThu.AudienceChinh,
            Expires = DateTime.UtcNow.AddHours(1),
            SigningCredentials = new SigningCredentials(khoaHmac, SecurityAlgorithms.HmacSha256),
        });

        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        var thamSo = XuongDungThu.ThamSoKiem(khoaKy);

        // Đưa luôn khoá HMAC vào danh sách khoá tin cậy. Chữ ký khớp hoàn
        // toàn; thứ duy nhất chặn nó lại là ValidAlgorithms.
        thamSo.IssuerSigningKeys = [khoaKy.LayKhoaCongKhai(), khoaHmac];

        var ketQua = await new JsonWebTokenHandler().ValidateTokenAsync(token, thamSo);

        ketQua.IsValid.Should().BeFalse("chỉ RS256 mới được nhận");
    }

    [Fact]
    public void Thieu_khoa_ky_thi_nem_loi_chu_khong_tu_sinh_khoa()
    {
        // Tự sinh khoá khi thiếu cấu hình là cái bẫy dễ chịu nhất và tệ nhất:
        // service chạy lên, mọi thứ xanh, và mỗi lần khởi động lại là toàn bộ
        // token đang sống chết sạch — mà không ai hiểu vì sao.
        var act = () => KhoaKyJwt.DocTuPem("   ");
        act.Should().Throw<InvalidOperationException>()
            .WithMessage("*Thieu khoa ky JWT*");
    }

    [Fact]
    public void Pem_meo_thi_nem_loi_doc_duoc()
    {
        var act = () => KhoaKyJwt.DocTuPem(
            "-----BEGIN PRIVATE KEY-----\nkhong-phai-khoa\n-----END PRIVATE KEY-----");
        act.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void Khoa_ngan_hon_2048_bit_bi_tu_choi()
    {
        var act = () => KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem(1024));
        act.Should().Throw<InvalidOperationException>()
            .WithMessage("*2048*");
    }

    [Fact]
    public void Kid_trong_token_khop_voi_kid_trong_jwks()
    {
        // Lệch kid thì các service lấy nhầm khoá và từ chối mọi token mới.
        // Triệu chứng là "tự nhiên cả nhà không ai đăng nhập được", mà nhật ký
        // chỉ nói "signature validation failed".
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        var token = XuongDungThu.BoPhat(khoaKy, DongHoLui(TimeSpan.Zero))
            .Phat(NguoiDung(), [Roles.Owner]);

        var kidTrongToken = new JsonWebToken(token.GiaTri).Kid;
        var kidTrongJwks = khoaKy.TaoJwks().Keys.Single().Kid;

        kidTrongToken.Should().Be(kidTrongJwks).And.NotBeNullOrWhiteSpace();
    }

    [Fact]
    public void Jwks_khong_chua_phan_rieng_cua_khoa()
    {
        // Rò một trường "d" ra endpoint công khai là giao quyền phát token cho
        // bất kỳ ai tải được trang đó.
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());

        using var tep = JsonDocument.Parse(khoaKy.TaoJwksJson());
        var khoa = tep.RootElement.GetProperty("keys")[0];

        khoa.TryGetProperty("d", out _).Should().BeFalse();
        khoa.TryGetProperty("p", out _).Should().BeFalse();
        khoa.TryGetProperty("q", out _).Should().BeFalse();
        khoa.GetProperty("n").GetString().Should().NotBeNullOrWhiteSpace();
    }

    [Fact]
    public void Mot_token_mo_duoc_ca_ba_service()
    {
        // Người vào bằng mật khẩu và người vào bằng Microsoft phải nhận token
        // GIỐNG HỆT nhau — và token đó phải mở được mọi service, nếu không thì
        // phía sau lại phải biết người dùng vào bằng đường nào.
        using var khoaKy = KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        var cauHinh = XuongDungThu.CauHinh(null, "identity-api", "expenses-api", "planning-api");

        var token = XuongDungThu.BoPhat(khoaKy, DongHoLui(TimeSpan.Zero), cauHinh)
            .Phat(NguoiDung(), [Roles.Owner]);

        var aud = DocPayload(token.GiaTri).GetProperty("aud");
        aud.ValueKind.Should().Be(JsonValueKind.Array);
        aud.EnumerateArray().Select(x => x.GetString())
            .Should().BeEquivalentTo(["identity-api", "expenses-api", "planning-api"]);
    }

    private static JsonElement DocPayload(string token)
    {
        var json = Base64UrlEncoder.Decode(token.Split('.')[1]);
        return JsonDocument.Parse(json).RootElement.Clone();
    }
}

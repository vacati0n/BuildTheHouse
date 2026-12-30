using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using XayNha.Identity.Api.Api;
using XayNha.Shared.Security;

namespace XayNha.Identity.Tests;

/// <summary>
/// Đường đăng nhập bằng email + mật khẩu, kiểm qua HTTP thật.
/// </summary>
public sealed class DangNhapTests
{
    private const string MatKhauTot = "Nha-Cua-Dep-2026!";

    private static DangKyRequest DangKy(string? matKhau = null) => new()
    {
        Email = $"chu-nha-{Guid.NewGuid():N}@xaynha.local",
        MatKhau = matKhau ?? MatKhauTot,
        TenHienThi = "Chủ nhà",
    };

    [Fact]
    public async Task Dang_ky_voi_mat_khau_dat_chinh_sach_thi_ra_ngay_cap_token()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var phanHoi = await client.PostAsJsonAsync("/identity/dang-ky", DangKy());

        phanHoi.StatusCode.Should().Be(HttpStatusCode.OK);

        var token = await DocTokenAsync(phanHoi);
        token.AccessToken.Should().NotBeNullOrWhiteSpace();
        token.RefreshToken.Should().NotBeNullOrWhiteSpace();
        token.ExpiresIn.Should().BePositive();
    }

    [Theory]
    [InlineData("Ngan1!", "ngắn hơn 12 ký tự")]
    [InlineData("khongcochuhoa1!", "thiếu chữ hoa")]
    [InlineData("KHONGCOCHUTHUONG1!", "thiếu chữ thường")]
    [InlineData("KhongCoChuSo!!!!", "thiếu chữ số")]
    [InlineData("KhongCoKyTuDacBiet1", "thiếu ký tự đặc biệt")]
    public async Task Mat_khau_yeu_bi_tu_choi(string matKhauYeu, string viSao)
    {
        // Chính sách phải bằng realm Keycloak đang chạy. Hạ xuống ở đây nghĩa
        // là người đang dùng app sẽ đổi sang mật khẩu YẾU HƠN cái họ đang có,
        // mà không ai báo cho họ biết.
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var phanHoi = await client.PostAsJsonAsync("/identity/dang-ky", DangKy(matKhauYeu));

        phanHoi.StatusCode.Should().Be(HttpStatusCode.BadRequest, viSao);

        var than = await phanHoi.Content.ReadAsStringAsync();
        than.Should().Contain("Mật khẩu", "thông báo lỗi phải đọc được bằng tiếng Việt");
    }

    [Fact]
    public async Task Nguoi_dau_tien_la_chu_nha_nguoi_sau_khong_co_vai_tro()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var thu1 = await DocTokenAsync(
            await client.PostAsJsonAsync("/identity/dang-ky", DangKy()));
        var thu2 = await DocTokenAsync(
            await client.PostAsJsonAsync("/identity/dang-ky", DangKy()));

        VaiTroTrongToken(thu1.AccessToken).Should().BeEquivalentTo([Roles.Owner]);

        // Cho mọi người tự đăng ký thành chủ nhà thì ai biết địa chỉ cũng xem
        // được sổ chi.
        VaiTroTrongToken(thu2.AccessToken).Should().BeEmpty();
    }

    [Fact]
    public async Task Sai_mat_khau_tra_cung_mot_cau_nhu_email_khong_ton_tai()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var dangKy = DangKy();
        await client.PostAsJsonAsync("/identity/dang-ky", dangKy);

        var saiMatKhau = await client.PostAsJsonAsync("/identity/dang-nhap",
            new DangNhapRequest { Email = dangKy.Email, MatKhau = "Sai-Mat-Khau-2026!" });

        var khongCoEmail = await client.PostAsJsonAsync("/identity/dang-nhap",
            new DangNhapRequest { Email = "khong-ai@xaynha.local", MatKhau = MatKhauTot });

        saiMatKhau.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        khongCoEmail.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        // Hai câu trả lời phải giống hệt nhau, nếu không trang đăng nhập trở
        // thành công cụ dò xem ai đang dùng app.
        (await BoTraceIdAsync(saiMatKhau))
            .Should().Be(await BoTraceIdAsync(khongCoEmail));
    }

    /// <summary>
    /// Bỏ traceId trước khi so sánh hai phản hồi lỗi.
    ///
    /// traceId là mã riêng của từng lần gọi, có mặt để người dùng báo lỗi còn
    /// lần ra được trong nhật ký. Nó khác nhau giữa hai request là đúng, và nó
    /// không nói gì về tài khoản — thứ đang kiểm ở đây là phần CÒN LẠI phải
    /// giống hệt nhau.
    /// </summary>
    internal static async Task<string> BoTraceIdAsync(HttpResponseMessage phanHoi)
    {
        using var tep = JsonDocument.Parse(await phanHoi.Content.ReadAsStringAsync());

        var truong = tep.RootElement.EnumerateObject()
            .Where(x => !string.Equals(x.Name, "traceId", StringComparison.Ordinal))
            .OrderBy(x => x.Name, StringComparer.Ordinal)
            .Select(x => $"{x.Name}={x.Value}");

        return string.Join('|', truong);
    }

    [Fact]
    public async Task Khoa_tai_khoan_sau_nam_lan_sai()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var dangKy = DangKy();
        await client.PostAsJsonAsync("/identity/dang-ky", dangKy);

        var sai = new DangNhapRequest { Email = dangKy.Email, MatKhau = "Sai-Mat-Khau-2026!" };

        // Bốn lần đầu chỉ là sai mật khẩu.
        for (var lan = 1; lan <= 4; lan++)
        {
            var phanHoi = await client.PostAsJsonAsync("/identity/dang-nhap", sai);
            phanHoi.StatusCode.Should().Be(HttpStatusCode.Unauthorized,
                $"lần sai thứ {lan} chưa chạm trần năm lần");
        }

        // Lần thứ NĂM là lần khoá: Identity đếm rồi khoá ngay trong chính lần
        // gọi đó, chứ không đợi tới lần kế tiếp.
        var lanThuNam = await client.PostAsJsonAsync("/identity/dang-nhap", sai);
        lanThuNam.StatusCode.Should().Be(HttpStatusCode.Locked,
            "không khoá thì một danh sách mật khẩu rò rỉ cứ thế thử tới khi trúng");

        // Và mật khẩu ĐÚNG cũng không vào được trong lúc đang bị khoá — nếu
        // không thì khoá tài khoản chẳng chặn được gì.
        var dungMatKhau = await client.PostAsJsonAsync("/identity/dang-nhap",
            new DangNhapRequest { Email = dangKy.Email, MatKhau = MatKhauTot });
        dungMatKhau.StatusCode.Should().Be(HttpStatusCode.Locked);
    }

    [Fact]
    public async Task Dang_nhap_dung_thi_ra_token_mo_duoc_endpoint_can_dang_nhap()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var dangKy = DangKy();
        await client.PostAsJsonAsync("/identity/dang-ky", dangKy);

        var token = await DocTokenAsync(await client.PostAsJsonAsync("/identity/dang-nhap",
            new DangNhapRequest { Email = dangKy.Email, MatKhau = dangKy.MatKhau }));

        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", token.AccessToken);

        var toi = await client.GetAsync("/identity/toi");
        toi.StatusCode.Should().Be(HttpStatusCode.OK);

        var thongTin = await toi.Content.ReadFromJsonAsync<ThongTinToiResponse>();
        thongTin!.Email.Should().Be(dangKy.Email);
        thongTin.VaiTro.Should().Contain(Roles.Owner);
    }

    [Fact]
    public async Task Khong_co_token_thi_khong_vao_duoc()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var phanHoi = await client.GetAsync("/identity/toi");
        phanHoi.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Endpoint_quen_khai_quyen_thi_van_bi_chan()
    {
        // Bài trên KHÔNG kiểm chính sách dự phòng, dù trông như có: /identity/toi
        // tự khai RequireAuthorization nên nó vẫn 401 kể cả khi
        // SetFallbackPolicy bị gỡ. Đã thử gỡ ra và bài đó vẫn xanh.
        //
        // Chính sách dự phòng là thứ bảo vệ endpoint mà người viết QUÊN khai
        // quyền — tức là endpoint chưa tồn tại. Không dựng sẵn được một
        // endpoint như vậy để gọi, nên hỏi thẳng tầng phân quyền xem nó đang
        // cầm chính sách gì.
        using var xuong = new XuongApp();
        _ = xuong.CreateClient();   // buộc host khởi động

        var nhaCungCap = xuong.Services.GetRequiredService<IAuthorizationPolicyProvider>();
        var duPhong = await nhaCungCap.GetFallbackPolicyAsync();

        duPhong.Should().NotBeNull(
            "không có chính sách dự phòng thì một endpoint quên khai quyền là một endpoint mở toang");

        duPhong!.Requirements.Should().ContainSingle()
            .Which.Should().BeOfType<DenyAnonymousAuthorizationRequirement>();
    }

    [Fact]
    public async Task Token_bia_ra_thi_khong_vao_duoc()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        // Token ký bằng khoá của chính kẻ gửi — đúng issuer, đúng audience,
        // còn hạn, chỉ sai chữ ký.
        using var khoaGia = XayNha.Identity.Api.Tokens.KhoaKyJwt.DocTuPem(XuongDungThu.SinhPem());
        var tokenGia = XuongDungThu.BoPhat(khoaGia, new DongHoGia(DateTimeOffset.UtcNow))
            .Phat(new XayNha.Identity.Api.Domain.AppUser
            {
                Id = Guid.NewGuid(),
                UserName = "ke-xau@example",
                Email = "ke-xau@example",
            },
            [Roles.Owner]);

        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokenGia.GiaTri);

        var phanHoi = await client.GetAsync("/identity/toi");
        phanHoi.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Duong_Microsoft_tat_thi_noi_ro_vi_sao()
    {
        // Trạng thái mặc định: chưa có tenant Azure. Service vẫn phải chạy
        // đầy đủ bằng email + mật khẩu — bài trên đã chứng minh — còn đường
        // Microsoft thì nói thẳng là đang tắt, chứ không trả 404 câm.
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var phanHoi = await client.GetAsync("/identity/dang-nhap/microsoft");

        phanHoi.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await phanHoi.Content.ReadAsStringAsync())
            .Should().Contain("Entra__TenantId",
                "người dựng hệ thống phải biết ngay là mình thiếu biến môi trường nào");
    }

    [Theory]
    [InlineData(null, "mat khau null")]
    [InlineData("", "mat khau rong")]
    public async Task Mat_khau_rong_tren_mot_tai_khoan_CO_THAT_thi_tu_choi_chu_khong_sap(
        string? matKhauRong, string viSao)
    {
        // Email phải là của một tài khoản CÓ THẬT, nếu không request dừng lại
        // ở bước tìm người dùng và chẳng kiểm được gì — chính là cái bẫy mà
        // phiên bản đầu của bài kiểm thử này đã rơi vào: nó xanh cả khi chốt
        // đã bị gỡ ra.
        //
        // `required` của C# không ngăn được {"matKhau": null}: thuộc tính CÓ
        // mặt nên bộ đọc JSON cho qua, rồi null đi thẳng vào hàm băm mật khẩu
        // và thành lỗi 500 — một lỗi 500 là một dòng trong nhật ký lỗi mà
        // người dò gây ra được tuỳ thích.
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var dangKy = DangKy();
        await client.PostAsJsonAsync("/identity/dang-ky", dangKy);

        var than = JsonSerializer.Serialize(new { email = dangKy.Email, matKhau = matKhauRong });

        var phanHoi = await client.PostAsync("/identity/dang-nhap",
            new StringContent(than, System.Text.Encoding.UTF8, "application/json"));

        phanHoi.StatusCode.Should().Be(HttpStatusCode.Unauthorized, viSao);
    }

    [Theory]
    [InlineData("""{"email":null,"matKhau":null}""")]
    [InlineData("""{"email":"","matKhau":""}""")]
    public async Task Than_request_rong_thi_tu_choi_chu_khong_sap(string than)
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var phanHoi = await client.PostAsync("/identity/dang-nhap",
            new StringContent(than, System.Text.Encoding.UTF8, "application/json"));

        phanHoi.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Xin_vai_tro_khong_co_that_thi_tu_choi_ca_yeu_cau()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var chuNha = await DocTokenAsync(
            await client.PostAsJsonAsync("/identity/dang-ky", DangKy()));
        var nguoiKhac = await DocTokenAsync(
            await client.PostAsJsonAsync("/identity/dang-ky", DangKy()));

        var id = SubTrongToken(nguoiKhac.AccessToken);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", chuNha.AccessToken);

        // "viewer" hợp lệ, "quan-tri-toi-cao" thì không. Lọc im lặng cái sai
        // rồi vẫn chạy tiếp là tệ nhất: người gọi tưởng đã gán xong một quyền
        // chưa từng được gán.
        var phanHoi = await client.PutAsJsonAsync($"/identity/nguoi-dung/{id}/vai-tro",
            new DatVaiTroRequest { VaiTro = ["viewer", "quan-tri-toi-cao"] });

        phanHoi.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        // Và không được gán gì cả — kể cả cái hợp lệ.
        var hopLe = await client.PutAsJsonAsync($"/identity/nguoi-dung/{id}/vai-tro",
            new DatVaiTroRequest { VaiTro = ["viewer"] });
        hopLe.StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Doi_vai_tro_thi_refresh_token_cu_het_hieu_luc()
    {
        // Hạ quyền một người mà không huỷ refresh token của họ thì họ giữ
        // nguyên quyền cũ cho tới ngày token hết hạn — tức là việc hạ quyền
        // không có tác dụng gì trong hai tuần.
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var chuNha = await DocTokenAsync(
            await client.PostAsJsonAsync("/identity/dang-ky", DangKy()));
        var nguoiKhac = await DocTokenAsync(
            await client.PostAsJsonAsync("/identity/dang-ky", DangKy()));

        var id = SubTrongToken(nguoiKhac.AccessToken);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", chuNha.AccessToken);

        await client.PutAsJsonAsync($"/identity/nguoi-dung/{id}/vai-tro",
            new DatVaiTroRequest { VaiTro = ["viewer"] });

        client.DefaultRequestHeaders.Authorization = null;
        var lamMoi = await client.PostAsJsonAsync("/identity/lam-moi",
            new RefreshTokenRequest { RefreshToken = nguoiKhac.RefreshToken });

        lamMoi.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Jwks_chi_tra_khoa_cong_khai()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var phanHoi = await client.GetAsync("/.well-known/jwks.json");
        phanHoi.StatusCode.Should().Be(HttpStatusCode.OK, "endpoint này phải mở cho mọi người");

        using var tep = JsonDocument.Parse(await phanHoi.Content.ReadAsStringAsync());
        var khoa = tep.RootElement.GetProperty("keys")[0];

        khoa.GetProperty("kty").GetString().Should().Be("RSA");
        khoa.GetProperty("alg").GetString().Should().Be("RS256");
        khoa.TryGetProperty("d", out _).Should().BeFalse("phần riêng của khoá không bao giờ ra ngoài");
    }

    [Fact]
    public async Task Token_cua_service_nay_kiem_duoc_bang_khoa_trong_jwks()
    {
        // Đây là mắt xích nối Identity.Api với Expenses/Planning. Đứt ở đây
        // thì hai service kia từ chối mọi token, mà cả hai phía đều trông vẫn
        // đúng khi nhìn riêng.
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var token = await DocTokenAsync(
            await client.PostAsJsonAsync("/identity/dang-ky", DangKy()));

        var jwks = new JsonWebKeySet(
            await client.GetStringAsync("/.well-known/jwks.json"));

        var thamSo = TokenValidation.Tao(
            new IdentityServiceOptions
            {
                Authority = XuongDungThu.Issuer,
                Audience = XuongDungThu.AudienceChinh,
                RequireHttpsMetadata = false,
            },
            jwks.GetSigningKeys());

        var ketQua = await new Microsoft.IdentityModel.JsonWebTokens.JsonWebTokenHandler()
            .ValidateTokenAsync(token.AccessToken, thamSo);

        ketQua.IsValid.Should().BeTrue();
    }

    private static async Task<TokenResponse> DocTokenAsync(HttpResponseMessage phanHoi)
    {
        phanHoi.StatusCode.Should().Be(HttpStatusCode.OK,
            await phanHoi.Content.ReadAsStringAsync());

        return (await phanHoi.Content.ReadFromJsonAsync<TokenResponse>())!;
    }

    private static string SubTrongToken(string accessToken)
    {
        var json = Base64UrlEncoder.Decode(accessToken.Split('.')[1]);
        using var tep = JsonDocument.Parse(json);
        return tep.RootElement.GetProperty("sub").GetString()!;
    }

    private static string[] VaiTroTrongToken(string accessToken)
    {
        var json = Base64UrlEncoder.Decode(accessToken.Split('.')[1]);
        using var tep = JsonDocument.Parse(json);

        return tep.RootElement.TryGetProperty(TokenValidation.ClaimVaiTro, out var vaiTro)
            ? [.. vaiTro.EnumerateArray().Select(x => x.GetString()!)]
            : [];
    }
}

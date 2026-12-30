using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using XayNha.Identity.Api.Api;

namespace XayNha.Identity.Tests;

/// <summary>
/// Xoay vòng refresh token và phát hiện tái dụng, kiểm qua HTTP thật.
///
/// RefreshTokenTests kiểm phần lõi; bài ở đây kiểm rằng endpoint thật sự gọi
/// phần lõi đó. Hai thứ khác nhau: một cơ chế huỷ chuỗi hoàn hảo mà endpoint
/// quên gọi thì cũng bằng không.
/// </summary>
public sealed class LamMoiTokenHttpTests
{
    private const string MatKhau = "Nha-Cua-Dep-2026!";

    [Fact]
    public async Task Lam_moi_thi_ra_cap_token_moi()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var ban1 = await DangKyAsync(client);

        var phanHoi = await client.PostAsJsonAsync("/identity/lam-moi",
            new RefreshTokenRequest { RefreshToken = ban1.RefreshToken });

        phanHoi.StatusCode.Should().Be(HttpStatusCode.OK);

        var ban2 = (await phanHoi.Content.ReadFromJsonAsync<TokenResponse>())!;
        ban2.RefreshToken.Should().NotBe(ban1.RefreshToken);
        ban2.AccessToken.Should().NotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task Tai_dung_refresh_token_qua_HTTP_thi_ca_chuoi_chet()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var ban1 = await DangKyAsync(client);

        // Người dùng thật đổi trước.
        var ban2 = (await (await client.PostAsJsonAsync("/identity/lam-moi",
            new RefreshTokenRequest { RefreshToken = ban1.RefreshToken }))
            .Content.ReadFromJsonAsync<TokenResponse>())!;

        // Kẻ trộm mang token cũ tới.
        var cuaKeTrom = await client.PostAsJsonAsync("/identity/lam-moi",
            new RefreshTokenRequest { RefreshToken = ban1.RefreshToken });
        cuaKeTrom.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        // Token người dùng thật đang cầm cũng phải chết theo.
        var sauDo = await client.PostAsJsonAsync("/identity/lam-moi",
            new RefreshTokenRequest { RefreshToken = ban2.RefreshToken });
        sauDo.StatusCode.Should().Be(HttpStatusCode.Unauthorized,
            "huỷ cả chuỗi mới là thứ lấy lại được quyền kiểm soát");
    }

    [Fact]
    public async Task Moi_ly_do_tu_choi_tra_ve_cung_mot_cau()
    {
        // Phân biệt "token này đã dùng rồi" với "token này không có thật" là
        // nói cho kẻ đang thử biết nó đoán trúng hay chưa.
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var ban1 = await DangKyAsync(client);
        await client.PostAsJsonAsync("/identity/lam-moi",
            new RefreshTokenRequest { RefreshToken = ban1.RefreshToken });

        var taiDung = await client.PostAsJsonAsync("/identity/lam-moi",
            new RefreshTokenRequest { RefreshToken = ban1.RefreshToken });

        var bia = await client.PostAsJsonAsync("/identity/lam-moi",
            new RefreshTokenRequest { RefreshToken = "khong-phai-token-that" });

        taiDung.StatusCode.Should().Be(bia.StatusCode);
        (await DangNhapTests.BoTraceIdAsync(taiDung))
            .Should().Be(await DangNhapTests.BoTraceIdAsync(bia));
    }

    [Fact]
    public async Task Dang_xuat_lam_refresh_token_het_hieu_luc()
    {
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var ban1 = await DangKyAsync(client);

        var dangXuat = await client.PostAsJsonAsync("/identity/dang-xuat",
            new RefreshTokenRequest { RefreshToken = ban1.RefreshToken });
        dangXuat.StatusCode.Should().Be(HttpStatusCode.NoContent);

        var lamMoi = await client.PostAsJsonAsync("/identity/lam-moi",
            new RefreshTokenRequest { RefreshToken = ban1.RefreshToken });
        lamMoi.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Dang_xuat_bang_token_khong_co_that_van_tra_204()
    {
        // Đăng xuất không được phép trả lời câu hỏi "token này có thật không".
        using var xuong = new XuongApp();
        using var client = xuong.CreateClient();

        var phanHoi = await client.PostAsJsonAsync("/identity/dang-xuat",
            new RefreshTokenRequest { RefreshToken = "khong-phai-token-that" });

        phanHoi.StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    private static async Task<TokenResponse> DangKyAsync(HttpClient client)
    {
        var phanHoi = await client.PostAsJsonAsync("/identity/dang-ky", new DangKyRequest
        {
            Email = $"chu-nha-{Guid.NewGuid():N}@xaynha.local",
            MatKhau = MatKhau,
        });

        phanHoi.StatusCode.Should().Be(HttpStatusCode.OK,
            await phanHoi.Content.ReadAsStringAsync());

        return (await phanHoi.Content.ReadFromJsonAsync<TokenResponse>())!;
    }
}

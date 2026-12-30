using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using XayNha.Identity.Api.Auth;
using XayNha.Identity.Api.Data;
using XayNha.Identity.Api.Domain;
using XayNha.Identity.Api.Tokens;
using XayNha.Shared.Security;

namespace XayNha.Identity.Api.Api;

public static class AuthEndpoints
{
    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);

        var nhom = app.MapGroup("/identity").WithTags("Xác thực");

        // Đây là CỬA VÀO. Bốn endpoint dưới đây buộc phải mở cho người chưa
        // đăng nhập — chính sách mặc định của dự án là chặn hết, nên phải khai
        // AllowAnonymous từng cái một, cố ý và nhìn thấy được.
        nhom.MapPost("/dang-ky", DangKyAsync).AllowAnonymous();
        nhom.MapPost("/dang-nhap", DangNhapAsync).AllowAnonymous();
        nhom.MapPost("/lam-moi", LamMoiAsync).AllowAnonymous();
        nhom.MapPost("/dang-xuat", DangXuatAsync).AllowAnonymous();

        nhom.MapGet("/toi", ToiAsync).RequireAuthorization();

        // Gán vai trò: chỉ chủ nhà. Không có endpoint này thì vai trò "viewer"
        // không có đường nào để tồn tại, và người ta sẽ sửa thẳng trong psql.
        nhom.MapPut("/nguoi-dung/{id:guid}/vai-tro", DatVaiTroAsync)
            .RequireAuthorization(Policies.Write);

        // --- Đường Microsoft ---------------------------------------------
        // Hai endpoint này vẫn được ánh xạ kể cả khi Entra chưa cấu hình; lúc
        // đó chúng trả 404 kèm lời giải thích. Trả 404 câm thì người dựng hệ
        // thống mất cả buổi để biết là mình quên biến môi trường.
        nhom.MapGet("/dang-nhap/microsoft", MicrosoftBatDau).AllowAnonymous();
        nhom.MapGet("/dang-nhap/microsoft/xong", MicrosoftXongAsync).AllowAnonymous();
    }

    // -----------------------------------------------------------------------
    // Email + mật khẩu
    // -----------------------------------------------------------------------

    private static async Task<IResult> DangKyAsync(
        DangKyRequest yeuCau,
        UserManager<AppUser> quanLyNguoiDung,
        BoPhatToken boPhatToken,
        BoRefreshToken boRefreshToken,
        TimeProvider dongHo,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(yeuCau.Email) || string.IsNullOrEmpty(yeuCau.MatKhau))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>(StringComparer.Ordinal)
            {
                ["email"] = ["Phải có email và mật khẩu."],
            });
        }

        var nguoiDung = new AppUser
        {
            Id = Guid.NewGuid(),
            UserName = yeuCau.Email,
            Email = yeuCau.Email,
            DisplayName = yeuCau.TenHienThi,
            CreatedAt = dongHo.GetUtcNow(),
        };

        var ketQua = await quanLyNguoiDung.CreateAsync(nguoiDung, yeuCau.MatKhau)
            .ConfigureAwait(false);

        if (!ketQua.Succeeded)
        {
            return Results.ValidationProblem(GomLoi(ketQua));
        }

        await GanVaiTroBanDauAsync(quanLyNguoiDung, nguoiDung).ConfigureAwait(false);

        return Results.Ok(await DungTokenResponseAsync(
            nguoiDung, quanLyNguoiDung, boPhatToken, boRefreshToken, dongHo, ct)
            .ConfigureAwait(false));
    }

    private static async Task<IResult> DangNhapAsync(
        DangNhapRequest yeuCau,
        UserManager<AppUser> quanLyNguoiDung,
        SignInManager<AppUser> quanLyDangNhap,
        BoPhatToken boPhatToken,
        BoRefreshToken boRefreshToken,
        TimeProvider dongHo,
        CancellationToken ct)
    {
        // Thân request là JSON từ người lạ. `required` của C# không ngăn được
        // {"email": null}: thuộc tính CÓ mặt nên bộ đọc JSON cho qua, và giá
        // trị null đi thẳng vào hàm băm mật khẩu rồi thành lỗi 500 — một lỗi
        // 500 là một dòng trong nhật ký lỗi mà người dò gây ra được tuỳ thích.
        var nguoiDung = string.IsNullOrWhiteSpace(yeuCau.Email)
            || string.IsNullOrEmpty(yeuCau.MatKhau)
            ? null
            : await quanLyNguoiDung.FindByEmailAsync(yeuCau.Email).ConfigureAwait(false);

        if (nguoiDung is null)
        {
            // Không nói "email này chưa đăng ký". Câu đó biến trang đăng nhập
            // thành công cụ dò xem ai đang dùng app.
            return SaiThongTinDangNhap();
        }

        // lockoutOnFailure: true là thứ bật khoá tài khoản. Thiếu một chữ này
        // thì cột AccessFailedCount vẫn tăng trong giao diện quản trị nhưng
        // không bao giờ chặn ai — một kiểu hỏng trông y hệt lúc chạy đúng.
        var ketQua = await quanLyDangNhap
            .CheckPasswordSignInAsync(nguoiDung, yeuCau.MatKhau, lockoutOnFailure: true)
            .ConfigureAwait(false);

        if (ketQua.IsLockedOut)
        {
            // Nói thẳng là đang bị khoá, dù điều đó để lộ rằng email này có
            // tồn tại. Giấu đi thì người dùng thật cứ gõ lại và tự kéo dài
            // thời gian khoá của chính mình. Đây là nhượng bộ có ý thức, và
            // nó chỉ tới được sau năm lần gõ sai — không phải thứ dò hàng loạt
            // được, nhất là khi gateway còn chặn tần suất ở phía trước.
            return Results.Problem(
                title: "Tài khoản đang bị tạm khoá",
                detail: "Sai mật khẩu quá nhiều lần. Thử lại sau ít phút.",
                statusCode: StatusCodes.Status423Locked);
        }

        if (!ketQua.Succeeded)
        {
            return SaiThongTinDangNhap();
        }

        return Results.Ok(await DungTokenResponseAsync(
            nguoiDung, quanLyNguoiDung, boPhatToken, boRefreshToken, dongHo, ct)
            .ConfigureAwait(false));
    }

    // -----------------------------------------------------------------------
    // Xoay vòng refresh token
    // -----------------------------------------------------------------------

    private static async Task<IResult> LamMoiAsync(
        RefreshTokenRequest yeuCau,
        BoRefreshToken boRefreshToken,
        UserManager<AppUser> quanLyNguoiDung,
        BoPhatToken boPhatToken,
        TimeProvider dongHo,
        CancellationToken ct)
    {
        var ketQua = await boRefreshToken.DoiAsync(yeuCau.RefreshToken, ct).ConfigureAwait(false);

        if (!ketQua.ThanhCong)
        {
            // MỘT câu trả lời cho mọi lý do từ chối. Phân biệt "token này đã
            // dùng rồi" với "token này không có thật" là nói cho kẻ đang thử
            // biết nó đoán trúng hay chưa. Lý do thật nằm trong nhật ký.
            return Results.Problem(
                title: "Phiên đăng nhập không còn hiệu lực",
                detail: "Đăng nhập lại để tiếp tục.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var nguoiDung = await quanLyNguoiDung.FindByIdAsync(ketQua.NguoiDungId.ToString())
            .ConfigureAwait(false);

        if (nguoiDung is null)
        {
            return Results.Problem(
                title: "Phiên đăng nhập không còn hiệu lực",
                detail: "Đăng nhập lại để tiếp tục.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        // Tài khoản bị khoá SAU khi đã phát refresh token thì không được làm
        // mới nữa. Bỏ bước này thì khoá tài khoản chỉ có tác dụng tới lúc
        // access token hiện tại hết hạn, rồi người bị khoá lại vào tiếp.
        if (await quanLyNguoiDung.IsLockedOutAsync(nguoiDung).ConfigureAwait(false))
        {
            await boRefreshToken
                .HuyMoiChuoiCuaNguoiAsync(nguoiDung.Id, "tai khoan bi khoa", ct)
                .ConfigureAwait(false);

            return Results.Problem(
                title: "Tài khoản đang bị tạm khoá",
                detail: "Thử lại sau ít phút.",
                statusCode: StatusCodes.Status423Locked);
        }

        var vaiTro = await quanLyNguoiDung.GetRolesAsync(nguoiDung).ConfigureAwait(false);
        var accessToken = boPhatToken.Phat(nguoiDung, vaiTro);

        return Results.Ok(new TokenResponse
        {
            AccessToken = accessToken.GiaTri,
            ExpiresIn = BoPhatToken.GiaySongSot(accessToken, dongHo),
            RefreshToken = ketQua.TokenMoi!,
            RefreshTokenHetHanLuc = ketQua.HetHanLuc,
        });
    }

    private static async Task<IResult> DangXuatAsync(
        RefreshTokenRequest yeuCau,
        BoRefreshToken boRefreshToken,
        CancellationToken ct)
    {
        await boRefreshToken.DongChuoiAsync(yeuCau.RefreshToken, ct).ConfigureAwait(false);

        // Luôn 204, kể cả khi token không tồn tại: đăng xuất là thao tác không
        // được phép trả lời câu hỏi "token này có thật không".
        return Results.NoContent();
    }

    // -----------------------------------------------------------------------
    // Tài khoản
    // -----------------------------------------------------------------------

    private static async Task<IResult> ToiAsync(
        HttpContext http,
        UserManager<AppUser> quanLyNguoiDung)
    {
        var nguoiDung = await quanLyNguoiDung.GetUserAsync(http.User).ConfigureAwait(false);
        if (nguoiDung is null)
        {
            return Results.Unauthorized();
        }

        var vaiTro = await quanLyNguoiDung.GetRolesAsync(nguoiDung).ConfigureAwait(false);
        var lienKet = await quanLyNguoiDung.GetLoginsAsync(nguoiDung).ConfigureAwait(false);

        return Results.Ok(new ThongTinToiResponse
        {
            Id = nguoiDung.Id,
            Email = nguoiDung.Email ?? string.Empty,
            TenHienThi = nguoiDung.DisplayName,
            VaiTro = [.. vaiTro],
            NhaCungCapNgoai = [.. lienKet.Select(x => x.LoginProvider)],
        });
    }

    private static async Task<IResult> DatVaiTroAsync(
        Guid id,
        DatVaiTroRequest yeuCau,
        UserManager<AppUser> quanLyNguoiDung,
        BoRefreshToken boRefreshToken,
        CancellationToken ct)
    {
        var xin = yeuCau.VaiTro ?? [];
        var hopLe = xin.Where(VaiTroHopLe).Distinct(StringComparer.Ordinal).ToArray();

        // Chặn theo DANH SÁCH TRẮNG, không phải lọc im lặng: xin một vai trò
        // không có thật thì phải bị từ chối cả yêu cầu. Lọc bỏ rồi vẫn chạy
        // tiếp nghĩa là người gọi tưởng đã gán xong một quyền chưa từng được
        // gán — và nếu danh sách chỉ có mỗi cái sai thì kết quả là xoá sạch
        // vai trò của người ta.
        if (hopLe.Length != xin.Length)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>(StringComparer.Ordinal)
            {
                ["vaiTro"] = [$"Chỉ nhận: {Roles.Owner}, {Roles.Viewer}, {Roles.ServicePlanning}."],
            });
        }

        var nguoiDung = await quanLyNguoiDung.FindByIdAsync(id.ToString()).ConfigureAwait(false);
        if (nguoiDung is null)
        {
            return Results.NotFound();
        }

        var dangCo = await quanLyNguoiDung.GetRolesAsync(nguoiDung).ConfigureAwait(false);
        await quanLyNguoiDung.RemoveFromRolesAsync(nguoiDung, dangCo).ConfigureAwait(false);
        await quanLyNguoiDung.AddToRolesAsync(nguoiDung, hopLe).ConfigureAwait(false);

        // Hạ quyền một người mà không huỷ refresh token của họ thì họ giữ
        // nguyên quyền cũ cho tới ngày refresh token hết hạn — tức là việc hạ
        // quyền không có tác dụng gì trong hai tuần.
        await boRefreshToken.HuyMoiChuoiCuaNguoiAsync(nguoiDung.Id, "vai tro thay doi", ct)
            .ConfigureAwait(false);

        return Results.NoContent();
    }

    // -----------------------------------------------------------------------
    // Đường Microsoft (Entra ID)
    // -----------------------------------------------------------------------

    private static IResult MicrosoftBatDau(IOptions<EntraOptions> entra)
    {
        if (!entra.Value.DaCauHinh)
        {
            return DuongMicrosoftDangTat();
        }

        // Cố ý KHÔNG nhận returnUrl từ người gọi. Một đường dẫn đi thẳng vào
        // Location của redirect mà không kiểm là một trang chuyển hướng mở:
        // kẻ gửi thư lừa đảo dùng chính địa chỉ app này để đẩy nạn nhân sang
        // trang của họ, và thanh địa chỉ lúc bấm vào trông hoàn toàn đúng.
        //
        // Hiện chưa cần returnUrl: endpoint kết thúc trả token dưới dạng JSON
        // chứ không điều hướng tiếp. Ngày nối web mà cần quay lại đúng trang
        // người dùng đang đứng thì phải thêm có kiểm — danh sách trắng đường
        // dẫn, không phải "cứ bắt đầu bằng dấu gạch chéo là được".
        var thuocTinh = new AuthenticationProperties
        {
            RedirectUri = "/identity/dang-nhap/microsoft/xong",
        };

        return Results.Challenge(thuocTinh, [EntraOptions.TenNhaCungCap]);
    }

    private static async Task<IResult> MicrosoftXongAsync(
        HttpContext http,
        IOptions<EntraOptions> entra,
        UserManager<AppUser> quanLyNguoiDung,
        SignInManager<AppUser> quanLyDangNhap,
        BoPhatToken boPhatToken,
        BoRefreshToken boRefreshToken,
        TimeProvider dongHo,
        CancellationToken ct)
    {
        if (!entra.Value.DaCauHinh)
        {
            return DuongMicrosoftDangTat();
        }

        var thongTin = await quanLyDangNhap.GetExternalLoginInfoAsync().ConfigureAwait(false);
        if (thongTin is null)
        {
            return Results.Problem(
                title: "Không nhận được kết quả từ Microsoft",
                detail: "Bắt đầu lại từ /identity/dang-nhap/microsoft.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var nguoiDung = await quanLyNguoiDung
            .FindByLoginAsync(thongTin.LoginProvider, thongTin.ProviderKey)
            .ConfigureAwait(false);

        if (nguoiDung is null)
        {
            var ketQuaTao = await TaoHoacLienKetAsync(
                thongTin, quanLyNguoiDung, dongHo).ConfigureAwait(false);

            if (ketQuaTao.Loi is not null)
            {
                return ketQuaTao.Loi;
            }

            nguoiDung = ketQuaTao.NguoiDung!;
        }

        // Dọn cookie tạm mà handler OIDC để lại. Không dọn thì nó còn sống tới
        // lần đăng nhập sau và mang theo danh tính cũ.
        await http.SignOutAsync(IdentityConstants.ExternalScheme).ConfigureAwait(false);

        return Results.Ok(await DungTokenResponseAsync(
            nguoiDung, quanLyNguoiDung, boPhatToken, boRefreshToken, dongHo, ct)
            .ConfigureAwait(false));
    }

    private static async Task<(AppUser? NguoiDung, IResult? Loi)> TaoHoacLienKetAsync(
        ExternalLoginInfo thongTin,
        UserManager<AppUser> quanLyNguoiDung,
        TimeProvider dongHo)
    {
        var email = thongTin.Principal.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value
            ?? thongTin.Principal.FindFirst("preferred_username")?.Value;

        if (string.IsNullOrWhiteSpace(email))
        {
            return (null, Results.Problem(
                title: "Tài khoản Microsoft không có email",
                detail: "App dùng email làm danh tính chính nên không nhận được tài khoản này.",
                statusCode: StatusCodes.Status400BadRequest));
        }

        // Đã có tài khoản mật khẩu cùng email thì LIÊN KẾT, không tạo mới.
        // Tạo mới ở đây sinh ra hai tài khoản cùng một người, và quyền gán cho
        // cái này không thấy ở cái kia — sau đó là một buổi chiều gỡ rối.
        var nguoiDung = await quanLyNguoiDung.FindByEmailAsync(email).ConfigureAwait(false);

        if (nguoiDung is null)
        {
            nguoiDung = new AppUser
            {
                Id = Guid.NewGuid(),
                UserName = email,
                Email = email,
                DisplayName = thongTin.Principal.Identity?.Name,
                CreatedAt = dongHo.GetUtcNow(),

                // Microsoft đã xác minh email rồi; bắt xác minh lại là bắt
                // người ta làm hai lần một việc.
                EmailConfirmed = true,
            };

            var ketQua = await quanLyNguoiDung.CreateAsync(nguoiDung).ConfigureAwait(false);
            if (!ketQua.Succeeded)
            {
                return (null, Results.ValidationProblem(GomLoi(ketQua)));
            }

            await GanVaiTroBanDauAsync(quanLyNguoiDung, nguoiDung).ConfigureAwait(false);
        }

        var lienKet = await quanLyNguoiDung.AddLoginAsync(
            nguoiDung,
            new UserLoginInfo(thongTin.LoginProvider, thongTin.ProviderKey, thongTin.ProviderDisplayName))
            .ConfigureAwait(false);

        return lienKet.Succeeded
            ? (nguoiDung, null)
            : (null, Results.ValidationProblem(GomLoi(lienKet)));
    }

    // -----------------------------------------------------------------------
    // Phần dùng chung
    // -----------------------------------------------------------------------

    private static async Task<TokenResponse> DungTokenResponseAsync(
        AppUser nguoiDung,
        UserManager<AppUser> quanLyNguoiDung,
        BoPhatToken boPhatToken,
        BoRefreshToken boRefreshToken,
        TimeProvider dongHo,
        CancellationToken ct)
    {
        var vaiTro = await quanLyNguoiDung.GetRolesAsync(nguoiDung).ConfigureAwait(false);
        var accessToken = boPhatToken.Phat(nguoiDung, vaiTro);
        var (refreshToken, _, hetHan) = await boRefreshToken
            .MoChuoiAsync(nguoiDung.Id, ct).ConfigureAwait(false);

        return new TokenResponse
        {
            AccessToken = accessToken.GiaTri,
            ExpiresIn = BoPhatToken.GiaySongSot(accessToken, dongHo),
            RefreshToken = refreshToken,
            RefreshTokenHetHanLuc = hetHan,
        };
    }

    /// <summary>
    /// Tài khoản ĐẦU TIÊN của hệ thống thành chủ nhà; mọi tài khoản sau đó
    /// không có vai trò nào cho tới khi chủ nhà gán.
    ///
    /// Đây là cách mở khoá lúc cài đặt. Cho mọi người tự đăng ký thành chủ nhà
    /// thì ai biết địa chỉ cũng xem được sổ chi; bắt sửa tay trong psql thì
    /// người ta sẽ sửa tay cả những lần sau nữa.
    /// </summary>
    private static async Task GanVaiTroBanDauAsync(
        UserManager<AppUser> quanLyNguoiDung, AppUser nguoiDung)
    {
        var laNguoiDauTien = await quanLyNguoiDung.Users
            .CountAsync().ConfigureAwait(false) == 1;

        if (laNguoiDauTien)
        {
            await quanLyNguoiDung.AddToRoleAsync(nguoiDung, Roles.Owner).ConfigureAwait(false);
        }
    }

    private static bool VaiTroHopLe(string vaiTro) =>
        vaiTro is Roles.Owner or Roles.Viewer or Roles.ServicePlanning;

    private static IResult SaiThongTinDangNhap() => Results.Problem(
        title: "Email hoặc mật khẩu không đúng",
        detail: "Kiểm tra lại rồi thử lần nữa.",
        statusCode: StatusCodes.Status401Unauthorized);

    private static IResult DuongMicrosoftDangTat() => Results.Problem(
        title: "Đăng nhập bằng Microsoft đang tắt",
        detail: "Chưa khai Entra__TenantId, Entra__ClientId và Entra__ClientSecret. "
                + "Dùng email và mật khẩu, hoặc khai ba biến đó rồi khởi động lại service.",
        statusCode: StatusCodes.Status404NotFound);

    private static Dictionary<string, string[]> GomLoi(IdentityResult ketQua) =>
        new(StringComparer.Ordinal)
        {
            ["identity"] = [.. ketQua.Errors.Select(e => e.Description)],
        };
}

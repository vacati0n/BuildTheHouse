using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using XayNha.Identity.Api.Data;
using XayNha.Identity.Api.Domain;

namespace XayNha.Identity.Api.Tokens;

/// <summary>Vì sao một lần đổi refresh token thất bại.</summary>
public enum LyDoTuChoi
{
    /// <summary>Không có bản ghi nào khớp: token bịa, hoặc đã bị dọn khỏi bảng.</summary>
    KhongTonTai,

    /// <summary>Token đã được đổi rồi mà còn trình ra lần nữa — cả chuỗi vừa bị huỷ.</summary>
    TaiDung,

    /// <summary>Chuỗi đã bị huỷ trước đó (đăng xuất, hoặc một lần tái dụng khác).</summary>
    DaHuy,

    /// <summary>Quá hạn.</summary>
    HetHan,
}

/// <summary>Kết quả đổi refresh token: hoặc ra token mới, hoặc ra lý do từ chối.</summary>
public sealed record KetQuaDoiToken
{
    private KetQuaDoiToken() { }

    public bool ThanhCong { get; private init; }
    public Guid NguoiDungId { get; private init; }
    public Guid ChuoiId { get; private init; }
    public string? TokenMoi { get; private init; }
    public DateTimeOffset HetHanLuc { get; private init; }
    public LyDoTuChoi? LyDo { get; private init; }

    public static KetQuaDoiToken Xong(Guid nguoiDungId, Guid chuoiId, string tokenMoi, DateTimeOffset hetHan)
        => new()
        {
            ThanhCong = true,
            NguoiDungId = nguoiDungId,
            ChuoiId = chuoiId,
            TokenMoi = tokenMoi,
            HetHanLuc = hetHan,
        };

    public static KetQuaDoiToken TuChoi(LyDoTuChoi lyDo) => new() { ThanhCong = false, LyDo = lyDo };
}

/// <summary>
/// Refresh token xoay vòng, có phát hiện tái dụng.
///
/// Luật: mỗi refresh token dùng được ĐÚNG MỘT LẦN. Dùng xong thì nó chết và
/// một token mới cùng chuỗi ra đời. Nếu một token đã chết lại được trình ra,
/// nghĩa là có hai bên cùng cầm nó — người thật và kẻ trộm — mà không có cách
/// nào biết bên nào đang gõ cửa. Nên huỷ cả chuỗi: người thật phải đăng nhập
/// lại (phiền một lần), kẻ trộm mất sạch (hết chuyện).
///
/// Không có bước này thì refresh token bị đánh cắp sống tới tận ngày hết hạn,
/// và không ai — kể cả chủ tài khoản — nhìn thấy gì bất thường.
/// </summary>
public sealed partial class BoRefreshToken(
    XayNhaIdentityDbContext db,
    IOptions<JwtOptions> options,
    TimeProvider dongHo,
    ILogger<BoRefreshToken> nhatKy)
{
    /// <summary>
    /// 32 byte ngẫu nhiên = 256 bit. Đủ để không ai dò trúng, và vì nó ngẫu
    /// nhiên hoàn toàn nên băm nhanh (SHA-256) là đủ — khác mật khẩu người tự
    /// nghĩ ra, thứ phải băm chậm vì không gian đoán quá hẹp.
    /// </summary>
    private const int SoByteNgauNhien = 32;

    private readonly JwtOptions _cauHinh = options?.Value
        ?? throw new ArgumentNullException(nameof(options));

    [LoggerMessage(
        EventId = 6001,
        Level = LogLevel.Warning,
        Message = "Phat hien tai dung refresh token: huy ca chuoi {ChuoiId} cua nguoi dung {NguoiDungId}, {SoToken} token bi huy")]
    private partial void LogTaiDung(Guid chuoiId, Guid nguoiDungId, int soToken);

    [LoggerMessage(
        EventId = 6002,
        Level = LogLevel.Information,
        Message = "Huy chuoi refresh token {ChuoiId}: {LyDo}")]
    private partial void LogHuyChuoi(Guid chuoiId, string lyDo);

    /// <summary>
    /// Mở một chuỗi mới. Gọi lúc đăng nhập — bằng mật khẩu hay bằng Microsoft
    /// đều vậy.
    /// </summary>
    public async Task<(string Token, Guid ChuoiId, DateTimeOffset HetHanLuc)> MoChuoiAsync(
        Guid nguoiDungId, CancellationToken ct = default)
    {
        var chuoiId = Guid.NewGuid();
        var (token, hetHan) = await PhatAsync(nguoiDungId, chuoiId, ct).ConfigureAwait(false);
        return (token, chuoiId, hetHan);
    }

    /// <summary>
    /// Đổi một refresh token lấy token mới cùng chuỗi.
    /// </summary>
    public async Task<KetQuaDoiToken> DoiAsync(string token, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return KetQuaDoiToken.TuChoi(LyDoTuChoi.KhongTonTai);
        }

        var bam = Bam(token);

        // AsNoTracking có chủ ý: bước cập nhật phía dưới chạy thẳng bằng SQL,
        // nên một bản ghi đang được theo dõi ở đây sẽ thành bản cũ ngay sau đó.
        var banGhi = await db.RefreshTokens.AsNoTracking()
            .FirstOrDefaultAsync(x => x.TokenHash == bam, ct).ConfigureAwait(false);

        if (banGhi is null)
        {
            return KetQuaDoiToken.TuChoi(LyDoTuChoi.KhongTonTai);
        }

        if (banGhi.ConsumedAt is not null)
        {
            // Đây là tình huống cả cơ chế này sinh ra để bắt.
            await HuyCaChuoiAsync(banGhi.ChainId, "tai dung refresh token da doi", ct)
                .ConfigureAwait(false);
            return KetQuaDoiToken.TuChoi(LyDoTuChoi.TaiDung);
        }

        if (banGhi.RevokedAt is not null)
        {
            return KetQuaDoiToken.TuChoi(LyDoTuChoi.DaHuy);
        }

        var bayGio = dongHo.GetUtcNow();
        if (banGhi.ExpiresAt <= bayGio)
        {
            return KetQuaDoiToken.TuChoi(LyDoTuChoi.HetHan);
        }

        // Đánh dấu đã dùng bằng MỘT câu UPDATE có điều kiện, không phải bằng
        // đọc-rồi-ghi. Hai request mang cùng một token đến cùng lúc thì chỉ một
        // câu lệnh đổi được dòng; câu thua cuộc nhận 0 và được xử lý như tái
        // dụng. Nếu làm theo kiểu đọc-rồi-ghi thì cả hai cùng thấy
        // ConsumedAt == null và chuỗi bị tách làm đôi — đúng cái lỗ mà việc
        // phát hiện tái dụng định bịt.
        var soDongDoi = await db.RefreshTokens
            .Where(x => x.Id == banGhi.Id && x.ConsumedAt == null && x.RevokedAt == null)
            .ExecuteUpdateAsync(
                s => s.SetProperty(x => x.ConsumedAt, bayGio), ct).ConfigureAwait(false);

        if (soDongDoi != 1)
        {
            await HuyCaChuoiAsync(banGhi.ChainId, "hai yeu cau cung doi mot refresh token", ct)
                .ConfigureAwait(false);
            return KetQuaDoiToken.TuChoi(LyDoTuChoi.TaiDung);
        }

        var (tokenMoi, hetHan) = await PhatAsync(banGhi.UserId, banGhi.ChainId, ct)
            .ConfigureAwait(false);

        return KetQuaDoiToken.Xong(banGhi.UserId, banGhi.ChainId, tokenMoi, hetHan);
    }

    /// <summary>Đăng xuất: huỷ đúng chuỗi của phiên này, không đụng thiết bị khác.</summary>
    public async Task<bool> DongChuoiAsync(string token, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return false;
        }

        var bam = Bam(token);
        var banGhi = await db.RefreshTokens.AsNoTracking()
            .FirstOrDefaultAsync(x => x.TokenHash == bam, ct).ConfigureAwait(false);

        if (banGhi is null)
        {
            return false;
        }

        await HuyCaChuoiAsync(banGhi.ChainId, "nguoi dung dang xuat", ct).ConfigureAwait(false);
        return true;
    }

    /// <summary>Huỷ mọi chuỗi của một người — dùng khi đổi mật khẩu hoặc khoá tài khoản.</summary>
    public async Task HuyMoiChuoiCuaNguoiAsync(
        Guid nguoiDungId, string lyDo, CancellationToken ct = default)
    {
        var bayGio = dongHo.GetUtcNow();
        await db.RefreshTokens
            .Where(x => x.UserId == nguoiDungId && x.RevokedAt == null)
            .ExecuteUpdateAsync(
                s => s.SetProperty(x => x.RevokedAt, bayGio)
                      .SetProperty(x => x.RevokedReason, lyDo), ct).ConfigureAwait(false);
    }

    private async Task HuyCaChuoiAsync(Guid chuoiId, string lyDo, CancellationToken ct)
    {
        var bayGio = dongHo.GetUtcNow();

        // Huỷ CẢ chuỗi, kể cả token đã dùng rồi: cột RevokedAt là thứ nói lên
        // "chuỗi này đã chết", còn ConsumedAt chỉ nói "cái token này đã xài".
        var soToken = await db.RefreshTokens
            .Where(x => x.ChainId == chuoiId && x.RevokedAt == null)
            .ExecuteUpdateAsync(
                s => s.SetProperty(x => x.RevokedAt, bayGio)
                      .SetProperty(x => x.RevokedReason, lyDo), ct).ConfigureAwait(false);

        var nguoiDungId = await db.RefreshTokens.AsNoTracking()
            .Where(x => x.ChainId == chuoiId)
            .Select(x => x.UserId)
            .FirstOrDefaultAsync(ct).ConfigureAwait(false);

        if (lyDo.StartsWith("tai dung", StringComparison.Ordinal)
            || lyDo.StartsWith("hai yeu cau", StringComparison.Ordinal))
        {
            LogTaiDung(chuoiId, nguoiDungId, soToken);
        }
        else
        {
            LogHuyChuoi(chuoiId, lyDo);
        }
    }

    private async Task<(string Token, DateTimeOffset HetHanLuc)> PhatAsync(
        Guid nguoiDungId, Guid chuoiId, CancellationToken ct)
    {
        var bayGio = dongHo.GetUtcNow();
        var hetHan = bayGio.AddDays(_cauHinh.RefreshTokenNgay);

        var byteNgauNhien = RandomNumberGenerator.GetBytes(SoByteNgauNhien);
        var token = Base64UrlEncoder.Encode(byteNgauNhien);

        db.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            ChainId = chuoiId,
            UserId = nguoiDungId,
            TokenHash = Bam(token),
            CreatedAt = bayGio,
            ExpiresAt = hetHan,
        });

        await db.SaveChangesAsync(ct).ConfigureAwait(false);

        return (token, hetHan);
    }

    /// <summary>
    /// Bảng chỉ giữ băm. Ai đọc được bảng này — qua một bản sao lưu bị bỏ
    /// quên, hay một lỗi đọc dữ liệu — vẫn không đăng nhập thay ai được.
    /// </summary>
    internal static string Bam(string token)
        => Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}

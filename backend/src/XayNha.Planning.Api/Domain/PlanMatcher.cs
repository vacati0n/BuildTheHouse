using System.Globalization;
using System.Text;

namespace XayNha.Planning.Api.Domain;

/// <summary>
/// Đối chiếu một khoản chi với dòng kế hoạch.
///
/// Luật ở đây cố tình KHẮT KHE. Bản làm dễ dãi trước đó (chỉ cần trùng một từ)
/// khớp sai 6 trên 9 dòng thử: "sơn chống thấm" khớp với "Máy nước nóng NLMT
/// 180L (Sơn Hà)" chỉ vì cùng có chữ "sơn". Đánh dấu nhầm "đã mua" thì một món
/// vẫn phải mua biến mất khỏi dự báo — sai về phía thiếu tiền, loại sai tệ nhất
/// với người đang xây nhà.
///
/// Nên: bỏ từ quá chung, đòi trùng ít nhất 2 từ có nghĩa VÀ phủ ít nhất 40% tên
/// dòng kế hoạch. Cùng mã hạng mục thì 1 từ là đủ, vì mã đã là bằng chứng mạnh.
/// </summary>
public static class PlanMatcher
{
    private const int MinWordLength = 3;
    private const double MinCoverage = 0.4;

    /// <summary>Từ xuất hiện ở khắp nơi nên không nói lên điều gì.</summary>
    private static readonly HashSet<string> TooCommon = new(StringComparer.Ordinal)
    {
        "cho", "cua", "voi", "tai", "theo", "phan", "loai", "bang", "dung",
        "mua", "lap", "dat", "thi", "cong", "nha", "phong", "tang", "bo",
        "cai", "chiec", "mot", "hai", "ba", "san", "tren", "duoi", "trong",
    };

    public static (bool Matched, string Reason, int Score) Match(
        string expenseDescription,
        string? expenseItemCode,
        PlanLine line)
    {
        ArgumentNullException.ThrowIfNull(line);

        var expenseWords = Tokenize(expenseDescription);
        var lineWords = Tokenize(line.Name);
        if (lineWords.Count == 0 || expenseWords.Count == 0)
        {
            return (false, string.Empty, 0);
        }

        var shared = lineWords.Intersect(expenseWords, StringComparer.Ordinal).ToList();
        if (shared.Count == 0)
        {
            return (false, string.Empty, 0);
        }

        var sameItem = !string.IsNullOrWhiteSpace(expenseItemCode)
            && string.Equals(expenseItemCode, line.ItemCode, StringComparison.Ordinal);

        if (!sameItem && shared.Count < 2)
        {
            return (false, string.Empty, 0);
        }

        var coverage = (double)shared.Count / lineWords.Count;
        if (!sameItem && coverage < MinCoverage)
        {
            return (false, string.Empty, 0);
        }

        var score = (sameItem ? 3 : 0) + (shared.Count * 2);
        var reason = sameItem
            ? $"Cùng mã hạng mục {expenseItemCode}; trùng từ: {string.Join(", ", shared)}"
            : $"Trùng {shared.Count} từ ({string.Join(", ", shared)}), phủ {coverage:P0} tên dòng";

        return (true, reason, score);
    }

    /// <summary>Tách thành từ có nghĩa: bỏ dấu, bỏ từ ngắn, bỏ từ quá chung.</summary>
    internal static HashSet<string> Tokenize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return new HashSet<string>(StringComparer.Ordinal);
        }

        var folded = Fold(text);
        var words = folded.Split(
            [' ', '\t', '\n', '\r', ',', '.', '(', ')', '-', '/', '+', ':', ';', '"', '\''],
            StringSplitOptions.RemoveEmptyEntries);

        return [.. words
            .Where(w => w.Length >= MinWordLength)
            .Where(w => !TooCommon.Contains(w))];
    }

    /// <summary>
    /// Bỏ dấu tiếng Việt và chuyển về chữ thường, để "Đèn" và "den" gặp nhau.
    /// Chữ đ/Đ không có dạng tổ hợp trong Unicode nên phải thay bằng tay.
    /// </summary>
    internal static string Fold(string text)
    {
        var replaced = text.Replace('Đ', 'D').Replace('đ', 'd');
        var decomposed = replaced.Normalize(NormalizationForm.FormD);

        var sb = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
            {
                sb.Append(c);
            }
        }

        return sb.ToString().Normalize(NormalizationForm.FormC).ToLowerInvariant();
    }
}

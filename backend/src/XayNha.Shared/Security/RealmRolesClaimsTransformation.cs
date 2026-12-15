using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;

namespace XayNha.Shared.Security;

/// <summary>
/// Keycloak nhét vai trò vào claim "realm_access" dưới dạng JSON lồng:
///
///     "realm_access": { "roles": ["owner"] }
///
/// ASP.NET Core thì tìm vai trò ở claim phẳng có kiểu ClaimTypes.Role. Không
/// dịch bước này thì [Authorize(Roles = "owner")] luôn trả 403, và — nguy hơn —
/// người viết code dễ tưởng là phân quyền đang chạy trong khi nó chưa từng chạy.
/// </summary>
public sealed class RealmRolesClaimsTransformation : IClaimsTransformation
{
    private const string RealmAccessClaim = "realm_access";

    public Task<ClaimsPrincipal> TransformAsync(ClaimsPrincipal principal)
    {
        ArgumentNullException.ThrowIfNull(principal);

        if (principal.Identity is not ClaimsIdentity identity || !identity.IsAuthenticated)
        {
            return Task.FromResult(principal);
        }

        var realmAccess = principal.FindFirst(RealmAccessClaim)?.Value;
        if (string.IsNullOrWhiteSpace(realmAccess))
        {
            return Task.FromResult(principal);
        }

        foreach (var role in ReadRoles(realmAccess))
        {
            // Giữ nguyên vai trò đã có; chỉ thêm cái chưa có.
            if (!identity.HasClaim(identity.RoleClaimType, role))
            {
                identity.AddClaim(new Claim(identity.RoleClaimType, role));
            }
        }

        return Task.FromResult(principal);
    }

    private static IEnumerable<string> ReadRoles(string realmAccessJson)
    {
        // Token đã qua kiểm chữ ký nên nội dung là tin được, nhưng vẫn không
        // để một chuỗi JSON méo làm sập cả request.
        try
        {
            using var document = JsonDocument.Parse(realmAccessJson);
            if (!document.RootElement.TryGetProperty("roles", out var roles)
                || roles.ValueKind != JsonValueKind.Array)
            {
                return [];
            }

            return [.. roles.EnumerateArray()
                .Where(r => r.ValueKind == JsonValueKind.String)
                .Select(r => r.GetString())
                .Where(r => !string.IsNullOrWhiteSpace(r))
                .Select(r => r!)];
        }
        catch (JsonException)
        {
            return [];
        }
    }
}

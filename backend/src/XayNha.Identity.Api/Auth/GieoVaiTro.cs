using Microsoft.AspNetCore.Identity;
using XayNha.Identity.Api.Domain;
using XayNha.Shared.Security;

namespace XayNha.Identity.Api.Auth;

/// <summary>
/// Ghi ba vai trò vào bảng roles nếu chưa có.
///
/// Tách ra khỏi Program.cs vì bộ kiểm thử phải gọi được đúng đoạn này:
/// WebApplicationFactory chặn lại ngay tại builder.Build() nên mọi thứ viết
/// sau dòng đó trong Program.cs không bao giờ chạy trong lúc kiểm thử. Nếu
/// bài kiểm thử tự chép lại ba cái tên vai trò thì nó kiểm bản chép, và ngày
/// ai đó gõ sai tên vai trò trong Program.cs sẽ không ai biết.
/// </summary>
public static class GieoVaiTro
{
    public static async Task ChayAsync(IServiceProvider services, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(services);

        using var scope = services.CreateScope();
        var quanLyVaiTro = scope.ServiceProvider.GetRequiredService<RoleManager<AppRole>>();

        foreach (var ten in new[] { Roles.Owner, Roles.Viewer, Roles.ServicePlanning })
        {
            ct.ThrowIfCancellationRequested();

            if (!await quanLyVaiTro.RoleExistsAsync(ten).ConfigureAwait(false))
            {
                await quanLyVaiTro.CreateAsync(new AppRole { Id = Guid.NewGuid(), Name = ten })
                    .ConfigureAwait(false);
            }
        }
    }
}

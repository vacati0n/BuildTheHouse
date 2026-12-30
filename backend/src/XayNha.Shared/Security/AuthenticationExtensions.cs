using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace XayNha.Shared.Security;

public static class AuthenticationExtensions
{
    /// <summary>
    /// Bật xác thực JWT dựa trên XayNha.Identity.Api và các chính sách phân
    /// quyền dùng chung. Mỗi service tự kiểm token của mình, KHÔNG tin rằng
    /// gateway đã kiểm hộ: gateway chỉ là lớp chặn đầu tiên, còn một container
    /// trong cùng mạng nội bộ vẫn gọi thẳng vào service được.
    /// </summary>
    public static IServiceCollection AddXayNhaAuthentication(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(configuration);

        services.AddOptions<IdentityServiceOptions>()
            .Bind(configuration.GetSection(IdentityServiceOptions.SectionName))
            .ValidateDataAnnotations()
            .ValidateOnStart();   // sai cấu hình thì chết lúc khởi động, không phải lúc có request

        var identity = configuration.GetSection(IdentityServiceOptions.SectionName)
            .Get<IdentityServiceOptions>() ?? new IdentityServiceOptions();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.Authority = identity.Authority;
                options.RequireHttpsMetadata = identity.RequireHttpsMetadata;
                options.MapInboundClaims = false;   // giữ nguyên tên claim gốc của OIDC

                // Khoá công khai để trống: JwtBearer tự lấy qua JWKS của
                // Identity.Api. Nhờ vậy xoay khoá ký không phải triển khai lại
                // ba service.
                options.TokenValidationParameters = TokenValidation.Tao(identity);

                options.Events = new JwtBearerEvents
                {
                    OnAuthenticationFailed = context =>
                    {
                        // Chỉ nói "token hỏng" ra ngoài; lý do chi tiết ghi vào
                        // nhật ký máy chủ, không trả cho người gọi.
                        context.NoResult();
                        return Task.CompletedTask;
                    },
                };
            });

        return services.AddXayNhaAuthorization();
    }

    /// <summary>
    /// Chỉ đăng ký phần phân quyền, không đụng tới phần xác thực.
    ///
    /// Tách ra vì XayNha.Identity.Api không dùng được
    /// <see cref="AddXayNhaAuthentication"/>: nó là chính cái Authority trong
    /// đó, nên cấu hình kiểu ấy sẽ bắt nó gọi HTTP về chính mình để lấy khoá
    /// mà nó đang cầm trong bộ nhớ. Nhưng ba chính sách thì phải giống hệt
    /// nhau ở cả bốn service — chép tay sang một file nữa là chép thêm một
    /// chỗ để lệch.
    /// </summary>
    public static IServiceCollection AddXayNhaAuthorization(this IServiceCollection services)
    {
        ArgumentNullException.ThrowIfNull(services);

        services.AddAuthorizationBuilder()
            .SetFallbackPolicy(new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .Build())   // mặc định MỌI endpoint đều phải đăng nhập; mở ra phải cố ý
            .AddPolicy(Policies.Read, p => p.RequireRole(
                Roles.Owner, Roles.Viewer, Roles.ServicePlanning))
            .AddPolicy(Policies.Write, p => p.RequireRole(Roles.Owner))
            .AddPolicy(Policies.Service, p => p.RequireRole(Roles.ServicePlanning));

        return services;
    }
}

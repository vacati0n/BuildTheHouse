using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace XayNha.Shared.Security;

public static class AuthenticationExtensions
{
    /// <summary>
    /// Bật xác thực JWT dựa trên Keycloak và các chính sách phân quyền dùng
    /// chung. Mỗi service tự kiểm token của mình, KHÔNG tin rằng gateway đã kiểm
    /// hộ: gateway chỉ là lớp chặn đầu tiên, còn một container trong cùng mạng
    /// nội bộ vẫn gọi thẳng vào service được.
    /// </summary>
    public static IServiceCollection AddXayNhaAuthentication(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(configuration);

        services.AddOptions<KeycloakOptions>()
            .Bind(configuration.GetSection(KeycloakOptions.SectionName))
            .ValidateDataAnnotations()
            .ValidateOnStart();   // sai cấu hình thì chết lúc khởi động, không phải lúc có request

        var keycloak = configuration.GetSection(KeycloakOptions.SectionName)
            .Get<KeycloakOptions>() ?? new KeycloakOptions();

        services.AddSingleton<IClaimsTransformation, RealmRolesClaimsTransformation>();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.Authority = keycloak.Authority;
                options.RequireHttpsMetadata = keycloak.RequireHttpsMetadata;
                options.MapInboundClaims = false;   // giữ nguyên tên claim gốc của OIDC

                options.TokenValidationParameters = new TokenValidationParameters
                {
                    // Người cấp: chặn token của realm khác.
                    ValidateIssuer = true,
                    ValidIssuer = keycloak.Authority,

                    // Người nhận: chặn token cấp cho ứng dụng khác dùng nhầm ở đây.
                    ValidateAudience = true,
                    ValidAudience = keycloak.Audience,

                    // Chữ ký: khoá công khai lấy từ JWKS của Keycloak.
                    ValidateIssuerSigningKey = true,

                    // Hạn dùng. ClockSkew mặc định của .NET là 5 PHÚT, dài bằng
                    // cả đời access token của realm này — tức token hết hạn vẫn
                    // xài được thêm 5 phút nữa. Siết còn 30 giây.
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromSeconds(30),
                    RequireExpirationTime = true,

                    // Thuật toán: chỉ nhận RS256. Không khoá lại thì token ký
                    // bằng "alg: none" hay HMAC với khoá đoán được có cửa lọt.
                    ValidAlgorithms = [SecurityAlgorithms.RsaSha256],

                    NameClaimType = "preferred_username",
                    RoleClaimType = "roles",
                };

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

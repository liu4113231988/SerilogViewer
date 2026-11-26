using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Data.Sqlite;
using Serilog.Ui.Core.Extensions;
using Serilog.Ui.MsSqlServerProvider.Extensions;
using Serilog.Ui.PostgreSqlProvider.Extensions;
using Serilog.Ui.PostgreSqlProvider.Models;
using Serilog.Ui.SqliteDataProvider.Extensions;
using Serilog.Ui.Web.Extensions;
using SerilogViewer.Authentication;

namespace SerilogViewer.Extensions;

internal static class ServiceCollectionExtensions
{
    internal static IServiceCollection AddSerilogViewer(
        this IServiceCollection services, IConfiguration configuration, string contentRootPath)
    {
        if (string.IsNullOrWhiteSpace(configuration["Auth:UserName"]) ||
            string.IsNullOrWhiteSpace(configuration["Auth:Password"]))
        {
            throw new InvalidOperationException("SerilogViewer: configure Auth:UserName and Auth:Password before starting.");
        }

        services.AddRazorPages();

        services
            .AddAuthentication(options =>
            {
                options.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
                options.DefaultChallengeScheme = CookieAuthenticationDefaults.AuthenticationScheme;
            })
            .AddCookie(options =>
            {
                options.LoginPath = "/login";
                options.LogoutPath = "/logout";
                options.AccessDeniedPath = "/login";
                options.SlidingExpiration = true;
            });

        services.AddSerilogUi(options =>
        {
            options.AddScopedSyncAuthFilter<CookieAuthenticatedUiFilter>();

            IConfigurationSection providers = configuration.GetSection("SerilogUi:Providers");
            var registered = 0;

            if (IsEnabled(providers, "SqlServer"))
            {
                options.UseSqlServer(opt => opt
                    .WithConnectionString(GetRequiredConnectionString(configuration, "MsSqlDefaultConnection"))
                    .WithTable(providers["SqlServer:TableName"] ?? "logs")
                    .WithSchema(providers["SqlServer:Schema"] ?? "dbo")
                    .WithCustomProviderName(providers["SqlServer:ProviderName"] ?? "SQL Server / logs"));
                registered++;
            }

            if (IsEnabled(providers, "PostgreSql"))
            {
                PostgreSqlSinkType sinkType = Enum.TryParse(
                    providers["PostgreSql:SinkType"],
                    ignoreCase: true,
                    out PostgreSqlSinkType parsed)
                    ? parsed
                    : PostgreSqlSinkType.SerilogSinksPostgreSQLAlternative;

                options.UseNpgSql(opt => opt
                    .WithConnectionString(GetRequiredConnectionString(configuration, "PostgreSqlDefaultConnection"))
                    .WithTable(providers["PostgreSql:TableName"] ?? "logs")
                    .WithSchema(providers["PostgreSql:Schema"] ?? "public")
                    .WithSinkType(sinkType)
                    .WithCustomProviderName(providers["PostgreSql:ProviderName"] ?? "PostgreSQL / logs"));
                registered++;
            }

            if (IsEnabled(providers, "Sqlite"))
            {
                var connectionString = GetReadOnlySqliteConnectionString(configuration, contentRootPath);
                options.UseSqliteServer(opt => opt
                    .WithConnectionString(connectionString)
                    .WithTable(providers["Sqlite:TableName"] ?? "logs")
                    .WithCustomProviderName(providers["Sqlite:ProviderName"] ?? "SQLite / logs"));
                registered++;
            }

            if (registered == 0)
            {
                throw new InvalidOperationException(
                    "SerilogViewer: at least one provider must be enabled under SerilogUi:Providers.");
            }
        });

        return services;
    }

    private static bool IsEnabled(IConfigurationSection providers, string name)
        => providers.GetSection(name).GetValue<bool>("Enabled");

    private static string GetRequiredConnectionString(IConfiguration configuration, string name)
    {
        var connectionString = configuration.GetConnectionString(name);
        return !string.IsNullOrWhiteSpace(connectionString)
            ? connectionString
            : throw new InvalidOperationException($"SerilogViewer: configure ConnectionStrings:{name} for the enabled provider.");
    }

    private static string GetReadOnlySqliteConnectionString(IConfiguration configuration, string contentRootPath)
    {
        var connection = new SqliteConnectionStringBuilder(GetRequiredConnectionString(configuration, "SqliteDefaultConnection"));
        var dataSource = connection.DataSource;
        if (string.IsNullOrWhiteSpace(dataSource) || dataSource == ":memory:" || connection.Mode == SqliteOpenMode.Memory)
        {
            throw new InvalidOperationException("SerilogViewer: SqliteDefaultConnection must point to a SQLite database file.");
        }

        if (!dataSource.StartsWith("file:", StringComparison.Ordinal) &&
            !dataSource.StartsWith("|DataDirectory|", StringComparison.OrdinalIgnoreCase))
        {
            connection.DataSource = Path.GetFullPath(dataSource, contentRootPath);
        }

        connection.Mode = SqliteOpenMode.ReadOnly;
        return connection.ToString();
    }
}

using System.Data.Common;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Data.SqlClient;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Primitives;
using Npgsql;
using Serilog.Ui.Core;
using Serilog.Ui.Core.Models;

namespace SerilogViewer.Endpoints;

internal static class LogQuery
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    internal static async Task ExecuteAsync(HttpContext context)
    {
        var providers = context.RequestServices.GetRequiredService<AggregateDataProvider>();
        var parameters = new Dictionary<string, StringValues>(context.Request.Query, StringComparer.OrdinalIgnoreCase);
        var query = FetchLogsQuery.ParseQuery(parameters);

        if (!string.IsNullOrWhiteSpace(query.DatabaseKey))
        {
            if (!providers.Keys.Contains(query.DatabaseKey, StringComparer.Ordinal))
            {
                await Results.Problem(statusCode: StatusCodes.Status400BadRequest, title: "请选择已配置的日志数据源。")
                    .ExecuteAsync(context);
                return;
            }

            providers.SwitchToProvider(query.DatabaseKey);
        }

        object[] logs;
        int total;
        try
        {
            var result = await providers.FetchDataAsync(query, context.RequestAborted);
            logs = result.Item1.Cast<object>().ToArray();
            total = result.Item2;
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            return;
        }
        catch (Exception exception)
        {
            var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(LogQuery));
            logger.LogError(exception, "Failed to query logs. Trace identifier: {TraceId}", context.TraceIdentifier);
            await Results.Problem(
                statusCode: StatusCodes.Status500InternalServerError,
                title: GetErrorTitle(exception),
                extensions: new Dictionary<string, object?> { ["traceId"] = context.TraceIdentifier })
                .ExecuteAsync(context);
            return;
        }

        await context.Response.WriteAsJsonAsync(new { logs, total, query.Count, query.CurrentPage }, JsonOptions);
    }

    private static string GetErrorTitle(Exception exception) => exception switch
    {
        SqliteException { SqliteErrorCode: 14 } => "无法打开 SQLite 日志库。请检查数据库文件路径和读取权限。",
        SqliteException { SqliteErrorCode: 1 } sqlite when
            sqlite.Message.Contains("no such table", StringComparison.OrdinalIgnoreCase) ||
            sqlite.Message.Contains("no such column", StringComparison.OrdinalIgnoreCase) =>
            "SQLite 日志表或列不匹配。请检查日志表名称和 Serilog Sink 的列结构。",
        SqlException { Number: 207 or 208 } or
            PostgresException { SqlState: PostgresErrorCodes.UndefinedTable or PostgresErrorCodes.UndefinedColumn } =>
            "日志表或列不匹配。请检查表名、架构和 Serilog Sink 的列结构。",
        DbException or TimeoutException => "无法查询日志数据库。请检查数据库是否可达、连接配置和读取权限。",
        _ => "无法读取日志。请根据请求编号查看服务端日志。"
    };
}

using Serilog.Ui.Core;
using SerilogViewer.Endpoints;
using SerilogViewer.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSerilogViewer(builder.Configuration, builder.Environment.ContentRootPath);

var app = builder.Build();

var routePrefix = builder.Configuration["SerilogUi:RoutePrefix"] ?? "logs";
var logsPath = new PathString($"/{routePrefix}");
var apiPath = logsPath.Add("/api");

app.UseStaticFiles();
app.UseRouting();
app.UseAuthentication();

app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments(apiPath) && context.User.Identity?.IsAuthenticated != true)
    {
        await Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "请重新登录后查看日志。")
            .ExecuteAsync(context);
        return;
    }

    await next();
});

app.UseAuthorization();

app.MapGet($"{apiPath}/keys", (AggregateDataProvider providers) => Results.Json(providers.Keys)).RequireAuthorization();
app.MapGet($"{apiPath}/logs", LogQuery.ExecuteAsync).RequireAuthorization();

app.MapGet("/", RedirectToLogViewer);
if (!logsPath.Equals(new PathString("/log-viewer")))
{
    app.MapGet(logsPath.ToUriComponent(), RedirectToLogViewer);
}

app.MapGet($"{logsPath}/index.html", RedirectToLogViewer);
app.MapRazorPages();

app.Run();

static IResult RedirectToLogViewer(HttpContext context) =>
    Results.Redirect($"{context.Request.PathBase}/log-viewer{context.Request.QueryString}");

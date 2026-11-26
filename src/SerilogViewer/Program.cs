using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Serilog.Ui.Web.Extensions;
using SerilogViewer.Endpoints;
using SerilogViewer.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSerilogViewer(builder.Configuration, builder.Environment.ContentRootPath);

var app = builder.Build();

var routePrefix = builder.Configuration["SerilogUi:RoutePrefix"] ?? "logs";
var logsPath = new PathString($"/{routePrefix}");
var logsUrl = $"{logsPath}/";

app.UseStaticFiles();
app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();

app.Use(async (context, next) =>
{
    if (!context.Request.Path.StartsWithSegments(logsPath, out var remainingPath))
    {
        await next();
        return;
    }

    if (context.User.Identity?.IsAuthenticated != true)
    {
        if (remainingPath.StartsWithSegments("/api"))
        {
            await Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "请重新登录后查看日志。")
                .ExecuteAsync(context);
            return;
        }

        await context.ChallengeAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return;
    }

    if (HttpMethods.IsGet(context.Request.Method) &&
        (remainingPath.Equals("/api/logs") || remainingPath.Equals("/api/logs/")))
    {
        await LogQuery.ExecuteAsync(context);
        return;
    }

    await next();
});

app.UseSerilogUi(options => options
    .WithRoutePrefix(routePrefix)
    .WithHomeUrl("/")
    .WithExpandedDropdownsByDefault()
    .EnableAuthorizationOnAppRoutes()
    .InjectStylesheet("/viewer.css")
    .InjectJavascript("/viewer.js"));

app.MapGet("/", () => Results.Redirect(logsUrl));
app.MapRazorPages();

app.Run();

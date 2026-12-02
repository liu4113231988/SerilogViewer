using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace SerilogViewer.Pages;

[Authorize]
[ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
public sealed class LogViewerModel(IConfiguration configuration) : PageModel
{
    public string RoutePrefix => configuration["SerilogUi:RoutePrefix"] ?? "logs";
}

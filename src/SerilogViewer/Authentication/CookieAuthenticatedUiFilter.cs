using Serilog.Ui.Core.Interfaces;

namespace SerilogViewer.Authentication;

internal sealed class CookieAuthenticatedUiFilter(IHttpContextAccessor httpContextAccessor) : IUiAuthorizationFilter
{
    public bool Authorize() => httpContextAccessor.HttpContext?.User.Identity?.IsAuthenticated == true;
}

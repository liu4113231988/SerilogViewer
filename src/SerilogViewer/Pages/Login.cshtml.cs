using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using System.Security.Claims;

namespace SerilogViewer.Pages;

public sealed class LoginModel(IConfiguration configuration) : PageModel
{
    [BindProperty]
    public string? UserName { get; set; }

    [BindProperty]
    public string? Password { get; set; }

    public string ReturnUrl { get; private set; } = "/logs/";

    public string? ErrorMessage { get; private set; }

    public void OnGet(string? returnUrl = null) => ReturnUrl = NormalizeReturnUrl(returnUrl);

    public async Task<IActionResult> OnPostAsync(string? returnUrl = null)
    {
        ReturnUrl = NormalizeReturnUrl(returnUrl);

        if (string.IsNullOrWhiteSpace(UserName) || string.IsNullOrWhiteSpace(Password) ||
            UserName != configuration["Auth:UserName"] || Password != configuration["Auth:Password"])
        {
            ErrorMessage = "用户名或密码错误";
            return Page();
        }

        var claims = new List<Claim> { new(ClaimTypes.Name, UserName) };
        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);

        await HttpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            new ClaimsPrincipal(identity),
            new AuthenticationProperties { IsPersistent = true });

        return LocalRedirect(ReturnUrl);
    }

    private string NormalizeReturnUrl(string? returnUrl)
    {
        var prefix = configuration["SerilogUi:RoutePrefix"] ?? "logs";
        var home = $"/{prefix}/";

        return Url.IsLocalUrl(returnUrl) ? returnUrl : home;
    }
}

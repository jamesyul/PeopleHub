namespace PeopleHub.Core.Common;

/// <summary>
/// A business rule failure carrying an i18n code (e.g. <c>auth.invalid_credentials</c>) and an HTTP status.
/// The API returns the code in ProblemDetails; the UI translates it.
/// </summary>
public sealed class DomainException(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;

    public static DomainException NotFound(string code) => new(code, 404);
    public static DomainException Forbidden(string code = "auth.forbidden") => new(code, 403);
    public static DomainException Conflict(string code) => new(code, 409);
}

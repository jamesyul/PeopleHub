using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;

namespace PeopleHub.Api.Infrastructure;

/// <summary>Maps domain exceptions to ProblemDetails with a stable <c>code</c> the UI translates.</summary>
internal sealed class ApiExceptionHandler(ILogger<ApiExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        var (status, code) = exception switch
        {
            DomainException d => (d.Status, d.Code),
            DbUpdateConcurrencyException => (StatusCodes.Status409Conflict, "concurrency.conflict"),

            // SQL Server 547: a referenced id (manager, org, location...) does not exist.
            DbUpdateException { InnerException: Microsoft.Data.SqlClient.SqlException { Number: 547 } } =>
                (StatusCodes.Status400BadRequest, "db.reference_not_found"),

            // 2601/2627: a unique index caught a race (double check-in, same week submitted twice...).
            DbUpdateException { InnerException: Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 } } =>
                (StatusCodes.Status409Conflict, "concurrency.conflict"),
            InvalidOperationException { Message: var m } when m.Contains('.') && !m.Contains(' ') => (StatusCodes.Status409Conflict, m),
            _ => (0, null),
        };

        if (status == 0)
        {
            return false;
        }

        logger.LogWarning(exception, "Handled API exception {Code}", code);
        httpContext.Response.StatusCode = status;
        var problem = new ProblemDetails { Status = status, Title = code, Instance = httpContext.Request.Path };
        problem.Extensions["code"] = code;
        await httpContext.Response.WriteAsJsonAsync(problem, cancellationToken);
        return true;
    }
}

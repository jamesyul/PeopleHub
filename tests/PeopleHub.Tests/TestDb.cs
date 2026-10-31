using Microsoft.EntityFrameworkCore;
using PeopleHub.Core.Common;
using PeopleHub.Data;

namespace PeopleHub.Tests;

/// <summary>Contexts on the peoplehub-test Azure SQL database (Entra auth through the developer's az login).</summary>
public static class TestDb
{
    public const string Connection =
        "Server=tcp:peoplehub-sql-se-x5dtip.database.windows.net,1433;Database=peoplehub-test;" +
        "Authentication=Active Directory Default;Encrypt=True;Connect Timeout=60";

    public sealed class FixedUser(int? employeeId) : ICurrentUser
    {
        public int? EmployeeId { get; set; } = employeeId;
    }

    public static PeopleHubDbContext Create(AuditInterceptor? audit = null)
    {
        var builder = new DbContextOptionsBuilder<PeopleHubDbContext>().UseSqlServer(Connection);
        if (audit is not null)
        {
            builder.AddInterceptors(audit);
        }

        return new PeopleHubDbContext(builder.Options);
    }
}

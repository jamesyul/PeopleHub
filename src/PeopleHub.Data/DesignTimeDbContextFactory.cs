using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace PeopleHub.Data;

/// <summary>Used by `dotnet ef` only. Set PEOPLEHUB_DB to target another database (e.g. peoplehub-test).</summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<PeopleHubDbContext>
{
    public const string DefaultConnection =
        "Server=tcp:peoplehub-sql-se-x5dtip.database.windows.net,1433;Database=peoplehub-dev;" +
        "Authentication=Active Directory Default;Encrypt=True;Connect Timeout=60";

    public PeopleHubDbContext CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("PEOPLEHUB_DB") ?? DefaultConnection;
        var options = new DbContextOptionsBuilder<PeopleHubDbContext>()
            .UseSqlServer(connection, sql => sql.EnableRetryOnFailure())
            .Options;
        return new PeopleHubDbContext(options);
    }
}

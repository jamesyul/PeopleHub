using PeopleHub.Data.Absence;

namespace PeopleHub.Api.Absence;

/// <summary>Hourly: approved leaves whose start date has come become Active (employee OnLeave).</summary>
public sealed class LoaActivationService(IServiceScopeFactory scopes, ILogger<LoaActivationService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                var started = await scope.ServiceProvider.GetRequiredService<AbsenceService>().ActivateDueLeavesAsync(stoppingToken);
                if (started > 0)
                {
                    logger.LogInformation("Started {Count} leaves of absence", started);
                }
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogWarning(e, "Leave activation failed; retrying next hour");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}

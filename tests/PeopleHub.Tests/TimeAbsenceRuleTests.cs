using PeopleHub.Core.Absence;
using PeopleHub.Core.Time;

namespace PeopleHub.Tests;

/// <summary>Pure rules of F2: month lock, week start, absence day count.</summary>
public class TimeAbsenceRuleTests
{
    private static readonly DateOnly SeptemberDay = new(2026, 9, 15);

    [Fact]
    public void Month_is_editable_until_day_7_of_the_next_month_and_locked_from_day_8()
    {
        Assert.False(TimePeriods.IsLocked(SeptemberDay, new DateOnly(2026, 10, 7), null));
        Assert.True(TimePeriods.IsLocked(SeptemberDay, new DateOnly(2026, 10, 8), null));
        Assert.False(TimePeriods.IsLocked(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31), null));
    }

    [Fact]
    public void Hr_reopen_unlocks_the_month_until_the_given_date()
    {
        var today = new DateOnly(2026, 10, 20);
        Assert.False(TimePeriods.IsLocked(SeptemberDay, today, reopenedUntil: today));
        Assert.True(TimePeriods.IsLocked(SeptemberDay, today, reopenedUntil: today.AddDays(-1)));
    }

    [Fact]
    public void Week_starts_on_monday()
    {
        Assert.Equal(new DateOnly(2026, 10, 26), TimePeriods.WeekStartOf(new DateOnly(2026, 11, 1)));
        Assert.Equal(new DateOnly(2026, 10, 26), TimePeriods.WeekStartOf(new DateOnly(2026, 10, 26)));
    }

    [Fact]
    public void Working_days_skip_weekends_and_holidays_and_count_half_days()
    {
        var monday = new DateOnly(2026, 11, 2);
        var holidays = new Dictionary<DateOnly, bool> { [monday.AddDays(2)] = false, [monday.AddDays(3)] = true };

        Assert.Equal(3.5m, AbsenceDays.Count(monday, monday.AddDays(6), false, false, true, holidays));
        Assert.Equal(3m, AbsenceDays.Count(monday, monday.AddDays(6), true, false, true, holidays));
        Assert.Equal(0.5m, AbsenceDays.Count(monday, monday, true, true, true, holidays));
        Assert.Equal(0m, AbsenceDays.Count(monday.AddDays(5), monday.AddDays(6), false, false, true, holidays));
        Assert.Equal(7m, AbsenceDays.Count(monday, monday.AddDays(6), false, false, false, holidays));
    }
}

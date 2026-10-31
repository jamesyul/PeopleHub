using PeopleHub.Core.Common;
using PeopleHub.Core.Hcm;

namespace PeopleHub.Tests;

public class EffectiveDatingTests
{
    private static EmployeeAssignment Row(string from, string? to = null, int managerId = 1) => new()
    {
        EffectiveFrom = DateOnly.Parse(from),
        EffectiveTo = to is null ? null : DateOnly.Parse(to),
        ManagerId = managerId,
    };

    [Fact]
    public void Apply_closes_current_row_the_day_before_and_opens_new_one()
    {
        var current = Row("2024-01-01");
        var history = new List<EmployeeAssignment> { current };

        var added = EffectiveDating.Apply(history, Row("2026-11-01", managerId: 2));
        history.Add(added);

        Assert.Equal(DateOnly.Parse("2026-10-31"), current.EffectiveTo);
        Assert.Null(added.EffectiveTo);
        Assert.False(EffectiveDating.HasOverlap(history));
    }

    [Fact]
    public void Apply_rejects_a_change_before_an_existing_later_row()
    {
        var history = new List<EmployeeAssignment> { Row("2024-01-01", "2026-12-31"), Row("2027-01-01") };

        var ex = Assert.Throws<InvalidOperationException>(() => EffectiveDating.Apply(history, Row("2026-06-01")));
        Assert.Equal("effective_dating.later_row_exists", ex.Message);
    }

    [Fact]
    public void Future_dated_change_keeps_current_row_valid_until_then()
    {
        var current = Row("2024-01-01", managerId: 1);
        var history = new List<EmployeeAssignment> { current };
        history.Add(EffectiveDating.Apply(history, Row("2027-01-01", managerId: 2)));

        var today = history.AsQueryable().AsOf(DateOnly.Parse("2026-10-30")).Single();
        var later = history.AsQueryable().AsOf(DateOnly.Parse("2027-02-01")).Single();

        Assert.Equal(1, today.ManagerId);
        Assert.Equal(2, later.ManagerId);
    }

    [Fact]
    public void AsOf_includes_both_boundary_days()
    {
        var history = new List<EmployeeAssignment> { Row("2025-01-01", "2025-12-31") }.AsQueryable();

        Assert.Single(history.AsOf(DateOnly.Parse("2025-01-01")));
        Assert.Single(history.AsOf(DateOnly.Parse("2025-12-31")));
        Assert.Empty(history.AsOf(DateOnly.Parse("2026-01-01")));
    }

    [Fact]
    public void HasOverlap_detects_overlapping_rows()
    {
        Assert.True(EffectiveDating.HasOverlap([Row("2025-01-01", "2025-06-30"), Row("2025-06-30")]));
        Assert.False(EffectiveDating.HasOverlap([Row("2025-01-01", "2025-06-29"), Row("2025-06-30")]));
    }
}

using System.Linq.Expressions;

namespace PeopleHub.Core.Common;

public static class EffectiveDating
{
    /// <summary>Rows valid on <paramref name="date"/>. The only way screens read effective-dated tables.</summary>
    public static IQueryable<T> AsOf<T>(this IQueryable<T> query, DateOnly date)
        where T : class, IEffectiveDated =>
        query.Where(r => r.EffectiveFrom <= date && (r.EffectiveTo == null || r.EffectiveTo >= date));

    /// <summary>
    /// Close-and-insert. <paramref name="history"/> must already be filtered to one key (e.g. one employee).
    /// The row valid on the new row's start date is closed the day before; the new row is returned to be added.
    /// A change cannot start on or before an existing later row (correct that row first).
    /// </summary>
    public static T Apply<T>(IReadOnlyCollection<T> history, T newRow)
        where T : class, IEffectiveDated
    {
        var from = newRow.EffectiveFrom;

        if (history.Any(r => r.EffectiveFrom >= from))
        {
            throw new InvalidOperationException("effective_dating.later_row_exists");
        }

        var current = history.SingleOrDefault(r => r.EffectiveFrom < from && (r.EffectiveTo == null || r.EffectiveTo >= from));
        if (current is not null)
        {
            current.EffectiveTo = from.AddDays(-1);
        }

        newRow.EffectiveTo = null;
        return newRow;
    }

    /// <summary>True when two rows of the same key overlap (an invariant violation).</summary>
    public static bool HasOverlap<T>(IEnumerable<T> history)
        where T : IEffectiveDated
    {
        var ordered = history.OrderBy(r => r.EffectiveFrom).ToList();
        for (var i = 1; i < ordered.Count; i++)
        {
            var previousEnd = ordered[i - 1].EffectiveTo ?? DateOnly.MaxValue;
            if (previousEnd >= ordered[i].EffectiveFrom)
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>Expression form of <see cref="AsOf{T}"/> for use inside other queries (e.g. sub-selects).</summary>
    public static Expression<Func<T, bool>> ValidOn<T>(DateOnly date)
        where T : IEffectiveDated =>
        r => r.EffectiveFrom <= date && (r.EffectiveTo == null || r.EffectiveTo >= date);
}

// M7 - Weekly statistics.
//
// The numbers are calculated here, by ordinary code. The AI summary (M8) may
// explain these numbers in words, but it never calculates them.
//
// Rules (SRS FR-M7-01 to FR-M7-09):
//  - A task belongs to the week of its DUE DATE, not of its creation or completion.
//  - A week is Monday to Sunday (Europe/Istanbul); weekUtils.weekBounds checks the Monday.
//  - rate = completed / tasks due that week * 100, rounded to a whole percent.
//  - When there are no tasks, the rate is null. The screen shows "No tasks", never 0%.
//  - Nothing is stored: every request reads the current tasks, so a task marked done
//    or moved to another due date is reflected the next time the statistics are read.

const { all } = require("./dbAsync");

// Same list and order as the tasks table CHECK constraint.
const AREAS = ["Cognitive", "Language", "Social-Emotional", "Motor"];

function addDays(value, days) {
  const d = new Date(`${value}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// completed / tasks * 100 as a whole percent, or null when there are no tasks.
function completionRate(tasks, completed) {
  if (!tasks) return null;
  return Math.round((completed / tasks) * 100);
}

// rows: [{ development_area, tasks, completed }] as returned by the grouped query.
// Always returns all four areas in a fixed order, even when an area has no tasks.
function buildStats(rows) {
  const byArea = new Map(rows.map((r) => [r.development_area, r]));

  const areas = AREAS.map((area) => {
    const row = byArea.get(area);
    const tasks = row ? Number(row.tasks) : 0;
    const completed = row ? Number(row.completed) : 0;
    return { area, tasks, completed, rate: completionRate(tasks, completed) };
  });

  const tasks = areas.reduce((sum, a) => sum + a.tasks, 0);
  const completed = areas.reduce((sum, a) => sum + a.completed, 0);

  return {
    total: { tasks, completed, rate: completionRate(tasks, completed) },
    areas,
  };
}

// weekStart must already be a valid Monday (YYYY-MM-DD).
async function weeklyStats(db, childId, weekStart) {
  const weekEnd = addDays(weekStart, 7); // exclusive: the next Monday
  const rows = await all(
    db,
    `SELECT development_area,
            COUNT(*) AS tasks,
            SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS completed
     FROM tasks
     WHERE child_id = ? AND due_date >= ? AND due_date < ?
     GROUP BY development_area`,
    [childId, weekStart, weekEnd],
  );

  return {
    childId,
    weekStart,
    weekEnd: addDays(weekStart, 6), // the Sunday, for display
    ...buildStats(rows),
  };
}

module.exports = { AREAS, completionRate, buildStats, weeklyStats };

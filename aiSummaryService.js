const { canAccessChild, positiveId } = require("./eventService");
const { listEvents } = require("./eventRepository");
const { all } = require("./eventsDb");
const { weekBounds, weekDateBounds } = require("./weekUtils");

async function canRequestSummary(db, actor, childId) {
  if (actor?.role !== "parent" && actor?.role !== "specialist") return false;
  return canAccessChild(db, actor, childId);
}

// M3 and M4 weekly inputs; the higher-level service owns optional M5 integration.
async function loadWeeklySummaryInputs(db, actor, childId, weekStart) {
  const dates = weekDateBounds(weekStart);
  if (!positiveId(childId) || !dates) return { status: 400 };
  const id = Number(childId);
  if (!(await canRequestSummary(db, actor, id))) return { status: 403 };

  const events = await listEvents(db, id, actor, ...weekBounds(weekStart));
  // Unlike event timestamps, M4 due dates are local YYYY-MM-DD calendar dates.
  const tasks = await all(db, `
    SELECT id, title, development_area AS developmentArea, due_date AS dueDate, status
    FROM tasks
    WHERE child_id = ? AND due_date >= ? AND due_date < ?
    ORDER BY due_date, id
  `, [id, ...dates]);
  if (!(await canRequestSummary(db, actor, id))) return { status: 403 };
  return {
    status: 200,
    weekStart,
    events: events.map(({ id, title, startTime, endTime }) => ({ id, title, startTime, endTime })),
    tasks,
    sources: [
      ...events.map(({ id }) => ({ type: "event", id })),
      ...tasks.map(({ id }) => ({ type: "task", id })),
    ],
  };
}

module.exports = { canRequestSummary, loadWeeklySummaryInputs };

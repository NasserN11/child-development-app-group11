const sqlite3 = require("sqlite3");
const { run } = require("../eventsDb");
const { seed } = require("../seed");
const { loadWeeklySummaryInputs } = require("../aiSummaryService");

const week = "2026-11-23";
const weekStart = "2026-11-22T21:00:00.000Z";
const weekEnd = "2026-11-29T21:00:00.000Z";
const owner = { id: 1, role: "parent" };
const linked = { id: 2, role: "specialist" };
const unlinked = { id: 3, role: "specialist" };
const child = { id: 4, role: "child" };
const otherParent = { id: 5, role: "parent" };
let db;

beforeEach(async () => {
  db = new sqlite3.Database(":memory:");
  await seed(db, { demo: true, weekStart: week });
  await run(db, "INSERT INTO users (id, name, email, password_hash, role) VALUES (5, 'Other parent', 'p2@example.test', 'unused', 'parent'), (6, 'Other child', 'c2@example.test', 'unused', 'child')");
  await run(db, "INSERT INTO parent_child_links (parent_id, child_id) VALUES (5, 6)");
  await run(db, "DELETE FROM events");
  for (const [id, childId, creator, title, start, end] of [
    [101, 4, 1, "Previous week", "2026-11-22T20:59:00.000Z", "2026-11-22T21:15:00.000Z"],
    [102, 4, 1, "Monday start", weekStart, "2026-11-22T21:30:00.000Z"],
    [103, 4, 2, "Ends next week", "2026-11-29T20:59:00.000Z", "2026-11-29T21:30:00.000Z"],
    [104, 4, 1, "Next Monday", weekEnd, "2026-11-29T21:30:00.000Z"],
    [105, 6, 5, "Other child", weekStart, "2026-11-22T21:30:00.000Z"],
  ]) {
    await run(db, "INSERT INTO events (id, child_id, created_by, title, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)", [id, childId, creator, title, start, end]);
  }
  await run(db, "DELETE FROM tasks");
  for (const task of [
    [201, 4, 1, "Previous Sunday", "2026-11-22", "pending", null],
    [202, 4, 1, "This Monday", "2026-11-23", "done", "2026-11-30T09:00:00Z"],
    [203, 4, 2, "This Sunday", "2026-11-29", "pending", null],
    [204, 4, 2, "Next Monday", "2026-11-30", "pending", null],
    [205, 6, 5, "Other child", "2026-11-23", "done", "2026-11-23T09:00:00Z"],
  ]) {
    await run(db, `
      INSERT INTO tasks (id, child_id, assigned_by, title, development_area, due_date, status, completed_at)
      VALUES (?, ?, ?, ?, 'Motor', ?, ?, ?)
    `, task);
  }
});

afterEach(() => new Promise((resolve, reject) => db.close(err => err ? reject(err) : resolve())));

test.each([owner, linked])("returns only the selected child's week for the $role", async actor => {
  const result = await loadWeeklySummaryInputs(db, actor, 4, week);
  expect(result).toEqual({
    status: 200,
    weekStart: week,
    events: [
      { id: 102, title: "Monday start", startTime: weekStart, endTime: "2026-11-22T21:30:00.000Z" },
      { id: 103, title: "Ends next week", startTime: "2026-11-29T20:59:00.000Z", endTime: "2026-11-29T21:30:00.000Z" },
    ],
    tasks: [
      { id: 202, title: "This Monday", developmentArea: "Motor", dueDate: "2026-11-23", status: "done" },
      { id: 203, title: "This Sunday", developmentArea: "Motor", dueDate: "2026-11-29", status: "pending" },
    ],
    sources: [{ type: "event", id: 102 }, { type: "event", id: 103 }, { type: "task", id: 202 }, { type: "task", id: 203 }],
  });
});

test("reads the latest task status and assigns the next Monday to the following week", async () => {
  await run(db, "UPDATE tasks SET status = 'done' WHERE id = 203");
  const current = await loadWeeklySummaryInputs(db, owner, 4, week);
  expect(current.tasks.map(({ id, status }) => [id, status])).toEqual([[202, "done"], [203, "done"]]);
  const next = await loadWeeklySummaryInputs(db, owner, 4, "2026-11-30");
  expect(next.tasks.map(({ id }) => id)).toEqual([204]);
});

test.each([child, otherParent, unlinked])("rejects $role with ID $id", async actor => {
  await expect(loadWeeklySummaryInputs(db, actor, 4, week)).resolves.toEqual({ status: 403 });
});

test("rejects the same specialist after the child link is removed", async () => {
  await expect(loadWeeklySummaryInputs(db, linked, 4, week)).resolves.toMatchObject({ status: 200 });
  await run(db, "DELETE FROM specialist_links WHERE specialist_id = ? AND child_id = ?", [linked.id, child.id]);
  await expect(loadWeeklySummaryInputs(db, linked, 4, week)).resolves.toEqual({ status: 403 });
});

test.each([[4, "2026-11-24"], ["bad", week], [4, "2026-02-30"]])("rejects invalid child or week (%s, %s)", async (id, selectedWeek) => {
  await expect(loadWeeklySummaryInputs(db, owner, id, selectedWeek)).resolves.toEqual({ status: 400 });
});

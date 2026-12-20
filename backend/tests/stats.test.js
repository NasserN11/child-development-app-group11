process.env.JWT_SECRET = "test-secret";

const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { app: realApp, db, requireAuth } = require("../app");
const { authorizeChildAccess } = require("../access");
const statsRouter = require("../routes/stats");
const { run, get, all } = require("../dbAsync");
const { buildStats, completionRate } = require("../statsService");
const { currentMonday } = require("../weekUtils");

// ---------------------------------------------------------------------------
// 1. The calculation on its own (no database, no HTTP)
// ---------------------------------------------------------------------------
describe("completionRate", () => {
  test("3 of 5 completed is 60%", () => {
    expect(completionRate(5, 3)).toBe(60);
  });

  test("rounds to a whole percent (2 of 3 is 67%, 1 of 3 is 33%, 1 of 8 is 13%)", () => {
    expect(completionRate(3, 2)).toBe(67);
    expect(completionRate(3, 1)).toBe(33);
    expect(completionRate(8, 1)).toBe(13);
  });

  test("0 of 4 is 0% and 4 of 4 is 100%", () => {
    expect(completionRate(4, 0)).toBe(0);
    expect(completionRate(4, 4)).toBe(100);
  });

  test("no tasks gives null, never 0% and never a division by zero", () => {
    expect(completionRate(0, 0)).toBeNull();
  });
});

describe("buildStats", () => {
  test("always lists the four areas in a fixed order, even with no rows", () => {
    const stats = buildStats([]);
    expect(stats.areas.map((a) => a.area)).toEqual(["Cognitive", "Language", "Social-Emotional", "Motor"]);
    expect(stats.total).toEqual({ tasks: 0, completed: 0, rate: null });
    expect(stats.areas.every((a) => a.rate === null)).toBe(true);
  });

  test("totals add up the areas: Language 2/3 and Motor 1/2 give 3/5 = 60%", () => {
    const stats = buildStats([
      { development_area: "Language", tasks: 3, completed: 2 },
      { development_area: "Motor", tasks: 2, completed: 1 },
    ]);
    expect(stats.total).toEqual({ tasks: 5, completed: 3, rate: 60 });
    expect(stats.areas.find((a) => a.area === "Language")).toMatchObject({ tasks: 3, completed: 2, rate: 67 });
    expect(stats.areas.find((a) => a.area === "Motor")).toMatchObject({ tasks: 2, completed: 1, rate: 50 });
    expect(stats.areas.find((a) => a.area === "Cognitive").rate).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 2. The route, with real accounts in the test database
// ---------------------------------------------------------------------------
const EMAILS = [
  "stats-parent@test.example",
  "stats-other-parent@test.example",
  "stats-specialist@test.example",
  "stats-unlinked@test.example",
  "stats-child@test.example",
  "stats-other-child@test.example",
];

let parent, otherParent, specialist, unlinked, child, otherChild;

// The statistics route is tested on its own small Express app, built from the same
// parts the main app uses (requireAuth, authorizeChildAccess, the stats router).
// This way the tests do not depend on how or where app.js mounts the route.
// Task changes (marking done, moving a due date) go through the real app.
const statsApp = express();
statsApp.use(express.json());
statsApp.use("/api/children/:childId/stats", requireAuth, authorizeChildAccess(db), statsRouter(db));

// Far in the future so no seeded or other test data can fall in these weeks.
// 2033-01-03 and 2033-01-10 are Mondays.
const WEEK = "2033-01-03";
const NEXT_WEEK = "2033-01-10";

function tokenFor(user) {
  return jwt.sign({ id: user.id, role: user.role }, "test-secret", { expiresIn: "1h" });
}

function call(method, url, user, body) {
  const target = url.includes("/stats") ? statsApp : realApp;
  const req = request(target)[method](url);
  if (user) req.set("Authorization", `Bearer ${tokenFor(user)}`);
  return body ? req.send(body) : req;
}

const stats = (user, childUser, weekStart) =>
  call("get", `/api/children/${childUser.id}/stats${weekStart ? `?weekStart=${weekStart}` : ""}`, user);

async function makeUser(name, email, role) {
  await run(db, "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, 'not-used', ?)", [name, email, role]);
  return get(db, "SELECT id, role FROM users WHERE email = ?", [email]);
}

async function waitForTables() {
  for (let i = 0; i < 40; i++) {
    const rows = await all(
      db,
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('specialist_links', 'parent_child_links', 'tasks')",
    );
    if (rows.length === 3) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("tables were not created");
}

function addTask(childUser, assigner, area, dueDate, status = "pending") {
  return run(
    db,
    `INSERT INTO tasks (child_id, assigned_by, title, description, development_area, due_date, status, completed_at)
     VALUES (?, ?, 'STATS task', '', ?, ?, ?, ?)`,
    [childUser.id, assigner.id, area, dueDate, status, status === "done" ? "2033-01-01T10:00:00.000Z" : null],
  );
}

async function cleanUp() {
  const marks = EMAILS.map(() => "?").join(",");
  const ids = (await all(db, `SELECT id FROM users WHERE email IN (${marks})`, EMAILS)).map((r) => r.id);
  if (ids.length) {
    const q = ids.map(() => "?").join(",");
    await run(db, `DELETE FROM tasks WHERE child_id IN (${q}) OR assigned_by IN (${q})`, [...ids, ...ids]);
    await run(db, `DELETE FROM specialist_links WHERE child_id IN (${q}) OR specialist_id IN (${q})`, [...ids, ...ids]);
    await run(db, `DELETE FROM parent_child_links WHERE child_id IN (${q}) OR parent_id IN (${q})`, [...ids, ...ids]);
    await run(db, `DELETE FROM users WHERE id IN (${q})`, ids);
  }
}

beforeAll(async () => {
  await waitForTables();
  await cleanUp(); // in case an earlier run was interrupted

  parent = await makeUser("Stats Parent", EMAILS[0], "parent");
  otherParent = await makeUser("Stats Other Parent", EMAILS[1], "parent");
  specialist = await makeUser("Stats Specialist", EMAILS[2], "specialist");
  unlinked = await makeUser("Stats Unlinked", EMAILS[3], "specialist");
  child = await makeUser("Stats Child", EMAILS[4], "child");
  otherChild = await makeUser("Stats Other Child", EMAILS[5], "child");

  await run(db, "INSERT INTO parent_child_links (child_id, parent_id) VALUES (?, ?)", [child.id, parent.id]);
  await run(db, "INSERT INTO parent_child_links (child_id, parent_id) VALUES (?, ?)", [otherChild.id, otherParent.id]);
  await run(
    db,
    "INSERT INTO specialist_links (parent_id, child_id, specialist_id, specialist_type) VALUES (?, ?, ?, 'psychologist')",
    [parent.id, child.id, specialist.id],
  );

  // The week 2033-01-03 .. 2033-01-09: Language 2 of 3 done, Motor 1 of 2 done => 3 of 5 = 60%
  await addTask(child, parent, "Language", "2033-01-03", "done"); // Monday: first day of the week
  await addTask(child, parent, "Language", "2033-01-06", "done");
  await addTask(child, specialist, "Language", "2033-01-09"); // Sunday: last day of the week
  await addTask(child, parent, "Motor", "2033-01-04", "done");
  await addTask(child, parent, "Motor", "2033-01-05");
  // Outside the week, so they must not be counted
  await addTask(child, parent, "Cognitive", "2033-01-10", "done"); // the next Monday
  await addTask(child, parent, "Cognitive", "2032-12-31");         // the Friday before
  // Another child, same week: must not leak in
  await addTask(otherChild, otherParent, "Social-Emotional", "2033-01-05", "done");
});

afterAll(async () => {
  await cleanUp();
  await new Promise((resolve) => db.close(resolve));
});

describe("GET /api/children/:childId/stats - calculation", () => {
  test("returns 3 of 5 = 60%, with Language 2/3 = 67% and Motor 1/2 = 50%", async () => {
    const res = await stats(parent, child, WEEK);
    expect(res.status).toBe(200);
    expect(res.body.childId).toBe(child.id);
    expect(res.body.weekStart).toBe(WEEK);
    expect(res.body.weekEnd).toBe("2033-01-09");
    expect(res.body.total).toEqual({ tasks: 5, completed: 3, rate: 60 });

    const byArea = Object.fromEntries(res.body.areas.map((a) => [a.area, a]));
    expect(byArea.Language).toEqual({ area: "Language", tasks: 3, completed: 2, rate: 67 });
    expect(byArea.Motor).toEqual({ area: "Motor", tasks: 2, completed: 1, rate: 50 });
  });

  test("an area with no tasks has a null rate, and so does an empty week", async () => {
    const res = await stats(parent, child, WEEK);
    const byArea = Object.fromEntries(res.body.areas.map((a) => [a.area, a]));
    expect(byArea.Cognitive).toEqual({ area: "Cognitive", tasks: 0, completed: 0, rate: null });
    expect(byArea["Social-Emotional"].rate).toBeNull();

    const empty = await stats(parent, child, "2033-06-06"); // a Monday with no tasks
    expect(empty.status).toBe(200);
    expect(empty.body.total).toEqual({ tasks: 0, completed: 0, rate: null });
    expect(empty.body.areas.every((a) => a.rate === null)).toBe(true);
  });

  test("a task is counted in the week of its due date: Monday and Sunday are in, the next Monday is out", async () => {
    const thisWeek = await stats(parent, child, WEEK);
    expect(thisWeek.body.total.tasks).toBe(5); // includes 2033-01-03 and 2033-01-09, excludes 2033-01-10

    const nextWeek = await stats(parent, child, NEXT_WEEK);
    expect(nextWeek.body.total).toEqual({ tasks: 1, completed: 1, rate: 100 });
    expect(nextWeek.body.areas.find((a) => a.area === "Cognitive").rate).toBe(100);
  });

  test("only this child's tasks are counted", async () => {
    const res = await stats(parent, child, WEEK);
    expect(res.body.areas.find((a) => a.area === "Social-Emotional").tasks).toBe(0);

    const other = await stats(otherParent, otherChild, WEEK);
    expect(other.body.total).toEqual({ tasks: 1, completed: 1, rate: 100 });
  });

  test("uses the current week when weekStart is left out", async () => {
    const res = await stats(parent, child);
    expect(res.status).toBe(200);
    expect(res.body.weekStart).toBe(currentMonday());
  });
});

describe("GET /api/children/:childId/stats - statistics follow task changes", () => {
  test("marking a task done raises the rate (FR-M7-08)", async () => {
    const created = await call("post", `/api/children/${child.id}/tasks`, parent, {
      title: "STATS new task", development_area: "Social-Emotional", due_date: "2033-02-08", // week of 2033-02-07
    });
    expect(created.status).toBe(201);

    const before = await stats(parent, child, "2033-02-07");
    expect(before.body.total).toEqual({ tasks: 1, completed: 0, rate: 0 });

    const done = await call("patch", `/api/children/${child.id}/tasks/${created.body.id}`, child, { status: "done" });
    expect(done.status).toBe(200);

    const after = await stats(parent, child, "2033-02-07");
    expect(after.body.total).toEqual({ tasks: 1, completed: 1, rate: 100 });
    expect(after.body.areas.find((a) => a.area === "Social-Emotional").rate).toBe(100);
  });

  test("changing the due date moves the task from one week to the other (FR-M7-09)", async () => {
    const created = await call("post", `/api/children/${child.id}/tasks`, parent, {
      title: "STATS moving task", development_area: "Cognitive", due_date: "2033-03-08", // week of 2033-03-07
    });
    expect(created.status).toBe(201);

    expect((await stats(parent, child, "2033-03-07")).body.total.tasks).toBe(1);
    expect((await stats(parent, child, "2033-03-14")).body.total.tasks).toBe(0);

    const moved = await call("patch", `/api/children/${child.id}/tasks/${created.body.id}`, parent, { due_date: "2033-03-15" });
    expect(moved.status).toBe(200);

    expect((await stats(parent, child, "2033-03-07")).body.total).toEqual({ tasks: 0, completed: 0, rate: null });
    expect((await stats(parent, child, "2033-03-14")).body.total.tasks).toBe(1);
  });
});

describe("GET /api/children/:childId/stats - access control", () => {
  test("rejects a request without a token (401)", async () => {
    const res = await stats(null, child, WEEK);
    expect(res.status).toBe(401);
  });

  test("the owning parent and a linked specialist can read the statistics (200)", async () => {
    expect((await stats(parent, child, WEEK)).status).toBe(200);
    expect((await stats(specialist, child, WEEK)).status).toBe(200);
  });

  test("the child cannot read statistics, not even their own (403)", async () => {
    const res = await stats(child, child, WEEK);
    expect(res.status).toBe(403);
    expect(res.body.total).toBeUndefined();
  });

  test("an unlinked specialist and a parent who does not own the child are rejected (403)", async () => {
    expect((await stats(unlinked, child, WEEK)).status).toBe(403);
    expect((await stats(otherParent, child, WEEK)).status).toBe(403);
  });

  test("a specialist loses access right after being unlinked, even with a valid token", async () => {
    expect((await stats(specialist, child, WEEK)).status).toBe(200);

    await run(db, "DELETE FROM specialist_links WHERE child_id = ? AND specialist_id = ?", [child.id, specialist.id]);
    expect((await stats(specialist, child, WEEK)).status).toBe(403);

    await run(
      db,
      "INSERT INTO specialist_links (parent_id, child_id, specialist_id, specialist_type) VALUES (?, ?, ?, 'psychologist')",
      [parent.id, child.id, specialist.id],
    );
  });

  test("rejects an invalid child id (400)", async () => {
    const res = await call("get", `/api/children/abc/stats?weekStart=${WEEK}`, parent);
    expect(res.status).toBe(400);
  });
});

describe("GET /api/children/:childId/stats - weekStart validation", () => {
  test.each([
    ["a date that is not a Monday", "2033-01-04"],
    ["text", "tomorrow"],
    ["an impossible date", "2033-02-30"],
    ["a date in the wrong format", "03-01-2033"],
    ["an empty value", ""],
  ])("rejects %s (400)", async (_label, value) => {
    const res = await call("get", `/api/children/${child.id}/stats?weekStart=${encodeURIComponent(value)}`, parent);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Monday/);
  });
});

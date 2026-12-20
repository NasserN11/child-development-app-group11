const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sqlite3 = require("sqlite3");
const request = require("supertest");
const { seed } = require("../seed");
const { all, get, run } = require("../dbAsync");
const { createObservationsTable } = require("../observationsDb");
const { listObservations } = require("../observationRepository");

// This file never opens backend/database.sqlite. Finish fixture writes before
// loading the real app, whose schema initialization uses another connection.
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "team11-m5-"));
const databasePath = path.join(directory, "observations.sqlite");
const previousDatabasePath = process.env.DATABASE_PATH;
const previousJwtSecret = process.env.JWT_SECRET;
const observationDate = "2026-12-21";
const validObservation = {
  observationDate,
  content: "Synthetic observation: took turns during a puzzle activity.",
};
const accounts = {};
let app;
let db;

function close(connection) {
  return new Promise((resolve, reject) => connection.close(error => error ? reject(error) : resolve()));
}

function endpoint(childId = accounts.child.user.id) {
  return `/api/children/${childId}/observations`;
}

function as(actor, method, url = endpoint(), body) {
  const operation = request(app)[method](url);
  if (actor) operation.set("Authorization", `Bearer ${accounts[actor].token}`);
  return body === undefined ? operation : operation.send(body);
}

async function create(actor = "specialist1", body = validObservation, childId) {
  const response = await as(actor, "post", endpoint(childId), body);
  expect(response.status).toBe(201);
  return response.body;
}

async function stored(id) {
  return get(db, "SELECT * FROM observations WHERE id = ?", [id]);
}

beforeAll(async () => {
  process.env.DATABASE_PATH = databasePath;
  process.env.JWT_SECRET = "m5-observations-integration-secret";
  const fixtures = new sqlite3.Database(databasePath);
  try {
    await seed(fixtures, { demo: true, weekStart: observationDate });
    for (const [name, email, role] of [
      ["Other Parent", "m5-parent@test.example", "parent"],
      ["Other Child", "m5-child@test.example", "child"],
      ["Unlinked Specialist", "m5-unlinked@test.example", "specialist"],
    ]) {
      await run(fixtures, `INSERT INTO users (name, email, password_hash, role)
        SELECT ?, ?, password_hash, ? FROM users WHERE email = 'parent@example.com'`, [name, email, role]);
    }
    const parent = await get(fixtures, "SELECT id FROM users WHERE email = 'parent@example.com'");
    const child = await get(fixtures, "SELECT id FROM users WHERE email = 'child@example.com'");
    const otherParent = await get(fixtures, "SELECT id FROM users WHERE email = 'm5-parent@test.example'");
    const otherChild = await get(fixtures, "SELECT id FROM users WHERE email = 'm5-child@test.example'");
    await run(fixtures, "INSERT INTO parent_child_links (child_id, parent_id) VALUES (?, ?)", [otherChild.id, otherParent.id]);
    for (const [email, childId, parentId] of [
      ["specialist2@example.com", child.id, parent.id],
      ["specialist1@example.com", otherChild.id, otherParent.id],
    ]) {
      const specialist = await get(fixtures, "SELECT id FROM users WHERE email = ?", [email]);
      await run(fixtures, `INSERT INTO specialist_links
        (parent_id, child_id, specialist_id, specialist_type) VALUES (?, ?, ?, 'Psychologist')`,
      [parentId, childId, specialist.id]);
    }
  } finally {
    await close(fixtures);
  }

  ({ app, db } = require("../app"));
  for (const [name, email] of Object.entries({
    parent: "parent@example.com",
    specialist1: "specialist1@example.com",
    specialist2: "specialist2@example.com",
    child: "child@example.com",
    otherParent: "m5-parent@test.example",
    otherChild: "m5-child@test.example",
    unlinked: "m5-unlinked@test.example",
  })) {
    const login = await request(app).post("/api/auth/login").send({ email, password: "password123" });
    expect(login.status).toBe(200);
    accounts[name] = login.body;
  }
});

beforeEach(async () => {
  await run(db, "DELETE FROM observations");
  // Revocation tests remove only specialist2's test relationship. Restore that
  // fixture for the next independent test without changing specialist1's link.
  await run(db, `INSERT OR IGNORE INTO specialist_links
    (parent_id, child_id, specialist_id, specialist_type) VALUES (?, ?, ?, 'Psychologist')`,
  [accounts.parent.user.id, accounts.child.user.id, accounts.specialist2.user.id]);
});

afterAll(async () => {
  try {
    if (db) await close(db);
  } finally {
    if (previousDatabasePath === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = previousDatabasePath;
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
    const resolvedDirectory = path.resolve(directory);
    const temporaryRoot = path.resolve(os.tmpdir()) + path.sep;
    if (!resolvedDirectory.startsWith(temporaryRoot) || !path.basename(resolvedDirectory).startsWith("team11-m5-")) {
      throw new Error("Refusing to remove a directory outside the M5 temporary fixture");
    }
    fs.rmSync(resolvedDirectory, { recursive: true, force: true });
  }
});

describe("M5 - Observation creation, listing and editing (FR-M5-01/02/03/04/06)", () => {
  test("owners and linked specialists receive an empty list when no observations exist", async () => {
    for (const actor of ["parent", "specialist1", "specialist2"]) {
      const response = await as(actor, "get");
      expect(response.status).toBe(200);
      expect(response.body).toEqual([]);
    }
  });

  test("a linked specialist creates a dated observation with server-owned identity and timestamps", async () => {
    const created = await create();
    expect(created).toEqual({
      id: expect.any(Number),
      childId: accounts.child.user.id,
      authorId: accounts.specialist1.user.id,
      authorName: "Specialist One",
      observationDate,
      content: validObservation.content,
      createdAt: expect.any(String),
      updatedAt: null,
      edited: false,
    });
    expect(Number.isFinite(Date.parse(created.createdAt))).toBe(true);
    expect(await stored(created.id)).toMatchObject({
      child_id: accounts.child.user.id,
      author_id: accounts.specialist1.user.id,
      observation_date: observationDate,
      content: validObservation.content,
      edited: 0,
    });
  });

  test("the owning parent and another linked specialist see the persisted observation", async () => {
    const created = await create();
    for (const actor of ["parent", "specialist1", "specialist2"]) {
      const response = await as(actor, "get");
      expect(response.status).toBe(200);
      expect(response.body).toEqual([created]);
    }
  });

  test("content is trimmed and apostrophes are stored as data", async () => {
    const content = "Synthetic note: the child said 'hello' and shared a toy.";
    const created = await create("specialist1", { observationDate, content: `  ${content}\n` });
    expect(created.content).toBe(content);
    expect((await stored(created.id)).content).toBe(content);
    expect((await all(db, "SELECT count(*) AS total FROM observations"))[0].total).toBe(1);
  });

  test("a real leap-day observation is accepted", async () => {
    const created = await create("specialist1", { ...validObservation, observationDate: "2024-02-29" });
    expect(created.observationDate).toBe("2024-02-29");
  });

  test("the 5000-character content boundary is accepted on creation and editing", async () => {
    const created = await create("specialist1", { observationDate, content: "a".repeat(5000) });
    expect(created.content).toHaveLength(5000);
    const edited = await as("specialist1", "patch", `${endpoint()}/${created.id}`, { content: "b".repeat(5000) });
    expect(edited.status).toBe(200);
    expect(edited.body.content).toBe("b".repeat(5000));
  });

  test("the authorized author edits content and the edited state is visible to the parent", async () => {
    const created = await create();
    const content = "Synthetic update: completed the puzzle with another child.";
    const response = await as("specialist1", "patch", `${endpoint()}/${created.id}`, { content });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      ...created, content, edited: true, updatedAt: expect.any(String),
    });
    expect(Date.parse(response.body.updatedAt)).toBeGreaterThanOrEqual(Date.parse(created.createdAt));
    const listed = await as("parent", "get");
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual([response.body]);
    expect(await stored(created.id)).toMatchObject({
      content, edited: 1, author_id: created.authorId,
      child_id: created.childId, observation_date: created.observationDate,
    });
  });

  test("a different linked specialist cannot edit the author's observation", async () => {
    const created = await create();
    const before = await stored(created.id);
    const response = await as("specialist2", "patch", `${endpoint()}/${created.id}`, { content: "Not my observation" });
    expect(response.status).toBe(403);
    expect(await stored(created.id)).toEqual(before);
  });

  test("an owning parent can read but cannot create or edit observations", async () => {
    const created = await create();
    const before = await stored(created.id);
    expect((await as("parent", "post", endpoint(), validObservation)).status).toBe(403);
    expect((await as("parent", "patch", `${endpoint()}/${created.id}`, { content: "Parent edit" })).status).toBe(403);
    expect(await stored(created.id)).toEqual(before);
    expect((await all(db, "SELECT count(*) AS total FROM observations"))[0].total).toBe(1);
  });

  test("listing and editing stay scoped to the selected child", async () => {
    const created = await create();
    const otherEndpoint = endpoint(accounts.otherChild.user.id);
    // specialist1 has a legitimate link to both children, so this exercises
    // row scoping after authorization rather than an unrelated 403 branch.
    const listed = await as("specialist1", "get", otherEndpoint);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual([]);
    expect((await as("specialist1", "patch", `${otherEndpoint}/${created.id}`, { content: "Wrong child" })).status).toBe(404);
    expect((await as("specialist1", "patch", `${endpoint()}/999999`, { content: "Missing row" })).status).toBe(404);
    expect((await stored(created.id)).content).toBe(validObservation.content);
  });
});

describe("M5 - Authentication, child isolation and access revocation (FR-M5-05/07)", () => {
  test("all observation endpoints reject unauthenticated requests", async () => {
    const created = await create();
    for (const [method, url, body] of [
      ["get", endpoint()], ["post", endpoint(), validObservation],
      ["patch", `${endpoint()}/${created.id}`, { content: "Anonymous edit" }],
    ]) expect((await as(null, method, url, body)).status).toBe(401);
    expect((await stored(created.id)).content).toBe(validObservation.content);
  });

  test.each(["child", "otherParent", "unlinked"])("%s cannot read, create or edit the child's observations", async actor => {
    const created = await create();
    const before = await stored(created.id);
    expect((await as(actor, "get")).status).toBe(403);
    expect((await as(actor, "post", endpoint(), validObservation)).status).toBe(403);
    expect((await as(actor, "patch", `${endpoint()}/${created.id}`, { content: "Unauthorized edit" })).status).toBe(403);
    expect(await stored(created.id)).toEqual(before);
    expect((await all(db, "SELECT count(*) AS total FROM observations"))[0].total).toBe(1);
  });

  test("unlinking immediately revokes the same valid JWT without deleting its observations", async () => {
    const created = await create("specialist2");
    const before = await stored(created.id);
    const specialistToken = accounts.specialist2.token;
    const links = await as("parent", "get", `/api/children/${accounts.child.user.id}/specialists`);
    expect(links.status).toBe(200);
    const target = links.body.specialists.find(link => link.specialistId === accounts.specialist2.user.id);
    const originalSpecialist = links.body.specialists.find(link => link.specialistId === accounts.specialist1.user.id);
    expect(target).toBeDefined();
    expect(originalSpecialist).toBeDefined();
    expect((await as("specialist2", "get")).status).toBe(200);

    const unlinked = await as("parent", "delete", `/api/specialist-links/${target.linkId}`);
    expect(unlinked.status).toBe(200);
    // These are the first observation requests after unlinking: no new login,
    // delayed retry or replacement token can mask the authorization result.
    expect((await as("specialist2", "get")).status).toBe(403);
    expect((await as("specialist2", "patch", `${endpoint()}/${created.id}`, { content: "Revoked edit" })).status).toBe(403);
    expect((await as("specialist2", "post", endpoint(), validObservation)).status).toBe(403);
    const authenticated = await as("specialist2", "get", "/api/me");
    expect(authenticated.status).toBe(200);
    expect(authenticated.body.id).toBe(accounts.specialist2.user.id);
    expect(accounts.specialist2.token).toBe(specialistToken);
    expect(await stored(created.id)).toEqual(before);
    const parentList = await as("parent", "get");
    expect(parentList.status).toBe(200);
    expect(parentList.body).toEqual([created]);
    expect((await as("specialist1", "get")).body).toEqual([created]);
    const remainingLinks = await as("parent", "get", `/api/children/${accounts.child.user.id}/specialists`);
    expect(remainingLinks.body.specialists).toContainEqual(originalSpecialist);
    expect(remainingLinks.body.specialists.some(link => link.linkId === target.linkId)).toBe(false);
  });
});

describe("M5 - Request validation", () => {
  test.each(["invalid", "-1", "1.5", "9007199254740992", "1e2", "0x4"])("rejects invalid child id %s", async childId => {
    const url = endpoint(childId);
    expect((await as("specialist1", "get", url)).status).toBe(400);
    expect((await as("specialist1", "post", url, validObservation)).status).toBe(400);
    expect((await as("specialist1", "patch", `${url}/1`, { content: "Invalid child" })).status).toBe(400);
    expect(await all(db, "SELECT id FROM observations")).toEqual([]);
  });

  test.each(["invalid", "-1", "1.5", "9007199254740992", "1e2", "0x4"])("rejects invalid observation id %s", async id => {
    const created = await create();
    expect((await as("specialist1", "patch", `${endpoint()}/${id}`, { content: "Invalid observation" })).status).toBe(400);
    expect((await stored(created.id)).content).toBe(validObservation.content);
  });

  test.each(["2026-02-30", "2026-13-01", "2026-12-21T12:00:00Z", "21/12/2026", "", null, "0000-01-01"])("rejects invalid observation date %p", async date => {
    const response = await as("specialist1", "post", endpoint(), { ...validObservation, observationDate: date });
    expect(response.status).toBe(400);
    expect(await all(db, "SELECT id FROM observations")).toEqual([]);
  });

  const invalidContent = ["", " \n\t ", null, 23, "x".repeat(5001)];
  test.each(invalidContent)("rejects invalid creation content %#", async content => {
    const response = await as("specialist1", "post", endpoint(), { observationDate, content });
    expect(response.status).toBe(400);
    expect(await all(db, "SELECT id FROM observations")).toEqual([]);
  });

  test.each(invalidContent)("rejects invalid editing content %# without changing the row", async content => {
    const created = await create();
    const before = await stored(created.id);
    expect((await as("specialist1", "patch", `${endpoint()}/${created.id}`, { content })).status).toBe(400);
    expect(await stored(created.id)).toEqual(before);
  });

  test.each([{}, { observationDate }, { content: "Missing date" }, [], null])("rejects incomplete or non-object creation bodies %#", async body => {
    expect((await as("specialist1", "post", endpoint(), body)).status).toBe(400);
    expect(await all(db, "SELECT id FROM observations")).toEqual([]);
  });

  test.each(["authorId", "childId", "id", "edited", "createdAt", "unexpected"])("rejects protected or unknown creation field %s", async field => {
    const response = await as("specialist1", "post", endpoint(), { ...validObservation, [field]: 999 });
    expect(response.status).toBe(400);
    expect(await all(db, "SELECT id FROM observations")).toEqual([]);
  });

  test.each(["authorId", "childId", "id", "observationDate", "edited", "createdAt", "updatedAt"])("rejects protected editing field %s", async field => {
    const created = await create();
    const before = await stored(created.id);
    const response = await as("specialist1", "patch", `${endpoint()}/${created.id}`, {
      content: "Attempt to alter protected fields", [field]: field === "observationDate" ? "2026-12-22" : 999,
    });
    expect(response.status).toBe(400);
    expect(await stored(created.id)).toEqual(before);
  });

  test("rejects an empty editing body without setting the edited flag", async () => {
    const created = await create();
    const before = await stored(created.id);
    expect((await as("specialist1", "patch", `${endpoint()}/${created.id}`, {})).status).toBe(400);
    expect(await stored(created.id)).toEqual(before);
  });
});

describe("M5 - Persistence, schema and authorized weekly data access", () => {
  test("schema initialization is idempotent on an existing database and preserves previous module records", async () => {
    const legacy = new sqlite3.Database(":memory:");
    try {
      await seed(legacy, { demo: true, weekStart: observationDate });
      await run(legacy, "DROP TABLE observations");
      const beforeUsers = await all(legacy, "SELECT * FROM users ORDER BY id");
      const beforeTasks = await all(legacy, "SELECT * FROM tasks ORDER BY id");
      const beforeEvents = await all(legacy, "SELECT * FROM events ORDER BY id");
      await createObservationsTable(legacy);
      await createObservationsTable(legacy);
      expect(await all(legacy, "SELECT * FROM users ORDER BY id")).toEqual(beforeUsers);
      expect(await all(legacy, "SELECT * FROM tasks ORDER BY id")).toEqual(beforeTasks);
      expect(await all(legacy, "SELECT * FROM events ORDER BY id")).toEqual(beforeEvents);
      expect(await all(legacy, "SELECT id FROM observations")).toEqual([]);
      expect(await all(legacy, "PRAGMA foreign_key_check")).toEqual([]);
    } finally {
      await close(legacy);
    }
  });

  test("foreign keys and indexes cover child/date retrieval and observation authors", async () => {
    const foreignKeys = await all(db, "PRAGMA foreign_key_list(observations)");
    expect(foreignKeys).toEqual(expect.arrayContaining([
      expect.objectContaining({ table: "users", from: "child_id", to: "id" }),
      expect.objectContaining({ table: "users", from: "author_id", to: "id" }),
    ]));
    const indexes = await all(db, "PRAGMA index_list(observations)");
    const columns = [];
    for (const index of indexes) {
      // Index names are schema-generated identifiers, not user input.
      columns.push((await all(db, "SELECT name FROM pragma_index_info(?) ORDER BY seqno", [index.name])).map(row => row.name));
    }
    expect(columns.some(index => index[0] === "child_id" && index[1] === "observation_date")).toBe(true);
    expect(columns.some(index => index[0] === "author_id")).toBe(true);
    expect(await all(db, "PRAGMA foreign_key_check")).toEqual([]);
  });

  test.each([
    ["child foreign key", { childId: 999999 }],
    ["author foreign key", { authorId: 999999 }],
    ["blank content", { content: " " }],
    ["edited flag", { edited: 2 }],
  ])("database constraints reject invalid %s", async (_, override) => {
    const values = {
      childId: accounts.child.user.id, authorId: accounts.specialist1.user.id,
      date: observationDate, content: "Synthetic database constraint fixture", edited: 0, ...override,
    };
    await expect(run(db, `INSERT INTO observations
      (child_id, author_id, observation_date, content, edited) VALUES (?, ?, ?, ?, ?)`,
    [values.childId, values.authorId, values.date, values.content, values.edited])).rejects.toMatchObject({ code: "SQLITE_CONSTRAINT" });
    expect(await all(db, "SELECT id FROM observations")).toEqual([]);
  });

  test("repeated seeding keeps saved observations and other existing module records", async () => {
    const created = await create();
    const before = await stored(created.id);
    const tasks = await all(db, "SELECT * FROM tasks ORDER BY id");
    await seed(db, { demo: true, weekStart: observationDate });
    await seed(db, { demo: true, weekStart: observationDate });
    expect(await stored(created.id)).toEqual(before);
    expect(await all(db, "SELECT * FROM tasks ORDER BY id")).toEqual(tasks);
  });

  test("saved observations survive closing and reinitializing the application database connection", async () => {
    const created = await create();
    await close(db);
    db = null;
    jest.resetModules();
    ({ app, db } = require("../app"));
    const parentList = await as("parent", "get");
    expect(parentList.status).toBe(200);
    expect(parentList.body).toEqual([created]);
    expect((await stored(created.id)).content).toBe(validObservation.content);
  });

  test("the reusable authorized reader includes start, excludes end, and scopes weekly rows to the child", async () => {
    const created = [];
    for (const date of ["2026-12-20", "2026-12-21", "2026-12-27", "2026-12-28"]) {
      created.push(await create("specialist1", { observationDate: date, content: `Synthetic weekly observation ${date}` }));
    }
    await create("specialist1", validObservation, accounts.otherChild.user.id);
    for (const actor of ["parent", "specialist2"]) {
      const selected = await listObservations(db, accounts[actor].user, accounts.child.user.id, {
        from: "2026-12-21", until: "2026-12-28",
      });
      expect(selected.map(row => row.id).sort((a, b) => a - b)).toEqual(created.slice(1, 3).map(row => row.id));
      expect(selected.every(row => row.childId === accounts.child.user.id)).toBe(true);
      expect((await listObservations(db, accounts[actor].user, accounts.child.user.id)).map(row => row.id).sort((a, b) => a - b))
        .toEqual(created.map(row => row.id));
    }
  });

  test.each(["child", "otherParent", "unlinked"])("the reusable reader rejects denied actor %s", async actor => {
    await create();
    await expect(listObservations(db, accounts[actor].user, accounts.child.user.id))
      .rejects.toMatchObject({ status: 403 });
  });

  test("the reusable reader rechecks a specialist relationship after unlinking", async () => {
    const created = await create("specialist2");
    expect(await listObservations(db, accounts.specialist2.user, accounts.child.user.id)).toEqual([created]);
    const link = await get(db, "SELECT id FROM specialist_links WHERE child_id = ? AND specialist_id = ?", [accounts.child.user.id, accounts.specialist2.user.id]);
    expect((await as("parent", "delete", `/api/specialist-links/${link.id}`)).status).toBe(200);
    await expect(listObservations(db, accounts.specialist2.user, accounts.child.user.id)).rejects.toMatchObject({ status: 403 });
    expect(await listObservations(db, accounts.parent.user, accounts.child.user.id)).toEqual([created]);
  });

  test.each([
    { from: "2026-12-21" }, { until: "2026-12-28" },
    { from: "2026-02-30", until: "2026-03-07" },
    { from: "2026-12-28", until: "2026-12-21" },
  ])("the reusable reader rejects invalid date range %#", async range => {
    await expect(listObservations(db, accounts.parent.user, accounts.child.user.id, range))
      .rejects.toMatchObject({ status: 400 });
  });
});

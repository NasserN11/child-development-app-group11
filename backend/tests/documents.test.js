process.env.JWT_SECRET = "test-secret";

const request = require("supertest");
const jwt = require("jsonwebtoken");
const { app, db } = require("../app");
const { run, get, all } = require("../dbAsync");

let parent, specialist1, specialist2, child, otherParent, otherChild;

function tokenFor(user) {
  return jwt.sign({ id: user.id, role: user.role }, "test-secret", { expiresIn: "1h" });
}

function call(method, url, user, body) {
  const req = request(app)[method](url);
  if (user) req.set("Authorization", `Bearer ${tokenFor(user)}`);
  return body ? req.send(body) : req;
}

async function userByEmail(email) {
  return get(db, "SELECT id, role FROM users WHERE email = ?", [email]);
}

async function ensureUser(name, email, role) {
  let user = await userByEmail(email);
  if (!user) {
    await run(
      db,
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, 'not-used', ?)",
      [name, email, role],
    );
    user = await userByEmail(email);
  }
  return user;
}

async function waitForTables() {
  for (let i = 0; i < 40; i++) {
    const rows = await all(
      db,
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('specialist_links', 'parent_child_links')",
    );
    if (rows.length === 2) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("link tables were not created");
}

function link(specialist, childUser, parentUser) {
  return run(
    db,
    `INSERT OR IGNORE INTO specialist_links (parent_id, child_id, specialist_id, specialist_type)
     VALUES (?, ?, ?, 'psychologist')`,
    [parentUser.id, childUser.id, specialist.id],
  );
}

function insertDocument(childUser, uploader, name) {
  return run(
    db,
    `INSERT INTO documents
       (child_id, uploader_id, original_name, stored_name, mime_type, size_bytes, uploaded_at)
     VALUES (?, ?, ?, ?, 'application/pdf', 1234, ?)`,
    [childUser.id, uploader.id, name, `test-${Math.random()}`, new Date().toISOString()],
  );
}

async function cleanUp() {
  await run(db, "DELETE FROM documents WHERE original_name LIKE 'TEST %'");
  if (child && otherChild) {
    await run(db, "DELETE FROM specialist_links WHERE child_id IN (?, ?)", [child.id, otherChild.id]);
    await run(db, "DELETE FROM parent_child_links WHERE child_id IN (?, ?)", [child.id, otherChild.id]);
  }
  await run(db, "DELETE FROM users WHERE email LIKE '%@test.example'");
}

beforeAll(async () => {
  await waitForTables();
  parent = await userByEmail("parent@example.com");
  specialist1 = await userByEmail("specialist1@example.com");
  specialist2 = await userByEmail("specialist2@example.com");
  child = await userByEmail("child@example.com");
  otherParent = await ensureUser("Other Parent", "other-parent@test.example", "parent");
  otherChild = await ensureUser("Other Child", "other-child@test.example", "child");

  // parent owns child, otherParent owns otherChild,
  // specialist1 is linked to child, specialist2 is not
  await run(db, "DELETE FROM specialist_links WHERE child_id IN (?, ?)", [child.id, otherChild.id]);
  await run(db, "DELETE FROM parent_child_links WHERE child_id IN (?, ?)", [child.id, otherChild.id]);
  await run(db, "INSERT INTO parent_child_links (child_id, parent_id) VALUES (?, ?)", [child.id, parent.id]);
  await run(db, "INSERT INTO parent_child_links (child_id, parent_id) VALUES (?, ?)", [otherChild.id, otherParent.id]);
  await link(specialist1, child, parent);

  await insertDocument(child, parent, "TEST report.pdf");
  await insertDocument(otherChild, otherParent, "TEST other-child.pdf");
});

afterAll(async () => {
  await cleanUp();
  await new Promise((resolve) => db.close(resolve));
});

describe("GET /api/children/:childId/documents", () => {
  test("rejects a request without a token (401)", async () => {
    const res = await call("get", `/api/children/${child.id}/documents`);
    expect(res.status).toBe(401);
  });

  test("the owning parent sees the child's documents", async () => {
    const res = await call("get", `/api/children/${child.id}/documents`, parent);
    expect(res.status).toBe(200);
    const names = res.body.map((d) => d.original_name);
    expect(names).toContain("TEST report.pdf");
  });

  test("a linked specialist sees the child's documents", async () => {
    const res = await call("get", `/api/children/${child.id}/documents`, specialist1);
    expect(res.status).toBe(200);
  });

  test("the list never exposes the stored file name", async () => {
    const res = await call("get", `/api/children/${child.id}/documents`, parent);
    expect(res.body[0].stored_name).toBeUndefined();
  });

  test("another child's documents are not in the list", async () => {
    const res = await call("get", `/api/children/${child.id}/documents`, parent);
    const names = res.body.map((d) => d.original_name);
    expect(names).not.toContain("TEST other-child.pdf");
  });

  test("the child cannot list documents (403)", async () => {
    const res = await call("get", `/api/children/${child.id}/documents`, child);
    expect(res.status).toBe(403);
  });

  test("an unlinked specialist cannot list documents (403)", async () => {
    const res = await call("get", `/api/children/${child.id}/documents`, specialist2);
    expect(res.status).toBe(403);
  });

  test("a parent who does not own the child is rejected (403)", async () => {
    const res = await call("get", `/api/children/${child.id}/documents`, otherParent);
    expect(res.status).toBe(403);
  });

  test("a specialist loses access right after being unlinked", async () => {
    await run(db, "DELETE FROM specialist_links WHERE child_id = ? AND specialist_id = ?", [child.id, specialist1.id]);
    const res = await call("get", `/api/children/${child.id}/documents`, specialist1);
    expect(res.status).toBe(403);
    await link(specialist1, child, parent);
  });
});
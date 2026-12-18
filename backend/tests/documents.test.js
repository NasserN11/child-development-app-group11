const request = require("supertest");
const jwt = require("jsonwebtoken");

const fs = require("fs");
const os = require("os");
const path = require("path");

const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "docs-test-"));
process.env.UPLOAD_DIR = uploadDir;
process.env.JWT_SECRET = "test-secret";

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
    fs.rmSync(uploadDir, { recursive: true, force: true });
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




const { detectFileType } = require("../documentService");

const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("fake image data"),
]);

function upload(user, childUser, buffer, filename) {
  const req = request(app).post(`/api/children/${childUser.id}/documents`);
  if (user) req.set("Authorization", `Bearer ${tokenFor(user)}`);
  return req.attach("file", buffer, filename);
}

async function countTestDocuments() {
  const row = await get(db, "SELECT COUNT(*) AS n FROM documents WHERE original_name LIKE 'TEST %'");
  return row.n;
}

describe("detectFileType", () => {
  test("recognises PDF, PNG and JPEG by content", () => {
    expect(detectFileType(PDF).mime).toBe("application/pdf");
    expect(detectFileType(PNG).mime).toBe("image/png");
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00])).mime).toBe("image/jpeg");
  });

  test("rejects anything else, including an empty file", () => {
    expect(detectFileType(Buffer.from("just some text"))).toBeNull();
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
  });
});

describe("POST /api/children/:childId/documents", () => {
  test("the owning parent uploads a PDF (201) and the file is stored privately", async () => {
    const filesBefore = fs.readdirSync(uploadDir).length;
    const res = await upload(parent, child, PDF, "TEST upload.pdf");

    expect(res.status).toBe(201);
    expect(res.body.original_name).toBe("TEST upload.pdf");
    expect(res.body.mime_type).toBe("application/pdf");
    expect(res.body.uploader_name).toBeDefined();
    expect(res.body.stored_name).toBeUndefined();
    expect(fs.readdirSync(uploadDir).length).toBe(filesBefore + 1);
  });

  test("a linked specialist uploads a PNG (201)", async () => {
    const res = await upload(specialist1, child, PNG, "TEST photo.png");
    expect(res.status).toBe(201);
    expect(res.body.mime_type).toBe("image/png");
  });

  test("the uploaded document appears in the list", async () => {
    const res = await call("get", `/api/children/${child.id}/documents`, parent);
    const names = res.body.map((d) => d.original_name);
    expect(names).toContain("TEST upload.pdf");
  });

  test("a text file renamed to .pdf is rejected by its content (400)", async () => {
    const before = await countTestDocuments();
    const res = await upload(parent, child, Buffer.from("this is not a pdf"), "TEST fake.pdf");

    expect(res.status).toBe(400);
    expect(await countTestDocuments()).toBe(before);
  });

  test("an unsupported file type is rejected (400)", async () => {
    const res = await upload(parent, child, Buffer.from("MZ executable"), "TEST program.exe");
    expect(res.status).toBe(400);
  });

  test("a file over 10 MB is rejected (413) and nothing is saved", async () => {
    const before = await countTestDocuments();
    const filesBefore = fs.readdirSync(uploadDir).length;
    const big = Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(10 * 1024 * 1024)]);
    const res = await upload(parent, child, big, "TEST big.pdf");

    expect(res.status).toBe(413);
    expect(await countTestDocuments()).toBe(before);
    expect(fs.readdirSync(uploadDir).length).toBe(filesBefore);
  });

  test("a request without a file is rejected (400)", async () => {
    const res = await request(app)
      .post(`/api/children/${child.id}/documents`)
      .set("Authorization", `Bearer ${tokenFor(parent)}`)
      .field("note", "no file here");
    expect(res.status).toBe(400);
  });

  test("the child cannot upload (403) and nothing is saved", async () => {
    const before = await countTestDocuments();
    const res = await upload(child, child, PDF, "TEST by-child.pdf");

    expect(res.status).toBe(403);
    expect(await countTestDocuments()).toBe(before);
  });

  test("an unlinked specialist cannot upload (403)", async () => {
    const res = await upload(specialist2, child, PDF, "TEST by-stranger.pdf");
    expect(res.status).toBe(403);
  });

  test("a parent who does not own the child cannot upload (403)", async () => {
    const res = await upload(otherParent, child, PDF, "TEST by-other-parent.pdf");
    expect(res.status).toBe(403);
  });

  test("an upload without a token is rejected (401)", async () => {
    const res = await upload(null, child, PDF, "TEST anonymous.pdf");
    expect(res.status).toBe(401);
  });
});

function binaryParser(res, callback) {
  const chunks = [];
  res.on("data", (chunk) => chunks.push(chunk));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
}

function download(user, childUser, docId, query = "") {
  const req = request(app).get(
    `/api/children/${childUser.id}/documents/${docId}/download${query}`,
  );
  if (user) req.set("Authorization", `Bearer ${tokenFor(user)}`);
  return req.buffer(true).parse(binaryParser);
}

describe("GET /api/children/:childId/documents/:docId/download", () => {
  let doc;
  let otherDoc;

  beforeAll(async () => {
    doc = (await upload(parent, child, PDF, "TEST download.pdf")).body;
    otherDoc = (await upload(otherParent, otherChild, PDF, "TEST other-family.pdf")).body;
  });

  test("the owning parent downloads exactly the uploaded file", async () => {
    const res = await download(parent, child, doc.id);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/pdf/);
    expect(res.headers["content-disposition"]).toMatch(/attachment/);
    expect(res.headers["content-disposition"]).toMatch(/TEST/);
    expect(res.body.equals(PDF)).toBe(true);
  });

  test("view mode shows the file in the browser instead of saving it", async () => {
    const res = await download(parent, child, doc.id, "?view=1");

    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toBeUndefined();
  });

  test("a linked specialist can download", async () => {
    const res = await download(specialist1, child, doc.id);
    expect(res.status).toBe(200);
  });

  test("the response is marked private and not sniffable", async () => {
    const res = await download(parent, child, doc.id);

    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toMatch(/no-store/);
  });

  test("the type sent is the verified one, not the one in the file name", async () => {
    const sneaky = (await upload(parent, child, PNG, "TEST sneaky.pdf")).body;
    const res = await download(parent, child, sneaky.id);

    expect(res.headers["content-type"]).toMatch(/image\/png/);
  });

  test("a request without a token is rejected (401)", async () => {
    const res = await download(null, child, doc.id);
    expect(res.status).toBe(401);
  });

  test("the child cannot download (403)", async () => {
    const res = await download(child, child, doc.id);
    expect(res.status).toBe(403);
  });

  test("an unlinked specialist cannot download (403)", async () => {
    const res = await download(specialist2, child, doc.id);
    expect(res.status).toBe(403);
  });

  test("a parent who does not own the child cannot download (403)", async () => {
    const res = await download(otherParent, child, doc.id);
    expect(res.status).toBe(403);
  });

  test("a specialist who was unlinked cannot reuse a known download address (403)", async () => {
    await run(db, "DELETE FROM specialist_links WHERE child_id = ? AND specialist_id = ?", [
      child.id,
      specialist1.id,
    ]);
    const res = await download(specialist1, child, doc.id);
    expect(res.status).toBe(403);
    await link(specialist1, child, parent);
  });

  test("another family's document cannot be fetched through my child's address (404)", async () => {
    const res = await download(parent, child, otherDoc.id);
    expect(res.status).toBe(404);
  });

  test("another family's child address is refused outright (403)", async () => {
    const res = await download(parent, otherChild, otherDoc.id);
    expect(res.status).toBe(403);
  });

  test("an unknown document id returns 404", async () => {
    const res = await download(parent, child, 999999);
    expect(res.status).toBe(404);
  });

  test("an invalid document id returns 400", async () => {
    const res = await download(parent, child, "abc");
    expect(res.status).toBe(400);
  });

  test("a document whose file has disappeared returns 404", async () => {
    const gone = (await upload(parent, child, PDF, "TEST vanished.pdf")).body;
    const row = await get(db, "SELECT stored_name FROM documents WHERE id = ?", [gone.id]);
    fs.unlinkSync(path.join(uploadDir, row.stored_name));

    const res = await download(parent, child, gone.id);
    expect(res.status).toBe(404);
  });
});
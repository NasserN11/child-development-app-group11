const sqlite3 = require("sqlite3").verbose();
const path = require("path");
const bcrypt = require("bcryptjs");
const { all, run, createEventsTable } = require("./eventsDb");
const { currentMonday } = require("./weekUtils");
const { createObservationsTable } = require("./observationsDb");

// M6 - Documents
async function createDocumentsTable(db) {
  await run(db, `CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id INTEGER NOT NULL REFERENCES users(id),
    uploader_id INTEGER NOT NULL REFERENCES users(id),
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg')),
    size_bytes INTEGER NOT NULL,
    uploaded_at TEXT NOT NULL
  )`);
}

// M4 - Tasks (status is 'pending' or 'done'; due_date is YYYY-MM-DD)
async function createTasksTable(db) {
  // The walking-skeleton tasks table (id, title, status) only held sample rows.
  // Replace it with the M4 table if an older database still has it.
  const columns = await all(db, "PRAGMA table_info(tasks)");
  if (columns.length > 0 && !columns.some(({ name }) => name === "child_id")) {
    await run(db, "DROP TABLE tasks");
  }
  await run(db, `CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id INTEGER NOT NULL REFERENCES users(id),
    assigned_by INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    development_area TEXT NOT NULL
      CHECK (development_area IN ('Cognitive', 'Language', 'Social-Emotional', 'Motor')),
    due_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done')),
    completed_at TEXT
  )`);
}

function addDays(value, days) {
  const d = new Date(value + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function seed(db, { demo = false, weekStart = currentMonday() } = {}) {
  await run(db, "PRAGMA foreign_keys = ON");
  await run(db, "BEGIN IMMEDIATE");
  try {
    await run(db, `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('parent', 'specialist', 'child'))
    )`);
    const users = [
      ["Parent One", "parent@example.com", "parent"],
      ["Specialist One", "specialist1@example.com", "specialist"],
      ["Specialist Two", "specialist2@example.com", "specialist"],
      ["Child One", "child@example.com", "child"],
    ];
    const ids = {};
    for (const [name, email, role] of users) {
      const matches = await all(db, "SELECT id, role FROM users WHERE email = ?", [email]);
      if (matches.length > 1 || (matches[0] && matches[0].role !== role)) {
        throw new Error("Conflicting seed account: " + email);
      }
      ids[email] = matches[0]?.id ?? (await run(db,
        "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
        [name, email, bcrypt.hashSync("password123", 10), role])).lastID;
    }

    await createEventsTable(db);
    await createTasksTable(db);
    await createDocumentsTable(db);
    await createObservationsTable(db);
    const child = ids["child@example.com"];
    const parent = ids["parent@example.com"];
    const specialist = ids["specialist1@example.com"];
    for (const [creator, title, from, to] of [
      [parent, "Reading practice", "16:00", "16:30"],
      [specialist, "Speech therapy", "17:00", "17:45"],
    ]) {
      const start = new Date(weekStart + "T" + from + ":00+03:00").toISOString();
      const end = new Date(weekStart + "T" + to + ":00+03:00").toISOString();
      await run(db, `INSERT INTO events (child_id, created_by, title, start_time, end_time)
        SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (
          SELECT 1 FROM events WHERE child_id = ? AND created_by = ? AND title = ? AND start_time = ?
        )`, [child, creator, title, start, end, child, creator, title, start]);
    }

    // M4 - Synthetic sample tasks for the seeded child, assigned by the seeded parent.
    for (const [title, description, area, dayOffset, status] of [
      ["Read for 20 minutes", "Read one chapter of a book.", "Language", 0, "done"],
      ["Draw a picture", "Draw your favourite animal.", "Cognitive", 2, "pending"],
      ["Throw a ball 10 times", "Practise throwing and catching.", "Motor", 3, "pending"],
      ["Share a toy with a friend", "Take turns during play.", "Social-Emotional", 4, "pending"],
    ]) {
      const dueDate = addDays(weekStart, dayOffset);
      const completedAt = status === "done" ? dueDate + "T16:00:00.000Z" : null;
      await run(db, `INSERT INTO tasks
          (child_id, assigned_by, title, description, development_area, due_date, status, completed_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (
          SELECT 1 FROM tasks WHERE child_id = ? AND title = ?
        )`, [child, parent, title, description, area, dueDate, status, completedAt, child, title]);
    }

    if (demo) {
      await run(db, `CREATE TABLE IF NOT EXISTS parent_child_links (
        child_id INTEGER PRIMARY KEY REFERENCES users(id),
        parent_id INTEGER NOT NULL REFERENCES users(id)
      )`);
      await run(db, `CREATE TABLE IF NOT EXISTS specialist_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        parent_id INTEGER NOT NULL REFERENCES users(id),
        child_id INTEGER NOT NULL REFERENCES users(id),
        specialist_id INTEGER NOT NULL REFERENCES users(id),
        specialist_type TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(child_id, specialist_id)
      )`);
      await run(db, "INSERT INTO parent_child_links VALUES (?, ?) ON CONFLICT(child_id) DO NOTHING", [child, parent]);
      await run(db, `INSERT INTO specialist_links (parent_id, child_id, specialist_id, specialist_type)
        SELECT ?, ?, ?, 'psychologist' FROM parent_child_links WHERE child_id = ? AND parent_id = ?
        ON CONFLICT(child_id, specialist_id) DO NOTHING`, [parent, child, specialist, child, parent]);
    }

    await run(db, "COMMIT");
  } catch (err) {
    await run(db, "ROLLBACK");
    throw err;
  }
}

if (require.main === module) {
  const demo = process.argv.includes("--demo");
  const target = process.env.DATABASE_PATH;
  if (demo && !target) throw new Error("Set DATABASE_PATH to an isolated demo database");
  const db = new sqlite3.Database(target || path.join(__dirname, "database.sqlite"));
  seed(db, { demo }).then(() => console.log("Database seeded.")).catch(err => {
    console.error(err.message);
    process.exitCode = 1;
  }).finally(() => db.close());
}

module.exports = { seed };

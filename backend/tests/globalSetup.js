// Runs once before all test files.
// Creates a brand-new, seeded SQLite file in the temp folder and points
// DATABASE_PATH at it, so the tests can never touch a real or demo database.
const fs = require("fs");
const os = require("os");
const path = require("path");
const sqlite3 = require("sqlite3");
const { seed } = require("../seed");

module.exports = async function globalSetup() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "growsync-jest-"));
  const file = path.join(directory, "test.sqlite");

  const db = new sqlite3.Database(file);
  try {
    await seed(db);
  } finally {
    await new Promise((resolve, reject) => db.close(err => (err ? reject(err) : resolve())));
  }

  process.env.DATABASE_PATH = file; // inherited by every test file
  globalThis.__GROWSYNC_TEST_DIR__ = directory; // read by globalTeardown
};// Runs once before all test files.
// Creates a brand-new, seeded SQLite file in the temp folder and points
// DATABASE_PATH at it, so the tests can never touch a real or demo database.
const fs = require("fs");
const os = require("os");
const path = require("path");
const sqlite3 = require("sqlite3");
const { seed } = require("../seed");

module.exports = async function globalSetup() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "growsync-jest-"));
  const file = path.join(directory, "test.sqlite");

  const db = new sqlite3.Database(file);
  try {
    await seed(db);
  } finally {
    await new Promise((resolve, reject) => db.close(err => (err ? reject(err) : resolve())));
  }

  process.env.DATABASE_PATH = file; // inherited by every test file
  globalThis.__GROWSYNC_TEST_DIR__ = directory; // read by globalTeardown
};
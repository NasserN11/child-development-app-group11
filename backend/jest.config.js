// Test files share one SQLite file, so run them one after another
// to avoid "database is locked" errors.
module.exports = {
  maxWorkers: 1,
  // Every run gets its own temporary, seeded database (see tests/globalSetup.js),
  // so running the tests never changes backend/database.sqlite or a demo database.
  globalSetup: "<rootDir>/tests/globalSetup.js",
  globalTeardown: "<rootDir>/tests/globalTeardown.js",
};

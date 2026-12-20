// Runs once after all test files: delete the temporary database folder.
const fs = require("fs");

module.exports = async function globalTeardown() {
  const directory = globalThis.__GROWSYNC_TEST_DIR__;
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
};
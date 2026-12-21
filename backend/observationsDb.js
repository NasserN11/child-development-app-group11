const { run } = require("./dbAsync");

// Additive and repeatable: existing users, links, and observations are retained.
// Observations reference users rather than specialist_links so unlinking never
// removes the original record or its authorship.
async function createObservationsTable(db) {
  await run(db, `CREATE TABLE IF NOT EXISTS observations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id INTEGER NOT NULL REFERENCES users(id),
    author_id INTEGER NOT NULL REFERENCES users(id),
    observation_date TEXT NOT NULL CHECK (
      length(observation_date) = 10
      AND observation_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
      AND substr(observation_date, 1, 4) BETWEEN '0001' AND '9999'
      AND date(observation_date, '+0 days') IS NOT NULL
      AND date(observation_date, '+0 days') = observation_date
    ),
    content TEXT NOT NULL CHECK (
      length(trim(content, char(9) || char(10) || char(13) || ' ')) BETWEEN 1 AND 5000
    ),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT,
    edited INTEGER NOT NULL DEFAULT 0 CHECK (edited IN (0, 1)),
    CHECK ((edited = 0 AND updated_at IS NULL) OR (edited = 1 AND updated_at IS NOT NULL))
  )`);
  await run(db, `CREATE INDEX IF NOT EXISTS observations_child_date
    ON observations(child_id, observation_date DESC, id DESC)`);
  await run(db, `CREATE INDEX IF NOT EXISTS observations_author
    ON observations(author_id)`);
}

module.exports = { createObservationsTable };

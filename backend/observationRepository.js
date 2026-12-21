const { all, get, run } = require("./dbAsync");
const { childAccessSql } = require("./eventService");
const {
  ObservationError,
  createObservationInput,
  editObservationInput,
  requireObservationAccess,
  validateObservationId,
  validateObservationRange,
} = require("./observationService");

const observationSelect = `SELECT o.id, o.child_id AS childId,
  o.author_id AS authorId, author.name AS authorName,
  o.observation_date AS observationDate, o.content,
  o.created_at AS createdAt, o.updated_at AS updatedAt, o.edited
  FROM observations o JOIN users author ON author.id = o.author_id`;

// Reuse the current database authorization policy inside each SQL statement,
// rather than relying only on a previous middleware check or the JWT role.
const readAccess = `EXISTS (SELECT 1 FROM users child ${childAccessSql}
  AND child.id = ? AND actor.role IN ('parent', 'specialist'))`;
const writeAccess = `EXISTS (SELECT 1 FROM users child ${childAccessSql}
  AND child.id = ? AND actor.role = 'specialist')`;

function observationRow(row) {
  return row ? { ...row, edited: row.edited === 1 } : null;
}

// Reusable authorized reader for M8. Dates are observation dates, with an
// inclusive `from` and exclusive `until`; omit both to list all records.
async function listObservations(db, actor, childId, options = {}) {
  await requireObservationAccess(db, actor, childId);
  const { from, until } = validateObservationRange(options);
  let sql = `${observationSelect} WHERE o.child_id = ? AND ${readAccess}`;
  const params = [Number(childId), actor.id, actor.role, Number(childId)];
  if (from !== undefined) {
    sql += " AND o.observation_date >= ? AND o.observation_date < ?";
    params.push(from, until);
  }
  sql += " ORDER BY o.observation_date DESC, o.id DESC";
  const rows = await all(db, sql, params);
  await requireObservationAccess(db, actor, childId);
  return rows.map(observationRow);
}

async function getObservation(db, actor, childId, observationId) {
  await requireObservationAccess(db, actor, childId);
  const id = validateObservationId(observationId);
  const row = await get(db, `${observationSelect}
    WHERE o.id = ? AND o.child_id = ? AND ${readAccess}`,
  [id, Number(childId), actor.id, actor.role, Number(childId)]);
  await requireObservationAccess(db, actor, childId);
  return observationRow(row);
}

async function createObservation(db, actor, childId, body) {
  await requireObservationAccess(db, actor, childId, { write: true });
  const { observationDate, content } = createObservationInput(body);
  const result = await run(db, `INSERT INTO observations
    (child_id, author_id, observation_date, content, created_at)
    SELECT ?, ?, ?, ?, ? WHERE ${writeAccess}`,
  [Number(childId), Number(actor.id), observationDate, content, new Date().toISOString(),
    actor.id, actor.role, Number(childId)]);
  if (!result.changes) throw new ObservationError(403, "Forbidden");
  return getObservation(db, actor, childId, result.lastID);
}

async function updateObservation(db, actor, childId, observationId, body) {
  await requireObservationAccess(db, actor, childId, { write: true });
  const id = validateObservationId(observationId);
  const { content } = editObservationInput(body);
  const previous = await getObservation(db, actor, childId, id);
  if (!previous) throw new ObservationError(404, "Observation not found");
  if (previous.authorId !== Number(actor.id)) throw new ObservationError(403, "Forbidden");

  const result = await run(db, `UPDATE observations
    SET content = ?, updated_at = ?, edited = 1
    WHERE id = ? AND child_id = ? AND author_id = ? AND ${writeAccess}`,
  [content, new Date().toISOString(), id, Number(childId), Number(actor.id),
    actor.id, actor.role, Number(childId)]);
  if (!result.changes) throw new ObservationError(403, "Forbidden");
  return getObservation(db, actor, childId, id);
}

module.exports = { listObservations, getObservation, createObservation, updateObservation };

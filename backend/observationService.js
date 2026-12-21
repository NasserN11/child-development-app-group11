const { canAccessChild, positiveId } = require("./eventService");

const MAX_CONTENT_LENGTH = 5000;

class ObservationError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ObservationError";
    this.status = status;
  }
}

function isValidObservationDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) {
    return false;
  }
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validBody(body, fields) {
  return body !== null && typeof body === "object" && !Array.isArray(body) &&
    Object.keys(body).length === fields.length &&
    fields.every(field => Object.hasOwn(body, field));
}

function observationContent(value) {
  if (typeof value !== "string" || !value.trim() ||
      value.trim().length > MAX_CONTENT_LENGTH || value.includes("\u0000")) {
    throw new ObservationError(400, `Content is required (maximum ${MAX_CONTENT_LENGTH} characters)`);
  }
  return value.trim();
}

function createObservationInput(body) {
  if (!validBody(body, ["observationDate", "content"])) {
    throw new ObservationError(400, "Send exactly observationDate and content");
  }
  if (!isValidObservationDate(body.observationDate)) {
    throw new ObservationError(400, "Observation date must be a real date in YYYY-MM-DD format");
  }
  return { observationDate: body.observationDate, content: observationContent(body.content) };
}

function editObservationInput(body) {
  // The original date and authorship remain immutable, as specified in the SDD.
  if (!validBody(body, ["content"])) {
    throw new ObservationError(400, "Send exactly content; observation date and other fields cannot be changed");
  }
  return { content: observationContent(body.content) };
}

function validateObservationId(value) {
  if (!positiveId(value)) throw new ObservationError(400, "Invalid observation id");
  return Number(value);
}

function validateObservationRange(options = {}) {
  if (options === null || typeof options !== "object" || Array.isArray(options) ||
      Object.keys(options).some(key => !["from", "until"].includes(key))) {
    throw new ObservationError(400, "Invalid observation date range");
  }
  const { from, until } = options;
  if (from === undefined && until === undefined) return {};
  if (!isValidObservationDate(from) || !isValidObservationDate(until) || from >= until) {
    throw new ObservationError(400, "Provide valid from and until dates with from before until");
  }
  return { from, until };
}

async function requireObservationAccess(db, actor, childId, { write = false } = {}) {
  if (!positiveId(childId)) throw new ObservationError(400, "Invalid child id");
  if (!positiveId(actor?.id) || !["parent", "specialist"].includes(actor?.role) ||
      (write && actor.role !== "specialist") || !(await canAccessChild(db, actor, childId))) {
    throw new ObservationError(403, "Forbidden");
  }
}

module.exports = {
  MAX_CONTENT_LENGTH,
  ObservationError,
  isValidObservationDate,
  createObservationInput,
  editObservationInput,
  validateObservationId,
  validateObservationRange,
  requireObservationAccess,
};

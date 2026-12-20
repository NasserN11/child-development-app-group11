const { canRequestSummary, loadWeeklySummaryInputs } = require("./aiSummaryService");
const { label, disclaimer } = require("./aiSummaryPolicy");
const { weekDateBounds } = require("./weekUtils");
const { createGeminiAdapter, createOpenRouterAdapter } = require("./aiSummaryProvider");

const areas = ["Cognitive", "Language", "Social-Emotional", "Motor"];
const unavailable = { status: 502, error: "The weekly summary is unavailable. Please try again." };

function weeklyFacts({ tasks, events, observations }, role) {
  const counts = list => ({ total: list.length, completed: list.filter(t => t.status === "done").length });
  const grouped = areas.flatMap(area => {
    const matching = tasks.filter(task => task.developmentArea === area);
    return matching.length ? [{ kind: "area", area, ...counts(matching) }] : [];
  });
  const base = [{ kind: "tasks", ...counts(tasks) }, { kind: "events", total: events.length }];
  if (observations !== null) base.push({ kind: "observations", total: observations.length });
  return role === "specialist" ? [...grouped, ...base] : [...base, ...grouped];
}

function renderFact(fact) {
  if (fact.kind === "area") return `${fact.area}: ${fact.completed} of ${fact.total} tasks completed.`;
  if (fact.kind === "events") return `Calendar events starting this week: ${fact.total}.`;
  if (fact.kind === "observations") return `Specialist observations recorded this week: ${fact.total}.`;
  return `Tasks due this week: ${fact.completed} completed, ${fact.total - fact.completed} pending.`;
}

function validHighlights(result, length) {
  if (!result || Object.keys(result).length !== 1 || !Object.hasOwn(result, "highlights")) return false;
  const ids = result.highlights;
  return Array.isArray(ids) && ids.length > 0 && ids.length <= Math.min(3, length) &&
    new Set(ids).size === ids.length && ids.every(id => Number.isInteger(id) && id >= 0 && id < length);
}

// M5 may supply listObservations(db, childId, from, until) with id, childId and observationDate.
// Recheck the date range and child access; never pass note text or record IDs to external providers.
async function generateWeeklySummary(db, actor, childId, weekStart, options = {}) {
  const inputs = await loadWeeklySummaryInputs(db, actor, childId, weekStart);
  if (inputs.status !== 200) return inputs;
  const mode = options.mode ?? process.env.AI_SUMMARY_MODE ?? "mock";
  if (mode !== "mock" && mode !== "gemini" && mode !== "openrouter") return unavailable;
  const role = actor.role;
  try {
    const [from, until] = weekDateBounds(weekStart);
    const observations = options.listObservations
      ? (await options.listObservations(db, Number(childId), from, until)).filter(row =>
        row.childId === Number(childId) && Number.isSafeInteger(row.id) && row.id > 0 &&
        /^\d{4}-\d{2}-\d{2}$/.test(row.observationDate) &&
        row.observationDate >= from && row.observationDate < until)
      : null;
    if (!(await canRequestSummary(db, actor, Number(childId)))) return { status: 403 };
    const facts = weeklyFacts({ ...inputs, observations }, role);
    const empty = inputs.tasks.length === 0 && inputs.events.length === 0 && !observations?.length;
    const select = options.select ?? (mode === "openrouter" ? createOpenRouterAdapter() :
      mode === "gemini" ? createGeminiAdapter() :
      async () => ({ highlights: facts.map((_, i) => i).slice(0, 3) }));
    const selection = empty
      ? { highlights: facts.map((_, i) => i).slice(0, 3) }
      : await select({ role, facts });
    if (!(await canRequestSummary(db, actor, Number(childId)))) return { status: 403 };
    if (!validHighlights(selection, facts.length)) return unavailable;

    // Provider only ranks verified facts. All descriptions and counts below are rendered locally.
    const ranked = [...selection.highlights, ...facts.map((_, i) => i).filter(i => !selection.highlights.includes(i))];
    const heading = role === "parent" ? "Your weekly overview" : "Weekly development activity";
    const sources = [
      ...inputs.events.map(event => ({ type: "event", ...event })),
      ...inputs.tasks.map(task => ({ type: "task", ...task })),
      ...(observations ?? []).map(({ id, observationDate }) => ({ type: "observation", id, observationDate })),
    ];
    return {
      status: 200, mode, weekStart, label, disclaimer,
      summary: [heading, ...(empty ? ["No records for this week."] : ranked.map(i => renderFact(facts[i])))].join("\n"),
      observationsAvailable: observations !== null, sources,
    };
  } catch {
    return unavailable;
  }
}

module.exports = { generateWeeklySummary };

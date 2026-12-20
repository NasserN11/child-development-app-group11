const express = require("express");
const sqlite3 = require("sqlite3");
const request = require("supertest");
const { seed } = require("../seed");
const { all, run } = require("../eventsDb");
const aiSummaryRouter = require("../routes/aiSummary");
const { createGeminiAdapter } = require("../aiSummaryProvider");

const week = "2026-11-23";
const child = 4;
const url = `/api/children/${child}/ai-summary`;
const actors = {
  parent: { id: 1, role: "parent" },
  specialist: { id: 2, role: "specialist" },
  unlinked: { id: 3, role: "specialist" },
  child: { id: 4, role: "child" },
  other: { id: 50, role: "parent" },
};
let db;
beforeEach(async () => {
  db = new sqlite3.Database(":memory:");
  await seed(db, { demo: true, weekStart: week });
});
afterEach(() => new Promise((resolve, reject) => db.close(err => err ? reject(err) : resolve())));

function client(options = { mode: "mock" }) {
  const app = express();
  app.use(express.json());
  app.use("/api", aiSummaryRouter(db, (req, res, next) => {
    req.user = actors[req.get("x-test-actor")];
    if (!req.user) return res.sendStatus(401);
    next();
  }, options));
  return request(app);
}
function generate(agent, actor, date = week) {
  return agent.post(url).set("x-test-actor", actor).send({ weekStart: date });
}

test("returns role-specific factual summaries and links to authorized records", async () => {
  const agent = client();
  const parent = await generate(agent, "parent").expect(200).expect("Cache-Control", "no-store");
  const specialist = await generate(agent, "specialist").expect(200);
  expect(parent.body).toMatchObject({ mode: "mock", weekStart: week, label: "AI-generated", observationsAvailable: false });
  expect(parent.body.disclaimer).toContain("does not replace professional judgment");
  expect(parent.body.summary).toContain("Your weekly overview");
  expect(specialist.body.summary).toContain("Weekly development activity");
  expect(parent.body.sources.filter(source => source.type === "event")).toHaveLength(2);
  expect(parent.body.sources.filter(source => source.type === "task")).toHaveLength(4);
  expect(specialist.body.sources).toEqual(parent.body.sources);
  const next = await generate(agent, "parent", "2026-11-30").expect(200);
  expect(next.body.sources).toEqual([]);
});

test("an empty week does not call Gemini", async () => {
  const select = jest.fn();
  const response = await generate(client({ mode: "gemini", select }), "parent", "2026-11-30").expect(200);
  expect(response.body.summary).toContain("No records for this week.");
  expect(response.body.sources).toEqual([]);
  expect(select).not.toHaveBeenCalled();
});

test("rejects unauthorized actors and invalid week starts", async () => {
  const agent = client();
  for (const role of ["unlinked", "child", "other"]) await generate(agent, role).expect(403);
  await agent.post(url).send({ weekStart: week }).expect(401);
  await generate(agent, "parent", "2026-11-24").expect(400);
});

test.each(["parent", "specialist"])("uses synthetic M5 sources for the %s without sending their text to Gemini", async actor => {
  const listObservations = jest.fn().mockResolvedValue([
    { id: 51, childId: child, observationDate: "2026-11-23", notes: "private sample" },
    { id: 52, childId: child, observationDate: "2026-11-30" },
    { id: 53, childId: 99, observationDate: "2026-11-23" },
    { id: 54, childId: child, observationDate: "2026-11-22" },
  ]);
  const select = jest.fn(async ({ facts }) => ({
    highlights: [facts.findIndex(fact => fact.kind === "observations")],
  }));
  const result = await generate(client({ mode: "gemini", listObservations, select }), actor).expect(200);
  expect(listObservations).toHaveBeenCalledWith(db, child, week, "2026-11-30");
  expect(result.body.summary.split("\n")[1]).toBe("Specialist observations recorded this week: 1.");
  expect(result.body.sources.filter(source => source.type === "observation"))
    .toEqual([{ type: "observation", id: 51, observationDate: week }]);
  expect(JSON.stringify(select.mock.calls)).not.toContain("private sample");
  expect(select.mock.calls[0][0].facts.every(fact => !("id" in fact))).toBe(true);
});

test("does not query synthetic M5 observations on denied requests", async () => {
  const listObservations = jest.fn();
  const agent = client({ mode: "mock", listObservations });
  for (const actor of ["unlinked", "child", "other"]) await generate(agent, actor).expect(403);
  expect(listObservations).not.toHaveBeenCalled();
});

test.each([
  { highlights: [999] },
  { highlights: [0], summary: "A diagnosis" },
  { highlights: [1, 1] },
])("returns a controlled error for malformed model output", async proposal => {
  const select = jest.fn().mockResolvedValue(proposal);
  const r = await generate(client({ mode: "gemini", select }), "parent").expect(502);
  expect(r.body).toEqual({ error: "The weekly summary is unavailable. Please try again." });
});

test("does not expose the result after access is revoked during generation", async () => {
  const select = async () => {
    await run(db, "DELETE FROM specialist_links WHERE child_id = ?", [child]);
    return { highlights: [0] };
  };
  await generate(client({ mode: "gemini", select }), "specialist").expect(403);
});

test("stores independent parent and specialist ratings; rejects other actors", async () => {
  const submit = (actor, rating) => client().post(url + "/feedback").set("x-test-actor", actor).send({ weekStart: week, rating });
  await submit("parent", "helpful").expect(204);
  await submit("parent", "incorrect").expect(204);
  await submit("parent", "invalid").expect(400);
  await submit("specialist", "helpful").expect(204);
  for (const actor of ["unlinked", "other", "child"]) await submit(actor, "helpful").expect(403);
  await run(db, "DELETE FROM specialist_links WHERE specialist_id = ?", [actors.specialist.id]);
  await submit("specialist", "incorrect").expect(403);
  expect(await all(db, "SELECT actor_id, child_id, week_start, rating FROM ai_summary_ratings ORDER BY actor_id"))
    .toEqual([
      { actor_id: 1, child_id: child, week_start: week, rating: "incorrect" },
      { actor_id: 2, child_id: child, week_start: week, rating: "helpful" },
    ]);
});

test("Gemini adapter sends bounded structured output request; key stays in headers", async () => {
  const fetchImpl = jest.fn().mockResolvedValue({
    ok: true, json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"highlights":[0]}' }] } }] }),
  });
  const select = createGeminiAdapter({ apiKey: "test-only", model: "test-model", fetchImpl });
  await expect(select({ role: "specialist", facts: [{ kind: "events", total: 1 }] })).resolves.toEqual({ highlights: [0] });
  const [url, request] = fetchImpl.mock.calls[0];
  expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent");
  expect(request.headers["x-goog-api-key"]).toBe("test-only");
  expect(request.body).not.toContain("test-only");
  expect(JSON.parse(request.body).systemInstruction.parts[0].text).toContain("linked specialist");
  expect(JSON.parse(request.body).generationConfig.responseJsonSchema.properties.highlights.maxItems).toBe(3);
});

test("Gemini request timeout produces only the public error", async () => {
  const select = createGeminiAdapter({
    apiKey: "test-only", timeoutMs: 5,
    fetchImpl: async (_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }),
  });
  await generate(client({ mode: "gemini", select }), "parent").expect(502)
    .expect({ error: "The weekly summary is unavailable. Please try again." });
});

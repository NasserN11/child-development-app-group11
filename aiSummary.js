const express = require("express");
const { run } = require("../eventsDb");
const { positiveId } = require("../eventService");
const { weekDateBounds } = require("../weekUtils");
const { canRequestSummary } = require("../aiSummaryService");
const { generateWeeklySummary } = require("../weeklySummary");

module.exports = function aiSummaryRouter(db, requireAuth, options) {
  const router = express.Router();
  const path = "/children/:childId/ai-summary";
  router.post(path, requireAuth, async (req, res) => {
    const { status, ...result } = await generateWeeklySummary(
      db, req.user, req.params.childId, req.body?.weekStart, options,
    );
    if (status === 400) return res.status(status).json({ error: "Choose a child and a Monday in YYYY-MM-DD format." });
    if (status === 403) return res.status(status).json({ error: "Forbidden" });
    res.set("Cache-Control", "no-store").status(status).json(result);
  });

  router.post(path + "/feedback", requireAuth, async (req, res) => {
    const { childId } = req.params;
    const { weekStart, rating } = req.body ?? {};
    const actor = req.user;
    if (!["parent", "specialist"].includes(actor.role)) return res.status(403).json({ error: "Forbidden" });
    if (!positiveId(childId) || !weekDateBounds(weekStart) || !["helpful", "incorrect"].includes(rating)) {
      return res.status(400).json({ error: "Invalid feedback." });
    }
    if (!(await canRequestSummary(db, actor, Number(childId)))) {
      return res.status(403).json({ error: "Forbidden" });
    }
    await run(db, `CREATE TABLE IF NOT EXISTS ai_summary_ratings (
      actor_id INTEGER NOT NULL REFERENCES users(id),
      child_id INTEGER NOT NULL REFERENCES users(id),
      week_start TEXT NOT NULL,
      rating TEXT NOT NULL CHECK (rating IN ('helpful', 'incorrect')),
      PRIMARY KEY (actor_id, child_id, week_start)
    )`);
    // Select through the active role-to-child relationship at the time of the write.
    const link = actor.role === "parent"
      ? "SELECT parent_id AS actor_id, child_id FROM parent_child_links WHERE parent_id = ? AND child_id = ?"
      : "SELECT specialist_id AS actor_id, child_id FROM specialist_links WHERE specialist_id = ? AND child_id = ?";
    const saved = await run(db, `INSERT INTO ai_summary_ratings (actor_id, child_id, week_start, rating)
      SELECT actor_id, child_id, ?, ? FROM (${link}) WHERE true
      ON CONFLICT (actor_id, child_id, week_start) DO UPDATE SET rating = excluded.rating`,
    [weekStart, rating, actor.id, Number(childId)]);
    if (!saved.changes) return res.status(403).json({ error: "Forbidden" });
    res.status(204).end();
  });
  return router;
};

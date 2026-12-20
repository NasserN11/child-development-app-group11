// M7 - Weekly statistics
//   GET /api/children/:childId/stats?weekStart=YYYY-MM-DD
//
// Mounted in app.js behind requireAuth and authorizeChildAccess, so by the time a
// request reaches this handler req.childId and req.childRole are set.
// weekStart must be a Monday; when it is left out, the current week is used.

const express = require("express");
const { weekBounds, currentMonday } = require("../weekUtils");
const { weeklyStats } = require("../statsService");

module.exports = function statsRouter(db) {
  const router = express.Router({ mergeParams: true });

  router.get("/", async (req, res) => {
    // Statistics are for the owning parent and linked specialists only (FR-M7-04).
    // authorizeChildAccess also lets the child in, so the child is stopped here.
    if (req.childRole === "child") {
      return res.status(403).json({ error: "Children cannot view statistics" });
    }

    const weekStart = req.query.weekStart ?? currentMonday();
    if (!weekBounds(weekStart)) {
      return res
        .status(400)
        .json({ error: "weekStart must be a Monday in YYYY-MM-DD format" });
    }

    try {
      res.json(await weeklyStats(db, req.childId, weekStart));
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  return router;
};

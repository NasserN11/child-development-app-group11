const express = require("express");
const { positiveId } = require("../eventService");
const { ObservationError } = require("../observationService");
const { listObservations, createObservation, updateObservation } = require("../observationRepository");

// Mounted behind requireAuth and authorizeChildAccess in app.js. Repository
// operations independently recheck authorization, including at the SQL write.
module.exports = function observationsRouter(db, ready = Promise.resolve()) {
  const router = express.Router({ mergeParams: true });

  router.use(async (req, res, next) => {
    await ready;
    if (!positiveId(req.params.childId)) throw new ObservationError(400, "Invalid child id");
    if (!["parent", "specialist"].includes(req.childRole)) {
      throw new ObservationError(403, "Forbidden");
    }
    next();
  });

  router.get("/", async (req, res) => {
    res.json(await listObservations(db, req.user, req.childId));
  });

  router.post("/", async (req, res) => {
    res.status(201).json(await createObservation(db, req.user, req.childId, req.body));
  });

  router.patch("/:observationId", async (req, res) => {
    res.json(await updateObservation(db, req.user, req.childId, req.params.observationId, req.body));
  });

  router.use((err, req, res, next) => {
    if (err instanceof ObservationError) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error("Observation request failed:", err.message);
    res.status(500).json({ error: "Server error" });
  });

  return router;
};

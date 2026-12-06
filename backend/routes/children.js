// GET /api/children
// The children the logged-in user may work with. The frontend needs this to
// know which child to show (parent: own children, specialist: linked children,
// child: themselves).

const express = require("express");
const { accessibleChildren } = require("../eventService");

module.exports = function childrenRouter(db) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    try {
      const rows = await accessibleChildren(db, req.user);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  return router;
};

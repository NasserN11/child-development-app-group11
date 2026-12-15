// M6 - Ducuments
//   GET  /api/children/:childId/documents                   list (parent, linked specialist)
//   POST /api/children/:childId/documents                   upload
//   GET  /api/children/:childId/documents/:docId/download   download


const express = require("express");
const { all } = require("../dbAsync");


// A child can never upload, list or download documents
module.exports = function documentsRouter(db) {
  const router = express.Router({ mergeParams: true });

 
  router.use((req, res, next) => {
    if (req.childRole === "child") {
      return res.status(403).json({ error: "Children cannot access documents" });
    }
    next();
  });


// List documents
router.get("/", async (req, res) => {
    try {
      const rows = await all(
        db,
        `SELECT d.id, d.child_id, d.original_name, d.mime_type, d.size_bytes,
                d.uploaded_at, d.uploader_id, u.name AS uploader_name
         FROM documents d
         JOIN users u ON u.id = d.uploader_id
         WHERE d.child_id = ?
         ORDER BY d.uploaded_at DESC, d.id DESC`,
        [req.childId],
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  return router;
};
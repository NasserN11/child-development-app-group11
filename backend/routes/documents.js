// M6 - Documents
//   GET  /api/children/:childId/documents                   list (parent, linked specialist)
//   POST /api/children/:childId/documents                   upload
//   GET  /api/children/:childId/documents/:docId/download   download 

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");
const multer = require("multer");
const { run, get, all } = require("../dbAsync");
const { detectFileType, MAX_FILE_BYTES } = require("../documentService");


const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });


const DOCUMENT_SELECT = `
  SELECT d.id, d.child_id, d.original_name, d.mime_type, d.size_bytes,
         d.uploaded_at, d.uploader_id, u.name AS uploader_name
  FROM documents d
  JOIN users u ON u.id = d.uploader_id
`;


const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
});


function receiveFile(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "File is larger than 10 MB" });
    }
    return res.status(400).json({ error: "Invalid upload" });
  });
}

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
        `${DOCUMENT_SELECT} WHERE d.child_id = ? ORDER BY d.uploaded_at DESC, d.id DESC`,
        [req.childId],
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  // Upload a document
  router.post("/", receiveFile, async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "Choose a file to upload" });
    }

    const type = detectFileType(req.file.buffer);
    if (!type) {
      return res.status(400).json({ error: "Only PDF, PNG and JPEG files are accepted" });
    }

    const storedName = crypto.randomUUID() + type.ext;
    const filePath = path.join(UPLOAD_DIR, storedName);
    const originalName = path.basename(req.file.originalname).slice(0, 200) || "document";

    try {
      await fs.promises.writeFile(filePath, req.file.buffer, { flag: "wx" });
      try {
        const result = await run(
          db,
          `INSERT INTO documents
             (child_id, uploader_id, original_name, stored_name, mime_type, size_bytes, uploaded_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            req.childId,
            req.user.id,
            originalName,
            storedName,
            type.mime,
            req.file.size,
            new Date().toISOString(),
          ],
        );
        const document = await get(db, `${DOCUMENT_SELECT} WHERE d.id = ?`, [result.lastID]);
        return res.status(201).json(document);
      } catch (err) {

        await fs.promises.unlink(filePath).catch(() => {});
        throw err;
      }
    } catch (err) {
      res.status(500).json({ error: "Could not save the document" });
    }
  });

  //Download or view a document
  router.get("/:docId/download", async (req, res) => {
    const docId = Number(req.params.docId);
    if (!Number.isInteger(docId) || docId < 1) {
      return res.status(400).json({ error: "Invalid document id" });
    }

    try {
      const doc = await get(
        db,
        `SELECT original_name, stored_name, mime_type
         FROM documents WHERE id = ? AND child_id = ?`,
        [docId, req.childId],
      );
      if (!doc) {
        return res.status(404).json({ error: "Document not found" });
      }

      const storedName = path.basename(doc.stored_name);
      try {
        await fs.promises.access(path.join(UPLOAD_DIR, storedName));
      } catch {
        return res.status(404).json({ error: "File not found" });
      }

      if (req.query.view !== "1") res.attachment(doc.original_name);
      res.setHeader("Content-Type", doc.mime_type);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");

      res.sendFile(storedName, { root: UPLOAD_DIR }, (err) => {
        if (err && !res.headersSent) {
          res.removeHeader("Content-Disposition");
          res.removeHeader("Content-Type");
          res.status(500).json({ error: "Could not read the file" });
        }
      });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  return router;
};
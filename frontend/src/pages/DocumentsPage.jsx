import { useEffect, useState } from "react";
import { apiFetch, apiFetchBlob } from "../api";
import "./DocumentsPage.css";

const MAX_BYTES = 10 * 1024 * 1024;
const TYPE_LABELS = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
};

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DocumentsPage() {
  const [children, setChildren] = useState([]);
  const [childId, setChildId] = useState(null);
  const [childrenLoaded, setChildrenLoaded] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [loadedFor, setLoadedFor] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch("/api/children")
      .then((list) => {
        if (cancelled) return;
        setChildren(list);
        setChildId(list.length > 0 ? list[0].id : null);
        setChildrenLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message);
        setChildrenLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (childId === null) return;
    let cancelled = false;
    apiFetch(`/api/children/${childId}/documents`)
      .then((list) => {
        if (cancelled) return;
        setDocuments(list);
        setError("");
        setLoadedFor(childId);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message);
        setLoadedFor(childId);
      });
    return () => {
      cancelled = true;
    };
  }, [childId]);

  async function handleUpload(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (!file) {
      setError("Choose a file to upload.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("The file is larger than 10 MB.");
      return;
    }
    if (!TYPE_LABELS[file.type]) {
      setError("Only PDF, PNG and JPEG files are accepted.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setUploading(true);
    try {
      const created = await apiFetch(`/api/children/${childId}/documents`, {
        method: "POST",
        body: formData,
      });
      setDocuments((current) => [created, ...current]);
      setFile(null);
      setFileKey((key) => key + 1);
      setMessage("Document uploaded.");
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleOpen(doc, view) {
    setError("");
    setMessage("");

    const tab = view ? window.open("", "_blank") : null;
    if (view && !tab) {
      setError("Your browser blocked the new tab. Allow pop-ups to view documents.");
      return;
    }

    try {
      const blob = await apiFetchBlob(
        `/api/children/${childId}/documents/${doc.id}/download${view ? "?view=1" : ""}`,
      );
      const url = URL.createObjectURL(blob);

      if (view) {
        tab.location.href = url;
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.download = doc.original_name;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      if (tab) tab.close();
      setError(err.message);
    }
  }

  const loading = !childrenLoaded || (childId !== null && loadedFor !== childId);
  const selectedChild = children.find((c) => c.id === childId);

  return (
    <div className="documents-page">
      <h1>Documents</h1>
      <p className="page-subtitle">
        Upload, view and download PDF, PNG and JPEG files (up to 10 MB).
      </p>

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="success-text" role="status">
          {message}
        </p>
      )}

      {children.length > 1 && (
        <div className="card">
          <label htmlFor="document-child">Child</label>
          <select
            id="document-child"
            value={childId ?? ""}
            onChange={(e) => {
              setChildId(Number(e.target.value));
              setMessage("");
              setError("");
            }}
          >
            {children.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {childrenLoaded && children.length === 0 && !error && (
        <div className="card">No children are linked to your account yet.</div>
      )}

      {childId !== null && (
        <form className="card documents-form" onSubmit={handleUpload}>
          <h2>Upload a document{selectedChild ? ` for ${selectedChild.name}` : ""}</h2>

          <label htmlFor="document-file">File</label>
          <input
            key={fileKey}
            id="document-file"
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            onChange={(e) => {
              setFile(e.target.files[0] ?? null);
              setError("");
              setMessage("");
            }}
          />
          <p className="documents-hint">PDF, PNG or JPEG, maximum 10 MB.</p>

          <button className="btn btn-primary" type="submit" disabled={uploading}>
            {uploading ? "Uploading..." : "Upload"}
          </button>
        </form>
      )}

      {loading && <p>Loading documents...</p>}

      {!loading && childId !== null && documents.length === 0 && (
        <div className="card">No documents yet. Upload one above.</div>
      )}

      {!loading && documents.length > 0 && (
        <div className="card documents-table-wrap">
          <table className="documents-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Size</th>
                <th>Uploaded by</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((doc) => (
                <tr key={doc.id}>
                  <td>{doc.original_name}</td>
                  <td>{TYPE_LABELS[doc.mime_type] ?? doc.mime_type}</td>
                  <td>{formatSize(doc.size_bytes)}</td>
                  <td>{doc.uploader_name}</td>
                  <td>{new Date(doc.uploaded_at).toLocaleString()}</td>
                  <td>
                    <div className="documents-actions">
                      <button className="btn" onClick={() => handleOpen(doc, true)}>
                        View
                      </button>
                      <button className="btn" onClick={() => handleOpen(doc, false)}>
                        Download
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
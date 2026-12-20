import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import { getUser } from "../auth";
import "./ObservationsPage.css";

const MAX_CONTENT_LENGTH = 5000;
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
});

function todayInIstanbul() {
  const parts = Object.fromEntries(dateFormatter.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.slice(0, 4) === "0000") return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// The shared API helper reports the server's public error message.
function accessWasDenied(error) {
  return error.message === "Forbidden" || error.message === "You do not have access to this child";
}

function ObservationWorkspace({ child, user, onBusyChange }) {
  const [result, setResult] = useState({ items: null, error: "" });
  const [revision, setRevision] = useState(0);
  const [observationDate, setObservationDate] = useState(todayInIstanbul);
  const [content, setContent] = useState("");
  const [editing, setEditing] = useState(null);
  const [writing, setWriting] = useState(false);
  const [writeError, setWriteError] = useState("");
  const [message, setMessage] = useState("");
  const [accessDenied, setAccessDenied] = useState(false);
  const mounted = useRef(false);
  const endpoint = `/api/children/${child.id}/observations`;
  const loading = result.items === null;
  const error = writeError || result.error;
  const canCreate = user?.role === "specialist" && !accessDenied && !loading && !result.error;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(endpoint, { signal: controller.signal })
      .then(items => {
        if (controller.signal.aborted) return;
        setResult({ items, error: "" });
        setAccessDenied(false);
      })
      .catch(failure => {
        if (controller.signal.aborted) return;
        // Failed reads never leave a previous authorized list on screen.
        setResult({ items: [], error: failure.message });
        setEditing(null);
        setMessage("");
        if (accessWasDenied(failure)) {
          setAccessDenied(true);
          setContent("");
        }
      });
    return () => controller.abort();
  }, [endpoint, revision]);

  function refresh() {
    setResult({ items: null, error: "" });
    setEditing(null);
    setWriteError("");
    setMessage("");
    setRevision(current => current + 1);
  }

  async function saveObservation(event, observation = null) {
    event.preventDefault();
    if (writing || loading || accessDenied) return;
    setWriteError("");
    setMessage("");
    const nextContent = (observation ? editing.content : content).trim();
    if (!nextContent || nextContent.length > MAX_CONTENT_LENGTH) {
      setWriteError(`Observation content must contain 1 to ${MAX_CONTENT_LENGTH} characters.`);
      return;
    }
    if (!observation && !validDate(observationDate)) {
      setWriteError("Choose a valid observation date.");
      return;
    }

    setWriting(true);
    onBusyChange(true);
    try {
      await apiFetch(endpoint + (observation ? `/${observation.id}` : ""), {
        method: observation ? "PATCH" : "POST",
        body: JSON.stringify(observation ? { content: nextContent } : { observationDate, content: nextContent }),
      });
      if (!mounted.current) return;
      if (observation) setEditing(null);
      else setContent("");
      setMessage(observation ? "Observation updated." : "Observation added.");
      // Retrieve the authoritative order and check current access again.
      setResult({ items: null, error: "" });
      setRevision(current => current + 1);
    } catch (failure) {
      if (!mounted.current) return;
      if (accessWasDenied(failure)) {
        setAccessDenied(true);
        setResult({ items: [], error: "" });
        setEditing(null);
        setContent("");
      }
      // Validation/network errors retain the form and its draft for correction.
      setWriteError(failure.message);
    } finally {
      if (mounted.current) {
        setWriting(false);
        onBusyChange(false);
      }
    }
  }

  return (
    <section aria-label={`Observations for ${child.name}`}>
      <div className="observations-toolbar">
        <h2>Observations for {child.name}</h2>
        <button className="btn" disabled={writing || loading} onClick={refresh}>Refresh observations</button>
      </div>

      {error && <p className="error-text" role="alert">{error}</p>}
      {loading && <p role="status">Loading observations...</p>}
      {!loading && message && <p className="success-text" role="status">{message}</p>}

      {canCreate && (
        <form className="card observations-form" onSubmit={event => saveObservation(event)}>
          <h2>Add observation</h2>
          <fieldset disabled={writing}>
            <label htmlFor="observation-date">Observation date</label>
            <input
              id="observation-date" type="date" required min="0001-01-01" max="9999-12-31"
              value={observationDate} onChange={event => setObservationDate(event.target.value)}
            />
            <label htmlFor="observation-content">Observation content</label>
            <textarea
              id="observation-content" required rows={5} maxLength={MAX_CONTENT_LENGTH}
              value={content} onChange={event => setContent(event.target.value)}
              aria-describedby="observation-content-hint"
            />
            <p id="observation-content-hint" className="observation-meta">Up to {MAX_CONTENT_LENGTH} characters.</p>
            <button className="btn btn-primary" type="submit">{writing ? "Saving..." : "Add observation"}</button>
          </fieldset>
        </form>
      )}

      {!loading && !error && !accessDenied && result.items.length === 0 && (
        <p className="card">No observations recorded for this child.</p>
      )}

      {!loading && !accessDenied && result.items.map(observation => (
        <article
          key={observation.id} className="card observation-entry"
          aria-label={`Observation by ${observation.authorName} on ${observation.observationDate}`}
        >
          <div className="observation-heading">
            <h3>{observation.authorName}</h3>
            {observation.edited && <span className="observation-edited">Edited</span>}
          </div>
          <p className="observation-meta">Observation date: <time dateTime={observation.observationDate}>{observation.observationDate}</time></p>
          <p className="observation-content">{observation.content}</p>
          {editing?.id === observation.id ? (
            <form className="observations-form observation-edit" onSubmit={event => saveObservation(event, observation)}>
              <fieldset disabled={writing}>
                <label htmlFor={`observation-edit-${observation.id}`}>Edit observation content</label>
                <textarea
                  id={`observation-edit-${observation.id}`} required rows={5} maxLength={MAX_CONTENT_LENGTH}
                  value={editing.content} onChange={event => setEditing({ ...editing, content: event.target.value })}
                />
                <p className="observation-meta">The original observation date is retained.</p>
                <div className="observations-actions">
                  <button className="btn btn-primary" type="submit">{writing ? "Saving..." : "Save changes"}</button>
                  <button className="btn" type="button" onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </fieldset>
            </form>
          ) : user?.role === "specialist" && observation.authorId === user.id && (
            <button className="btn" disabled={writing} onClick={() => {
              setEditing({ id: observation.id, content: observation.content });
              setWriteError("");
              setMessage("");
            }}>Edit</button>
          )}
        </article>
      ))}
    </section>
  );
}

export default function ObservationsPage() {
  const user = getUser();
  const [children, setChildren] = useState([]);
  const [childId, setChildId] = useState("");
  const [childrenState, setChildrenState] = useState({ loading: true, error: "" });
  const [childrenRevision, setChildrenRevision] = useState(0);
  const [writing, setWriting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch("/api/children", { signal: controller.signal })
      .then(list => {
        if (controller.signal.aborted) return;
        setChildren(list);
        setChildId(list.length ? String(list[0].id) : "");
        setChildrenState({ loading: false, error: "" });
      })
      .catch(failure => {
        if (controller.signal.aborted) return;
        setChildren([]);
        setChildId("");
        setChildrenState({ loading: false, error: failure.message });
      });
    return () => controller.abort();
  }, [childrenRevision]);

  const selectedChild = children.find(child => String(child.id) === childId);

  return (
    <div className="observations-page">
      <h1>Observations</h1>
      <p className="page-subtitle">Review dated observations recorded by your child's linked specialists.</p>

      {childrenState.loading && <p role="status">Loading children...</p>}
      {childrenState.error && (
        <div>
          <p className="error-text" role="alert">{childrenState.error}</p>
          <button className="btn" onClick={() => {
            setChildrenState({ loading: true, error: "" });
            setChildrenRevision(current => current + 1);
          }}>Retry</button>
        </div>
      )}
      {!childrenState.loading && !childrenState.error && children.length === 0 && (
        <p className="card">No children are linked to your account yet.</p>
      )}

      {children.length > 0 && (
        <div className="card observations-child-select">
          <label htmlFor="observation-child">Child</label>
          <select id="observation-child" value={childId} disabled={writing} onChange={event => setChildId(event.target.value)}>
            {children.map(child => <option key={child.id} value={child.id}>{child.name}</option>)}
          </select>
        </div>
      )}
      {selectedChild && (
        // A new child gets an independent workspace; late requests cannot reuse its state.
        <ObservationWorkspace key={selectedChild.id} child={selectedChild} user={user} onBusyChange={setWriting} />
      )}
    </div>
  );
}

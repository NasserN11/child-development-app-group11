import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import { getUser } from "../auth";
import WeeklyStatsPanel from "../components/WeeklyStatsPanel";

// M7 - Statistics page for parents and linked specialists.
// It lets the user pick a child (when there are several) and shows the weekly
// statistics panel for that child. Children do not see statistics (SRS FR-M7-04).

export default function StatisticsPage() {
  const user = getUser();
  const isChild = user?.role === "child";

  const [children, setChildren] = useState([]);
  const [childId, setChildId] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  // Load the children this user may work with (same endpoint as the Tasks page).
  useEffect(() => {
    if (isChild) return;
    let cancelled = false;
    apiFetch("/api/children")
      .then((list) => {
        if (cancelled) return;
        setChildren(list);
        setChildId(list.length > 0 ? list[0].id : null);
        setLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isChild]);

  if (isChild) {
    return (
      <div className="statistics-page">
        <h1>Statistics</h1>
        <p className="page-subtitle">Statistics are available to parents and specialists.</p>
      </div>
    );
  }

  return (
    <div className="statistics-page">
      <h1>Statistics</h1>
      <p className="page-subtitle">See how many tasks were completed each week.</p>

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      {!loaded && <p>Loading...</p>}

      {loaded && !error && children.length === 0 && (
        <div className="card">No children are linked to your account yet.</div>
      )}

      {children.length > 1 && (
        <div className="card">
          <label htmlFor="stats-child-select">Child</label>{" "}
          <select
            id="stats-child-select"
            value={childId ?? ""}
            onChange={(e) => setChildId(Number(e.target.value))}
          >
            {children.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {childId !== null && <WeeklyStatsPanel childId={childId} />}
    </div>
  );
}

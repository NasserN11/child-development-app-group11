import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import "./WeeklyStatsPanel.css";

// M7 - Weekly statistics panel (parent and specialist screens).
// The numbers come from GET /api/children/:childId/stats, calculated by the backend.
// This component only shows them. A task is counted in the week of its due date.
//
// Props:
//   childId     the selected child
//   refreshKey  change this number to reload, e.g. after a task is added or moved to another week

const TIME_ZONE = "Europe/Istanbul";
const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, dateStyle: "short" });

function addDays(value, days) {
  const date = new Date(value + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// The Monday of the current week in Istanbul, as YYYY-MM-DD (same rule as the schedule page).
function thisMonday() {
  const today = localDate.format(new Date());
  return addDays(today, -((new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7));
}

// One line of text for a rate: "2 of 3 done (67%)", or "No tasks" when nothing is due.
function describe({ tasks, completed, rate }) {
  if (rate === null) return "No tasks";
  return `${completed} of ${tasks} done (${rate}%)`;
}

function RateBar({ label, item, big = false }) {
  return (
    <div className={big ? "stats-row stats-row-total" : "stats-row"}>
      <span className="stats-label">{label}</span>
      {item.rate === null ? (
        <span className="stats-empty">No tasks</span>
      ) : (
        <>
          <progress
            className="stats-bar"
            max={100}
            value={item.rate}
            aria-label={`${label}: ${describe(item)}`}
          />
          <span className="stats-value">{describe(item)}</span>
        </>
      )}
    </div>
  );
}

export default function WeeklyStatsPanel({ childId, refreshKey = 0 }) {
  const [week, setWeek] = useState(thisMonday);
  // The last finished request. Loading is derived from it, so changing the child
  // or week never shows the previous child's numbers.
  const [result, setResult] = useState({ key: null, data: null, error: "" });

  const requestKey = `${childId}|${week}|${refreshKey}`;

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(`/api/children/${childId}/stats?weekStart=${week}`, { signal: controller.signal })
      .then((data) => setResult({ key: requestKey, data, error: "" }))
      .catch((err) => {
        if (err.name === "AbortError") return;
        setResult({ key: requestKey, data: null, error: err.message });
      });
    return () => controller.abort();
  }, [childId, week, requestKey]);

  const loading = result.key !== requestKey;
  const { data, error } = result;

  return (
    <section className="card stats-panel" aria-labelledby="stats-heading">
      <h2 id="stats-heading">Weekly statistics</h2>

      <nav className="stats-week" aria-label="Statistics week">
        <button className="btn" onClick={() => setWeek(addDays(week, -7))}>
          Previous week
        </button>
        <span>
          {week} to {addDays(week, 6)}
        </span>
        <button className="btn" onClick={() => setWeek(addDays(week, 7))}>
          Next week
        </button>
        <button className="btn" onClick={() => setWeek(thisMonday())}>
          This week
        </button>
      </nav>

      {loading && <p>Loading statistics...</p>}

      {!loading && error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      {!loading && data && (
        <div aria-live="polite">
          <RateBar label="All tasks" item={data.total} big />
          {data.areas.map((area) => (
            <RateBar key={area.area} label={area.area} item={area} />
          ))}
          <p className="stats-note">Tasks are counted in the week of their due date.</p>
        </div>
      )}
    </section>
  );
}

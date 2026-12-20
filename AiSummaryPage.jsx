import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api';
import './AiSummaryPage.css';

const dateInIstanbul = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', dateStyle: 'short' });
const displayTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Istanbul', dateStyle: 'medium', timeStyle: 'short',
});

function addDays(date, count) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

function currentWeek() {
  const date = dateInIstanbul.format(new Date());
  return addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));
}

function sourceKey(source) {
  return `m8-source-${source.type}-${source.id}`;
}

function sourceName(source) {
  return source.title || `Specialist observation #${source.id}`;
}

function recordUrl(source, childId, weekStart) {
  const query = new URLSearchParams({ childId, source: source.id });
  if (source.type === 'event') {
    query.set('weekStart', weekStart);
    return '/schedule?' + query.toString();
  }
  return source.type === 'task' ? '/tasks?' + query.toString() : null;
}

function SummaryResult({ result, childId }) {
  const [feedback, setFeedback] = useState('');
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  const [title, ...lines] = result.summary.split('\n');
  async function submitFeedback(rating) {
    setFeedbackBusy(true);
    setFeedbackError('');
    try {
      await apiFetch(`/api/children/${childId}/ai-summary/feedback`, {
        method: 'POST', body: JSON.stringify({ weekStart: result.weekStart, rating }),
      });
      setFeedback(rating);
    } catch (error) {
      setFeedbackError(error.message);
    } finally {
      setFeedbackBusy(false);
    }
  }

  return (
    <article className="card summary-result" aria-label="Weekly AI summary">
      <div className="summary-badges">
        <span className="summary-label">{result.label}</span>
        {result.mode === 'mock' && <span className="summary-demo">Demo mode</span>}
      </div>
      <h2>{title}</h2>
      <ul className="summary-facts">{lines.map(line => <li key={line}>{line}</li>)}</ul>
      <p className="summary-muted">{result.disclaimer}</p>
      {!result.observationsAvailable && (
        <p className="summary-muted">
          M5 is unavailable. This summary covers tasks and calendar events only.
          {result.mode === 'mock' && result.sources.length > 0 && (
            <strong> Demo estimate only — 1 specialist observation per week. This example is excluded from the summary and sources.</strong>
          )}
        </p>
      )}
      <h3>Source records</h3>
      {!result.sources.length ? <p>No source records for this week.</p> : (
        <>
          <ul className="summary-source-links">
            {result.sources.map(source => {
              const destination = recordUrl(source, childId, result.weekStart);
              return <li key={sourceKey(source)}>{destination
                ? <Link to={destination}>{sourceName(source)}</Link>
                : <a href={'#' + sourceKey(source)}>{sourceName(source)}</a>}
              </li>;
            })}
          </ul>
          <div className="summary-sources">
            {result.sources.map(source => (
              <section className="summary-source" key={sourceKey(source)} id={sourceKey(source)} tabIndex={-1}>
                <span className="summary-muted">{source.type === 'event' ? 'Calendar event' : source.type === 'task' ? 'Task' : 'Observation'}</span>
                <h4>{sourceName(source)}</h4>
                {source.type === 'event' && <p>{displayTime.format(new Date(source.startTime))} to {displayTime.format(new Date(source.endTime))} (Istanbul)</p>}
                {source.type === 'task' && <p>Due {source.dueDate} · {source.developmentArea} · {source.status === 'done' ? 'Completed' : 'Pending'}</p>}
                {source.type === 'observation' && <p>Recorded {source.observationDate}</p>}
              </section>
            ))}
          </div>
        </>
      )}
      {!!result.sources.length && (
        <section className="summary-feedback" aria-label="Rate this summary">
          <h3>Was this summary helpful?</h3>
          <button type="button" className="btn" disabled={feedbackBusy} aria-pressed={feedback === 'helpful'} onClick={() => submitFeedback('helpful')}>Helpful</button>
          <button type="button" className="btn" disabled={feedbackBusy} aria-pressed={feedback === 'incorrect'} onClick={() => submitFeedback('incorrect')}>Incorrect</button>
          {feedback && <p role="status">Feedback saved.</p>}
          {feedbackError && <p className="error-text" role="alert">{feedbackError}</p>}
        </section>
      )}
    </article>
  );
}

function SummaryRequest({ childId, week }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await apiFetch(`/api/children/${childId}/ai-summary`, {
        method: 'POST', body: JSON.stringify({ weekStart: week }),
      }));
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-primary" onClick={generate} disabled={busy || !childId || !week}>
        {busy ? 'Generating…' : error ? 'Retry' : 'Generate summary'}
      </button>
      {error && <p className="error-text" role="alert">{error}</p>}
      {result && <SummaryResult result={result} childId={childId} />}
    </>
  );
}

export default function AiSummaryPage() {
  const [children, setChildren] = useState([]);
  const [childId, setChildId] = useState('');
  const [week, setWeek] = useState(currentWeek);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    apiFetch('/api/children', { signal: controller.signal }).then(rows => {
      setChildren(rows);
      setChildId(String(rows[0]?.id ?? ''));
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, []);

  return (
    <div className="summary-page">
      <h1>AI weekly summary</h1>
      <p className="summary-muted">Review the selected week for one child.</p>
      {loading ? <p>Loading children…</p> : error ? <p className="error-text" role="alert">{error}</p> :
        !children.length ? <p>No child profiles are available.</p> : (
          <>
            <div className="card summary-controls">
              <label>Child
                <select value={childId} onChange={event => setChildId(event.target.value)}>
                  {children.map(child => <option key={child.id} value={child.id}>{child.name}</option>)}
                </select>
              </label>
              <div>
                <span>Week (Istanbul)</span>
                <nav className="summary-week" aria-label="Summary week">
                  <button type="button" className="btn" onClick={() => setWeek(addDays(week, -7))}>Previous week</button>
                  <strong>{week} to {addDays(week, 6)}</strong>
                  <button type="button" className="btn" onClick={() => setWeek(addDays(week, 7))}>Next week</button>
                  <button type="button" className="btn" onClick={() => setWeek(currentWeek())}>This week</button>
                </nav>
              </div>
            </div>
            <SummaryRequest key={childId + '/' + week} childId={childId} week={week} />
          </>
        )}
    </div>
  );
}

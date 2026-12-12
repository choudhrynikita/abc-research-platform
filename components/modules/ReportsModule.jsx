"use client";

import { useCallback, useEffect, useState } from "react";
import MetaBar from "../MetaBar";

function formatTs(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString();
}

export default function ReportsModule() {
  const [reports, setReports] = useState([]);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch("/api/report-center")
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.message || j.error || "Failed to load report archive");
        return j;
      })
      .then((j) => {
        setReports(Array.isArray(j.reports) ? j.reports : []);
        setMeta(j._meta || null);
      })
      .catch((e) => setError(e.message || "Live Data Currently Unavailable"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function generate(type) {
    setBusy(type);
    setError(null);
    try {
      const response = await fetch(`/api/reports/generate/${type}`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || body.error || "Could not generate that report");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  if (loading && !reports.length && !busy) {
    return (
      <div className="terminal-loading" role="status" aria-live="polite">
        <div className="terminal-spinner" />
        <p>Loading report archive…</p>
      </div>
    );
  }

  return (
    <div>
      <MetaBar meta={meta} />
      <header className="terminal-hero" style={{ marginBottom: 16 }}>
        <div>
          <p className="terminal-eyebrow">Institutional Archive</p>
          <h2>Report Archive</h2>
          <p className="terminal-sub">
            Generated research reports with PDF, Excel, and CSV export. Values reflect verified sources at generation time.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
          Refresh
        </button>
      </header>
      {error && (
        <div className="error-panel" role="alert">
          <p>{error}</p>
        </div>
      )}
      {!reports.length ? (
        <div className="glass-card hint-block">
          <p>The archive is empty. Generate a report from verified data, then export CSV, Excel, or PDF from this page.</p>
          <div className="command-form">
            <button type="button" className="btn btn-primary" disabled={busy != null} onClick={() => generate("fiidii")}>
              {busy === "fiidii" ? "Generating FII/DII…" : "Generate FII/DII report"}
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy != null} onClick={() => generate("nifty500")}>
              {busy === "nifty500" ? "Generating Nifty 500…" : "Generate Nifty 500 report"}
            </button>
            <a className="btn btn-ghost" href="/research">Research report needs a symbol</a>
            <a className="btn btn-ghost" href="/ipo">IPO report needs a symbol</a>
          </div>
          <p className="command-sub">Nifty 500 generation screens the live book and can take a minute. FII/DII uses the stored NSE session.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Type</th>
                <th scope="col">Created</th>
                <th scope="col">Confidence</th>
                <th scope="col">Export</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td>{r.type}</td>
                  <td>{formatTs(r.createdAt)}</td>
                  <td>{r.confidence != null ? `${r.confidence}%` : "—"}</td>
                  <td>
                    <a href={`/api/report-center/${r.id}/export/csv`} className="btn btn-ghost btn-sm">
                      CSV
                    </a>{" "}
                    <a href={`/api/report-center/${r.id}/export/xlsx`} className="btn btn-ghost btn-sm">
                      Excel
                    </a>{" "}
                    <a href={`/api/report-center/${r.id}/export/pdf`} className="btn btn-ghost btn-sm">
                      PDF
                    </a>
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

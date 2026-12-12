"use client";

import { useCallback, useEffect, useState } from "react";
import IpoCard from "./IpoCard";
import IpoDetailView from "./IpoDetailView";
import TerminalExport from "../TerminalExport";

const TABS = [
  { id: "open", label: "Open equity" },
  { id: "upcoming", label: "Upcoming equity" },
  { id: "listed", label: "Listed equity" },
  { id: "debt", label: "Debt / NCD" },
];

export default function IpoTerminal() {
  const [dashboard, setDashboard] = useState(null);
  const [detail, setDetail] = useState(null);
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState("open");
  const [book, setBook] = useState("all");
  const [error, setError] = useState(null);
  const [lastVerifiedAt, setLastVerifiedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadDetail = useCallback((symbol) => {
    if (!symbol) return;
    setDetailLoading(true);
    fetch(`/api/ipo/terminal/${encodeURIComponent(symbol)}`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok && !j.available) {
          setDetail(j);
          return;
        }
        if (!ok) throw new Error(j.message || j.error);
        setDetail(j);
      })
      .catch((e) => setError(e.message))
      .finally(() => setDetailLoading(false));
  }, []);

  const loadDashboard = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch("/api/ipo/terminal")
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok) throw new Error(j.message || j.error || "Failed to load");
        if (j.available === false) {
          setDashboard(null);
          setLastVerifiedAt(j.lastVerifiedAt || j._meta?.lastUpdated || null);
          setError(j.message || "NSE IPO data is temporarily unavailable. Retry shortly.");
          return;
        }
        setDashboard(j);
        setLastVerifiedAt(j.refreshedAt || j._meta?.lastUpdated || null);
        const first = j.sections?.open?.[0] || j.sections?.upcoming?.[0] || j.sections?.listed?.[0];
        if (first) setSelected(first);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  useEffect(() => {
    if (selected?.symbol) loadDetail(selected.symbol);
  }, [selected?.symbol, loadDetail]);

  const handleSelect = (ipo) => setSelected(ipo);

  if (loading) {
    return (
      <div className="ipo-terminal" aria-busy="true" aria-live="polite">
        <div className="skeleton-card" />
        <div className="ipo-card-list">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      </div>
    );
  }

  if (error && !dashboard) {
    return (
      <div className="strategy-error glass-card">
        <p>NSE IPO data is temporarily unavailable.</p>
        <p className="error-detail">{error}</p>
        <p className="panel-sub">
          {lastVerifiedAt
            ? `Last verified snapshot: ${new Date(lastVerifiedAt).toLocaleString()}`
            : "No verified IPO snapshot is available in this session."}
        </p>
        <button className="btn btn-primary" type="button" onClick={loadDashboard}>Retry</button>
      </div>
    );
  }

  const counts = dashboard?.counts || {};
  const rawList = dashboard?.sections?.[tab] || [];
  const list = book === "all" ? rawList : rawList.filter((ipo) => String(ipo.ipoType || "").toLowerCase() === book);

  return (
    <div className="ipo-terminal">
      <section className="ipo-hub-exec glass-card">
        <div className="ipo-hub-head">
          <div>
            <p className="terminal-eyebrow">IPO Research Center</p>
            <h2>Institutional IPO Intelligence</h2>
            <p className="panel-sub">NSE verified · Upcoming, open and recently listed</p>
          </div>
          <div className="ipo-hub-actions">
            <button className="btn btn-ghost btn-sm" type="button" onClick={loadDashboard}>Refresh</button>
            <TerminalExport module="ipo" symbol={selected?.symbol} />
          </div>
        </div>
        <div className="ipo-count-strip">
          <div className="ipo-kv"><small>Open equity</small><strong>{counts.open ?? 0}</strong></div>
          <div className="ipo-kv"><small>Upcoming</small><strong>{counts.upcoming ?? 0}</strong></div>
          <div className="ipo-kv"><small>Listed 30D</small><strong>{counts.listed ?? 0}</strong></div>
          <div className="ipo-kv"><small>Debt / NCD</small><strong>{counts.debt ?? 0}</strong></div>
          <div className="ipo-kv ipo-updated">
            <small>Updated</small>
            <strong>{dashboard?.refreshedAt ? new Date(dashboard.refreshedAt).toLocaleString() : "Not published by NSE"}</strong>
          </div>
        </div>
      </section>

      <div className="ipo-layout">
        <aside className="ipo-sidebar">
          <div className="ipo-tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`chip${tab === t.id ? " active" : ""}`}
                onClick={() => setTab(t.id)}
              >
                {t.label} ({counts[t.id] ?? 0})
              </button>
            ))}
          </div>
          <div className="ipo-tabs" role="group" aria-label="Mainboard or SME">
            {[
              ["all", "All books"],
              ["mainboard", "Mainboard"],
              ["sme", "SME"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip${book === id ? " active" : ""}`}
                onClick={() => setBook(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="ipo-card-list">
            {list.length === 0 ? (
              <p className="ipo-empty">No IPOs are currently published by NSE in this category.</p>
            ) : (
              list.map((ipo) => (
                <IpoCard
                  key={ipo.symbol}
                  ipo={ipo}
                  selected={selected?.symbol === ipo.symbol}
                  onSelect={handleSelect}
                />
              ))
            )}
          </div>
        </aside>

        <main className="ipo-main">
          <IpoDetailView data={detail} loading={detailLoading} />
        </main>
      </div>

    </div>
  );
}
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

function formatIndex(value) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatCr(value) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ₹ Cr`;
}

function IndexTile({ label, price, changePercent, note }) {
  const cls = changePercent == null ? "" : changePercent >= 0 ? "up" : "down";
  return (
    <div className="idx-tile glass-card">
      <span className="idx-label">{label}</span>
      <strong className="idx-price">{price}</strong>
      <span className={`idx-chg ${cls}`}>
        {changePercent != null ? `${changePercent >= 0 ? "+" : ""}${Number(changePercent).toFixed(2)}%` : note || "—"}
      </span>
    </div>
  );
}

function AverageLine({ item }) {
  if (!item?.available) return null;
  const bits = [
    item.sma20 != null ? `${item.vsSma20} 20 DMA ${formatIndex(item.sma20)}` : null,
    item.sma50 != null ? `${item.vsSma50} 50 DMA ${formatIndex(item.sma50)}` : null,
    item.sma200 != null ? `${item.vsSma200} 200 DMA ${formatIndex(item.sma200)}` : null,
  ].filter(Boolean);
  if (!bits.length) return null;
  return (
    <li>
      <strong>{item.label}</strong>
      <span>{bits.join(" · ")}</span>
    </li>
  );
}

export default function CommandCenter() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/command-center");
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || body.error || "Overview unavailable");
      setData(body);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="terminal-loading" role="status">
        <div className="terminal-spinner" />
        <p>Loading verified index levels…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="error-panel" role="alert">
        <p>Verified market data is currently unavailable.</p>
        <p className="error-detail">{error}</p>
        <button type="button" className="btn btn-primary" onClick={load}>Retry</button>
      </div>
    );
  }

  const nifty = data.indices?.nifty;
  const bank = data.indices?.bank;
  const vix = data.indices?.vix;
  const stale = data.flows?.freshness?.stale;

  return (
    <div className="inst-terminal">
      <header className="terminal-hero">
        <div>
          <p className="terminal-eyebrow">Markets</p>
          <h2>Overview</h2>
          <p className="terminal-sub">
            {data.session?.label}. {data.session?.detail}
          </p>
        </div>
        <div className="terminal-hero-actions">
          <span className="freshness-pill">{data.session?.ist || "IST"}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={load}>Refresh</button>
        </div>
      </header>

      {stale && (
        <div className="stale-banner" role="status">
          <strong>STALE DATA</strong>
          <p>
            FII/DII cache is {data.flows.freshness.cachedSessionDate || "undated"}. Expected session is {data.flows.freshness.expectedSessionDate}.
          </p>
        </div>
      )}

      <section className="terminal-overview">
        <div className="idx-grid">
          <IndexTile
            label="Nifty 50"
            price={nifty?.available ? formatIndex(nifty.price) : "—"}
            changePercent={nifty?.available ? nifty.changePercent : null}
            note="No verified print"
          />
          <IndexTile
            label="Bank Nifty"
            price={bank?.available ? formatIndex(bank.price) : "—"}
            changePercent={bank?.available ? bank.changePercent : null}
            note="No verified print"
          />
          <IndexTile
            label="India VIX"
            price={vix?.available ? formatIndex(vix.price) : "—"}
            changePercent={null}
            note={data.vixRegime?.band ? `${data.vixRegime.band} band` : "No verified print"}
          />
          <IndexTile label="GIFT Nifty" price="—" changePercent={null} note="No verified feed" />
        </div>
        <div className="breadth-strip glass-card">
          <div>
            <span className="breadth-label">FII cash</span>
            <strong className={data.flows?.netFii < 0 ? "down" : "up"}>{data.flows?.available ? formatCr(data.flows.netFii) : "—"}</strong>
          </div>
          <div>
            <span className="breadth-label">DII cash</span>
            <strong className={data.flows?.netDii < 0 ? "down" : "up"}>{data.flows?.available ? formatCr(data.flows.netDii) : "—"}</strong>
          </div>
          <div>
            <span className="breadth-label">Open IPOs</span>
            <strong>{data.ipo?.available ? data.ipo.openEquityCount : "—"}</strong>
          </div>
          <div>
            <span className="breadth-label">Debt / NCD</span>
            <strong>{data.ipo?.available ? data.ipo.debtCount : "—"}</strong>
          </div>
        </div>
      </section>

      <section className="glass-card desk-panel">
        <h3>Moving averages</h3>
        <p className="panel-sub">Index points, not rupees. Compared with the verified daily closes.</p>
        <ul className="desk-lines">
          <AverageLine item={nifty} />
          <AverageLine item={bank} />
          <AverageLine item={vix} />
        </ul>
        <p className="panel-sub">{data.vixRegime?.note}</p>
        <p className="panel-sub">{data.giftNifty?.reason}</p>
        <p className="panel-sub">{data.breadth?.reason}</p>
        <p className="panel-sub">{data.flows?.indexFutures?.reason}</p>
        <div className="terminal-hero-actions">
          <Link className="btn btn-ghost btn-sm" href="/nifty500">Top 50</Link>
          <Link className="btn btn-ghost btn-sm" href="/fiidii">FII / DII</Link>
          <Link className="btn btn-ghost btn-sm" href="/ipo">IPO book</Link>
        </div>
      </section>

      <section className="glass-card desk-panel">
        <h3>Headlines</h3>
        <p className="panel-sub">{[data.news?.tone, data.news?.source].filter(Boolean).join(" · ")}</p>
        {data.news?.available ? (
          <ul className="desk-lines">
            {data.news.items.map((item) => (
              <li key={item.url || item.title}>
                {item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a> : item.title}
              </li>
            ))}
          </ul>
        ) : (
          <p className="panel-sub">{data.news?.reason || "No verified headlines."}</p>
        )}
      </section>
    </div>
  );
}

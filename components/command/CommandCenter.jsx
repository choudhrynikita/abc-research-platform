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
  const [form, setForm] = useState({
    product: "delivery",
    entry: "250",
    stop: "240",
    target: "280",
    maxPosition: "10000",
    maxRisk: "500",
    maxGapLoss: "1000",
    slippageBps: "5",
  });
  const [size, setSize] = useState(null);
  const [sizing, setSizing] = useState(false);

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

  async function sizePosition(event) {
    event.preventDefault();
    setSizing(true);
    try {
      const response = await fetch("/api/cash/size", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product: form.product,
          entry: Number(form.entry),
          stop: Number(form.stop),
          target: Number(form.target),
          maxPosition: Number(form.maxPosition),
          maxRisk: Number(form.maxRisk),
          maxGapLoss: Number(form.maxGapLoss),
          slippageBps: Number(form.slippageBps),
        }),
      });
      setSize(await response.json());
    } catch (err) {
      setSize({ available: false, reasons: [err.message] });
    } finally {
      setSizing(false);
    }
  }

  function setField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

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

      <section className="glass-card desk-panel">
        <h3>Position size</h3>
        <p className="panel-sub">
          This does not place an order. It counts whole shares that fit your rupee caps after Zerodha's cash charges. The figures in the boxes are an example. Replace them with your entry, stop, and target.
        </p>
        <form className="command-form" onSubmit={sizePosition}>
          <label>Product
            <select value={form.product} onChange={(event) => setField("product", event.target.value)}>
              <option value="delivery">Delivery</option>
              <option value="intraday">Intraday</option>
            </select>
          </label>
          <label>Entry
            <input value={form.entry} onChange={(event) => setField("entry", event.target.value)} inputMode="decimal" />
          </label>
          <label>Stop
            <input value={form.stop} onChange={(event) => setField("stop", event.target.value)} inputMode="decimal" />
          </label>
          <label>Target
            <input value={form.target} onChange={(event) => setField("target", event.target.value)} inputMode="decimal" />
          </label>
          <label>Max position, ₹
            <input value={form.maxPosition} onChange={(event) => setField("maxPosition", event.target.value)} inputMode="decimal" />
          </label>
          <label>Max risk, ₹
            <input value={form.maxRisk} onChange={(event) => setField("maxRisk", event.target.value)} inputMode="decimal" />
          </label>
          <label>2% gap cap, ₹
            <input value={form.maxGapLoss} onChange={(event) => setField("maxGapLoss", event.target.value)} inputMode="decimal" />
          </label>
          <label>Slippage, bps
            <input value={form.slippageBps} onChange={(event) => setField("slippageBps", event.target.value)} inputMode="decimal" />
          </label>
          <button className="btn btn-primary span-2" type="submit" disabled={sizing}>{sizing ? "Sizing…" : "Size the trade"}</button>
        </form>
        {size && (
          <div className="command-size">
            <p>{size.available ? `${size.shares} shares · notional ₹${size.notional}` : "No size"}</p>
            <p>Net reward to risk {size.netRR ?? "—"} · {size.clearsMinRR ? "clears 2:1 after costs" : "does not clear 2:1 after costs"}</p>
            {size.reasons?.map((reason) => <p key={reason}>{reason}</p>)}
          </div>
        )}
      </section>
    </div>
  );
}

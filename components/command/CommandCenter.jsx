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

function IndexCard({ item, extra }) {
  if (!item) return null;
  return (
    <article className="glass-card command-card">
      <small>{item.label}</small>
      <strong>{item.available ? formatIndex(item.price) : "Unavailable"}</strong>
      <p>
        {item.available && item.changePercent != null
          ? `${item.changePercent > 0 ? "+" : ""}${item.changePercent}% vs previous close`
          : item.reason || "No verified print"}
      </p>
      {item.sma20 != null && (
        <p className="command-sub">
          {item.vsSma20} 20 DMA {formatIndex(item.sma20)}
          {item.sma50 != null ? ` · ${item.vsSma50} 50 DMA ${formatIndex(item.sma50)}` : ""}
          {item.sma200 != null ? ` · ${item.vsSma200} 200 DMA ${formatIndex(item.sma200)}` : ""}
        </p>
      )}
      {extra}
      <p className="command-sub">Index points, not rupees. {item.source}</p>
    </article>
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
      if (!response.ok) throw new Error(body.message || body.error || "Command center unavailable");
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

  const stale = data.flows?.freshness?.stale;

  return (
    <div className="command-center">
      <header className="terminal-hero">
        <div>
          <p className="terminal-eyebrow">Daily Market Command</p>
          <h2>{data.title}</h2>
          <p className="terminal-sub">
            {data.session?.label}. {data.session?.detail} {data.session?.ist}
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>Refresh</button>
      </header>

      {stale && (
        <div className="stale-banner" role="status">
          <strong>STALE DATA</strong>
          <p>
            FII/DII cache is {data.flows.freshness.cachedSessionDate || "undated"}. Expected session is {data.flows.freshness.expectedSessionDate}. This is not today's flow.
          </p>
        </div>
      )}

      {data.alerts?.length > 0 && (
        <ul className="command-alerts">
          {data.alerts.map((alert) => <li key={alert}>{alert}</li>)}
        </ul>
      )}

      <section className="command-grid">
        <IndexCard item={data.indices?.nifty} />
        <IndexCard item={data.indices?.bank} />
        <IndexCard
          item={data.indices?.vix}
          extra={<p className="command-sub">VIX regime: {data.vixRegime?.band || "—"}. {data.vixRegime?.note}</p>}
        />
        <article className="glass-card command-card">
          <small>GIFT Nifty</small>
          <strong>Unavailable</strong>
          <p>{data.giftNifty?.reason}</p>
        </article>
      </section>

      <section className="command-grid">
        <article className="glass-card command-card">
          <small>FII / DII cash</small>
          <strong>{data.flows?.available ? formatCr(data.flows.netFii) : "Unavailable"}</strong>
          <p>{data.flows?.available ? `DII ${formatCr(data.flows.netDii)} · session ${data.flows.sessionDate}` : data.flows?.reason}</p>
          <p className="command-sub">{data.flows?.indexFutures?.reason}</p>
          <Link href="/fiidii">Open the flow desk</Link>
        </article>
        <article className="glass-card command-card">
          <small>Breadth</small>
          <strong>Not on this page</strong>
          <p>{data.breadth?.reason}</p>
          <Link href="/nifty500">Open the Nifty 500 screen</Link>
        </article>
        <article className="glass-card command-card">
          <small>Open equity IPOs</small>
          <strong>{data.ipo?.available ? data.ipo.openEquityCount : "Unavailable"}</strong>
          <p>
            {data.ipo?.available
              ? `${data.ipo.debtCount} debt or NCD issues are kept off this equity count. ${data.ipo.openNames?.join(", ") || "No open equity names."}`
              : data.ipo?.reason}
          </p>
          <Link href="/ipo">Open the IPO book</Link>
        </article>
      </section>

      <section className="glass-card command-card">
        <h3>Headlines</h3>
        {data.news?.available ? (
          <ul>
            {data.news.items.map((item) => (
              <li key={item.url || item.title}>
                {item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a> : item.title}
              </li>
            ))}
          </ul>
        ) : (
          <p>{data.news?.reason || "No verified headlines."}</p>
        )}
        <p className="command-sub">{data.news?.tone} {data.news?.source}</p>
      </section>

      <section className="glass-card command-card">
        <h3>Cash position size</h3>
        <p className="command-sub">Whole shares. Delivery uses Zerodha's NSE cash card, including ₹15.34 DP. Slippage is an assumption, default 5 bps each way.</p>
        <form className="command-form" onSubmit={sizePosition}>
          <label>Product
            <select value={form.product} onChange={(event) => setField("product", event.target.value)}>
              <option value="delivery">Delivery</option>
              <option value="intraday">Intraday</option>
            </select>
          </label>
          <label>Entry<input value={form.entry} onChange={(event) => setField("entry", event.target.value)} inputMode="decimal" /></label>
          <label>Stop<input value={form.stop} onChange={(event) => setField("stop", event.target.value)} inputMode="decimal" /></label>
          <label>Target<input value={form.target} onChange={(event) => setField("target", event.target.value)} inputMode="decimal" /></label>
          <label>Max position ₹<input value={form.maxPosition} onChange={(event) => setField("maxPosition", event.target.value)} inputMode="decimal" /></label>
          <label>Max risk ₹<input value={form.maxRisk} onChange={(event) => setField("maxRisk", event.target.value)} inputMode="decimal" /></label>
          <label>2% gap cap ₹<input value={form.maxGapLoss} onChange={(event) => setField("maxGapLoss", event.target.value)} inputMode="decimal" /></label>
          <label>Slippage bps<input value={form.slippageBps} onChange={(event) => setField("slippageBps", event.target.value)} inputMode="decimal" /></label>
          <button className="btn btn-primary" type="submit" disabled={sizing}>{sizing ? "Sizing…" : "Size the trade"}</button>
        </form>
        {size && (
          <div className="command-size">
            <p>{size.available ? `${size.shares} shares · notional ₹${size.notional}` : "No size"}</p>
            <p>Net R:R {size.netRR ?? "—"} · {size.clearsMinRR ? "clears 2:1 after costs" : "does not clear 2:1 after costs"}</p>
            {size.reasons?.map((reason) => <p key={reason}>{reason}</p>)}
            {size.atTarget?.available && (
              <p className="command-sub">
                To target, net ₹{size.atTarget.netPnl} after brokerage ₹{size.atTarget.brokerage}, STT ₹{size.atTarget.stt}, NSE ₹{size.atTarget.nse}, SEBI ₹{size.atTarget.sebi}, stamp ₹{size.atTarget.stamp}, DP ₹{size.atTarget.dp}, GST ₹{size.atTarget.gst}. Slippage ₹{size.atTarget.slippage} is an assumption.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

"use client";

import Link from "next/link";
import MetricValue from "./MetricValue";
import { FundamentalsStrip } from "./FundamentalsPanel";

function ScorePill({ label, value }) {
  const missing = value == null || Number.isNaN(value);
  return (
    <div className={`score-pill${missing ? " score-pill-na" : ""}`}>
      <span>{label}</span>
      <strong>{missing ? "—" : Math.round(value)}</strong>
    </div>
  );
}

function rupee(n) {
  if (n == null || !Number.isFinite(Number(n))) return null;
  return `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export default function StockCard({ stock, rank }) {
  const chg = stock.changePercent;
  const chgCls = chg == null ? "" : chg >= 0 ? "up" : "down";
  const rec = stock.recommendation;
  const actionCls =
    rec?.action === "BUY" ? "buy" : rec?.action === "WATCH" ? "watch" : "na";

  return (
    <article className="stock-card glass-card">
      <header className="stock-card-head">
        <div className="stock-rank">#{rank}</div>
        <div className="stock-identity">
          <Link
            href={`/nifty500/stock/${encodeURIComponent(stock.symbol)}`}
            className="stock-name-link"
          >
            <h4>{stock.name}</h4>
          </Link>
          <span className="stock-ticker">{stock.symbol.replace(".NS", "")}</span>
        </div>
        <div className={`rec-badge ${actionCls}`}>{rec?.action ?? "—"}</div>
      </header>

      <div className="stock-price-row">
        <strong className="stock-price">
          <MetricValue value={stock.price} type="price" label="Price" />
        </strong>
        <span className={`stock-chg ${chgCls}`}>
          {chg != null && Number.isFinite(chg)
            ? `${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%`
            : "Data Unavailable"}
        </span>
        <span className="buy-score">
          Score{" "}
          <strong>
            {stock.buyScore != null && Number.isFinite(stock.buyScore)
              ? stock.buyScore.toFixed(0)
              : "—"}
          </strong>
        </span>
      </div>

      <div className="stock-meta-row">
        <span>{stock.sector || "Sector Unavailable"}</span>
        <MetricValue value={stock.marketCap} type="cr" className="stock-mcap" label="Market Cap" />
      </div>

      {!stock.fundamentalsAvailable && (
        <p className="fund-card-note" title={stock.fundamentalsMessage || undefined}>
          Fundamentals: Awaiting latest market data
        </p>
      )}

      <div className="score-grid">
        <ScorePill label="Technical" value={stock.scores?.technical} />
        <ScorePill label="Fundamental" value={stock.scores?.fundamental} />
        <ScorePill label="Momentum" value={stock.scores?.momentum} />
        <ScorePill label="Risk" value={stock.scores?.risk} />
      </div>

      <FundamentalsStrip stock={stock} />

      {rec?.reasons?.length > 0 && (
        <div className="why-buy">
          <h5>
            {rec.action === "BUY"
              ? "Why this is a buy"
              : rec.blockers?.length
                ? "Why this is not a buy"
                : "Why this is a watch"}
          </h5>
          {rec.blockers?.[0] ? <p className="why-lead">{rec.blockers[0]}</p> : null}
          {rec.analysis?.technical?.length > 0 && (
            <>
              <p className="why-kicker">Technical</p>
              <ul>
                {rec.analysis.technical.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          )}
          {rec.analysis?.fundamental?.length > 0 && (
            <>
              <p className="why-kicker">Fundamental</p>
              <ul>
                {rec.analysis.fundamental.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          )}
          {rec.analysis?.trade?.length > 0 && (
            <>
              <p className="why-kicker">Trade math</p>
              <ul>
                {rec.analysis.trade.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          )}
          {!rec.analysis && (
            <ul>
              {rec.reasons.slice(0, 4).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {rec?.sellPlan && (
        <div className="stock-sell-plan">
          <div>
            <small>Entry at support</small>
            <strong>{rec.entryAt != null ? rupee(rec.entryAt) : "Not published"}</strong>
          </div>
          <div className="stock-sell-by">
            <small>{rec.atSupport ? "Last price" : "Do not chase"}</small>
            <strong>{rec.atSupport ? "On support" : rec.action}</strong>
          </div>
          <div>
            <small>{rec.action === "BUY" ? "Intend to sell at" : "20-day high"}</small>
            <strong className={rec.action === "BUY" ? undefined : "sell-ceiling"}>
              {rec.sellPlan.price != null ? rupee(rec.sellPlan.price) : "Not published"}
            </strong>
          </div>
          <div className="stock-sell-by">
            <small>Stop</small>
            <strong>{rec.stopLoss != null ? rupee(rec.stopLoss) : "—"}</strong>
          </div>
          <p>
            {rec.blockers?.length
              ? rec.blockers[0]
              : rec.atSupport
                ? `Limit at support. Window opens ${rec.sellPlan.openLabel}. ${rec.sellPlan.note}`
                : rec.blockers?.[0] || rec.sellPlan.basis}
          </p>
        </div>
      )}

      {(stock.confidence?.score != null || stock.backtest) && (
        <div className="stock-card-evidence">
          {stock.confidence?.score != null && (
            <span title={stock.confidence.methodology || stock.confidence.disclaimer}>
              Evidence{" "}
              <strong>{stock.confidence.score}</strong>
              <small>/100</small>
            </span>
          )}
          {stock.backtest?.available === true && stock.backtest.winRate != null ? (
            <span title="In-sample SMA/RSI rule on verified OHLCV. Not a walk-forward result.">
              In-sample hit rate <strong>{stock.backtest.winRate}%</strong>
              <small> · {stock.backtest.samples} trades · {stock.backtest.studyLabel || "UNPROVEN / Study only"}</small>
            </span>
          ) : (
            <span className="evidence-na" title={stock.backtest?.reason || undefined}>
              {stock.backtest?.studyLabel || "UNPROVEN / Study only"}
            </span>
          )}
        </div>
      )}

      {rec?.conviction && (
        <footer className="stock-card-foot">
          <span>
            {rec.action === "BUY" ? "Conviction" : "Score band"}: <strong>{rec.conviction}</strong>
          </span>
          <span>Horizon: {rec.horizon ?? "—"}</span>
          {rec.riskRewardRatio != null && (
            <span>
              {rec.atSupport ? "R:R" : "Limit R:R"} <strong>{rec.riskRewardRatio}:1</strong>
            </span>
          )}
        </footer>
      )}
      <div className="stock-card-actions">
        <Link href={`/nifty500/stock/${encodeURIComponent(stock.symbol)}`} className="stock-card-open-link">
          Review evidence <span aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  );
}

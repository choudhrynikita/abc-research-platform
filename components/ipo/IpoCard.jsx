"use client";

function recClass(status) {
  if (status === "open") return "open";
  if (status === "listed") return "listed";
  return "upcoming";
}

function fmtSub(metric) {
  if (!metric?.available || metric.display == null || metric.display === "") return null;
  return metric.display;
}

function displayAmount(value) {
  if (typeof value === "number" && Number.isFinite(value)) return `₹${value.toLocaleString("en-IN")}`;
  return null;
}

function Fact({ label, value, secondary = false }) {
  if (value == null || value === "") return null;
  return (
    <div className={`ipo-fact ipo-kv${secondary ? " ipo-fact-secondary" : ""}`}>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

export default function IpoCard({ ipo, onSelect, selected }) {
  const sub = fmtSub(ipo.subscription?.overall);

  return (
    <article
      className={`ipo-card glass-card${selected ? " selected" : ""}`}
      onClick={() => onSelect?.(ipo)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onSelect?.(ipo)}
    >
      <header className="ipo-card-head">
        <div className="ipo-logo-placeholder">{ipo.companyName?.charAt(0) || "?"}</div>
        <div className="ipo-identity">
          <h4>{ipo.companyName}</h4>
          <p className="ipo-identity-meta">
            <span className="ipo-symbol">{ipo.symbol}</span>
            {ipo.ipoType ? <span className={`ipo-type-pill ${ipo.ipoType.toLowerCase()}`}>{ipo.ipoType}</span> : null}
          </p>
        </div>
        <span className={`ipo-status-badge ${recClass(ipo.category)}`}>
          {ipo.category === "open" ? "Open" : ipo.category === "listed" ? "Listed" : "Upcoming"}
        </span>
      </header>

      <div className="ipo-facts">
        <Fact label="Price band" value={ipo.priceBand || "Awaiting NSE data"} />
        <Fact label="Lot" value={ipo.lotSize != null ? Number(ipo.lotSize).toLocaleString("en-IN") : "Awaiting NSE data"} />
        <Fact label="Min. investment" value={displayAmount(ipo.minInvestment) || "Awaiting NSE data"} />
        <Fact label="Issue size" value={ipo.issueSize} />
        <Fact label="Fresh issue" value={ipo.freshIssuePct != null ? `${ipo.freshIssuePct}%` : ipo.freshLabel} />
        <Fact label="OFS" value={ipo.ofsPct != null ? `${ipo.ofsPct}%` : ipo.ofsLabel} />
        <Fact label="QIB" value={fmtSub(ipo.subscription?.qib)} />
        <Fact label="NII" value={fmtSub(ipo.subscription?.nii) || fmtSub(ipo.subscription?.hni)} />
        <Fact label="RII" value={fmtSub(ipo.subscription?.retail)} />
        <Fact label="Open" value={ipo.openDate} />
        <Fact label="Close" value={ipo.closeDate} />
        <Fact label="Subscription" value={sub} />
        <Fact label="Listing" value={ipo.listingDate} secondary />
        <Fact label="Industry" value={ipo.industry || ipo.sector || "Awaiting NSE data"} secondary />
      </div>
      {ipo.smeMinLotWarning ? <p className="universe-note">{ipo.smeMinLotWarning}</p> : null}
      {ipo.listedPerformance?.scorecard && (
        <div className="ipo-listed-strip">
          <span>30d close-to-close: <strong>{ipo.listedPerformance.scorecard.d30?.available ? `${ipo.listedPerformance.scorecard.d30.value}%` : ipo.listedPerformance.scorecard.d30?.reason || "Window not complete"}</strong></span>
          <span>90d close-to-close: <strong>{ipo.listedPerformance.scorecard.d90?.available ? `${ipo.listedPerformance.scorecard.d90.value}%` : ipo.listedPerformance.scorecard.d90?.reason || "Window not complete"}</strong></span>
        </div>
      )}

      {ipo.listedPerformance?.listingGainLoss?.available && (
        <div className="ipo-listed-strip">
          <span>Since listing: <strong className={ipo.listedPerformance.listingGainLoss.value >= 0 ? "up" : "down"}>{ipo.listedPerformance.listingGainLoss.display}</strong></span>
        </div>
      )}
    </article>
  );
}

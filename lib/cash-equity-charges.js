/**
 * Zerodha NSE cash-equity schedule used by the desk.
 * Delivery DP is ₹15.34 (₹13 + 18% GST already inside that line).
 * GST at 18% applies only to brokerage + NSE transaction + SEBI — never to STT, stamp, or DP again.
 * Slippage is an assumption, default 0.05% of turnover each way, and is labeled as such.
 */

const RATE_CARD = {
  asOf: "2026-12-12",
  source: "Zerodha charges page, NSE equity",
  sttDelivery: 0.001,
  sttIntradaySell: 0.00025,
  nseTxn: 0.0000307,
  sebiPerCrore: 10,
  stampDeliveryBuy: 0.00015,
  stampIntradayBuy: 0.00003,
  brokerageIntradayRate: 0.0003,
  brokerageCap: 20,
  dpDeliverySell: 15.34,
  gst: 0.18,
  slippageBpsDefault: 5,
};

function rupee(n) {
  return Math.round(n * 100) / 100;
}

function finite(n) {
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

function roundTrip({
  product = "delivery",
  shares,
  entry,
  exit,
  slippageBps = RATE_CARD.slippageBpsDefault,
} = {}) {
  const qty = finite(shares);
  const buyPx = finite(entry);
  const sellPx = finite(exit);
  if (qty == null || qty <= 0 || !Number.isInteger(qty) || buyPx == null || buyPx <= 0 || sellPx == null || sellPx <= 0) {
    return { available: false, reason: "Whole shares and positive entry and exit prices are required." };
  }
  const side = product === "intraday" ? "intraday" : "delivery";
  const buyTurnover = rupee(qty * buyPx);
  const sellTurnover = rupee(qty * sellPx);
  const buyBrokerage = side === "delivery" ? 0 : rupee(Math.min(RATE_CARD.brokerageCap, buyTurnover * RATE_CARD.brokerageIntradayRate));
  const sellBrokerage = side === "delivery" ? 0 : rupee(Math.min(RATE_CARD.brokerageCap, sellTurnover * RATE_CARD.brokerageIntradayRate));
  const brokerage = rupee(buyBrokerage + sellBrokerage);
  const stt = side === "delivery"
    ? rupee((buyTurnover + sellTurnover) * RATE_CARD.sttDelivery)
    : rupee(sellTurnover * RATE_CARD.sttIntradaySell);
  const nse = rupee((buyTurnover + sellTurnover) * RATE_CARD.nseTxn);
  const sebi = rupee(((buyTurnover + sellTurnover) / 1e7) * RATE_CARD.sebiPerCrore);
  const stamp = side === "delivery"
    ? rupee(buyTurnover * RATE_CARD.stampDeliveryBuy)
    : rupee(buyTurnover * RATE_CARD.stampIntradayBuy);
  const dp = side === "delivery" ? RATE_CARD.dpDeliverySell : 0;
  const gst = rupee((brokerage + nse + sebi) * RATE_CARD.gst);
  const bps = finite(slippageBps) == null ? RATE_CARD.slippageBpsDefault : finite(slippageBps);
  const slippage = rupee(((buyTurnover + sellTurnover) * bps) / 10000);
  const charges = rupee(brokerage + stt + nse + sebi + stamp + dp + gst);
  const grossPnl = rupee(sellTurnover - buyTurnover);
  const netPnl = rupee(grossPnl - charges - slippage);
  return {
    available: true,
    product: side,
    shares: qty,
    buyTurnover,
    sellTurnover,
    brokerage,
    stt,
    nse,
    sebi,
    stamp,
    dp,
    gst,
    charges,
    slippage,
    slippageNote: `${bps} bps each way is an assumption, not an exchange charge.`,
    grossPnl,
    netPnl,
    rateCard: RATE_CARD.asOf,
    source: RATE_CARD.source,
  };
}

function sizeCashPosition({
  entry,
  stop,
  target,
  maxPosition = 10000,
  maxRisk = 500,
  maxGapLoss = 1000,
  minNetRR = 2,
  slippageBps = RATE_CARD.slippageBpsDefault,
  product = "delivery",
} = {}) {
  const px = finite(entry);
  const stopPx = finite(stop);
  const targetPx = finite(target);
  const reasons = [];
  if (px == null || px <= 0) reasons.push("Entry price is missing.");
  if (stopPx == null || px == null || stopPx >= px) reasons.push("Stop must sit below the entry.");
  if (targetPx == null || px == null || targetPx <= px) reasons.push("Target must sit above the entry.");
  if (reasons.length) {
    return { available: false, shares: 0, reasons, clearsMinRR: false };
  }
  const riskPerShare = px - stopPx;
  const byRisk = Math.floor(maxRisk / riskPerShare);
  const byPosition = Math.floor(maxPosition / px);
  const byGap = Math.floor(maxGapLoss / (px * 0.02));
  const shares = Math.max(0, Math.min(byRisk, byPosition, byGap));
  if (shares < 1) reasons.push("One share breaks the position, risk, or 2% gap cap.");
  const atTarget = shares > 0 ? roundTrip({ product, shares, entry: px, exit: targetPx, slippageBps }) : null;
  const atStop = shares > 0 ? roundTrip({ product, shares, entry: px, exit: stopPx, slippageBps }) : null;
  const netReward = atTarget?.available ? atTarget.netPnl : null;
  const netRisk = atStop?.available ? Math.abs(atStop.netPnl) : null;
  const netRR = netReward != null && netRisk > 0 ? rupee(netReward / netRisk) : null;
  const clearsMinRR = netRR != null && netRR >= minNetRR && netReward > 0;
  if (shares > 0 && !clearsMinRR) reasons.push(`Net reward:risk after costs is ${netRR ?? "unavailable"}, below ${minNetRR}:1.`);
  return {
    available: shares > 0,
    shares,
    notional: shares > 0 ? rupee(shares * px) : null,
    riskPerShare: rupee(riskPerShare),
    atTarget,
    atStop,
    netReward,
    netRisk,
    netRR,
    clearsMinRR,
    reasons,
  };
}

function deliveryNetReturn(entry, exit) {
  const buy = finite(entry);
  const sell = finite(exit);
  if (buy == null || buy <= 0 || sell == null || sell <= 0) return null;
  const stt = (buy + sell) * RATE_CARD.sttDelivery;
  const nse = (buy + sell) * RATE_CARD.nseTxn;
  const sebi = ((buy + sell) / 1e7) * RATE_CARD.sebiPerCrore;
  const stamp = buy * RATE_CARD.stampDeliveryBuy;
  const gst = (nse + sebi) * RATE_CARD.gst;
  const slippage = ((buy + sell) * RATE_CARD.slippageBpsDefault) / 10000;
  const variable = stt + nse + sebi + stamp + gst + slippage;
  return {
    grossReturnPct: rupee(((sell - buy) / buy) * 100),
    netReturnPct: rupee(((sell - buy - variable) / buy) * 100),
    variableCostPct: rupee((variable / buy) * 100),
    dpPerScripInr: RATE_CARD.dpDeliverySell,
    dpNote: "₹15.34 DP is charged once per scrip on the sell. It is not inside the percent because the backtest does not know the share count.",
    slippageNote: "5 bps each way is an assumption, not an exchange charge.",
  };
}

module.exports = { RATE_CARD, roundTrip, sizeCashPosition, deliveryNetReturn };

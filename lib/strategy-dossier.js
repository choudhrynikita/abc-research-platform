/**
 * Institutional strategy dossier builder.
 *
 * Policy:
 * - Confidence is derived from verified inputs only (completeness + signal agreement).
 * - Backtests use only verified OHLCV and documented rules — never invent win rates.
 * - Missing data → explicit unavailable messages, never estimates.
 */

const DATA_UNAVAILABLE = "Data Unavailable";
const { deliveryNetReturn } = require("./cash-equity-charges");

const COST_ASSUMPTIONS = [
  "CNC delivery on the underlying: ₹0 brokerage",
  "STT 0.1% on the buy and 0.1% on the sell",
  "NSE transaction charge 0.00307% both sides",
  "SEBI ₹10 per crore both sides",
  "Stamp duty 0.015% on the buy",
  "GST 18% on NSE + SEBI only",
  "Slippage 5 bps each way is an assumption",
  "DP ₹15.34 per scrip on the sell is extra and is not inside the return percent",
  "Daily bars, no lookahead",
];

function isFiniteNum(n) {
  return n != null && typeof n === "number" && Number.isFinite(n);
}

function clamp(n, lo = 0, hi = 100) {
  if (!isFiniteNum(n)) return null;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/**
 * @param {Array<{ name: string, available: boolean, weight?: number, value?: any }>} fields
 * @param {Array<{ name: string, aligned: boolean|null }>} agreements - null = not evaluable
 * @param {object|null} backtestQuality - { samples, winRate } only when real trades exist
 */
function buildConfidenceScore({ fields = [], agreements = [], backtestQuality = null } = {}) {
  const total = fields.length || 1;
  const available = fields.filter((f) => f.available).length;
  const completeness = (available / total) * 100;

  const evaluable = agreements.filter((a) => a.aligned === true || a.aligned === false);
  const aligned = evaluable.filter((a) => a.aligned === true).length;
  const agreementPct = evaluable.length ? (aligned / evaluable.length) * 100 : null;

  // Weights: completeness 55%, agreement 35%, backtest quality 10% (only if samples ≥ 20)
  let score = completeness * 0.55;
  const parts = [
    {
      component: "Data completeness",
      weight: 0.55,
      value: Number(completeness.toFixed(1)),
      detail: `${available}/${total} verified input fields present`,
    },
  ];

  if (agreementPct != null) {
    score += agreementPct * 0.35;
    parts.push({
      component: "Signal agreement",
      weight: 0.35,
      value: Number(agreementPct.toFixed(1)),
      detail: `${aligned}/${evaluable.length} evaluable factors aligned with thesis`,
    });
  } else {
    score += completeness * 0.175; // half of agreement weight back to completeness
    parts.push({
      component: "Signal agreement",
      weight: 0.35,
      value: null,
      detail: "Insufficient multi-factor signals to score agreement",
    });
  }

  let backtestContribution = null;
  if (backtestQuality?.available && (backtestQuality.samples ?? 0) >= 20) {
    const wr = isFiniteNum(backtestQuality.winRate) ? backtestQuality.winRate : null;
    if (wr != null) {
      score += wr * 0.1;
      backtestContribution = wr;
      parts.push({
        component: "Historical rule performance",
        weight: 0.1,
        value: Number(wr.toFixed(1)),
        detail: `${backtestQuality.samples} closed rule-based trades on verified OHLCV (not a guarantee)`,
      });
    }
  } else {
    parts.push({
      component: "Historical rule performance",
      weight: 0.1,
      value: null,
      detail:
        backtestQuality?.reason ||
        "Backtest not applied — insufficient history or rules not evaluable",
    });
  }

  const final = clamp(score);
  return {
    score: final,
    methodology:
      "Composite of verified data completeness (55%), multi-factor signal agreement (35%), and optional rule-based historical hit rate when ≥20 trades (10%). Not a probability of future success.",
    components: parts,
    fieldsPresent: available,
    fieldsTotal: total,
    agreementPct,
    backtestContribution,
    disclaimer:
      "Confidence is an analytical construct from verified inputs — never a guaranteed win rate or expected return.",
  };
}

/**
 * Transparent SMA trend backtest on verified daily OHLCV.
 * Rules (documented):
 *  - Long when close > SMA20 and SMA20 > SMA50 and RSI(14) between 45–70
 *  - Exit when close < SMA20 or RSI > 75 or after maxHold bars
 *  - Stop: entry − 1.5×ATR(14) when ATR available
 *  - Never invents trades if history too short
 */
function runSmaTrendBacktest(candles, { maxHold = 20, minTradesForStats = 5 } = {}) {
  if (!Array.isArray(candles) || candles.length < 80) {
    return {
      available: false,
      reason: "Awaiting Latest Verified Data — need ≥80 daily bars of verified OHLCV for rule backtest",
      samples: 0,
      trades: [],
      assumptions: COST_ASSUMPTIONS,
    };
  }

  const closes = candles.map((c) => c.close).filter((c) => c != null && Number.isFinite(c));
  if (closes.length < 80) {
    return {
      available: false,
      reason: "Verified close series incomplete for backtest",
      samples: 0,
      trades: [],
    };
  }

  // Precompute simple series
  function smaAt(arr, i, period) {
    if (i < period - 1) return null;
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) s += arr[j];
    return s / period;
  }

  function atrAt(i, period = 14) {
    if (i < period) return null;
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const h = candles[j].high;
      const l = candles[j].low;
      const pc = candles[j - 1]?.close;
      if (h == null || l == null || pc == null) return null;
      const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
      sum += tr;
    }
    return sum / period;
  }

  function rsiAt(i, period = 14) {
    if (i < period) return null;
    let gains = 0;
    let losses = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const ch = closes[j] - closes[j - 1];
      if (ch >= 0) gains += ch;
      else losses += Math.abs(ch);
    }
    if (losses === 0) return 100;
    const rs = gains / losses;
    return 100 - 100 / (1 + rs);
  }

  const trades = [];
  let open = null;

  for (let i = 55; i < closes.length; i++) {
    const sma20 = smaAt(closes, i, 20);
    const sma50 = smaAt(closes, i, 50);
    const rsi = rsiAt(i);
    const atr = atrAt(i);
    const px = closes[i];
    const date = candles[i].date || candles[i].time || null;

    if (open) {
      const barsHeld = i - open.entryIndex;
      const stop = open.stop;
      let exitPx = null;
      let reason = null;
      if (stop != null && px <= stop) {
        exitPx = stop;
        reason = "ATR stop";
      } else if (sma20 != null && px < sma20) {
        exitPx = px;
        reason = "Close below SMA20";
      } else if (rsi != null && rsi > 75) {
        exitPx = px;
        reason = "RSI overbought exit";
      } else if (barsHeld >= maxHold) {
        exitPx = px;
        reason = "Max hold";
      }

      if (exitPx != null) {
        const costed = deliveryNetReturn(open.entry, exitPx);
        const retPct = costed?.netReturnPct ?? ((exitPx - open.entry) / open.entry) * 100;
        trades.push({
          entryDate: open.entryDate,
          exitDate: date,
          entry: Number(open.entry.toFixed(2)),
          exit: Number(exitPx.toFixed(2)),
          entryIndex: open.entryIndex,
          returnPct: Number(retPct.toFixed(2)),
          grossReturnPct: costed?.grossReturnPct ?? null,
          variableCostPct: costed?.variableCostPct ?? null,
          dpPerScripInr: costed?.dpPerScripInr ?? 15.34,
          barsHeld,
          reason,
        });
        open = null;
      }
      continue;
    }

    // Entry
    if (
      sma20 != null &&
      sma50 != null &&
      rsi != null &&
      px > sma20 &&
      sma20 > sma50 &&
      rsi >= 45 &&
      rsi <= 70
    ) {
      const stop = atr != null ? px - 1.5 * atr : null;
      open = {
        entryIndex: i,
        entry: px,
        entryDate: date,
        stop: stop != null ? Number(stop.toFixed(2)) : null,
      };
    }
  }

  if (trades.length < minTradesForStats) {
    return {
      available: false,
      reason: `Rule produced only ${trades.length} closed trades — need ≥${minTradesForStats} for statistics (never fabricate)`,
      samples: trades.length,
      barCount: closes.length,
      trades: trades.slice(-20).map(publicTrade),
      outOfSampleTrades: oosSlice(trades, closes.length).map(publicTrade),
      rules: [
        "Long when close > SMA20, SMA20 > SMA50, RSI 45–70",
        "Exit on close < SMA20, RSI > 75, ATR stop (1.5×), or max hold 20 bars",
      ],
      assumptions: COST_ASSUMPTIONS,
    };
  }

  const rets = trades.map((t) => t.returnPct);
  const wins = rets.filter((r) => r > 0);
  const losses = rets.filter((r) => r <= 0);
  const winRate = (wins.length / trades.length) * 100;
  const lossRate = (losses.length / trades.length) * 100;
  const avgReturn = rets.reduce((a, b) => a + b, 0) / rets.length;
  const avgWin = wins.length ? wins.reduce((a, b) => a + b, 0) / wins.length : null;
  const avgLoss = losses.length ? losses.reduce((a, b) => a + b, 0) / losses.length : null;

  // Equity curve for max drawdown (compound % points simplified as cumulative sum of returns)
  let peak = 0;
  let equity = 0;
  let maxDd = 0;
  for (const r of rets) {
    equity += r;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDd) maxDd = dd;
  }

  const grossProfit = wins.reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));
  const profitFactor =
    grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : wins.length ? null : null;

  const first = trades[0]?.entryDate;
  const last = trades[trades.length - 1]?.exitDate;

  return {
    available: true,
    samples: trades.length,
    winRate: Number(winRate.toFixed(1)),
    lossRate: Number(lossRate.toFixed(1)),
    averageReturnPct: Number(avgReturn.toFixed(2)),
    averageWinPct: avgWin != null ? Number(avgWin.toFixed(2)) : null,
    averageLossPct: avgLoss != null ? Number(avgLoss.toFixed(2)) : null,
    maxDrawdownPctPoints: Number(maxDd.toFixed(2)),
    profitFactor,
    sharpeRatio: null, // requires risk-free / std with full equity series — not fabricated
    sortinoRatio: null,
    numberOfTrades: trades.length,
    period: { from: first || null, to: last || null },
    rules: [
      "Long when close > SMA20, SMA20 > SMA50, RSI 45–70",
      "Exit on close < SMA20, RSI > 75, ATR stop (1.5×), or max hold 20 bars",
    ],
    assumptions: COST_ASSUMPTIONS,
    trades: trades.slice(-25).map(publicTrade),
    barCount: closes.length,
    outOfSampleTrades: oosSlice(trades, closes.length).map(publicTrade),
    disclaimer:
      "Backtest is a transparent mechanical simulation on historical verified prices — not a promise of future performance.",
  };
}

/**
 * Build a full institutional recommendation package from classified evidence.
 */
function buildInvestmentDossier({
  symbol = null,
  name = null,
  action = null,
  price = null,
  horizon = null,
  investorProfile = null,
  thesis = null,
  bullishFactors = [],
  bearishFactors = [],
  riskFactors = [],
  technicalSignals = [],
  fundamentalSignals = [],
  sectorOutlook = null,
  competitorNote = null,
  valuationSummary = null,
  entry = null,
  entryZones = null,
  targets = {},
  stopLoss = null,
  riskRewardRatio = null,
  holdingPeriod = null,
  invalidation = [],
  capitalAllocation = null,
  positionSizing = null,
  confidence = null,
  backtest = null,
  dataClassification = "mixed",
} = {}) {
  return {
    version: "institutional-dossier-v1",
    symbol,
    name,
    action,
    price,
    investmentThesis: thesis || null,
    whyRecommended: thesis || null,
    bullishFactors: bullishFactors.filter(Boolean),
    bearishFactors: bearishFactors.filter(Boolean),
    riskFactors: riskFactors.filter(Boolean),
    supportingTechnicalSignals: technicalSignals.filter(Boolean),
    supportingFundamentalSignals: fundamentalSignals.filter(Boolean),
    sectorOutlook: sectorOutlook || null,
    competitorComparison: competitorNote || DATA_UNAVAILABLE,
    valuationSummary: valuationSummary || null,
    tradeConviction: confidence?.score != null ? confidence : null,
    confidence,
    positionSizingGuidance: positionSizing || capitalAllocation || null,
    entryPrice: entry,
    additionalEntryZones: entryZones,
    targetLevels: {
      t1: targets?.t1 ?? null,
      t2: targets?.t2 ?? null,
      t3: targets?.t3 ?? null,
      notes: targets?.notes || null,
    },
    stopLoss,
    riskRewardRatio,
    holdingPeriod: holdingPeriod || horizon || null,
    invalidationConditions: invalidation.filter(Boolean),
    capitalAllocationSuggestion: capitalAllocation || null,
    suitableInvestorProfile: investorProfile || null,
    backtest: withStudyOnly(backtest || {
      available: false,
      reason: "Backtest not run for this instrument",
    }),
    dataClassification,
    policy: {
      zeroHallucination: true,
      factVsOpinion:
        "Verified prices/fundamentals/chain data are facts. Scores, thesis text, and confidence are analytical opinions derived from those facts.",
    },
  };
}

/**
 * Directional underlying proxy backtest for options bias alignment.
 * Uses verified OHLCV of the underlying only — NOT historical option premiums.
 * Clearly labeled so it is never presented as multi-leg P&L.
 *
 * Rules (documented):
 *  Bullish bias proxy: long underlying when close > SMA20, SMA20 > SMA50, RSI 45–70
 *  Bearish bias proxy: short-proxy (inverse long) when close < SMA20, SMA20 < SMA50, RSI 30–55
 *  Neutral bias: no trades — unavailable
 *  Exit: opposite structure, RSI extreme, ATR stop, or maxHold bars
 */
function backtestDirectionalProxy(candles, bias = "Bullish", opts = {}) {
  const direction =
    String(bias || "").toLowerCase() === "bearish"
      ? "bearish"
      : String(bias || "").toLowerCase() === "bullish"
        ? "bullish"
        : "neutral";

  if (direction === "neutral") {
    return {
      available: false,
      reason:
        "Underlying directional proxy not applicable for Neutral / non-directional options structures",
      samples: 0,
      proxyType: "underlying-directional",
      disclaimer:
        "This is not a multi-leg options premium backtest. Historical option premiums are unavailable from free verified feeds.",
    };
  }

  // Reuse SMA trend engine for bullish; invert returns for bearish proxy
  const base = backtestSmaTrend(candles, opts);
  if (!base.available) {
    return {
      ...base,
      proxyType: "underlying-directional",
      bias: direction,
      disclaimer:
        "Underlying directional proxy only — not multi-leg option P&L. Premium series unavailable.",
      assumptions: [
        ...(base.assumptions || []),
        `Proxy bias: ${direction}`,
        "Does not model option theta, gamma, or premium decay",
      ],
    };
  }

  if (direction === "bullish") {
    return {
      ...base,
      proxyType: "underlying-directional",
      bias: "bullish",
      methodology:
        "Long underlying when SMA20>SMA50, price>SMA20, RSI 45–70 — proxy for bullish options bias alignment",
      disclaimer:
        "Underlying directional proxy on verified OHLCV — NOT historical multi-leg option premium P&L. Past proxy performance is not a guarantee.",
      assumptions: [
        ...(base.assumptions || []),
        "Does not model option premiums, Greeks, or gap risk on option legs",
      ],
    };
  }

  // Bearish: invert each trade return (short-proxy on same entry rules flipped)
  // Re-run with inverted entry logic by flipping close series relative to trend
  // Simpler honest approach: invert returns of bullish rule as approximation of short side
  // Better: custom loop for bearish entries
  const bearish = backtestSmaTrendBearish(candles, opts);
  return {
    ...bearish,
    proxyType: "underlying-directional",
    bias: "bearish",
    methodology:
      "Short-proxy on underlying when SMA20<SMA50, price<SMA20, RSI 30–55 — proxy for bearish options bias",
    disclaimer:
      "Underlying directional proxy on verified OHLCV — NOT historical multi-leg option premium P&L. Past proxy performance is not a guarantee.",
  };
}

/** Bearish mirror of SMA trend rule on verified OHLCV */
function runSmaTrendBearish(candles, { maxHold = 20, minTradesForStats = 5 } = {}) {
  if (!Array.isArray(candles) || candles.length < 80) {
    return {
      available: false,
      reason: "Awaiting Latest Verified Data — need ≥80 daily bars for bearish proxy backtest",
      samples: 0,
      trades: [],
    };
  }
  const closes = candles.map((c) => c.close).filter((c) => c != null && Number.isFinite(c));
  if (closes.length < 80) {
    return { available: false, reason: "Verified close series incomplete", samples: 0, trades: [] };
  }

  function smaAt(arr, i, period) {
    if (i < period - 1) return null;
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) s += arr[j];
    return s / period;
  }
  function atrAt(i, period = 14) {
    if (i < period) return null;
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const h = candles[j].high;
      const l = candles[j].low;
      const pc = candles[j - 1]?.close;
      if (h == null || l == null || pc == null) return null;
      sum += Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    }
    return sum / period;
  }
  function rsiAt(i, period = 14) {
    if (i < period) return null;
    let gains = 0;
    let losses = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const ch = closes[j] - closes[j - 1];
      if (ch >= 0) gains += ch;
      else losses += Math.abs(ch);
    }
    if (losses === 0) return 100;
    return 100 - 100 / (1 + gains / losses);
  }

  const trades = [];
  let open = null;
  for (let i = 55; i < closes.length; i++) {
    const sma20 = smaAt(closes, i, 20);
    const sma50 = smaAt(closes, i, 50);
    const rsi = rsiAt(i);
    const atr = atrAt(i);
    const px = closes[i];
    const date = candles[i].date || candles[i].time || null;

    if (open) {
      const barsHeld = i - open.entryIndex;
      const stop = open.stop;
      let exitPx = null;
      let reason = null;
      if (stop != null && px >= stop) {
        exitPx = stop;
        reason = "ATR stop (short)";
      } else if (sma20 != null && px > sma20) {
        exitPx = px;
        reason = "Close above SMA20";
      } else if (rsi != null && rsi < 25) {
        exitPx = px;
        reason = "RSI oversold exit";
      } else if (barsHeld >= maxHold) {
        exitPx = px;
        reason = "Max hold";
      }
      if (exitPx != null) {
        // Short return: (entry - exit) / entry
        const retPct = ((open.entry - exitPx) / open.entry) * 100;
        trades.push({
          entryDate: open.entryDate,
          exitDate: date,
          entry: Number(open.entry.toFixed(2)),
          exit: Number(exitPx.toFixed(2)),
          returnPct: Number(retPct.toFixed(2)),
          barsHeld,
          reason,
          side: "short-proxy",
        });
        open = null;
      }
      continue;
    }

    if (
      sma20 != null &&
      sma50 != null &&
      rsi != null &&
      px < sma20 &&
      sma20 < sma50 &&
      rsi >= 30 &&
      rsi <= 55
    ) {
      const stop = atr != null ? px + 1.5 * atr : null;
      open = {
        entryIndex: i,
        entry: px,
        entryDate: date,
        stop: stop != null ? Number(stop.toFixed(2)) : null,
      };
    }
  }

  if (trades.length < minTradesForStats) {
    return {
      available: false,
      reason: `Bearish proxy produced only ${trades.length} closed trades — need ≥${minTradesForStats} (never fabricate)`,
      samples: trades.length,
      trades: trades.slice(-20),
      rules: [
        "Short-proxy when close < SMA20, SMA20 < SMA50, RSI 30–55",
        "Exit on close > SMA20, RSI < 25, ATR stop (1.5×), or max hold 20",
      ],
      assumptions: ["Underlying short-proxy only", "No option premium modeling"],
    };
  }

  const rets = trades.map((t) => t.returnPct);
  const wins = rets.filter((r) => r > 0);
  const losses = rets.filter((r) => r <= 0);
  const winRate = (wins.length / trades.length) * 100;
  const lossRate = (losses.length / trades.length) * 100;
  const avgReturn = rets.reduce((a, b) => a + b, 0) / rets.length;
  let peak = 0;
  let equity = 0;
  let maxDd = 0;
  for (const r of rets) {
    equity += r;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDd) maxDd = dd;
  }
  const grossProfit = wins.reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));
  const profitFactor = grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : null;

  return {
    available: true,
    samples: trades.length,
    winRate: Number(winRate.toFixed(1)),
    lossRate: Number(lossRate.toFixed(1)),
    averageReturnPct: Number(avgReturn.toFixed(2)),
    averageWinPct: wins.length ? Number((wins.reduce((a, b) => a + b, 0) / wins.length).toFixed(2)) : null,
    averageLossPct: losses.length
      ? Number((losses.reduce((a, b) => a + b, 0) / losses.length).toFixed(2))
      : null,
    maxDrawdownPctPoints: Number(maxDd.toFixed(2)),
    profitFactor,
    sharpeRatio: null,
    sortinoRatio: null,
    numberOfTrades: trades.length,
    period: { from: trades[0]?.entryDate || null, to: trades[trades.length - 1]?.exitDate || null },
    rules: [
      "Short-proxy when close < SMA20, SMA20 < SMA50, RSI 30–55",
      "Exit on close > SMA20, RSI < 25, ATR stop (1.5×), or max hold 20",
    ],
    assumptions: [
      "Underlying short-proxy only — not option premium P/L and not the CNC delivery cost model",
      "Verified Yahoo/NSE daily OHLCV",
      "Gross price change only. Brokerage, STT and slippage are not applied to this short proxy.",
    ],
    trades: trades.slice(-25),
    disclaimer:
      "Underlying directional proxy — not multi-leg options backtest. Past performance is not a guarantee.",
  };
}

function splitFactors(reasons = []) {
  const bullish = [];
  const bearish = [];
  const risk = [];
  const technical = [];
  const fundamental = [];
  for (const r of reasons) {
    const text = typeof r === "string" ? r : r?.text || "";
    const cat = typeof r === "object" ? r?.category : null;
    const lower = text.toLowerCase();
    if (!text) continue;
    if (cat === "Technical" || /sma|rsi|macd|adx|trend|breakout|volume|dma|support|resistance/i.test(text)) {
      technical.push(text);
    }
    if (cat === "Fundamental" || /roe|margin|revenue|fcf|p\/e|valuation|fii|dii|breadth/i.test(text)) {
      fundamental.push(text);
    }
    if (/risk|overbought|volatil|weak|bearish|underperform|sell|outflow|debt/i.test(lower)) {
      if (/risk|overbought|volatil|drawdown|stop/i.test(lower)) risk.push(text);
      else bearish.push(text);
    } else if (/bullish|strong|positive|outperform|buying|support|healthy|golden/i.test(lower)) {
      bullish.push(text);
    }
  }
  return { bullish, bearish, risk, technical, fundamental };
}

function publicTrade(trade) {
  const { entryIndex, ...rest } = trade;
  return rest;
}

function oosSlice(trades, barCount) {
  if (barCount < 1260) return [];
  const splitAt = Math.floor(barCount * 0.7);
  return trades.filter((trade) => trade.entryIndex >= splitAt);
}

function withStudyOnly(result) {
  const body = result || { available: false, reason: "Backtest not run" };
  const oos = Array.isArray(body.outOfSampleTrades) ? body.outOfSampleTrades : [];
  const longWindow = (body.barCount || 0) >= 1260;
  const walkForward = longWindow && oos.length >= 30
    ? {
        available: true,
        oosTrades: oos.length,
        profitFactor: null,
        maxDrawdownPct: null,
        pValueVsRandom: null,
        vsNifty50Tri: null,
        reason: `${oos.length} out-of-sample trades sit in the last 30% of a five-year window. Profit factor, a p-value versus random, and Nifty 50 TRI are still not computed.`,
      }
    : {
        available: false,
        oosTrades: longWindow ? oos.length : null,
        profitFactor: null,
        maxDrawdownPct: null,
        pValueVsRandom: null,
        vsNifty50Tri: null,
        reason: longWindow
          ? `Out-of-sample trades are ${oos.length}. Need at least 30 before an OOS statistic is shown.`
          : "History on this run is under five years, so no out-of-sample split is claimed. Any profit factor above is in-sample and study-only.",
      };
  return {
    ...body,
    validation: "UNPROVEN",
    studyLabel: "UNPROVEN / Study only",
    inSample: body.available === true,
    walkForward,
  };
}

function backtestSmaTrend(candles, opts) {
  return withStudyOnly(runSmaTrendBacktest(candles, opts));
}

function backtestSmaTrendBearish(candles, opts) {
  return withStudyOnly(runSmaTrendBearish(candles, opts));
}

module.exports = {
  buildConfidenceScore,
  backtestSmaTrend,
  backtestDirectionalProxy,
  backtestSmaTrendBearish,
  buildInvestmentDossier,
  splitFactors,
  DATA_UNAVAILABLE,
};

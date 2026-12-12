const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { buildSentiment } = require("../lib/fiidii-insights");
const { deliveryNetReturn } = require("../lib/cash-equity-charges");
const { backtestSmaTrend } = require("../lib/strategy-dossier");
const { applyStrategyEligibility } = require("../lib/strategy-eligibility");

describe("FII session label", () => {
  it("does not call a negative FII day accumulation", () => {
    const live = {
      fii: { netValue: -444.45 },
      dii: { netValue: 1272.32 },
    };
    const history = [
      { date: "11-Dec-2026", fiiNet: -444.45, diiNet: 1272.32 },
      { date: "10-Dec-2026", fiiNet: 2000, diiNet: 100 },
      { date: "09-Dec-2026", fiiNet: 1800, diiNet: 50 },
      { date: "08-Dec-2026", fiiNet: 1500, diiNet: 20 },
      { date: "05-Dec-2026", fiiNet: 1400, diiNet: 10 },
    ];
    const sentiment = buildSentiment(live, history);
    assert.equal(sentiment.available, true);
    assert.match(sentiment.label, /1D: FII Net Selling/);
    assert.match(sentiment.label, /5D FII Rolling/);
    assert.doesNotMatch(sentiment.label, /accumulation/i);
    assert.ok(sentiment.rolling5.fii.value > 0);
  });
});

describe("delivery backtest costs", () => {
  it("keeps DP out of the percent and reduces the gross return", () => {
    const row = deliveryNetReturn(250, 260);
    assert.ok(row.netReturnPct < row.grossReturnPct);
    assert.equal(row.dpPerScripInr, 15.34);
    assert.match(row.dpNote, /not inside the percent/);
  });

  it("labels the SMA study as net of the delivery schedule", () => {
    const candles = [];
    let px = 100;
    for (let i = 0; i < 200; i += 1) {
      px *= 1.004;
      candles.push({ date: `2024-01-${String((i % 28) + 1).padStart(2, "0")}`, open: px, high: px * 1.01, low: px * 0.99, close: px, volume: 1_000_000 });
    }
    const result = backtestSmaTrend(candles);
    assert.ok(result.assumptions.some((line) => /STT 0.1%/.test(line)));
    assert.equal(result.walkForward.available, false);
    assert.match(result.studyLabel, /UNPROVEN/);
    assert.ok(!JSON.stringify(result.assumptions).includes("No transaction costs"));
  });
});

describe("stale option chain", () => {
  it("blocks a live decision when the chain is stale", () => {
    const strategy = {
      name: "Bull call",
      bias: "Bullish",
      expiry: "2099-12-31",
      mode: "live",
      status: "Live",
      type: "Debit Spread",
      strikes: [{ action: "BUY", premium: 10, type: "CE" }, { action: "SELL", premium: 4, type: "CE" }],
      payoff: { available: true, maxLoss: 6, maxProfit: 10 },
      analytics: { liquidityRating: "High" },
    };
    const live = applyStrategyEligibility(strategy, {
      marketStatus: { isLive: true, sessionDate: "2026-12-12" },
      technical: { trend: "BULLISH" },
      assetClass: "index",
      chainStale: true,
    });
    assert.equal(live.chainStale, true);
    assert.notEqual(live.eligibility.decision, "LIVE");
    assert.ok(live.eligibility.blockers.some((line) => /stale/i.test(line)));
  });
});

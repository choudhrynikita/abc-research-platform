const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { movingAverage, vixRegime, formatIndexLevel, GIFT_NIFTY } = require("../lib/command-center");
const { listingWindows } = require("../lib/ipo-research");
const { backtestSmaTrend } = require("../lib/strategy-dossier");

describe("command center units", () => {
  it("formats an index level without a rupee sign", () => {
    assert.equal(formatIndexLevel(25921.8).includes("₹"), false);
    assert.equal(GIFT_NIFTY.available, false);
    assert.equal(GIFT_NIFTY.price, null);
  });

  it("computes a moving average only when the window is full", () => {
    assert.equal(movingAverage([1, 2, 3], 5), null);
    assert.equal(movingAverage([10, 20, 30], 3), 20);
  });

  it("classifies a printed VIX without inventing the print", () => {
    assert.equal(vixRegime(null).band, null);
    assert.equal(vixRegime(11).band, "Low");
    assert.equal(vixRegime(15).band, "Normal");
    assert.equal(vixRegime(20).band, "Elevated");
    assert.equal(vixRegime(28).band, "High");
  });
});

describe("listing windows", () => {
  it("returns a 30-day close only when that close exists", () => {
    const candles = [
      { date: "2026-01-02", close: 100 },
      { date: "2026-02-02", close: 110 },
    ];
    const windows = listingWindows(candles, "02-Jan-2026");
    assert.equal(windows.d30.available, true);
    assert.equal(windows.d30.value, 10);
    assert.equal(windows.d90.available, false);
    assert.match(windows.d90.reason, /not complete/i);
  });
});

describe("study-only backtest label", () => {
  it("never publishes a walk-forward result", () => {
    const bt = backtestSmaTrend([]);
    assert.equal(bt.validation, "UNPROVEN");
    assert.equal(bt.walkForward.available, false);
    assert.equal(bt.walkForward.profitFactor, null);
    assert.equal(bt.walkForward.pValueVsRandom, null);
    assert.equal(bt.walkForward.vsNifty50Tri, null);
  });
});

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { roundTrip, sizeCashPosition } = require("../lib/cash-equity-charges");

describe("Zerodha NSE cash charges", () => {
  it("delivery round trip uses ₹15.34 DP and does not GST the DP line again", () => {
    const trip = roundTrip({ product: "delivery", shares: 100, entry: 1000, exit: 1100, slippageBps: 5 });
    assert.equal(trip.brokerage, 0);
    assert.equal(trip.stt, 210);
    assert.equal(trip.nse, 6.45);
    assert.equal(trip.sebi, 0.21);
    assert.equal(trip.stamp, 15);
    assert.equal(trip.dp, 15.34);
    assert.equal(trip.gst, 1.2);
    assert.equal(trip.slippage, 105);
    assert.match(trip.slippageNote, /assumption/i);
    assert.equal(trip.netPnl, 9646.8);
  });

  it("intraday caps brokerage at ₹20 an order, taxes the sell for STT, and charges no DP", () => {
    const trip = roundTrip({ product: "intraday", shares: 100, entry: 1000, exit: 1100, slippageBps: 5 });
    assert.equal(trip.brokerage, 40);
    assert.equal(trip.stt, 27.5);
    assert.equal(trip.stamp, 3);
    assert.equal(trip.dp, 0);
    assert.equal(trip.gst, 8.4);
    assert.equal(trip.netPnl, 9809.44);
  });

  it("sizes whole shares and can fail a 2:1 net gate", () => {
    const tight = sizeCashPosition({
      entry: 1000,
      stop: 990,
      target: 1020,
      maxPosition: 10000,
      maxRisk: 500,
      maxGapLoss: 1000,
      minNetRR: 2,
      product: "delivery",
    });
    assert.equal(Number.isInteger(tight.shares), true);
    assert.equal(tight.shares > 0, true);
    assert.equal(tight.clearsMinRR, false);

    const wide = sizeCashPosition({
      entry: 250,
      stop: 240,
      target: 280,
      maxPosition: 10000,
      maxRisk: 500,
      maxGapLoss: 1000,
      minNetRR: 2,
      product: "delivery",
    });
    assert.equal(wide.shares, 40);
    assert.equal(wide.clearsMinRR, true);
  });
});

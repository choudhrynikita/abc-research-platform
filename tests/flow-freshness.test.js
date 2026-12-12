const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { assessFlowFreshness, marketPhase, parseSessionIso } = require("../lib/session-freshness");

describe("FII cache freshness", () => {
  it("parses NSE session dates", () => {
    assert.equal(parseSessionIso("14-Aug-2026"), "2026-08-14");
  });

  it("marks an August cache stale on a December weekend", () => {
    const freshness = assessFlowFreshness({
      sessionDate: "14-Aug-2026",
      dataStatus: "cached",
      now: new Date("2026-12-12T15:00:00Z"),
    });
    assert.equal(freshness.stale, true);
    assert.equal(freshness.cachedSessionDate, "2026-08-14");
    assert.equal(freshness.expectedSessionDate, "2026-12-11");
  });

  it("keeps Friday's session current on Saturday", () => {
    const freshness = assessFlowFreshness({
      sessionDate: "11-Dec-2026",
      dataStatus: "cached",
      now: new Date("2026-12-12T15:00:00Z"),
    });
    assert.equal(freshness.stale, false);
  });

  it("names the weekend phase", () => {
    assert.equal(marketPhase(new Date("2026-12-12T15:00:00Z")).phase, "CLOSED");
    assert.equal(marketPhase(new Date("2026-12-14T04:30:00Z")).phase, "LIVE");
    assert.equal(marketPhase(new Date("2026-12-14T03:40:00Z")).phase, "PRE");
    assert.equal(marketPhase(new Date("2026-12-14T10:15:00Z")).phase, "POST");
  });
});

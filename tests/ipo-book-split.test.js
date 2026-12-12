const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { isDebtIssue, parsePriceBandNumbers } = require("../lib/ipo-institutional");

describe("IPO equity book", () => {
  it("keeps NCD symbols off the equity book and parses the band", () => {
    assert.equal(isDebtIssue({ symbol: "AELNCD4", issueType: "NCD" }), true);
    assert.equal(isDebtIssue({ symbol: "EXAMPLE", issueType: "Equity", ipoType: "SME" }), false);
    assert.deepEqual(parsePriceBandNumbers("₹ 210 to ₹ 221"), { priceMin: 210, priceMax: 221 });
    assert.deepEqual(parsePriceBandNumbers("₹ 1,000"), { priceMin: 1000, priceMax: 1000 });
    assert.deepEqual(parsePriceBandNumbers(""), { priceMin: null, priceMax: null });
  });
});

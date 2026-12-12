const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { sanitizeJson } = require("../lib/json-safe");

describe("strict JSON sanitize", () => {
  it("turns NaN and Infinity into null and still parses", () => {
    const clean = sanitizeJson({ a: Number.NaN, b: Infinity, c: -Infinity, d: 1, e: [undefined] });
    assert.deepEqual(clean, { a: null, b: null, c: null, d: 1, e: [null] });
    assert.equal(JSON.stringify(clean).includes("NaN"), false);
    assert.deepEqual(JSON.parse(JSON.stringify(clean)), clean);
  });
});

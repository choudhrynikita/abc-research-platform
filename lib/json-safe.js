/**
 * Replace NaN, Infinity and undefined so JSON.parse of the response cannot fail
 * and a missing figure is null rather than a non-JSON token.
 */
function sanitizeJson(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") return null;
  if (value == null) return value === undefined ? null : value;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? value.toISOString() : null;
  }
  if (Array.isArray(value)) return value.map((item) => sanitizeJson(item));
  if (typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "function" || typeof item === "symbol") continue;
      out[key] = sanitizeJson(item);
    }
    return out;
  }
  return null;
}

module.exports = { sanitizeJson };

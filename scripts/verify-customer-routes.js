/**
 * Production-server checks for the customer routes.
 * Usage: node scripts/verify-customer-routes.js [baseUrl]
 */
const { NAV_HREFS } = require("../lib/nav-config");

const BASE = process.argv[2] || process.env.ABC_BASE || "http://127.0.0.1:4000";

const PAGES = NAV_HREFS;
const APIS = [
  "/api/health",
  "/api/command-center",
  "/api/fiidii/dashboard",
  "/api/news",
  "/api/report-center",
  "/api/funds/dashboard",
  "/api/commodities/dashboard",
  "/api/ipo/terminal",
];

function assertJson(text, path) {
  const body = JSON.parse(text);
  if (body._meta) {
    if (!body._meta.source) throw new Error(`${path} missing _meta.source`);
    if (!body._meta.fetchedAt) throw new Error(`${path} missing _meta.fetchedAt`);
  }
  return body;
}

async function main() {
  let failed = 0;
  const titles = new Map();
  for (const path of PAGES) {
    const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(45000) });
    const html = await res.text();
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1] || "";
    console.log(`${res.ok ? "OK  " : "FAIL"} ${res.status} ${path} title=${title}`);
    if (!res.ok || !title) failed += 1;
    if (titles.has(title)) {
      console.error(`FAIL duplicate title ${title} on ${path} and ${titles.get(title)}`);
      failed += 1;
    }
    titles.set(title, path);
  }

  for (const path of APIS) {
    const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(45000) });
    const text = await res.text();
    let body;
    try {
      body = assertJson(text, path);
    } catch (error) {
      console.error(`FAIL ${path} ${error.message}`);
      failed += 1;
      continue;
    }
    const ok = res.status >= 200 && res.status < 500;
    console.log(`${ok ? "OK  " : "FAIL"} ${res.status} ${path}`);
    if (!ok) failed += 1;
    if (path === "/api/command-center") {
      const blob = JSON.stringify({
        nifty: body.indices?.nifty?.display,
        bank: body.indices?.bank?.display,
        vix: body.indices?.vix?.display,
        gift: body.giftNifty,
      });
      if (blob.includes("₹")) {
        console.error("FAIL index display contains ₹");
        failed += 1;
      }
      if (body.giftNifty?.price != null) {
        console.error("FAIL GIFT Nifty price was invented");
        failed += 1;
      }
    }
    if (path === "/api/fiidii/dashboard" && body.freshness?.stale) {
      console.log(`NOTE FII stale cache ${body.freshness.cachedSessionDate} expected ${body.freshness.expectedSessionDate}`);
    }
    if (path === "/api/ipo/terminal" && body.counts) {
      console.log(`NOTE IPO equity open ${body.counts.open} debt ${body.counts.debt}`);
    }
  }

  const sized = await fetch(`${BASE}/api/cash/size`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ entry: 250, stop: 240, target: 280, maxPosition: 10000, maxRisk: 500, maxGapLoss: 1000, product: "delivery" }),
  });
  const sizeBody = JSON.parse(await sized.text());
  console.log(`${sized.ok && sizeBody.shares === 40 ? "OK  " : "FAIL"} ${sized.status} /api/cash/size shares=${sizeBody.shares}`);
  if (!(sized.ok && sizeBody.shares === 40 && sizeBody.clearsMinRR === true)) failed += 1;

  if (failed) {
    console.error(`\nVerification failed: ${failed}`);
    process.exit(1);
  }
  console.log("\nCustomer route verification passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

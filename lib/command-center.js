const { fetchChart } = require("./yahoo");
const { marketPhase } = require("./session-freshness");
const { buildInstitutionalFiiDiiDashboard } = require("./fiidii-institutional");
const { buildInstitutionalIpoDashboard } = require("./ipo-institutional");
const { buildNewsDesk } = require("./news-engine");

function movingAverage(closes, period) {
  if (!Array.isArray(closes) || closes.length < period) return null;
  const slice = closes.slice(-period);
  if (slice.some((value) => !Number.isFinite(value))) return null;
  return Math.round((slice.reduce((sum, value) => sum + value, 0) / period) * 100) / 100;
}

function vixRegime(level) {
  if (level == null || !Number.isFinite(Number(level))) {
    return { band: null, note: "India VIX print is unavailable." };
  }
  const value = Number(level);
  let band = "Normal";
  if (value < 13) band = "Low";
  else if (value < 18) band = "Normal";
  else if (value < 25) band = "Elevated";
  else band = "High";
  return {
    band,
    note: "Desk bands on the printed level: below 13 low, 13–18 normal, 18–25 elevated, 25 and above high. Not a forecast.",
  };
}

function formatIndexLevel(value) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  return Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const GIFT_NIFTY = {
  available: false,
  label: "GIFT Nifty",
  price: null,
  display: null,
  unit: "index points",
  reason: "No verified GIFT Nifty feed is wired. An ETF or a different contract is not substituted.",
};

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

async function indexSnapshot(symbol, label) {
  try {
    const chart = await fetchChart(symbol, "1d", "2y");
    const closes = (chart.candles || []).map((candle) => Number(candle.close)).filter((value) => Number.isFinite(value));
    const price = chart.meta?.regularMarketPrice ?? closes.at(-1) ?? null;
    const previousClose = chart.meta?.chartPreviousClose ?? chart.meta?.previousClose ?? (closes.length > 1 ? closes.at(-2) : null);
    const changePercent = price != null && previousClose
      ? Number((((price - previousClose) / previousClose) * 100).toFixed(2))
      : null;
    const sma20 = movingAverage(closes, 20);
    const sma50 = movingAverage(closes, 50);
    const sma200 = movingAverage(closes, 200);
    const versus = (average) => (price != null && average != null ? (price >= average ? "above" : "below") : null);
    return {
      available: price != null,
      symbol,
      label,
      unit: "index points",
      price,
      display: formatIndexLevel(price),
      previousClose,
      changePercent,
      sma20,
      sma50,
      sma200,
      vsSma20: versus(sma20),
      vsSma50: versus(sma50),
      vsSma200: versus(sma200),
      bars: closes.length,
      asOf: chart.meta?.regularMarketTime ? new Date(chart.meta.regularMarketTime * 1000).toISOString() : null,
      source: "Yahoo Finance Chart API",
    };
  } catch (error) {
    return {
      available: false,
      symbol,
      label,
      unit: "index points",
      price: null,
      display: null,
      reason: error.message,
      source: "Yahoo Finance Chart API",
    };
  }
}

async function flowSnapshot() {
  try {
    const dash = await withTimeout(buildInstitutionalFiiDiiDashboard(), 8000);
    if (!dash) return { available: false, reason: "FII/DII request exceeded 8 seconds.", unit: "₹ Cr" };
    if (!dash.available) return { available: false, reason: dash.message || "FII/DII feed unavailable.", freshness: dash.freshness || null, unit: "₹ Cr" };
    return {
      available: true,
      sessionDate: dash.sessionDate,
      dataStatus: dash.dataStatus,
      freshness: dash.freshness,
      netFii: dash.overview?.netFii ?? null,
      netDii: dash.overview?.netDii ?? null,
      unit: "₹ Cr",
      source: dash.source,
      indexFutures: {
        available: false,
        reason: "The NSE cash FII/DII feed does not publish index-futures flow. That figure is not estimated.",
      },
    };
  } catch (error) {
    return { available: false, reason: error.message, unit: "₹ Cr" };
  }
}

async function ipoSnapshot() {
  try {
    const dash = await withTimeout(buildInstitutionalIpoDashboard(), 8000);
    if (!dash) return { available: false, reason: "IPO book request exceeded 8 seconds." };
    const open = dash.sections?.open || [];
    return {
      available: true,
      openEquityCount: dash.counts?.open ?? open.length,
      debtCount: dash.counts?.debt ?? 0,
      openNames: open.slice(0, 5).map((ipo) => ipo.companyName).filter(Boolean),
      source: dash.source,
      refreshedAt: dash.refreshedAt,
    };
  } catch (error) {
    return { available: false, reason: error.message };
  }
}

async function newsSnapshot() {
  try {
    const desk = await withTimeout(buildNewsDesk({}), 8000);
    if (!desk?.items) return { available: false, reason: "Headline feed did not return in time." };
    return {
      available: desk.available === true,
      tone: desk.summary?.tone || null,
      items: (desk.items || []).slice(0, 4).map((item) => ({
        title: item.title,
        url: item.url || null,
        source: item.publisher || item.feed || null,
      })),
      source: desk._meta?.source || "Google News RSS (India) + Yahoo Finance news search",
    };
  } catch (error) {
    return { available: false, reason: error.message };
  }
}

async function buildCommandCenter() {
  const [nifty, bank, vix, flows, ipo, news] = await Promise.all([
    indexSnapshot("^NSEI", "Nifty 50"),
    indexSnapshot("^NSEBANK", "Bank Nifty"),
    indexSnapshot("^INDIAVIX", "India VIX"),
    flowSnapshot(),
    ipoSnapshot(),
    newsSnapshot(),
  ]);
  const session = marketPhase();
  return {
    title: "Daily Market Command",
    session,
    indices: { nifty, bank, vix },
    vixRegime: vixRegime(vix.price),
    giftNifty: GIFT_NIFTY,
    flows,
    breadth: {
      available: false,
      reason: "Advance/decline is not shown here. A fast Nifty 500 screen would omit most of the book, so breadth stays on the full screen.",
      href: "/nifty500",
    },
    ipo,
    news,
    alerts: [
      flows.freshness?.stale
        ? `STALE DATA: FII/DII cache is ${flows.freshness.cachedSessionDate || "undated"}; the expected session is ${flows.freshness.expectedSessionDate}.`
        : null,
      session.phase !== "LIVE" ? `Cash session is ${session.label}. ${session.detail}` : null,
    ].filter(Boolean),
  };
}

module.exports = {
  buildCommandCenter,
  movingAverage,
  vixRegime,
  formatIndexLevel,
  GIFT_NIFTY,
};

const { formatInrCr } = require("./format");

function consecutiveDays(history, field, direction) {
  let count = 0;
  for (const row of history) {
    const v = row[field];
    if (v == null) break;
    if (direction === "buy" && v > 0) count += 1;
    else if (direction === "sell" && v < 0) count += 1;
    else break;
  }
  return count;
}

function buildVerifiedInsights(live, history, aggregates) {
  const insights = [];
  const recent = history.slice(0, Math.min(22, history.length));

  if (live?.fii?.netValue != null && live?.dii?.netValue != null) {
    if (live.fii.netValue > 0 && live.dii.netValue > 0) {
      insights.push({
        type: "flow",
        text: "Both FIIs and DIIs are net buyers in the latest verified NSE session — broad institutional participation.",
        confidence: "high",
      });
    } else if (live.fii.netValue < 0 && live.dii.netValue > 0) {
      insights.push({
        type: "flow",
        text: "DII buying has offset recent foreign selling pressure in the latest session.",
        confidence: "high",
      });
    } else if (live.fii.netValue > 0 && live.dii.netValue < 0) {
      insights.push({
        type: "flow",
        text: "FII-led buying with DII profit-taking in the latest session — foreign accumulation with domestic distribution.",
        confidence: "high",
      });
    } else if (live.fii.netValue < 0 && live.dii.netValue < 0) {
      insights.push({
        type: "risk",
        text: "Both FIIs and DIIs were net sellers in the latest session — distribution risk elevated.",
        confidence: "high",
      });
    }
  }

  const fiiStreak = consecutiveDays(history, "fiiNet", "buy");
  const fiiSellStreak = consecutiveDays(history, "fiiNet", "sell");
  if (fiiStreak >= 3) {
    insights.push({
      type: "trend",
      text: `FIIs have recorded net buying for ${fiiStreak} consecutive stored sessions.`,
      confidence: fiiStreak >= 5 ? "high" : "medium",
    });
  }
  if (fiiSellStreak >= 3) {
    insights.push({
      type: "trend",
      text: `FIIs have recorded net selling for ${fiiSellStreak} consecutive stored sessions.`,
      confidence: fiiSellStreak >= 5 ? "high" : "medium",
    });
  }

  const diiStreak = consecutiveDays(history, "diiNet", "buy");
  if (diiStreak >= 3) {
    insights.push({
      type: "trend",
      text: `DIIs have supported the market with net buying for ${diiStreak} consecutive stored sessions.`,
      confidence: "medium",
    });
  }

  if (aggregates?.fii?.monthly?.available && aggregates?.dii?.monthly?.available) {
    const fiiM = aggregates.fii.monthly.value;
    const diiM = aggregates.dii.monthly.value;
    if (fiiM > 0 && diiM > 0) {
      insights.push({
        type: "monthly",
        text: `Monthly institutional flows are positive — FII net ${fiiM.toLocaleString()} Cr, DII net ${diiM.toLocaleString()} Cr (verified sessions).`,
        confidence: "medium",
      });
    } else if (fiiM < 0 && diiM > 0) {
      insights.push({
        type: "monthly",
        text: `Monthly DII inflows (${diiM.toLocaleString()} Cr) are absorbing FII outflows (${fiiM.toLocaleString()} Cr).`,
        confidence: "medium",
      });
    }
  }

  if (recent.length >= 5) {
    const fiiBuyDays = recent.filter((r) => r.fiiNet != null && r.fiiNet > 0).length;
    const fiiSellDays = recent.filter((r) => r.fiiNet != null && r.fiiNet < 0).length;
    if (fiiBuyDays > fiiSellDays * 1.5) {
      insights.push({
        type: "accumulation",
        text: `FII accumulation pattern: ${fiiBuyDays} of last ${recent.length} stored sessions show net buying.`,
        confidence: "medium",
      });
    } else if (fiiSellDays > fiiBuyDays * 1.5) {
      insights.push({
        type: "distribution",
        text: `FII distribution pattern: ${fiiSellDays} of last ${recent.length} stored sessions show net selling.`,
        confidence: "medium",
      });
    }
  }

  return insights;
}

function finite(n) {
  return n != null && Number.isFinite(Number(n)) ? Number(n) : null;
}

function sumWindow(rows, key) {
  const nums = rows.map((row) => finite(row?.[key])).filter((n) => n != null);
  if (!nums.length) return { value: null, sessions: 0 };
  return {
    value: Number(nums.reduce((sum, n) => sum + n, 0).toFixed(2)),
    sessions: nums.length,
  };
}

function sidePhrase(value, who) {
  if (value == null) return `${who} unavailable`;
  if (value > 0) return `${who} Net Buying (${formatInrCr(value, { signed: true })})`;
  if (value < 0) return `${who} Net Selling (${formatInrCr(value, { signed: true })})`;
  return `${who} flat (${formatInrCr(value, { signed: true })})`;
}

function rollingPhrase(windowLabel, flow) {
  if (flow.value == null) return `${windowLabel} Rolling: unavailable`;
  const side = flow.value > 0 ? "Net Buying" : flow.value < 0 ? "Net Selling" : "flat";
  return `${windowLabel} Rolling: ${side} (${formatInrCr(flow.value, { signed: true })}, ${flow.sessions} sessions)`;
}

function buildSentiment(live, history) {
  const fii = finite(live?.fii?.netValue);
  const dii = finite(live?.dii?.netValue);
  if (fii == null || dii == null) {
    return { label: null, mood: null, available: false, session: null, rolling5: null, rolling10: null };
  }

  const combined = Number((fii + dii).toFixed(2));
  let mood = "Neutral";
  if (combined > 3000) mood = "Bullish";
  else if (combined > 0) mood = "Cautiously Bullish";
  else if (combined < -3000) mood = "Bearish";
  else if (combined < 0) mood = "Cautiously Bearish";

  const rows = Array.isArray(history) ? history : [];
  const fii5 = sumWindow(rows.slice(0, 5), "fiiNet");
  const dii5 = sumWindow(rows.slice(0, 5), "diiNet");
  const fii10 = sumWindow(rows.slice(0, 10), "fiiNet");
  const dii10 = sumWindow(rows.slice(0, 10), "diiNet");

  // A negative session is never called accumulation. A rolling buy is labeled with its window.
  const label = [
    `1D: ${sidePhrase(fii, "FII")} | ${sidePhrase(dii, "DII")}`,
    rollingPhrase("5D FII", fii5),
    rollingPhrase("10D FII", fii10),
  ].join(" | ");

  return {
    label,
    mood,
    combined,
    available: true,
    session: { fii, dii, combined },
    rolling5: { fii: fii5, dii: dii5 },
    rolling10: { fii: fii10, dii: dii10 },
  };
}

function buildMarketStatus() {
  const now = new Date();
  const ist = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const day = ist.getDay();
  const hours = ist.getHours();
  const mins = ist.getMinutes();
  const timeVal = hours * 60 + mins;

  const isWeekday = day >= 1 && day <= 5;
  const marketOpen = 9 * 60 + 15;
  const marketClose = 15 * 60 + 30;
  const isOpen = isWeekday && timeVal >= marketOpen && timeVal <= marketClose;

  return {
    status: isOpen ? "open" : "closed",
    label: isOpen ? "Market Open" : "Market Closed",
    timezone: "Asia/Kolkata",
    checkedAt: now.toISOString(),
  };
}

module.exports = { buildVerifiedInsights, buildSentiment, buildMarketStatus };
const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function istParts(now = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const bag = Object.fromEntries(fmt.formatToParts(now).map((part) => [part.type, part.value]));
  const hour = Number(bag.hour);
  const minute = Number(bag.minute);
  return {
    weekday: bag.weekday,
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    minutes: hour * 60 + minute,
    iso: `${bag.year}-${bag.month}-${bag.day}`,
    label: `${bag.weekday} ${bag.day} ${bag.month} ${bag.year}, ${bag.hour}:${bag.minute} IST`,
  };
}

function utcDate(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day));
}

function isoFromUtc(date) {
  return date.toISOString().slice(0, 10);
}

function rollToWeekday(date, step) {
  let cursor = new Date(date.getTime());
  do {
    cursor = new Date(cursor.getTime() + step * 86400000);
  } while (cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6);
  return cursor;
}

/** Last NSE cash session that should already have a print. */
function expectedSessionIso(now = new Date()) {
  const parts = istParts(now);
  const weekend = parts.weekday === "Sat" || parts.weekday === "Sun";
  const beforeOpen = parts.minutes < 9 * 60 + 15;
  if (weekend) {
    let cursor = utcDate(parts.year, parts.month, parts.day);
    while (cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6) {
      cursor = new Date(cursor.getTime() - 86400000);
    }
    return isoFromUtc(cursor);
  }
  if (beforeOpen) return isoFromUtc(rollToWeekday(utcDate(parts.year, parts.month, parts.day), -1));
  return parts.iso;
}

function parseSessionIso(value) {
  if (value == null || value === "") return null;
  const text = String(value).trim();
  const named = text.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (named) {
    const month = MONTHS[named[2].toLowerCase()];
    if (!month) return null;
    return `${named[3]}-${String(month).padStart(2, "0")}-${String(named[1]).padStart(2, "0")}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  return null;
}

function marketPhase(now = new Date()) {
  const parts = istParts(now);
  if (parts.weekday === "Sat" || parts.weekday === "Sun") {
    return { phase: "CLOSED", label: "Weekend", detail: "Cash session is shut. Prints are the last verified close.", ist: parts.label };
  }
  if (parts.minutes < 9 * 60) {
    return { phase: "CLOSED", label: "Before pre-open", detail: "NSE pre-open starts 09:00 IST.", ist: parts.label };
  }
  if (parts.minutes < 9 * 60 + 15) {
    return { phase: "PRE", label: "Pre-open", detail: "Cash opens at 09:15 IST. Levels are the previous close until the first print.", ist: parts.label };
  }
  if (parts.minutes < 15 * 60 + 30) {
    return { phase: "LIVE", label: "Cash live", detail: "09:15–15:30 IST.", ist: parts.label };
  }
  return { phase: "POST", label: "Post-close", detail: "Cash is done for the day. The figure is the last print.", ist: parts.label };
}

function assessFlowFreshness({ sessionDate, dataStatus, now = new Date() } = {}) {
  const cachedSessionDate = parseSessionIso(sessionDate);
  const expectedSessionDate = expectedSessionIso(now);
  const live = dataStatus === "live" && cachedSessionDate === expectedSessionDate;
  const stale = live ? false : !cachedSessionDate || cachedSessionDate < expectedSessionDate;
  return {
    stale,
    live,
    cachedSessionDate,
    expectedSessionDate,
    dataStatus: dataStatus || null,
  };
}

module.exports = {
  istParts,
  expectedSessionIso,
  parseSessionIso,
  marketPhase,
  assessFlowFreshness,
};

// Pure domain model for TPCR Trip Planner WTI view (zero DOM dependencies).
// Implements the TPCR Trip Planner small-multiples visual data contract.

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function roundTenth(value) {
  return Math.round(value * 10) / 10;
}

/**
 * Classify a WTI value against a park's 365-day actual cutoffs (q33_3, q66_7).
 * Tie rule: < q33_3 => quiet; q33_3 <= value <= q66_7 => typical; > q66_7 => busy.
 */
export function classifyWti(value, cutoffs) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  const v = Number(value);
  if (cutoffs && typeof cutoffs.p5 === 'number' && typeof cutoffs.p25 === 'number' &&
      typeof cutoffs.median === 'number' && typeof cutoffs.p75 === 'number' && typeof cutoffs.p95 === 'number') {
    if (v <= cutoffs.p5) return 'Shortest waits';
    if (v <= cutoffs.p25) return 'Short waits';
    if (v <= cutoffs.median) return 'Below average';
    if (v <= cutoffs.p75) return 'Moderate waits';
    if (v <= cutoffs.p95) return 'Long waits';
    return 'Very long waits';
  }
  if (v <= 15) return 'Short waits';
  if (v <= 22) return 'Below average';
  if (v <= 28) return 'Moderate waits';
  if (v <= 34) return 'Long waits';
  return 'Very long waits';
}

export function parseIsoDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatShortDay(iso) {
  const dt = parseIsoDate(iso);
  return `${SHORT_DAYS[dt.getUTCDay()]} ${dt.getUTCDate()}`;
}

export function formatDateLong(iso) {
  const dt = parseIsoDate(iso);
  return `${SHORT_DAYS[dt.getUTCDay()]} ${SHORT_MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}, ${dt.getUTCFullYear()}`;
}

export function enumerateDates(startIso, endIso) {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];
  const out = [];
  for (let cur = new Date(start); cur <= end; cur.setUTCDate(cur.getUTCDate() + 1)) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cur.getUTCDate()).padStart(2, '0');
    out.push(`${y}-${m}-${d}`);
  }
  return out;
}

/**
 * Choose Lindsay's exact confidence line based on horizon from todayIso to endDateIso.
 * 1 to 14 days ahead => short-horizon line; >14 days ahead => long-horizon line.
 */
export function selectConfidenceLine(endDateIso, todayIso, copy) {
  const end = parseIsoDate(endDateIso);
  const today = parseIsoDate(todayIso);
  const diffDays = Math.round((end - today) / 86400000);
  return diffDays > 14 ? copy.confidenceLong : copy.confidenceShort;
}

/**
 * Compute per-park small-multiples view from flat rows matching Ann's data contract:
 *   { park, park_name, date, forecast_value, snapshot_time }
 * Best day rule: per park, among non-null days, round each to 0.1, take minimum,
 * mark every day equal to it. If fewer than 2 non-null days, mark no best day.
 */
export function computeTripView({ rows, cutoffsByPark, parkOrder, dates, includePaid = true }) {
  const byPark = new Map();
  for (const code of parkOrder) byPark.set(code, []);
  for (const r of rows) {
    if (!byPark.has(r.park)) byPark.set(r.park, []);
    byPark.get(r.park).push(r);
  }

  let minObserved = Infinity;
  let maxObserved = -Infinity;
  let snapshotTime = null;

  const panels = parkOrder.map((code) => {
    const parkRows = byPark.get(code) || [];
    const byDate = new Map(parkRows.map((r) => [r.date, r]));
    const cutoffs = cutoffsByPark[code] || null;
    const parkName = (parkRows[0] && parkRows[0].park_name) || (cutoffs && cutoffs.name) || code;

    const validValues = [];
    for (const d of dates) {
      const r = byDate.get(d);
      if (r && r.snapshot_time && !snapshotTime) snapshotTime = r.snapshot_time;
      if (r && r.forecast_value !== null && r.forecast_value !== undefined && !Number.isNaN(Number(r.forecast_value))) {
        const rounded = roundTenth(Number(r.forecast_value));
        validValues.push(rounded);
        if (rounded < minObserved) minObserved = rounded;
        if (rounded > maxObserved) maxObserved = rounded;
      }
    }

    const canMarkBest = includePaid && validValues.length >= 2;
    const minVal = canMarkBest ? Math.min(...validValues) : null;

    const days = dates.map((d) => {
      const r = byDate.get(d);
      const raw = r ? r.forecast_value : null;
      const isMissing = raw === null || raw === undefined || Number.isNaN(Number(raw));
      if (isMissing) {
        return {
          date: d,
          dayLabel: formatShortDay(d),
          value: null,
          rounded: null,
          label: null,
          is_best: false,
          is_missing: true,
        };
      }
      const num = Number(raw);
      const rounded = roundTenth(num);
      return {
        date: d,
        dayLabel: formatShortDay(d),
        value: num,
        rounded,
        label: classifyWti(num, cutoffs),
        is_best: canMarkBest && rounded === minVal,
        is_missing: false,
      };
    });

    const bestDays = days.filter((d) => d.is_best);
    const hasAnyForecast = validValues.length > 0;
    return {
      park: code,
      park_name: parkName,
      days,
      bestDays,
      hasAnyForecast,
      hasTies: bestDays.length > 1,
    };
  });

  // Shared minutes scale: 10 to 30 min per Ann's spec, expanding cleanly in 5-min steps if needed.
  let scaleMin = 10;
  let scaleMax = 30;
  if (minObserved < 10) scaleMin = Math.max(0, Math.floor(minObserved / 5) * 5);
  if (maxObserved > 30) scaleMax = Math.ceil(maxObserved / 5) * 5;
  const ticks = [];
  const step = (scaleMax - scaleMin) > 35 ? 10 : 5;
  for (let t = scaleMin; t <= scaleMax; t += step) ticks.push(t);

  // Paid-answer summary: best park per day, best overall days, day to avoid.
  const bestParkByDay = (includePaid ? dates : []).map((d) => {
    let winner = null;
    for (const p of panels) {
      const day = p.days.find((x) => x.date === d);
      if (!day || day.is_missing) continue;
      if (!winner || day.rounded < winner.rounded) {
        winner = { date: d, dayLabel: day.dayLabel, park: p.park, park_name: p.park_name, rounded: day.rounded, label: day.label };
      }
    }
    return winner;
  }).filter(Boolean);

  const dayAverages = (includePaid ? dates : []).map((d) => {
    const vals = panels.map((p) => p.days.find((x) => x.date === d)).filter((x) => x && !x.is_missing);
    if (!vals.length) return null;
    const avg = roundTenth(vals.reduce((s, x) => s + x.rounded, 0) / vals.length);
    return { date: d, dayLabel: formatShortDay(d), avg };
  }).filter(Boolean);

  const sortedByAvg = [...dayAverages].sort((a, b) => a.avg - b.avg);
  const overallBestDays = sortedByAvg.slice(0, Math.min(2, sortedByAvg.length));
  const avoidDay = sortedByAvg.length > 1 ? sortedByAvg[sortedByAvg.length - 1] : null;

  const altText = buildAltText({ panels, dates, includeBest: includePaid });

  return {
    panels,
    dates,
    scaleMin,
    scaleMax,
    ticks,
    snapshotTime,
    bestParkByDay,
    overallBestDays,
    avoidDay,
    altText,
  };
}

export function buildAltText({ panels, dates, includeBest = true }) {
  if (!panels.length || !dates.length) return '';
  const names = panels.map((p) => p.park_name);
  const parksList = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  const startStr = formatDateLong(dates[0]);
  const endStr = formatDateLong(dates[dates.length - 1]);
  const intro = 'Forecast average actual wait in minutes (Wait Time Index) for ' + parksList + ', ' + startStr + ' to ' + endStr + '. One panel per park, one row per day.';
  if (!includeBest) return intro + ' Forecasts can miss.';
  const bestParts = panels.map((p) => {
    if (!p.bestDays.length) return `${p.park_name}: no best day`;
    const daysStr = p.bestDays.map((d) => `${d.dayLabel}, ${d.rounded.toFixed(1)} min`).join(' / ');
    return `${p.park_name}: ${daysStr}`;
  });
  return intro + ' Best day for each park, its lowest forecast in the trip: ' + bestParts.join('; ') + '. Forecasts can miss.';
}

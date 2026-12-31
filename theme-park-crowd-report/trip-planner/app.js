import { TRIP_PLANNER_CONFIG } from './config.js';
import { TRIP_PLANNER_COPY } from './copy.js';
import {
  computeTripView,
  enumerateDates,
  selectConfidenceLine,
} from './wti-model.js';
import { renderWtiChart } from './wti-chart.js';

const parkDataCache = new Map();
let cutoffsMeta = null;
let cutoffsByPark = {};

const MOCK_DATASETS = {
  ties: {
    notice: 'QA mock state: tie at 0.1 min (both tied days marked best in #0072B2 bold).',
    dates: ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16'],
    parkOrder: ['MK', 'EP', 'HS', 'AK'],
    rows: [
      // MK tie: Tue 12 and Thu 14 both 14.2 min
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-12', forecast_value: 14.2, snapshot_time: '2026-12-06' },
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-13', forecast_value: 15.8, snapshot_time: '2026-12-06' },
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-14', forecast_value: 14.24, snapshot_time: '2026-12-06' },
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-15', forecast_value: 17.1, snapshot_time: '2026-12-06' },
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-16', forecast_value: 18.4, snapshot_time: '2026-12-06' },
      // EP single best
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-12', forecast_value: 19.8, snapshot_time: '2026-12-06' },
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-13', forecast_value: 18.9, snapshot_time: '2026-12-06' },
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-14', forecast_value: 20.5, snapshot_time: '2026-12-06' },
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-15', forecast_value: 22.8, snapshot_time: '2026-12-06' },
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-16', forecast_value: 23.4, snapshot_time: '2026-12-06' },
      // HS tie: Wed 13 and Thu 14 both 21.0 min
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-12', forecast_value: 24.3, snapshot_time: '2026-12-06' },
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-13', forecast_value: 21.0, snapshot_time: '2026-12-06' },
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-14', forecast_value: 21.0, snapshot_time: '2026-12-06' },
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-15', forecast_value: 26.8, snapshot_time: '2026-12-06' },
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-16', forecast_value: 25.2, snapshot_time: '2026-12-06' },
      // AK single best
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-12', forecast_value: 21.1, snapshot_time: '2026-12-06' },
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-13', forecast_value: 19.4, snapshot_time: '2026-12-06' },
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-14', forecast_value: 22.0, snapshot_time: '2026-12-06' },
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-15', forecast_value: 25.8, snapshot_time: '2026-12-06' },
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-16', forecast_value: 26.2, snapshot_time: '2026-12-06' },
    ],
  },
  missing: {
    notice: 'QA mock state: missing park-day ("no forecast", never best) and park with no forecast on any day.',
    dates: ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16'],
    parkOrder: ['MK', 'EP', 'HS', 'AK'],
    rows: [
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-12', forecast_value: 13.4, snapshot_time: '2026-12-06' },
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-13', forecast_value: null, snapshot_time: '2026-12-06' },
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-14', forecast_value: 12.9, snapshot_time: '2026-12-06' },
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-15', forecast_value: 13.9, snapshot_time: '2026-12-06' },
      { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-16', forecast_value: 16.3, snapshot_time: '2026-12-06' },
      // EP only 1 non-null day => no best day marked
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-12', forecast_value: null, snapshot_time: '2026-12-06' },
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-13', forecast_value: 19.0, snapshot_time: '2026-12-06' },
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-14', forecast_value: null, snapshot_time: '2026-12-06' },
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-15', forecast_value: null, snapshot_time: '2026-12-06' },
      { park: 'EP', park_name: 'EPCOT', date: '2027-01-16', forecast_value: null, snapshot_time: '2026-12-06' },
      // HS normal with one missing
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-12', forecast_value: 24.3, snapshot_time: '2026-12-06' },
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-13', forecast_value: 20.5, snapshot_time: '2026-12-06' },
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-14', forecast_value: null, snapshot_time: '2026-12-06' },
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-15', forecast_value: 27.2, snapshot_time: '2026-12-06' },
      { park: 'HS', park_name: 'Hollywood Studios', date: '2027-01-16', forecast_value: 24.7, snapshot_time: '2026-12-06' },
      // AK: no forecast on any trip day
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-12', forecast_value: null, snapshot_time: '2026-12-06' },
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-13', forecast_value: null, snapshot_time: '2026-12-06' },
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-14', forecast_value: null, snapshot_time: '2026-12-06' },
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-15', forecast_value: null, snapshot_time: '2026-12-06' },
      { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-16', forecast_value: null, snapshot_time: '2026-12-06' },
    ],
  },
};

function todayIsoUtc() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function loadCutoffs() {
  const res = await fetch('./cutoffs-365d.json');
  if (!res.ok) throw new Error('Could not load park cutoffs.');
  cutoffsMeta = await res.json();
  cutoffsByPark = Object.fromEntries(cutoffsMeta.parks.map((p) => [p.code, p]));
}

async function loadParkForecast(code) {
  if (parkDataCache.has(code)) return parkDataCache.get(code);
  const res = await fetch(`${TRIP_PLANNER_CONFIG.yearViewDataBase}/${encodeURIComponent(code)}.json`);
  if (!res.ok) throw new Error(`Could not load forecast for ${code}.`);
  const json = await res.json();
  parkDataCache.set(code, json);
  return json;
}

function buildParkCheckboxes(container) {
  container.innerHTML = cutoffsMeta.parks.map((p) => `
    <label class="tp-park-chip">
      <input type="checkbox" name="park" value="${p.code}" ${p.defaultSelected ? 'checked' : ''} />
      <span>${p.name}</span>
    </label>
  `).join('');
}

function getSelectedParks() {
  return [...document.querySelectorAll('input[name="park"]:checked')].map((el) => el.value);
}

function renderPaidPreview(container, view) {
  const blurTarget = container.querySelector('[data-paid-blur-content]');
  if (!blurTarget) return;
  const lines = [];
  if (view.overallBestDays.length) {
    const daysText = view.overallBestDays.map((d) => `${d.dayLabel} (avg WTI ${d.avg.toFixed(1)})`).join(' and ');
    lines.push(`<p><strong>Best days:</strong> ${daysText}</p>`);
  }
  if (view.avoidDay) {
    lines.push(`<p><strong>Day to avoid:</strong> ${view.avoidDay.dayLabel} (avg WTI ${view.avoidDay.avg.toFixed(1)})</p>`);
  }
  if (view.bestParkByDay.length) {
    const picks = view.bestParkByDay.map((b) => `<li><strong>${b.dayLabel}:</strong> ${b.park_name} — WTI ${b.rounded.toFixed(1)} min (${b.label})</li>`).join('');
    lines.push(`<p><strong>Best park each day:</strong></p><ul>${picks}</ul>`);
  }
  const perParkBest = view.panels
    .filter((p) => p.bestDays.length)
    .map((p) => `<li><strong>${p.park_name}:</strong> ${p.bestDays.map((d) => `${d.dayLabel} (${d.rounded.toFixed(1)} min <span style="color:#0072B2;font-weight:700">best</span>)`).join(', ')}</li>`)
    .join('');
  if (perParkBest) {
    lines.push(`<p><strong>Best day per park:</strong></p><ul>${perParkBest}</ul>`);
  }
  blurTarget.innerHTML = lines.join('');
}

let showingDefaultExample = true;

async function loadDefaultExample() {
  const res = await fetch(TRIP_PLANNER_CONFIG.defaultExampleData);
  if (!res.ok) throw new Error('Could not load the example forecast.');
  return res.json();
}

let plannerRequest = 0;

async function updatePlanner() {
  const requestId = ++plannerRequest;
  const chartSlot = document.querySelector('[data-visual-slot="wti-chart"]');
  const paidSlot = document.querySelector('[data-visual-slot="paid-preview"]');
  const msgSlot = document.getElementById('planner-message');
  const startInput = document.getElementById('trip-start');
  const endInput = document.getElementById('trip-end');

  const params = new URLSearchParams(window.location.search);
  const mockMode = params.get('mock');
  if (mockMode && MOCK_DATASETS[mockMode]) {
    const mock = MOCK_DATASETS[mockMode];
    const view = computeTripView({
      rows: mock.rows,
      cutoffsByPark,
      parkOrder: mock.parkOrder,
      dates: mock.dates,
    });
    msgSlot.hidden = true;
    renderWtiChart(chartSlot, view, {
      showBest: true,
      confidenceLine: TRIP_PLANNER_COPY.freeVsPaid.confidenceShort,
      sourceDate: '2026-12-06',
      mockNotice: mock.notice,
    });
    if (paidSlot) {
      paidSlot.hidden = false;
      renderPaidPreview(paidSlot, view);
    }
    return;
  }

  const start = startInput.value;
  const end = endInput.value;
  const parks = getSelectedParks();

  if (!start || !end) {
    chartSlot.innerHTML = '';
    if (paidSlot) paidSlot.hidden = true;
    msgSlot.className = 'tp-inline-msg';
    msgSlot.textContent = TRIP_PLANNER_COPY.emptyStates.noDates;
    msgSlot.hidden = false;
    return;
  }

  if (end < start) {
    chartSlot.innerHTML = '';
    if (paidSlot) paidSlot.hidden = true;
    msgSlot.className = 'tp-inline-msg tp-inline-error';
    msgSlot.textContent = TRIP_PLANNER_COPY.emptyStates.invalidRange;
    msgSlot.hidden = false;
    return;
  }

  if (!parks.length) {
    chartSlot.innerHTML = '';
    if (paidSlot) paidSlot.hidden = true;
    msgSlot.className = 'tp-inline-msg';
    msgSlot.textContent = TRIP_PLANNER_COPY.emptyStates.noParks;
    msgSlot.hidden = false;
    return;
  }

  const dates = enumerateDates(start, end);
  if (dates.length > 21) {
    chartSlot.innerHTML = '';
    if (paidSlot) paidSlot.hidden = true;
    msgSlot.className = 'tp-inline-msg tp-inline-error';
    msgSlot.textContent = 'Pick a trip of 21 days or fewer to keep the chart readable.';
    msgSlot.hidden = false;
    return;
  }

  msgSlot.hidden = true;
  chartSlot.innerHTML = '<div class="tp-skeleton" aria-busy="true"><div class="tp-skeleton-bar" style="width:45%"></div><div class="tp-skeleton-bar" style="width:90%"></div><div class="tp-skeleton-bar" style="width:75%"></div></div>';

  try {
    // The opening example uses the saved Dec 6, 2026 snapshot.
    // Any change by the visitor reads the published forecast JSON.
    const useExample = showingDefaultExample;
    let datasets;
    let viewCutoffs = cutoffsByPark;
    if (useExample) {
      const example = await loadDefaultExample();
      datasets = parks.map((code) => {
        const parkRows = example.rows.filter((r) => r.park === code);
        return {
          park_name: parkRows[0]?.park_name,
          generated: example.snapshot_time,
          days: parkRows.map((r) => ({ date: r.date, wti: r.forecast_value })),
        };
      });
      viewCutoffs = { ...cutoffsByPark, ...example.cutoffs };
    } else {
      datasets = await Promise.all(parks.map((code) => loadParkForecast(code)));
    }
    if (requestId !== plannerRequest) return;
    const rows = [];
    let generated = '';
    let anyData = false;

    datasets.forEach((ds, idx) => {
      const code = parks[idx];
      if (ds.generated && !generated) generated = ds.generated;
      const byDate = new Map((ds.days || []).map((d) => [d.date, d.wti]));
      for (const d of dates) {
        const val = byDate.has(d) ? byDate.get(d) : null;
        if (val !== null && val !== undefined) anyData = true;
        rows.push({
          park: code,
          park_name: ds.park_name || cutoffsByPark[code]?.name || code,
          date: d,
          forecast_value: val,
          snapshot_time: ds.generated || '',
        });
      }
    });

    if (!anyData) {
      chartSlot.innerHTML = '';
      if (paidSlot) paidSlot.hidden = true;
      msgSlot.className = 'tp-inline-msg';
      msgSlot.textContent = TRIP_PLANNER_COPY.emptyStates.outOfRange;
      msgSlot.hidden = false;
      return;
    }

    const view = computeTripView({ rows, cutoffsByPark: viewCutoffs, parkOrder: parks, dates });
    const confidenceLine = selectConfidenceLine(end, useExample ? generated.slice(0, 10) : todayIsoUtc(), TRIP_PLANNER_COPY.freeVsPaid);

    // Free view: show WTI dots + values + quiet/typical/busy; best days stay in Paid preview.
    renderWtiChart(chartSlot, view, {
      showBest: false,
      confidenceLine,
      sourceDate: useExample ? 'Dec 6, 2026, 6:13 AM ET' : generated,
      ...(useExample ? {
        title: 'Example trip: Walt Disney World, December 8 to 12, 2026',
        subtitle: 'Forecast average actual wait in minutes (Wait Time Index) for each park and day. Forecast values, not observed waits.',
      } : {}),
    });

    if (paidSlot) {
      paidSlot.hidden = false;
      renderPaidPreview(paidSlot, view);
    }
  } catch (err) {
    if (requestId !== plannerRequest) return;
    chartSlot.innerHTML = '';
    if (paidSlot) paidSlot.hidden = true;
    msgSlot.className = 'tp-inline-msg tp-inline-error';
    msgSlot.textContent = 'Could not load forecast data right now. Try again in a moment.';
    msgSlot.hidden = false;
  }
}

function applyConfigMode() {
  const isCheckout = TRIP_PLANNER_CONFIG.ctaMode === 'checkout';
  const heroCta = document.getElementById('hero-cta');
  const priceCta = document.getElementById('price-primary-cta');
  const waitlistMicro = document.getElementById('waitlist-microcopy');
  const testWrap = document.getElementById('test-checkout-wrap');

  if (isCheckout) {
    if (heroCta) {
      heroCta.textContent = TRIP_PLANNER_COPY.hero.ctaCheckout;
      heroCta.setAttribute('href', '#price-block');
    }
    if (priceCta) {
      priceCta.textContent = TRIP_PLANNER_COPY.hero.ctaCheckout;
      priceCta.addEventListener('click', (e) => {
        e.preventDefault();
        startCheckout(TRIP_PLANNER_CONFIG.liveCheckoutEndpoint, document.getElementById('checkout-status'));
      });
    }
    if (waitlistMicro) waitlistMicro.hidden = true;
  }

  // Show "Try test checkout" ONLY in internal preview builds (TPCR_PREVIEW=1).
  if (testWrap) {
    testWrap.hidden = !TRIP_PLANNER_CONFIG.previewCheckout;
  }
}

async function startCheckout(endpoint, statusEl) {
  if (statusEl) {
    statusEl.hidden = false;
    statusEl.className = 'tp-inline-msg';
    statusEl.textContent = 'Opening Stripe test checkout...';
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ plan: 'annual_2999' }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.url) {
      window.location.href = data.url;
      return;
    }
    if (statusEl) {
      statusEl.className = 'tp-inline-msg tp-inline-error';
      statusEl.textContent = data.error || 'Test checkout is not configured in this preview environment yet.';
    }
  } catch {
    if (statusEl) {
      statusEl.className = 'tp-inline-msg tp-inline-error';
      statusEl.textContent = 'Could not reach the test checkout endpoint. Try again in a moment.';
    }
  }
}

function wireWaitlistForm() {
  const form = document.getElementById('waitlist-form');
  const emailInput = document.getElementById('waitlist-email');
  const statusEl = document.getElementById('waitlist-status');
  const submitBtn = document.getElementById('waitlist-submit');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = (emailInput.value || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      statusEl.dataset.state = 'error';
      statusEl.textContent = 'Enter a valid email address to join the waitlist.';
      emailInput.focus();
      return;
    }

    submitBtn.disabled = true;
    statusEl.dataset.state = '';
    statusEl.textContent = 'Saving your email...';

    try {
      const fd = new FormData();
      fd.set('email', email);
      fd.set('source', TRIP_PLANNER_CONFIG.waitlistSource);
      const res = await fetch(TRIP_PLANNER_CONFIG.waitlistEndpoint, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && (data.status === 'subscribed' || data.status === 'pending_confirmation' || data.status === 'already_subscribed')) {
        statusEl.dataset.state = 'ok';
        statusEl.textContent = TRIP_PLANNER_COPY.waitlist.confirmation;
        emailInput.value = '';
      } else {
        statusEl.dataset.state = 'error';
        statusEl.textContent = data.error || 'Could not save your email right now. Please try again.';
      }
    } catch {
      statusEl.dataset.state = 'error';
      statusEl.textContent = 'Could not reach the waitlist right now. Please try again.';
    } finally {
      submitBtn.disabled = false;
    }
  });
}

async function init() {
  applyConfigMode();
  wireWaitlistForm();

  const testBtn = document.getElementById('test-checkout-btn');
  if (testBtn) {
    testBtn.addEventListener('click', () => {
      startCheckout(TRIP_PLANNER_CONFIG.testCheckoutEndpoint, document.getElementById('checkout-status'));
    });
  }

  try {
    await loadCutoffs();
    const parkContainer = document.getElementById('park-checkboxes');
    buildParkCheckboxes(parkContainer);

    const startInput = document.getElementById('trip-start');
    const endInput = document.getElementById('trip-end');
    startInput.value = TRIP_PLANNER_CONFIG.defaultStartDate;
    endInput.value = TRIP_PLANNER_CONFIG.defaultEndDate;

    const onSelectionChange = () => {
      showingDefaultExample = false;
      updatePlanner();
    };
    startInput.addEventListener('change', onSelectionChange);
    endInput.addEventListener('change', onSelectionChange);
    parkContainer.addEventListener('change', onSelectionChange);

    await updatePlanner();
  } catch {
    const msgSlot = document.getElementById('planner-message');
    if (msgSlot) {
      msgSlot.className = 'tp-inline-msg tp-inline-error';
      msgSlot.textContent = 'Could not initialize the Trip Planner data.';
      msgSlot.hidden = false;
    }
  }
}

document.addEventListener('DOMContentLoaded', init);

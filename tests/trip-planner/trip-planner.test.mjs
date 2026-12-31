import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  classifyWti,
  computeTripView,
  selectConfidenceLine,
} from '../../theme-park-crowd-report/trip-planner/wti-model.js';
import { TRIP_PLANNER_COPY } from '../../theme-park-crowd-report/trip-planner/copy.js';
import { handleSubscribe, _resetMemoryLimiter } from '../../functions/api/subscribe.js';
import { handleTripPlannerCheckout } from '../../functions/api/trip-planner-checkout.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cutoffsJson = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'theme-park-crowd-report/trip-planner/cutoffs-365d.json'), 'utf8')
);
const distsJson = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'theme-park-crowd-report/year-view-data/distributions.json'), 'utf8')
);
const cutoffsByPark = Object.fromEntries(
  cutoffsJson.parks.map((p) => [p.code, { ...p, ...(distsJson[p.code] || {}) }])
);

test('classifyWti applies the six live year-view crowd labels from distributions.json', () => {
  const mk = cutoffsByPark.MK; // p5=10.3, p25=14.1, median=16.9, p75=19.7, p95=23.7
  assert.equal(classifyWti(mk.p5, mk), 'Shortest waits');
  assert.equal(classifyWti(mk.p25, mk), 'Short waits');
  assert.equal(classifyWti(mk.median, mk), 'Below average');
  assert.equal(classifyWti(mk.p75, mk), 'Moderate waits');
  assert.equal(classifyWti(mk.p95, mk), 'Long waits');
  assert.equal(classifyWti(mk.p95 + 1, mk), 'Very long waits');
  assert.equal(classifyWti(null, mk), null);
});

test('computeTripView marks best day at 0.1 min precision, marks all ties, and handles missing data', () => {
  const dates = ['2027-01-12', '2027-01-13', '2027-01-14'];
  const rows = [
    // MK tie at 14.2 (14.2 vs 14.24)
    { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-12', forecast_value: 14.2, snapshot_time: '2026-12-06' },
    { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-13', forecast_value: 16.0, snapshot_time: '2026-12-06' },
    { park: 'MK', park_name: 'Magic Kingdom', date: '2027-01-14', forecast_value: 14.24, snapshot_time: '2026-12-06' },
    // EP only 1 non-null day -> no best day marked
    { park: 'EP', park_name: 'EPCOT', date: '2027-01-12', forecast_value: null, snapshot_time: '2026-12-06' },
    { park: 'EP', park_name: 'EPCOT', date: '2027-01-13', forecast_value: 19.0, snapshot_time: '2026-12-06' },
    { park: 'EP', park_name: 'EPCOT', date: '2027-01-14', forecast_value: null, snapshot_time: '2026-12-06' },
    // AK all missing
    { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-12', forecast_value: null, snapshot_time: '2026-12-06' },
    { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-13', forecast_value: null, snapshot_time: '2026-12-06' },
    { park: 'AK', park_name: 'Animal Kingdom', date: '2027-01-14', forecast_value: null, snapshot_time: '2026-12-06' },
  ];

  const view = computeTripView({ rows, cutoffsByPark, parkOrder: ['MK', 'EP', 'AK'], dates });
  const [mk, ep, ak] = view.panels;

  assert.equal(mk.hasTies, true);
  assert.deepEqual(mk.bestDays.map((d) => d.date), ['2027-01-12', '2027-01-14']);

  assert.equal(ep.hasAnyForecast, true);
  assert.equal(ep.bestDays.length, 0); // fewer than 2 non-null days
  assert.equal(ep.days[0].is_missing, true);
  assert.equal(ep.days[0].is_best, false);

  assert.equal(ak.hasAnyForecast, false);
  assert.equal(ak.bestDays.length, 0);

  assert.match(view.altText, /Forecast average actual wait in minutes \(Wait Time Index\)/);
  assert.match(view.altText, /Magic Kingdom: Tue 12, 14\.2 min \/ Thu 14, 14\.2 min/);
});

test('selectConfidenceLine switches at 14-day horizon', () => {
  assert.equal(
    selectConfidenceLine('2027-01-10', '2027-01-01', TRIP_PLANNER_COPY.freeVsPaid),
    TRIP_PLANNER_COPY.freeVsPaid.confidenceShort
  );
  assert.equal(
    selectConfidenceLine('2027-01-20', '2027-01-01', TRIP_PLANNER_COPY.freeVsPaid),
    TRIP_PLANNER_COPY.freeVsPaid.confidenceLong
  );
});

test('subscribe endpoint wires tpcr-trip-planner to Beehiiv with send_welcome_email:true and tag source=tpcr-trip-planner (mocked)', async () => {
  _resetMemoryLimiter();
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (url.endsWith('/subscriptions')) {
      return new Response(JSON.stringify({ data: { id: 'sub_11111111-2222-3333-4444-555555555555', status: 'pending' } }), { status: 201 });
    }
    return new Response(JSON.stringify({ data: { ok: true } }), { status: 200 });
  };
  const fakeDb = {
    prepare: () => ({
      bind: () => ({
        run: async () => ({ meta: { changes: 1 } }),
        first: async () => null,
      }),
    }),
  };

  const fd = new FormData();
  fd.set('email', 'planner@example.com');
  fd.set('source', 'tpcr-trip-planner');
  const req = new Request('https://hazeydata.ai/api/subscribe', {
    method: 'POST',
    headers: { Origin: 'https://hazeydata.ai', Accept: 'application/json' },
    body: fd,
  });

  const res = await handleSubscribe(
    req,
    { SIGNUPS: fakeDb, BEEHIIV_API_KEY: 'test_key', BEEHIIV_PUB_ID: 'pub_00000000-0000-0000-0000-000000000000' },
    { fetch: fakeFetch }
  );
  assert.equal(res.status, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.send_welcome_email, true);
  assert.equal(calls[0].body.utm_source, 'tpcr-trip-planner');
  assert.deepEqual(calls[1].body.tags, ['source=tpcr-trip-planner']);
});

test('subscribe endpoint runs no-email dry-run on *.hazeydata.pages.dev preview when secrets are unbound', async () => {
  _resetMemoryLimiter();
  let fetchCalled = false;
  const fd = new FormData();
  fd.set('email', 'preview@example.com');
  fd.set('source', 'tpcr-trip-planner');
  const req = new Request('https://implement-tpcr-jan-01.hazeydata.pages.dev/api/subscribe', {
    method: 'POST',
    headers: { Origin: 'https://implement-tpcr-jan-01.hazeydata.pages.dev', Accept: 'application/json' },
    body: fd,
  });
  const res = await handleSubscribe(req, {}, { fetch: async () => { fetchCalled = true; throw new Error('must not call'); } });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.status, 'subscribed');
  assert.equal(json.dry_run, true);
  assert.equal(fetchCalled, false);
});

test('trip-planner-checkout endpoint enforces test mode only (missing -> 503, live -> 400, test -> 200)', async () => {
  const mkReq = () => new Request('https://implement-tpcr-jan-01.hazeydata.pages.dev/api/trip-planner-checkout', {
    method: 'POST',
    headers: { Origin: 'https://implement-tpcr-jan-01.hazeydata.pages.dev' },
  });

  // 1. Missing key -> 503
  const rMissing = await handleTripPlannerCheckout(mkReq(), {});
  assert.equal(rMissing.status, 503);
  assert.equal((await rMissing.json()).status, 'test_key_missing');

  // 2. Non-test key -> 400 refused
  const rLive = await handleTripPlannerCheckout(mkReq(), {
    STRIPE_TEST_SECRET_KEY: 'sk_' + 'live_forbidden',
    STRIPE_TEST_PRICE_ID: 'price_test_123',
  });
  assert.equal(rLive.status, 400);
  assert.equal((await rLive.json()).status, 'invalid_key_mode');

  // 3. Test key -> mocked Stripe checkout session URL
  let capturedAuth = '';
  let capturedBody = '';
  const rOk = await handleTripPlannerCheckout(
    mkReq(),
    { STRIPE_TEST_SECRET_KEY: 'sk_' + 'test_000000', STRIPE_TEST_PRICE_ID: 'price_test_2999' },
    async (_url, init) => {
      capturedAuth = init.headers['Authorization'] || init.headers.Authorization;
      capturedBody = init.body;
      return new Response(JSON.stringify({ id: 'cs_test_123', url: 'https://checkout.stripe.com/c/pay/cs_test_123' }), { status: 200 });
    }
  );
  assert.equal(rOk.status, 200);
  const okJson = await rOk.json();
  assert.equal(okJson.url, 'https://checkout.stripe.com/c/pay/cs_test_123');
  assert.equal(capturedAuth, 'Bearer sk_' + 'test_000000');
  assert.match(capturedBody, /price_test_2999/);
});

test('Trip Planner HTML has no price other than $29.99/yr, no {{...}} placeholders, and retired pricing.html has no old tiers', () => {
  const html = fs.readFileSync(path.join(ROOT, 'theme-park-crowd-report/trip-planner/index.html'), 'utf8');
  const dollarMatches = html.match(/\$\d+(?:\.\d+)?(?:\/\w+)?/g) || [];
  assert.deepEqual(dollarMatches, ['$29.99/yr']);
  assert.equal(html.includes('{{'), false);
  for (const file of ['pricing.html', 'theme-park-crowd-report/pricing.html', 'theme-park-crowd-report/trip-planner/index.html', 'theme-park-crowd-report/trip-planner/copy.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, file), 'utf8'), /\[TERMS:|Fred at go-live/);
  }

  const pricingHtml = fs.readFileSync(path.join(ROOT, 'theme-park-crowd-report/pricing.html'), 'utf8');
  assert.equal(pricingHtml.includes('$4.99'), false);
  assert.equal(pricingHtml.includes('$9.99'), false);
  assert.equal(pricingHtml.includes('/theme-park-crowd-report/trip-planner'), true);
});

test('both pricing pages show only the $29.99/yr plan and retire old tiers and MAE', () => {
  for (const file of ['pricing.html', 'theme-park-crowd-report/pricing.html']) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.doesNotMatch(html, /\$4\.99|\$9\.99|Explorer|Pro Planner|Free forever|MAE|50% off/i);
    assert.match(html, /\$29\.99/);
    assert.match(html, /Join the waitlist/);
  }
  const apiHtml = fs.readFileSync(path.join(ROOT, 'theme-park-crowd-report/api.html'), 'utf8');
  assert.match(apiHtml, /Developer/);
  assert.match(apiHtml, /Business/);
  assert.match(apiHtml, /Enterprise/);
});

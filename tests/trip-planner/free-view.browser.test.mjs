// Free Trip Planner DOM: the paid answer must not be present, visible or hidden.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const tools = process.env.SIGNUP_TEST_TOOLS;
const root = fileURLToPath(new URL('../..', import.meta.url));
const origin = 'https://hazeydata.ai';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const skip = !tools && 'no SIGNUP_TEST_TOOLS';
let browser, profile;

before(async () => {
  if (!tools) return;
  profile = await mkdtemp(join(tmpdir(), 'trip-planner-chrome-'));
  const puppeteer = createRequire(join(tools, 'package.json'))('puppeteer-core');
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    headless: true, userDataDir: profile, args: ['--no-sandbox'],
  });
});
after(async () => {
  try { await browser?.close(); }
  finally { if (profile) await rm(profile, { recursive: true, force: true }); }
});

async function open({ preview = false, query = '', width = 1280 } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height: 900 });
  await page.setRequestInterception(true);
  page.on('request', async (r) => {
    try {
      const url = new URL(r.url());
      if (url.origin !== origin || r.method() !== 'GET') return await r.abort();
      let p = decodeURIComponent(url.pathname);
      if (p.endsWith('/')) p += 'index.html';
      let body = await readFile(join(root, p));
      if (preview && p === '/theme-park-crowd-report/trip-planner/config.js') {
        body = Buffer.from(body.toString().replace('previewCheckout: false', 'previewCheckout: true'));
      }
      await r.respond({ status: 200, contentType: types[extname(p)] || 'application/octet-stream', body });
    } catch {
      await r.respond({ status: 404, body: '' }).catch(() => {});
    }
  });
  await page.goto(origin + '/theme-park-crowd-report/trip-planner/' + query, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.wti-chart-card');
  return page;
}

async function inspect(page) {
  return page.evaluate(() => {
    const chart = document.querySelector('[data-visual-slot="wti-chart"]');
    const paid = document.querySelector('[data-paid-blur-content]');
    const attributes = [];
    for (const el of document.querySelectorAll('*')) {
      for (const a of el.attributes) {
        if (a.name.startsWith('aria-') || a.name === 'alt' || a.name === 'title') attributes.push(a.value);
      }
    }
    return {
      chart: chart.outerHTML,
      paid: paid.innerHTML,
      paidText: paid.textContent,
      paidHidden: paid.closest('[data-visual-slot="paid-preview"]').hidden,
      paidBars: paid.children.length,
      attributes,
      markers: document.querySelectorAll('[class*="best"], [data-best], [data-is-best]').length,
      blueDots: [...document.querySelectorAll('.wti-dot')].filter((d) => getComputedStyle(d).backgroundColor === 'rgb(0, 114, 178)').length,
      dots: document.querySelectorAll('.wti-dot').length,
      bold: document.querySelectorAll('.wti-day-cell, .wti-val-cell').length
        ? [...document.querySelectorAll('.wti-day-cell, .wti-val-cell')].filter((e) => Number(getComputedStyle(e).fontWeight) >= 600).length : 0,
      source: document.querySelector('.wti-source-line')?.textContent || '',
      values: [...document.querySelectorAll('.wti-chart-card .wti-val-cell')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      label: chart.querySelector('.wti-chart-card')?.getAttribute('aria-label') || '',
      pageBestMarkup: document.body.innerHTML.match(/\bbest\b<\/|wti-(?:dot|day|val|row)-best|Day to avoid|Best day per park|avg WTI/gi) || [],
    };
  });
}

function assertFree(s) {
  assert.doesNotMatch(s.chart, /\bbest\b|lowest|day to avoid|avg WTI|#0072B2/i);
  assert.doesNotMatch(s.paid, /\bbest\b|lowest|day to avoid|avg WTI|\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i);
  assert.equal(s.paidText, '');
  assert.equal(s.paidHidden, false);
  assert.ok(s.paidBars > 0);
  assert.equal(s.markers, 0);
  assert.equal(s.blueDots, 0);
  assert.equal(s.bold, 0);
  assert.deepEqual(s.pageBestMarkup, []);
  for (const value of s.attributes) assert.doesNotMatch(value, /\bbest\b|lowest|day to avoid/i);
  assert.match(s.label, /Forecast average actual wait in minutes \(Wait Time Index\)/);
  assert.ok(s.dots > 0);
}

for (const width of [390, 1280]) {
  for (const preview of [false, true]) {
    test('free DOM and accessible labels omit paid best days at ' + width + 'px (' + (preview ? 'preview' : 'production') + ')', { skip }, async () => {
      const page = await open({ preview, width });
      try {
        const initial = await inspect(page);
        assertFree(initial);
        assert.match(initial.source, /Dec 6, 2026, 6:13 AM ET/);
        const example = JSON.parse(await readFile(join(root, 'theme-park-crowd-report/trip-planner/example-trip-forecast.json'), 'utf8'));
        assert.deepEqual(initial.values.map((v) => v.split(' ')[0]), example.rows.map((r) => r.forecast_value.toFixed(1)));

        await page.evaluate(() => {
          for (const [id, value] of [['trip-start', '2027-01-19'], ['trip-end', '2027-01-21']]) {
            const input = document.getElementById(id);
            input.value = value;
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
        await page.waitForFunction(() => document.querySelectorAll('.wti-chart-card .wti-val-cell').length === 12 && !document.querySelector('.wti-source-line')?.textContent.includes('Dec 6, 2026'));
        const changed = await inspect(page);
        assertFree(changed);
        const expected = [];
        for (const code of ['MK', 'EP', 'HS', 'AK']) {
          const data = JSON.parse(await readFile(join(root, 'theme-park-crowd-report/year-view-data', code + '.json'), 'utf8'));
          expected.push(...data.days.filter((d) => ['2027-01-19', '2027-01-20', '2027-01-21'].includes(d.date)).map((d) => Number(d.wti).toFixed(1)));
        }
        assert.deepEqual(changed.values.map((v) => v.split(' ')[0]), expected);
      } finally { await page.close(); }
    });
  }
}

for (const mock of ['ties', 'missing']) {
  test('mock=' + mock + ' marks best days only in the internal preview', { skip }, async () => {
    const internal = await open({ preview: true, query: '?mock=' + mock });
    try {
      const s = await inspect(internal);
      assert.ok(s.markers > 0);
      assert.ok(s.blueDots > 0);
      assert.match(s.label, /Best day for each park/);
      assert.equal(s.paidText, '');
    } finally { await internal.close(); }
    const production = await open({ preview: false, query: '?mock=' + mock });
    try { assertFree(await inspect(production)); }
    finally { await production.close(); }
  });
}

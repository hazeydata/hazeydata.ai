import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { TRIP_PLANNER_CONFIG } from '../../theme-park-crowd-report/trip-planner/config.js';
import { TRIP_PLANNER_COPY } from '../../theme-park-crowd-report/trip-planner/copy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const pages = [
  'theme-park-crowd-report/index.html',
  'theme-park-crowd-report/pricing.html',
  'pricing.html',
  'theme-park-crowd-report/subscribe.html',
  'subscribe.html',
  'theme-park-crowd-report/trip-planner/index.html',
];

async function submit(page, status, http = 200) {
  const html = read(page);
  const planner = page.includes('/trip-planner/');
  assert.match(html, planner ? /id="waitlist-form"/ : /<form[^>]*data-tpcr-waitlist/);
  const input = { value: 'repeat@example.com', focus() {} };
  const statusEl = { dataset: {}, textContent: '' };
  const button = { textContent: 'Join the waitlist', disabled: false };
  const confirmation = html.match(/data-confirmation="([^"]*)"/);
  let handler;
  const form = {
    dataset: confirmation ? { confirmation: confirmation[1] } : {},
    querySelector(selector) {
      return { 'input[type="email"]': input, '.wl-status': statusEl, 'button[type="submit"]': button }[selector];
    },
    addEventListener(type, fn) { if (type === 'submit') handler = fn; },
  };
  const elements = {
    'waitlist-form': form,
    'waitlist-email': input,
    'waitlist-status': statusEl,
    'waitlist-submit': button,
  };
  const calls = [];
  const context = vm.createContext({
    document: {
      querySelectorAll(selector) { return selector === 'form[data-tpcr-waitlist]' ? [form] : []; },
      getElementById(id) { return elements[id]; },
    },
    FormData,
    TRIP_PLANNER_CONFIG,
    TRIP_PLANNER_COPY,
    fetch: async (url, options) => {
      calls.push({ url, method: options.method, email: options.body.get('email'), source: options.body.get('source') });
      return new Response(JSON.stringify({ status }), { status: http });
    },
  });
  if (planner) {
    const app = read('theme-park-crowd-report/trip-planner/app.js');
    const start = app.indexOf('function wireWaitlistForm()');
    const end = app.indexOf('async function init()');
    assert.ok(start >= 0 && end > start);
    vm.runInContext(app.slice(start, end) + '\nwireWaitlistForm();', context);
  } else {
    assert.match(html, /src="\/theme-park-crowd-report\/waitlist\.js"/);
    vm.runInContext(read('theme-park-crowd-report/waitlist.js'), context);
  }
  await handler({ preventDefault() {} });
  assert.deepEqual(calls, [{ url: '/api/subscribe', method: 'POST', email: 'repeat@example.com', source: 'tpcr-trip-planner' }]);
  assert.equal(button.disabled, false);
  return { state: statusEl.dataset.state, text: statusEl.textContent, email: input.value };
}

for (const page of pages) {
  test(page + ' shows success for a repeat waitlist email', async () => {
    const result = await submit(page, 'already_subscribed');
    assert.deepEqual(result, { state: 'ok', text: TRIP_PLANNER_COPY.waitlist.confirmation, email: '' });
  });

  test(page + ' keeps new sign-ups successful and server errors as errors', async () => {
    for (const status of ['subscribed', 'pending_confirmation']) {
      const result = await submit(page, status);
      assert.equal(result.state, 'ok');
      assert.equal(result.text, TRIP_PLANNER_COPY.waitlist.confirmation);
    }
    const failed = await submit(page, 'error', 502);
    assert.equal(failed.state, 'error');
    assert.equal(failed.email, 'repeat@example.com');
  });
}

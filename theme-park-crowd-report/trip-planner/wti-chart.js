// Small-multiples WTI dot-plot renderer.
// Exact hex tokens: #333333, #666666, #999999, #0072B2, #BBBBBB, #FFFFFF. No red/amber/green.
// Responsive: stacked panels at 390px (>=12px text, no horizontal scroll); side-by-side at 1280px
// with shared left day-label column and aligned rows across panels.

import { buildAltText } from './wti-model.js';

export const CHART_COLORS = {
  text: '#333333',
  secondary: '#666666',
  dot: '#999999',
  best: '#0072B2',
  axis: '#BBBBBB',
  bg: '#FFFFFF',
};

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Render the small-multiples WTI chart into a container element.
 * @param {HTMLElement} container
 * @param {object} view - output of computeTripView()
 * @param {object} opts
 *   - showBest: boolean (false in Free view; true only in a paid view or explicit mock QA states)
 *   - title: string
 *   - subtitle: string
 *   - confidenceLine: string
 *   - sourceDate: string
 *   - mockNotice: string | null
 */
export function renderWtiChart(container, view, opts = {}) {
  const {
    showBest = false,
    title = 'Forecast Wait Time Index (WTI) by park and day',
    subtitle = 'Average actual wait in minutes. Labels compare each park with its own past 365 days.',
    confidenceLine = '',
    sourceDate = '',
    mockNotice = null,
  } = opts;

  const { panels, dates, scaleMin, scaleMax, ticks } = view;
  const altText = showBest ? view.altText : buildAltText({ panels, dates, includeBest: false });
  const span = Math.max(1, scaleMax - scaleMin);
  const pct = (val) => Math.max(0, Math.min(100, ((val - scaleMin) / span) * 100));

  const sharedDayCol = `
    <div class="wti-shared-days" aria-hidden="true">
      <div class="wti-panel-head-spacer"></div>
      <div class="wti-axis-spacer"></div>
      ${dates.map((d, idx) => `<div class="wti-shared-day-row">${esc(panels[0]?.days[idx]?.dayLabel || d)}</div>`).join('')}
    </div>
  `;

  const panelHtml = panels.map((panel) => {
    const tickHtml = ticks.map((t) => {
      const left = pct(t).toFixed(2);
      return `<span class="wti-tick" style="left:${left}%">${t}</span>`;
    }).join('');

    let rowsHtml;
    if (!panel.hasAnyForecast) {
      rowsHtml = `<div class="wti-panel-empty">No forecast for these dates.</div>`;
    } else {
      rowsHtml = panel.days.map((day) => {
        const markBest = showBest && day.is_best;
        const bestBadge = markBest ? ' <span class="wti-best-word">best</span>' : '';
        if (day.is_missing) {
          return `
            <div class="wti-row wti-row-missing">
              <div class="wti-day-cell">${esc(day.dayLabel)}</div>
              <div class="wti-plot-cell">
                <span class="wti-missing-text">no forecast</span>
              </div>
              <div class="wti-val-cell wti-missing-val">no forecast</div>
            </div>
          `;
        }
        const left = pct(day.rounded).toFixed(2);
        const dotClass = markBest ? 'wti-dot wti-dot-best' : 'wti-dot';
        const valClass = markBest ? 'wti-val-cell wti-val-best' : 'wti-val-cell';
        const dayClass = markBest ? 'wti-day-cell wti-day-best' : 'wti-day-cell';
        return `
          <div class="wti-row${markBest ? ' wti-row-best' : ''}">
            <div class="${dayClass}">${esc(day.dayLabel)}${bestBadge}</div>
            <div class="wti-plot-cell">
              <span class="wti-gridline"></span>
              <span class="${dotClass}" style="left:${left}%" title="${esc(panel.park_name)} ${esc(day.dayLabel)}: ${day.rounded.toFixed(1)} min (${esc(day.label)})"></span>
            </div>
            <div class="${valClass}">${day.rounded.toFixed(1)} min <span class="wti-label-word">${esc(day.label)}</span>${markBest ? ' <span class="wti-best-word wti-best-desktop">best</span>' : ''}</div>
          </div>
        `;
      }).join('');
    }

    return `
      <section class="wti-panel" aria-label="${esc(panel.park_name)}">
        <h3 class="wti-panel-title">${esc(panel.park_name)}</h3>
        <div class="wti-axis-row">
          <div class="wti-axis-day-spacer"></div>
          <div class="wti-axis-track">
            <div class="wti-ticks">${tickHtml}</div>
            <div class="wti-axis-line"></div>
          </div>
          <div class="wti-axis-val-spacer">min</div>
        </div>
        <div class="wti-rows">${rowsHtml}</div>
      </section>
    `;
  }).join('');

  const footerParts = [];
  if (showBest) footerParts.push('Best day = lowest forecast per park (0.1 min). Tied days are all marked best.');
  if (sourceDate) footerParts.push(`Snapshot: ${sourceDate}.`);

  container.innerHTML = `
    <figure class="wti-chart-card" role="group" aria-label="${esc(altText)}">
      ${mockNotice ? `<div class="wti-mock-banner">${esc(mockNotice)}</div>` : ''}
      <header class="wti-chart-header">
        <p class="wti-kicker">WAIT TIME INDEX (WTI)</p>
        <h2 class="wti-chart-title">${esc(title)}</h2>
        <p class="wti-chart-subtitle">${esc(subtitle)}</p>
      </header>
      <div class="wti-panels-wrap wti-panels-${Math.min(4, panels.length)}">
        ${sharedDayCol}
        <div class="wti-panels-grid">${panelHtml}</div>
      </div>
      <footer class="wti-chart-footer">
        ${confidenceLine ? `<p class="wti-confidence">${esc(confidenceLine)}</p>` : ''}
        <p class="wti-source-line">
          ${esc(footerParts.join(' '))}
          Source: <a href="https://themeparkcrowdreport.com" target="_blank" rel="noopener">Theme Park Crowd Report</a>.
        </p>
      </footer>
    </figure>
  `;
}

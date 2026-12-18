// Tier 3: dynamic / live feeds. Engine only; the feeds themselves live in feed-sources.js.
//
// A feed is registered as:
//   {
//     id: 'quakes',                  // unique, used for layer ids (orion-feed-<id>-*)
//     label: 'Earthquakes',
//     refreshMs: 300_000,            // polling interval; 0 for push/streaming feeds
//     start(map) {},                 // add sources/layers, open sockets
//     update(map) {},                // fetch and setData; called every refreshMs. May return a short summary string.
//     stop(map) {},                  // hide layers, close sockets
//     restore(map) {},               // re-add layers after a base map swap (optional)
//   }
// The panel lists every registered feed with a toggle and a status: loading, "<summary> · hh:mm", or error.
// Polling pauses while the browser tab is hidden and catches up when it becomes visible again.
import { FEEDS } from './feed-sources.js';
import { allowed } from './tiers.js';

export { FEEDS };

const running = new Map(); // id -> { timer, last }

const hhmm = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function stamp(id, text, state = '') {
  const el = document.querySelector(`[data-feed-status="${id}"]`);
  if (!el) return;
  el.textContent = text;
  el.dataset.state = state;
}

async function tick(map, feed) {
  const r = running.get(feed.id);
  if (r) r.last = Date.now();
  stamp(feed.id, 'loading…', 'loading');
  try {
    const summary = await feed.update?.(map);
    if (!running.has(feed.id)) return; // toggled off while loading
    stamp(feed.id, [summary, hhmm(new Date())].filter(Boolean).join(' · '), 'ok');
  } catch (e) {
    console.error(`Feed ${feed.id} failed`, e);
    if (!running.has(feed.id)) return;
    stamp(feed.id, 'error, retrying', 'error');
    const el = document.querySelector(`[data-feed-status="${feed.id}"]`);
    if (el) el.title = String(e?.message ?? e);
  }
}

export async function setFeed(map, id, on) {
  const feed = FEEDS.find((f) => f.id === id);
  if (!feed || (on && !allowed(`feed-${id}`))) return;
  if (on && !running.has(id)) {
    const state = { timer: null, last: 0 };
    running.set(id, state);
    await feed.start?.(map);
    if (feed.refreshMs) {
      state.timer = setInterval(() => {
        if (!document.hidden) tick(map, feed);
      }, feed.refreshMs);
    }
    await tick(map, feed);
  } else if (!on && running.has(id)) {
    clearInterval(running.get(id).timer);
    running.delete(id);
    feed.stop?.(map);
    stamp(id, '');
  }
}

// Back on the tab after a while: refresh anything that went stale while hidden.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !window.orionMap) return;
  for (const [id, r] of running) {
    const feed = FEEDS.find((f) => f.id === id);
    if (feed?.refreshMs && Date.now() - r.last >= feed.refreshMs) tick(window.orionMap, feed);
  }
});

/** Base map swaps drop custom layers; let running feeds put theirs back. */
export function restoreFeeds(map) {
  for (const id of running.keys()) FEEDS.find((f) => f.id === id)?.restore?.(map);
}

export function initFeedsPanel(map, container) {
  const feeds = FEEDS.filter((f) => allowed(`feed-${f.id}`));
  if (!feeds.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'No live feeds connected yet.';
    container.append(p);
    return;
  }
  for (const feed of feeds) {
    const row = document.createElement('label');
    row.className = 'feed-row';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => setFeed(map, feed.id, input.checked));
    const name = document.createElement('span');
    name.textContent = feed.label;
    if (feed.hint) row.title = feed.hint;
    const status = document.createElement('span');
    status.className = 'muted feed-status';
    status.dataset.feedStatus = feed.id;
    row.append(input, name, status);
    container.append(row);
    if (feed.legend) {
      const legend = document.createElement('div');
      legend.className = 'feed-legend muted';
      legend.dataset.feedLegend = feed.id;
      legend.hidden = true;
      for (const [color, text] of feed.legend) {
        const item = document.createElement('span');
        const sw = document.createElement('span');
        sw.className = 'swatch dot';
        sw.style.background = color;
        item.append(sw, ` ${text}`);
        legend.append(item);
      }
      container.append(legend);
      input.addEventListener('change', () => (legend.hidden = !input.checked));
    }
  }
  const note = document.createElement('p');
  note.className = 'muted feed-note';
  note.textContent = 'Click a live point for details.';
  container.append(note);
}

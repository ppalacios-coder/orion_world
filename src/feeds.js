// Tier 3: dynamic / live feeds. Structure only; no feeds are connected yet (step 3).
//
// A feed is registered as:
//   {
//     id: 'traffic',                 // unique, used for layer ids (orion-feed-<id>-*)
//     label: 'Traffic',
//     refreshMs: 60_000,             // polling interval; 0 for push/streaming feeds
//     start(map) {},                 // add sources/layers, open sockets
//     update(map) {},                // fetch and setData; called every refreshMs
//     stop(map) {},                  // hide layers, close sockets
//     restore(map) {},               // re-add layers after a base map swap (optional)
//   }
// The panel lists every registered feed with a toggle and a "last updated" stamp.
export const FEEDS = [];

const running = new Map(); // id -> { timer }

function stamp(id, text) {
  const el = document.querySelector(`[data-feed-status="${id}"]`);
  if (el) el.textContent = text;
}

async function tick(map, feed) {
  try {
    await feed.update?.(map);
    stamp(feed.id, `updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
  } catch (e) {
    console.error(`Feed ${feed.id} failed`, e);
    stamp(feed.id, 'error');
  }
}

export async function setFeed(map, id, on) {
  const feed = FEEDS.find((f) => f.id === id);
  if (!feed) return;
  if (on && !running.has(id)) {
    await feed.start?.(map);
    await tick(map, feed);
    running.set(id, { timer: feed.refreshMs ? setInterval(() => tick(map, feed), feed.refreshMs) : null });
  } else if (!on && running.has(id)) {
    clearInterval(running.get(id).timer);
    running.delete(id);
    feed.stop?.(map);
    stamp(id, '');
  }
}

/** Base map swaps drop custom layers; let running feeds put theirs back. */
export function restoreFeeds(map) {
  for (const id of running.keys()) FEEDS.find((f) => f.id === id)?.restore?.(map);
}

export function initFeedsPanel(map, container) {
  if (!FEEDS.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'No live feeds connected yet.';
    container.append(p);
    return;
  }
  for (const feed of FEEDS) {
    const row = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => setFeed(map, feed.id, input.checked));
    const status = document.createElement('span');
    status.className = 'muted feed-status';
    status.dataset.feedStatus = feed.id;
    row.append(input, ` ${feed.label} `, status);
    container.append(row);
  }
}

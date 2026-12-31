// Keeps copies of the site's files on the device, so the next visit starts at once and works without a signal.
// files.json lists every file with its fingerprint. Copies are kept by fingerprint, so a new version only fetches what changed, and one visit never mixes two versions.
const HOME = self.registration.scope, FILES = 'nc-roads-files', BOOK = 'nc-roads-list';
let list = null; // the version in use: { v, first, files }

const saved = async key => (await (await caches.open(BOOK)).match(HOME + key))?.json();
const save = async (key, d) => (await caches.open(BOOK)).put(HOME + key, new Response(JSON.stringify(d)));
const current = async () => list ||= await saved('now');
const key = (name, mark) => `${HOME}${name}?${mark}`;
const markOf = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(v => v.toString(16).padStart(2, '0')).join('').slice(0, 16);

// a file as it should be: from the copies, or from the network. The copy the page itself just loaded is good enough if the fingerprint fits.
// The stories are plain text that can be edited straight on GitHub, without a new list, so those are asked for again at each visit and never checked against one.
let shelf = null; const files = () => shelf ||= caches.open(FILES);
async function bring(name, mark, late = null) {
  const kept = await files(), have = await kept.match(key(name, mark)), open = name.startsWith('stories/');
  const fresh = async how => { const r = await fetch(HOME + name, how); if (!r.ok) throw Error(`${name} ${r.status}`); await kept.put(key(name, mark), r.clone()); return r; };
  if (open) { // the newest text if it comes quickly, and otherwise the copy
    const now = fresh({ cache: 'no-cache' }); if (!have) return now; late?.(now.catch(() => {}));
    return Promise.race([now, new Promise(done => setTimeout(done, 2500, have))]).catch(() => have);
  }
  if (have) return have;
  for (const from of [HOME + name, key(name, mark)]) {
    const r = await fetch(from); if (!r.ok) throw Error(`${name} ${r.status}`); const b = await r.clone().arrayBuffer();
    if (await markOf(b) === mark) { await kept.put(key(name, mark), r.clone()); return r; }
  }
  throw Error(`${name} is not the version in the list`);
}
async function fetchList() { const r = await fetch(`${HOME}files.json`, { cache: 'no-store' }); if (!r.ok) throw Error(`list ${r.status}`); return r.json(); }
async function prepare(next) { for (let i = 0; i < next.first.length; i += 6) await Promise.all(next.first.slice(i, i + 6).map(n => bring(n, next.files[n]))); }
async function tidy(l) { const kept = await files(), good = new Set(Object.entries(l.files).map(([n, m]) => key(n, m))); for (const r of await kept.keys()) if (!good.has(r.url)) await kept.delete(r); }

self.addEventListener('install', e => e.waitUntil((async () => { if (!await current()) { const next = await fetchList(); await prepare(next); await save('now', next); list = next; } await self.skipWaiting(); })()));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(HOME) || e.request.headers.has('range')) return;
  const name = u.pathname.slice(new URL(HOME).pathname.length) || 'index.html'; if (name === 'files.json' || name === 'sw.js') return;
  e.respondWith((async () => {
    try {
      if (e.request.mode === 'navigate') { const next = await saved('next'); if (next) { await save('now', next); list = next; await (await caches.open(BOOK)).delete(`${HOME}next`); e.waitUntil(tidy(next)); } }
      const l = await current(); if (l?.files[name]) return await bring(name, l.files[name], p => e.waitUntil(p));
    } catch {}
    return fetch(e.request);
  })());
});

// the page asks now and then whether there is a newer version. If so it is fetched whole before anyone hears of it, and the next visit gets it.
self.addEventListener('message', e => { if (e.data !== 'check') return; e.waitUntil((async () => { try {
  const next = await fetchList(), now = await current(); if (next.v === now?.v) return;
  await prepare(next); if (!now) { await save('now', next); list = next; } else { await save('next', next); e.source?.postMessage('ready'); }
} catch {} })()); });

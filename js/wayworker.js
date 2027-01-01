// The background half of the drive panel: keeps the roads of data/drive.json and works out the way between places for a year, or how long it took in every year.
import { read, hours, trip, describe } from './way.js';

let g = null, turn = 0; const years = new Map(), H = y => { if (!years.has(y)) { if (years.size > 24) years.delete(years.keys().next().value); years.set(y, hours(g, y)); } return years.get(y); };
onmessage = async ({ data: d }) => {
  try {
    if (d.load) { g = read(JSON.parse(await d.load.text())); return postMessage({ ready: true }); }
    if (d.all) { // the years in the order given, a few at a time so that a newer question is not kept waiting
      const my = ++turn; for (let i = 0; i < d.all.length; i++) { if (i % 2 === 0) await new Promise(r => setTimeout(r)); if (my !== turn) return; const y = d.all[i], r = trip(g, years.get(y) || hours(g, y), d.spots); postMessage({ id: d.id, y, h: r ? r.h : 0, left: d.all.length - 1 - i }); } return;
    }
    const r = trip(g, H(d.y), d.spots); postMessage({ id: d.id, trip: r && describe(g, H(d.y), r) });
  } catch (e) { postMessage({ id: d.id, error: String(e?.message || e) }); }
};

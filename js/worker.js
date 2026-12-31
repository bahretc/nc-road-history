// The background half of the page: takes one job at a time from core.js and hands back the result without copying it.
import { tasks } from './build.js';

const loose = (v, out = new Set()) => { // the parts that can be handed over instead of copied
  if (ArrayBuffer.isView(v)) out.add(v.buffer); else if (v instanceof ArrayBuffer || (typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap)) out.add(v); else if (Array.isArray(v)) { if (typeof v[0] === 'object') for (const k of v) if (k && (ArrayBuffer.isView(k) || k.bytes || (typeof ImageBitmap !== 'undefined' && k instanceof ImageBitmap))) loose(k, out); } else if (v && typeof v === 'object') for (const k in v) loose(v[k], out);
  return out;
};
onmessage = async ({ data: { id, job, args } }) => { try { const out = await tasks[job](...args); postMessage({ id, out }, [...loose(out)]); } catch (e) { postMessage({ id, error: String(e?.message || e) }); } };

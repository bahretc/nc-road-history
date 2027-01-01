// The device's own location, followed for as long as one part of the page wants it: the ferry ride or the markers on the road.
// It is used on this page and nowhere else.
let live = null, watch = null, again = 0, lock = null; // live: { fix, no, at }

export const PRIVATE = 'Your location stays on your device. It isn’t sent anywhere.', ROUGH = 'Your device only knows roughly where you are so far. If it stays that way, turn on precise location for your browser.';
const REFUSED = 'This page isn’t allowed to see your location. You can allow it in your browser’s settings for this site.';
export function start(fix, no) { stop(); live = { fix, no, at: 0 }; hold(); seek(); } // fix(position) for every one that comes, and no(words, over) when it can't be had, with over set if it gave up
export function stop() { live = null; clear(); lock?.release?.().catch(() => {}); lock = null; }
function clear() { clearTimeout(again); if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; }
function seek() { // asks for the location, and asks again after a miss or a locked screen, because some browsers stop for good then
  clear(); const my = live; watch = navigator.geolocation.watchPosition(p => { if (live !== my) return; clearTimeout(again); my.at = Date.now(); my.fix(p); }, e => {
    if (live !== my) return; if (e.code === 1) { stop(); return my.no(REFUSED, true); } const ago = my.at ? Math.round((Date.now() - my.at) / 6e4) : 0;
    if (!my.at) my.no('Your device can’t tell where it is right now. It keeps trying.'); else if (ago >= 1) my.no(`Your device last knew where it was ${ago} min ago. It keeps trying.`); clearTimeout(again); again = setTimeout(seek, 4000);
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
async function hold() { try { lock = await navigator.wakeLock?.request('screen'); } catch {} } // the screen stays on
document.addEventListener('visibilitychange', () => { if (!document.hidden && live) { hold(); seek(); } });

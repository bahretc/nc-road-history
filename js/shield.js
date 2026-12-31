// Route markers, for the map and for the pop-ups. Sizes are in CSS pixels, for a marker 21 high.
const H = 21, kindOf = n => n[0] === 'I' ? 'I' : n.slice(0, 2);
export function shieldSize(name) { const k = kindOf(name), n = name.match(/\d+/)[0], wide = n.length > 2; return k === 'SR' ? [10 + n.length * 6.4, 16] : k === 'NC' ? (wide ? [29, 25] : [23, 19.8]) : [wide ? 25 : 21, H]; }

export function paintShield(x, name) {
  const kind = kindOf(name), n = name.match(/\d+/)[0], wide = n.length > 2, [B, V] = shieldSize(name);
  x.lineWidth = 1.2; x.lineJoin = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (kind === 'SR') { x.beginPath(); x.roundRect ? x.roundRect(0, 0, B, V, 2.5) : x.rect(0, 0, B, V); x.fillStyle = '#fff'; x.fill(); x.strokeStyle = '#14171a'; x.stroke(); }
  else if (kind === 'NC') { x.beginPath(); x.moveTo(B / 2, 0); x.lineTo(B, V / 2); x.lineTo(B / 2, V); x.lineTo(0, V / 2); x.closePath(); x.fillStyle = '#fff'; x.fill(); x.strokeStyle = '#14171a'; x.stroke(); }
  else {
    x.beginPath(); x.moveTo(B / 2, 1.6); x.quadraticCurveTo(B * .7, 2.6, B * .83, .4); x.quadraticCurveTo(B * 1.09, H * .36, B * .93, H * .64); x.quadraticCurveTo(B * .82, H * .87, B / 2, H); x.quadraticCurveTo(B * .18, H * .87, B * .07, H * .64); x.quadraticCurveTo(-B * .09, H * .36, B * .17, .4); x.quadraticCurveTo(B * .3, 2.6, B / 2, 1.6); x.closePath();
    if (kind === 'I') { x.fillStyle = '#0b4ea2'; x.fill(); x.save(); x.clip(); x.fillStyle = '#b3202c'; x.fillRect(-2, -2, B + 4, H * .33); x.fillStyle = '#fff'; x.fillRect(-2, H * .3, B + 4, 1.1); x.restore(); x.strokeStyle = '#fff'; x.stroke(); }
    else { x.fillStyle = '#fff'; x.fill(); x.strokeStyle = '#14171a'; x.stroke(); }
  }
  x.fillStyle = kind === 'I' ? '#fff' : '#14171a'; x.font = `750 ${kind === 'SR' ? 10.5 : kind === 'NC' ? (wide ? 10 : 11) : wide ? 10.5 : 12}px Overpass, Arial, sans-serif`;
  x.fillText(n, B / 2, (kind === 'I' ? H * .62 : V / 2) + 1);
}

// a marker as an element of the page, `scale` times its size on the map
export function shield(name, scale = 1) {
  const [b, v] = shieldSize(name), c = document.createElement('canvas'), w = (b + 4) * scale, h = (v + 4) * scale, d = Math.min(4, Math.max(2, devicePixelRatio || 1)), x = c.getContext('2d');
  c.width = Math.ceil(w * d); c.height = Math.ceil(h * d); c.className = 'shield'; c.style.width = w + 'px'; c.style.height = h + 'px'; c.setAttribute('aria-hidden', 'true');
  x.scale(d * scale, d * scale); x.translate(2, 2); paintShield(x, name); return c;
}

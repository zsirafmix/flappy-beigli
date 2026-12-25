// Shared art direction: one warm Christmas-night palette, one light source
// (cool moonlight from upper right + warm window/string light from below),
// consistent dark-teal outlines and soft shadows across every sprite.
// All art is hand-drawn Canvas 2D — no external assets.
import { clamp } from './physics.js';

export const PAL = {
  ink: 'rgba(18,38,52,.55)',          // universal outline
  inkSoft: 'rgba(18,38,52,.28)',
  moon: '#fdf3cf', moonShade: '#e8d9a8',
  skyTop: '#1c3a66', skyMid: '#2f5688', skyLow: '#4f7dab', horizon: '#8fb4d4', // twilight (v1.8.0)
  auroraA: 'rgba(84,255,190,', auroraB: 'rgba(120,160,255,',
  mountainFar: '#476f9e', mountainNear: '#3a5f8c', snowCap: '#f2f8ff',
  pineFar: '#1c4a3a', pineNear: '#14532d', pineLight: '#2e7d4f',
  houseWall: ['#5d4a6e', '#6e5468', '#4f5878', '#71584a'],
  roof: '#7c3542', roofDark: '#5f2833',
  windowWarm: '#ffd97a', windowHot: '#fff0b8', windowDark: '#2c3550',
  snow: '#e8f3fc', snowShade: '#c3daf0', snowDeep: '#9dbfdd',
  gold: '#ffb703', goldLight: '#ffe29a', red: '#d62828', redDark: '#9d1b2e',
  cream: '#fff3d6', crust: '#b5793b', crustDark: '#8a5a2b',
  bulb: ['#ef476f', '#ffd60a', '#4cc9f0', '#80ed99', '#ff9f5a'],
};

export function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
export function shade(hex, amt) {
  const [r, g, b] = hexRgb(hex);
  const f = (v) => clamp(Math.round(v + amt), 0, 255);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
export function mix(hexA, hexB, t) {
  const a = hexRgb(hexA), b = hexRgb(hexB);
  const f = (i) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${f(0)},${f(1)},${f(2)})`;
}
export function alpha(hex, a) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
// Deterministic pseudo-random from a seed (stable decorations per sprite).
export function rngFrom(seed) {
  let s = (Math.floor(seed * 9973) % 2147483646) + 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
}
export function circle(ctx, x, y, r) { ellipse(ctx, x, y, r, r); }
export function starPath(ctx, cx, cy, r, rot = -Math.PI / 2, inner = 0.48) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * inner : r, a = rot + i * Math.PI / 5;
    const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
}
export function heartPath(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.85);
  ctx.bezierCurveTo(cx - s * 1.5, cy - s * 0.1, cx - s * 0.75, cy - s * 1.25, cx, cy - s * 0.45);
  ctx.bezierCurveTo(cx + s * 0.75, cy - s * 1.25, cx + s * 1.5, cy - s * 0.1, cx, cy + s * 0.85);
  ctx.closePath();
}
// Soft radial glow sprite (cached) — cheaper than shadowBlur per frame.
const glowCache = new Map();
export function glowSprite(color) {
  if (!glowCache.has(color)) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, alpha(color, 0.85));
    grad.addColorStop(0.35, alpha(color, 0.32));
    grad.addColorStop(1, alpha(color, 0));
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    glowCache.set(color, c);
  }
  return glowCache.get(color);
}
export function drawGlow(ctx, x, y, radius, color, a = 1) {
  ctx.save(); ctx.globalAlpha = a; ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(glowSprite(color), x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}
// Offscreen sprite maker with supersampling for crispness on retina phones.
export function makeSprite(w, h, draw, ss = 2) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w * ss)); c.height = Math.max(2, Math.round(h * ss));
  const g = c.getContext('2d'); g.scale(ss, ss); draw(g, w, h);
  return { canvas: c, w, h };
}
const spriteCache = new Map();
export function cachedSprite(key, w, h, draw, ss = 2) {
  if (!spriteCache.has(key)) {
    if (spriteCache.size > 200) { // evict oldest, keep hot sprites
    let n = 60;
    for (const k of spriteCache.keys()) { if (!n--) break; spriteCache.delete(k); }
  }
    spriteCache.set(key, makeSprite(w, h, draw, ss));
  }
  return spriteCache.get(key);
}
export function outline(ctx, width = 2, color = PAL.ink) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke();
}
// Snow cap: bumpy white blob along a horizontal edge.
export function snowCap(ctx, x, y, w, thick = 9, seed = 1) {
  const rnd = rngFrom(seed);
  ctx.fillStyle = PAL.snow;
  ctx.beginPath(); ctx.moveTo(x, y);
  const bumps = Math.max(3, Math.round(w / 26));
  for (let i = 0; i <= bumps; i++) {
    const bx = x + (w / bumps) * i;
    ctx.quadraticCurveTo(bx - w / bumps / 2, y - thick * (0.7 + rnd() * 0.8), bx, y - thick * 0.25);
  }
  ctx.lineTo(x + w, y + thick * 0.45); ctx.lineTo(x, y + thick * 0.45); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(168,205,234,.5)';
  ctx.beginPath(); ctx.ellipse(x + w / 2, y + thick * 0.42, w / 2, thick * 0.22, 0, 0, Math.PI); ctx.fill();
}

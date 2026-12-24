// Verlet integration + distance constraints for the elastic snake body,
// plus a tiny seeded RNG (daily challenge) and geometry helpers.
export class VerletPoint {
  constructor(x, y) { this.x = x; this.y = y; this.px = x; this.py = y; }
  integrate(dt, ax, ay, damping) {
    const vx = (this.x - this.px) * damping;
    const vy = (this.y - this.py) * damping;
    this.px = this.x; this.py = this.y;
    this.x += vx + ax * dt * dt;
    this.y += vy + ay * dt * dt;
  }
}

// Satisfies distance constraints between consecutive points.
// Point 0 (head) is pinned by the caller before/after each iteration.
export function satisfyConstraints(points, restLength, iterations, pinHead) {
  for (let it = 0; it < iterations; it++) {
    pinHead();
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      let dx = b.x - a.x, dy = b.y - a.y;
      let dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - restLength) / dist;
      if (i === 0) {           // head is kinematic: move only the neighbour
        b.x -= dx * diff; b.y -= dy * diff;
      } else {
        const half = diff * 0.5;
        a.x += dx * half; a.y += dy * half;
        b.x -= dx * half; b.y -= dy * half;
      }
      dx = b.x - a.x; dy = b.y - a.y; dist = Math.hypot(dx, dy);
    }
  }
  pinHead();
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// Deterministic RNG for the daily challenge (mulberry32).
export function seededRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function dateSeed(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
export function dateKey(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
export function circleRectHit(cx, cy, r, rect) {
  const nx = clamp(cx, rect.x, rect.x + rect.w);
  const ny = clamp(cy, rect.y, rect.y + rect.h);
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}

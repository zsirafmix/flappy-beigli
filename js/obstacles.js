// Procedural obstacle pairs (top + bottom) with detailed Christmas art.
// Each type = pre-rendered repeating body tile + detailed gap-edge cap sprite
// (supersampled, cached per width/variant), plus cheap animated overlays
// (twinkling lights, chimney smoke). Visual width matches the hitbox column
// (small decorative overhang only), so collisions stay visually honest.
// Gap is sized from the snake's current diameter so a pass is always possible.
import { CONFIG, OBSTACLE_TYPES } from './config.js';
import { clamp } from './physics.js';
import {
  PAL, shade, mix, alpha, ellipse, circle, starPath, roundRect,
  cachedSprite, drawGlow, outline, snowCap, rngFrom,
} from './art.js';

export class ObstaclePair {
  constructor(x, gapCenter, gapHeight, rng) {
    this.x = x; this.width = CONFIG.layout.obstacleWidth;
    this.gapCenter = gapCenter; this.gapHeight = gapHeight;
    this.topType = OBSTACLE_TYPES[Math.floor(rng() * OBSTACLE_TYPES.length)];
    this.bottomType = OBSTACLE_TYPES[Math.floor(rng() * OBSTACLE_TYPES.length)];
    this.passed = false; this.seed = rng() * 1000;
  }
  get gapTop() { return this.gapCenter - this.gapHeight / 2; }
  get gapBottom() { return this.gapCenter + this.gapHeight / 2; }
  rects() {
    const H = CONFIG.world.height, ground = CONFIG.world.groundHeight;
    return [
      { x: this.x, y: -10, w: this.width, h: this.gapTop + 10 },
      { x: this.x, y: this.gapBottom, w: this.width, h: H - ground - this.gapBottom + 10 },
    ];
  }
  update(dt, speed) { this.x -= speed * dt; }
  draw(ctx, time, quality = 1) {
    const [top, bottom] = this.rects();
    drawObstacle(ctx, this.topType, top, true, this.seed, time, quality);
    drawObstacle(ctx, this.bottomType, bottom, false, this.seed + 7, time, quality);
  }
}

export function fairGap(snakeRadius, beigliEaten, modeGapBonus) {
  const D = CONFIG.difficulty, gs = CONFIG.layout.gapScale;
  const wanted = (D.baseGap + modeGapBonus - beigliEaten * D.gapShrinkPerBeigli) * gs;
  return clamp(Math.max(wanted, snakeRadius * 5.4), D.minGap * gs, 320 * gs);
}

export function nextGapCenter(prev, gapHeight, rng, climbBudget) {
  const H = CONFIG.world.height, ground = CONFIG.world.groundHeight;
  const lo = gapHeight / 2 + 36, hi = H - ground - gapHeight / 2 - 30;
  const delta = (rng() * 2 - 1) * climbBudget;
  return clamp(prev + delta, lo, Math.max(lo, hi));
}

// Sprite geometry: PAD decorative overhang each side, TILE_H repeating body,
// CAP_H detailed end piece whose bottom edge sits exactly at the gap edge.
const PAD = 16, TILE_H = 192, CAP_H = 168;

function variant(seed) { return Math.abs(Math.floor(seed)) % 3; }

function bodySprite(type, w, seed) {
  const v = variant(seed);
  return cachedSprite(`obs-body:${type}:${w}:${v}`, w + PAD * 2, TILE_H, (ctx) => {
    ctx.translate(PAD, 0);
    BODY[type](ctx, w, TILE_H, rngFrom(seed + v * 13));
  }, 2);
}
function capSprite(type, w, seed) {
  const v = variant(seed);
  return cachedSprite(`obs-cap:${type}:${w}:${v}`, w + PAD * 2, CAP_H, (ctx) => {
    ctx.translate(PAD, 0);
    CAP[type](ctx, w, CAP_H, rngFrom(seed + v * 29));
  }, 2);
}

function drawObstacle(ctx, type, rect, isTop, seed, time, quality) {
  const { x, y, w, h } = rect;
  if (h <= 4) return;
  const edgeY = isTop ? y + h : y;
  ctx.save();
  ctx.beginPath(); ctx.rect(x - PAD - 4, y, w + PAD * 2 + 8, h); ctx.clip();
  // Soft drop shadow on the gap side
  ctx.fillStyle = 'rgba(14,30,54,.30)';
  ctx.fillRect(x + 3, isTop ? edgeY - 7 : edgeY, w - 2, 7);
  const body = bodySprite(type, w, seed);
  const cap = capSprite(type, w, seed);
  // Tile the body from the far end toward the cap; cap drawn last at edge.
  const capTop = isTop ? edgeY - CAP_H : edgeY;
  for (let ty = isTop ? capTop - TILE_H : capTop + CAP_H;
       isTop ? ty > y - TILE_H : ty < y + h;
       ty += isTop ? -TILE_H : TILE_H) {
    ctx.save();
    if (!isTop) { ctx.translate(0, ty * 2 + TILE_H); ctx.scale(1, -1); }
    ctx.drawImage(body.canvas, x - PAD, isTop ? ty : ty, body.w, body.h);
    ctx.restore();
    if (Math.abs(ty) > 4000) break;
  }
  ctx.save();
  if (!isTop) { ctx.translate(0, edgeY * 2 + CAP_H); ctx.scale(1, -1); }
  ctx.drawImage(cap.canvas, x - PAD, isTop ? capTop : edgeY, cap.w, cap.h);
  ctx.restore();
  // Animated overlays (cheap, quality-gated)
  if (quality > 0.45) overlay(ctx, type, x, y, w, h, isTop, edgeY, seed, time);
  ctx.restore();
}

function overlay(ctx, type, x, y, w, h, isTop, edgeY, seed, time) {
  const cx = x + w / 2, dir = isTop ? -1 : 1;
  if (type === 'tree' || type === 'gift' || type === 'candycane') {
    // Twinkling bulbs along the column
    for (let i = 0; i < 7; i++) {
      const py = edgeY + dir * (26 + i * 44);
      if (py < y - 6 || py > y + h + 6) continue;
      const px = cx + Math.sin(seed + i * 2.3) * w * 0.30;
      const tw = 0.5 + 0.5 * Math.sin(time * 4.2 + seed + i * 1.9);
      drawGlow(ctx, px, py, 13 + tw * 7, PAL.bulb[i % PAL.bulb.length], 0.35 + tw * 0.5);
      ctx.fillStyle = PAL.bulb[i % PAL.bulb.length];
      circle(ctx, px, py, 3.2 + tw * 1.2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.9)'; circle(ctx, px - 1, py - 1, 1.3); ctx.fill();
    }
  } else if (type === 'chimney') {
    // Smoke puffs drifting from the cap opening (away from gap for bottom
    // chimneys reads as rising smoke; top chimneys puff downward-smoke)
    for (let i = 0; i < 4; i++) {
      const k = ((time * 0.28 + i * 0.25 + (seed % 1)) % 1);
      const py = edgeY + dir * (14 + k * 74);
      const px = cx + Math.sin(time * 1.6 + i * 2 + k * 5) * (6 + k * 16) - k * 22;
      ctx.fillStyle = `rgba(235,242,250,${(0.42 * (1 - k)).toFixed(3)})`;
      circle(ctx, px, py, 7 + k * 15); ctx.fill();
      circle(ctx, px + 8 + k * 8, py - dir * 4, 5 + k * 10); ctx.fill();
    }
  } else if (type === 'ornament' || type === 'icicle') {
    const tw = 0.5 + 0.5 * Math.sin(time * 3.4 + seed);
    ctx.fillStyle = `rgba(255,255,255,${0.35 + tw * 0.55})`;
    starPath(ctx, cx - w * 0.20, edgeY + dir * 34, 6 + tw * 5, time * 1.5, 0.30); ctx.fill();
  } else if (type === 'snowman') {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) {
      const px = cx + Math.sin(seed * 3 + i * 2.8) * w * 0.34;
      const py = edgeY + dir * (30 + i * 52);
      if (py < y || py > y + h) continue;
      const tw = 0.5 + 0.5 * Math.sin(time * 5 + i * 2.4 + seed);
      ctx.globalAlpha = 0.25 + tw * 0.7;
      starPath(ctx, px, py, 3.5 + tw * 3, time, 0.3); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// ---------- body tiles (drawn upright, gap edge at bottom of cap) ----------
const BODY = {
  tree(ctx, w, h, rnd) {
    ctx.fillStyle = '#6e4520'; ctx.fillRect(w / 2 - 10, 0, 20, h);
    ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(w / 2 - 10, 0, 6, h);
    for (let row = 0; row < 3; row++) {
      const ty = row * 64, tw = w * (1.06 - row * 0.05);
      branchLayer(ctx, w / 2, ty + 58, tw, 66, row, rnd);
    }
    garland(ctx, w, h, rnd);
  },
  ornament(ctx, w, h, rnd) {
    // Stacked baubles filling the column
    const cols = ['#c9184a', '#4361ee', '#7209b7', '#f77f00', '#2a9d8f'];
    for (let i = 0; i < 3; i++) {
      const cy = 34 + i * 64, r = Math.min(40, w * 0.50);
      bauble(ctx, w / 2 + (i % 2 ? 7 : -7), cy, r, cols[Math.floor(rnd() * cols.length)]);
    }
    ctx.fillStyle = 'rgba(160,20,60,.35)'; ctx.fillRect(4, 0, w - 8, h);
  },
  gift(ctx, w, h, rnd) {
    const cols = ['#4361ee', '#ef476f', '#7209b7', '#f77f00', '#2a9d8f'];
    for (let i = 0; i < 3; i++) {
      giftBox(ctx, w / 2, i * 64 + 32, w - (i % 2) * 16, 62, cols[Math.floor(rnd() * cols.length)], rnd, false);
    }
  },
  gingerbread(ctx, w, h, rnd) {
    // Cookie wall: baked slab with icing lattice + candy dots
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#8a5527'); g.addColorStop(0.4, '#b97a3e'); g.addColorStop(1, '#7c4a20');
    ctx.fillStyle = g; roundRect(ctx, 3, -6, w - 6, h + 12, 14); ctx.fill();
    outline(ctx, 2.4, 'rgba(80,45,15,.55)');
    ctx.strokeStyle = 'rgba(255,250,238,.9)'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    for (let yy = 16; yy < h; yy += 42) {
      ctx.beginPath();
      for (let xx = 8; xx <= w - 8; xx += 8) {
        const y2 = yy + Math.sin(xx * 0.16) * 5;
        xx === 8 ? ctx.moveTo(xx, y2) : ctx.lineTo(xx, y2);
      }
      ctx.stroke();
    }
    const cols = ['#ef476f', '#ffd60a', '#4cc9f0', '#80ed99'];
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = cols[i % 4];
      circle(ctx, 12 + rnd() * (w - 24), rnd() * h, 4.2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      circle(ctx, 10 + rnd() * (w - 24), rnd() * h, 1.6); ctx.fill();
    }
  },
  rollingpin(ctx, w, h, rnd) {
    pinBody(ctx, w, 0, h, rnd);
  },
  candycane(ctx, w, h) {
    caneBody(ctx, w, 0, h);
  },
  snowman(ctx, w, h, rnd) {
    for (let i = 0; i < 3; i++) {
      snowBall(ctx, w / 2, 36 + i * 62, Math.min(46, w * 0.54), rnd);
    }
  },
  chimney(ctx, w, h, rnd) {
    brickWall(ctx, w, 0, h, rnd);
  },
  icicle(ctx, w, h, rnd) {
    iceWall(ctx, w, 0, h, rnd);
  },
  beigliroll(ctx, w, h, rnd) {
    rollBody(ctx, w, 0, h, rnd);
  },
};

// ---------- cap sprites: detailed end, bottom edge = gap edge ----------
const CAP = {
  tree(ctx, w, h, rnd) {
    const cx = w / 2;
    ctx.fillStyle = '#6e4520'; ctx.fillRect(cx - 10, h - 40, 20, 40);
    for (let row = 0; row < 3; row++) {
      const baseY = h - 18 - row * 46, tw = w * (1.12 - row * 0.24);
      branchLayer(ctx, cx, baseY, tw, 74, row, rnd);
    }
    garland(ctx, w, h, rnd);
    // Star on the tip (near gap edge for bottom trees; reads festive either way)
    drawGlow(ctx, cx, h - 158, 30, '#ffd60a', 0.8);
    ctx.fillStyle = '#ffd60a'; starPath(ctx, cx, h - 158, 15); ctx.fill();
    outline(ctx, 2, 'rgba(146,96,0,.65)');
    ctx.fillStyle = '#fff3b0'; starPath(ctx, cx, h - 158, 7); ctx.fill();
    snowCap(ctx, cx - w * 0.30, h - 118, w * 0.6, 8, 5);
  },
  ornament(ctx, w, h, rnd) {
    const cx = w / 2;
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, h - 92); ctx.stroke();
    ctx.fillStyle = 'rgba(160,20,60,.30)'; ctx.fillRect(6, 0, w - 12, h - 70);
    bauble(ctx, cx, h - 52, Math.min(46, w * 0.54), '#c9184a', true);
    snowCap(ctx, cx - 26, h - 98, 52, 8, 9);
    void rnd;
  },
  gift(ctx, w, h, rnd) {
    giftBox(ctx, w / 2, 34, w - 14, 62, '#4361ee', rnd, false);
    giftBox(ctx, w / 2, 98, w - 4, 62, '#ef476f', rnd, false);
    giftBox(ctx, w / 2, h - 34, w + 6, 66, '#7209b7', rnd, true); // bow box at edge
    snowCap(ctx, w / 2 - w * 0.42, h - 68, w * 0.84, 9, 3);
  },
  gingerbread(ctx, w, h, rnd) {
    BODY.gingerbread(ctx, w, h - 108, rnd);
    gingerFigure(ctx, w / 2, h - 54, Math.min(1.15, w / 78));
  },
  rollingpin(ctx, w, h, rnd) {
    pinBody(ctx, w, 0, h - 44, rnd);
    // Handle knob at the gap edge
    const cx = w / 2;
    const g = ctx.createLinearGradient(cx - 13, 0, cx + 13, 0);
    g.addColorStop(0, '#8a5a2b'); g.addColorStop(0.45, '#c98d4e'); g.addColorStop(1, '#7c4a20');
    ctx.fillStyle = g; roundRect(ctx, cx - 13, h - 52, 26, 52, 12); ctx.fill();
    outline(ctx, 2.2, 'rgba(80,45,15,.55)');
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(cx - 8, h - 48, 5, 42);
    ctx.fillStyle = '#d62828'; ctx.fillRect(cx - 13, h - 58, 26, 9); // ribbon ring
    snowCap(ctx, cx - 30, h - 86, 60, 8, 7);
  },
  candycane(ctx, w, h) {
    caneBody(ctx, w, 0, h - 30);
    // Hook curl at the gap edge
    const cx = w / 2;
    ctx.lineCap = 'round';
    for (const [col, lw] of [['rgba(120,20,35,.35)', 34], ['#ffffff', 30]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.arc(cx + 16, h - 34, 24, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
    }
    ctx.strokeStyle = '#e63946'; ctx.lineWidth = 30;
    for (let i = 0; i < 3; i++) {
      const a0 = Math.PI * (1.05 + i * 0.34);
      ctx.beginPath(); ctx.arc(cx + 16, h - 34, 24, a0, a0 + 0.17); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(cx + 16, h - 34, 30, Math.PI * 1.15, Math.PI * 1.7); ctx.stroke();
    snowCap(ctx, cx - 34, h - 66, 68, 8, 11);
  },
  snowman(ctx, w, h, rnd) {
    snowBall(ctx, w / 2, 40, Math.min(48, w * 0.56), rnd);
    snowBall(ctx, w / 2, 104, Math.min(42, w * 0.50), rnd);
    snowmanHead(ctx, w / 2, h - 36, Math.min(34, w * 0.42));
  },
  chimney(ctx, w, h, rnd) {
    brickWall(ctx, w, 0, h - 34, rnd);
    // Stone cap slab + dark flue opening + thick snow
    const slab = ctx.createLinearGradient(0, h - 40, 0, h);
    slab.addColorStop(0, '#9a8a7a'); slab.addColorStop(1, '#6e5f4f');
    ctx.fillStyle = slab; roundRect(ctx, -4, h - 40, w + 8, 40, 6); ctx.fill();
    outline(ctx, 2.4, 'rgba(60,45,35,.6)');
    ctx.fillStyle = '#2b211c'; roundRect(ctx, w / 2 - 22, h - 34, 44, 26, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,140,60,.55)'; ellipse(ctx, w / 2, h - 14, 15, 5); ctx.fill();
    snowCap(ctx, -4, h - 42, w + 8, 13, 13);
  },
  icicle(ctx, w, h, rnd) {
    iceWall(ctx, w, 0, h - 66, rnd);
    // Long translucent spikes pointing at the gap
    for (let i = 0; i < 4; i++) {
      const ix = 12 + i * (w - 24) / 3;
      const len = 58 + rnd() * 46;
      icicleSpike(ctx, ix, h - len, len, 13 + rnd() * 5);
    }
    snowCap(ctx, 0, h - 78, w, 10, 17);
  },
  beigliroll(ctx, w, h, rnd) {
    rollBody(ctx, w, 0, h - 30, rnd);
    // Spiral cut face at the gap edge
    const cx = w / 2;
    const face = ctx.createRadialGradient(cx - 12, h - 44, 3, cx, h - 30, w * 0.55);
    face.addColorStop(0, '#fff8e6'); face.addColorStop(0.75, '#ffeecb'); face.addColorStop(1, '#f2d49b');
    ctx.fillStyle = face; ellipse(ctx, cx, h - 30, w * 0.46, 30); ctx.fill();
    outline(ctx, 2.6, 'rgba(140,95,40,.55)');
    ctx.save(); ellipse(ctx, cx, h - 30, w * 0.46, 30); ctx.clip();
    ctx.strokeStyle = '#3a2c20'; ctx.lineCap = 'round'; ctx.lineWidth = 8;
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 4.6; a += 0.22) {
      const rr = w * 0.44 * (a / (Math.PI * 4.6));
      const px = cx + Math.cos(a) * rr, py = h - 30 + Math.sin(a) * rr * 0.62;
      a === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke(); ctx.restore();
    snowCap(ctx, cx - w * 0.4, h - 66, w * 0.8, 9, 19);
  },
};

// ---------- shared detailed pieces ----------
function branchLayer(ctx, cx, baseY, tw, th, row, rnd) {
  const greens = ['#14532d', '#1e7a46', '#27a35c'];
  const g = ctx.createLinearGradient(cx - tw / 2, baseY, cx + tw / 2, baseY - th);
  g.addColorStop(0, greens[row % 3]); g.addColorStop(0.55, mix(greens[row % 3], '#7be0a3', 0.28));
  g.addColorStop(1, shade(greens[row % 3], -26));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx, baseY - th);
  const steps = 5;
  for (let i = 1; i <= steps; i++) { // scalloped right edge
    const t = i / steps;
    ctx.quadraticCurveTo(cx + tw / 2 * t + 7, baseY - th + th * t - 12, cx + tw / 2 * t, baseY - th + th * t);
  }
  for (let i = steps - 1; i >= 0; i--) {
    const t = i / steps;
    ctx.quadraticCurveTo(cx - tw / 2 * t - 7, baseY - th + th * t - 12, cx - tw / 2 * t, baseY - th + th * t);
  }
  ctx.closePath(); ctx.fill();
  outline(ctx, 2, 'rgba(8,46,28,.55)');
  // Snow dusting on branch tops + ornaments
  ctx.fillStyle = 'rgba(240,250,255,.8)';
  for (let i = 0; i < 4; i++) {
    const t = 0.25 + rnd() * 0.7, side = rnd() < 0.5 ? -1 : 1;
    ellipse(ctx, cx + side * tw / 2 * t, baseY - th + th * t - 4, 9 + rnd() * 8, 3.6); ctx.fill();
  }
  for (let i = 0; i < 4; i++) {
    const t = 0.3 + rnd() * 0.62, side = rnd() < 0.5 ? -1 : 1;
    const px = cx + side * tw / 2 * t * 0.82, py = baseY - th + th * t - 8;
    ctx.fillStyle = PAL.bulb[Math.floor(rnd() * PAL.bulb.length)];
    circle(ctx, px, py, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; circle(ctx, px - 1.6, py - 1.6, 1.7); ctx.fill();
  }
}
function garland(ctx, w, h, rnd) {
  ctx.strokeStyle = 'rgba(255,217,122,.75)'; ctx.lineWidth = 2.2;
  for (let row = 0; row < 3; row++) {
    const y0 = 30 + row * 58;
    if (y0 > h) break;
    ctx.beginPath();
    ctx.moveTo(6, y0);
    ctx.quadraticCurveTo(w / 2, y0 + 30, w - 6, y0);
    ctx.stroke();
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const px = 6 + (w - 12) * t, py = y0 + Math.sin(t * Math.PI) * 15;
      ctx.fillStyle = PAL.bulb[Math.floor(rnd() * PAL.bulb.length)];
      circle(ctx, px, py, 3.6); ctx.fill();
    }
  }
}
function bauble(ctx, cx, cy, r, color, cap = false) {
  const g = ctx.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.1, cx, cy, r * 1.15);
  g.addColorStop(0, mix(color, '#ffffff', 0.62));
  g.addColorStop(0.45, color);
  g.addColorStop(1, shade(color, -58));
  ctx.fillStyle = g; circle(ctx, cx, cy, r); ctx.fill();
  outline(ctx, 2.2, 'rgba(50,20,40,.45)');
  // Decorative band + dots
  ctx.save(); circle(ctx, cx, cy, r); ctx.clip();
  ctx.strokeStyle = 'rgba(255,217,122,.9)'; ctx.lineWidth = r * 0.10;
  ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.98, r * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    circle(ctx, cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72, r * 0.07); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ellipse(ctx, cx - r * 0.38, cy - r * 0.46, r * 0.22, r * 0.13, -0.6); ctx.fill();
  ctx.restore();
  if (cap) {
    ctx.fillStyle = '#ffd60a'; roundRect(ctx, cx - 11, cy - r - 13, 22, 15, 3); ctx.fill();
    outline(ctx, 1.8, 'rgba(146,96,0,.6)');
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(cx, cy - r - 17, 6, Math.PI, Math.PI * 2); ctx.stroke();
  }
}
function giftBox(ctx, cx, cy, bw, bh, color, rnd, bow) {
  const x = cx - bw / 2, y = cy - bh / 2;
  const g = ctx.createLinearGradient(x, y, x + bw, y + bh);
  g.addColorStop(0, mix(color, '#ffffff', 0.30)); g.addColorStop(0.5, color); g.addColorStop(1, shade(color, -44));
  ctx.fillStyle = g; roundRect(ctx, x, y, bw, bh, 7); ctx.fill();
  ctx.save(); roundRect(ctx, x, y, bw, bh, 7); ctx.clip();
  // wrapping pattern: dots or stars
  ctx.fillStyle = 'rgba(255,255,255,.28)';
  for (let i = 0; i < 10; i++) {
    const px = x + 8 + rnd() * (bw - 16), py = y + 8 + rnd() * (bh - 16);
    if (rnd() < 0.5) { circle(ctx, px, py, 3.4); ctx.fill(); }
    else { starPath(ctx, px, py, 5, rnd() * 3, 0.45); ctx.fill(); }
  }
  // lid shading
  ctx.fillStyle = 'rgba(255,255,255,.20)'; ctx.fillRect(x, y, bw, 11);
  ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(x, y + bh - 9, bw, 9);
  ctx.restore();
  roundRect(ctx, x, y, bw, bh, 7); outline(ctx, 2.2, 'rgba(30,25,60,.45)');
  // ribbon cross with sheen
  const rg = ctx.createLinearGradient(cx - 8, 0, cx + 8, 0);
  rg.addColorStop(0, '#e0a800'); rg.addColorStop(0.5, '#ffe29a'); rg.addColorStop(1, '#e0a800');
  ctx.fillStyle = rg;
  ctx.fillRect(cx - 7, y, 14, bh); ctx.fillRect(x, cy - 7, bw, 14);
  if (bow) {
    ctx.fillStyle = '#ffd60a';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(cx, y - 2); ctx.rotate(s * 0.55);
      ellipse(ctx, s * 17, -8, 19, 10, s * 0.35); ctx.fill();
      outline(ctx, 2, 'rgba(146,96,0,.6)');
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ellipse(ctx, s * 15, -12, 10, 4.5, s * 0.35); ctx.fill();
      ctx.restore(); ctx.fillStyle = '#ffd60a';
    }
    circle(ctx, cx, y - 4, 8); ctx.fill(); outline(ctx, 2, 'rgba(146,96,0,.6)');
  }
}
function gingerFigure(ctx, cx, cy, s) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  const g = ctx.createRadialGradient(-12, -34, 6, 0, 0, 78);
  g.addColorStop(0, '#cf8f4c'); g.addColorStop(1, '#8a5527');
  ctx.fillStyle = g;
  // arms + legs (rounded limbs)
  ctx.lineCap = 'round'; ctx.strokeStyle = '#a8662f'; ctx.lineWidth = 19;
  ctx.beginPath(); ctx.moveTo(-14, -16); ctx.lineTo(-46, -34); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(14, -16); ctx.lineTo(46, -34); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-10, 26); ctx.lineTo(-24, 52); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10, 26); ctx.lineTo(24, 52); ctx.stroke();
  ellipse(ctx, 0, 4, 27, 34); ctx.fill();           // body
  circle(ctx, 0, -42, 25); ctx.fill();               // head
  outline(ctx, 2.2, 'rgba(80,45,15,.5)');
  // icing trim
  ctx.strokeStyle = '#fff8ee'; ctx.lineWidth = 3.6;
  for (const [x, y] of [[-46, -34], [46, -34], [-24, 52], [24, 52]]) {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, -42, 21, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  // face + buttons + bowtie
  ctx.fillStyle = '#fff';
  circle(ctx, -9, -47, 4.2); ctx.fill(); circle(ctx, 9, -47, 4.2); ctx.fill();
  ctx.fillStyle = '#33241a';
  circle(ctx, -9, -47, 2); ctx.fill(); circle(ctx, 9, -47, 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, -38, 10, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  ctx.fillStyle = 'rgba(255,130,150,.7)';
  ellipse(ctx, -16, -37, 6, 4); ctx.fill(); ellipse(ctx, 16, -37, 6, 4); ctx.fill();
  ctx.fillStyle = '#d62828';
  ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(-14, -26); ctx.lineTo(-14, -10); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(14, -26); ctx.lineTo(14, -10); ctx.closePath(); ctx.fill();
  circle(ctx, 0, -18, 4.5); ctx.fill();
  const cols = ['#ef476f', '#ffd60a', '#4cc9f0'];
  cols.forEach((col, i) => { ctx.fillStyle = col; circle(ctx, 0, -2 + i * 15, 4.6); ctx.fill(); });
  ctx.restore();
}
function pinBody(ctx, w, y0, h, rnd) {
  const cx = w / 2, pw = Math.min(58, w * 0.72);
  const g = ctx.createLinearGradient(cx - pw / 2, 0, cx + pw / 2, 0);
  g.addColorStop(0, '#a8743a'); g.addColorStop(0.32, '#e3b06c');
  g.addColorStop(0.55, '#f0c98a'); g.addColorStop(1, '#96622c');
  ctx.fillStyle = g; roundRect(ctx, cx - pw / 2, y0 - 8, pw, h + 16, 18); ctx.fill();
  ctx.save(); roundRect(ctx, cx - pw / 2, y0 - 8, pw, h + 16, 18); ctx.clip();
  // wood grain: wavy vertical lines + knots
  ctx.strokeStyle = 'rgba(122,74,32,.45)'; ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const gx = cx - pw / 2 + 7 + i * (pw - 14) / 6;
    ctx.beginPath();
    for (let yy = y0; yy <= y0 + h; yy += 16) {
      const xx = gx + Math.sin(yy * 0.05 + i * 1.8) * 2.6;
      yy === y0 ? ctx.moveTo(xx, yy) : ctx.lineTo(xx, yy);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 3; i++) {
    const kx = cx + (rnd() * 2 - 1) * pw * 0.3, ky = y0 + rnd() * h;
    ctx.strokeStyle = 'rgba(100,58,22,.6)';
    for (const rr of [3, 6, 9]) { ctx.beginPath(); ctx.ellipse(kx, ky, rr * 0.7, rr, 0, 0, Math.PI * 2); ctx.stroke(); }
  }
  // flour dust
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  for (let i = 0; i < 14; i++) { circle(ctx, cx + (rnd() * 2 - 1) * pw * 0.42, y0 + rnd() * h, 2 + rnd() * 4); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(cx - pw * 0.30, y0, 7, h);
  ctx.restore();
  roundRect(ctx, cx - pw / 2, y0 - 8, pw, h + 16, 18); outline(ctx, 2.4, 'rgba(80,45,15,.5)');
}
function caneBody(ctx, w, y0, h) {
  const cx = w / 2, cw = Math.min(46, w * 0.60);
  ctx.save();
  roundRect(ctx, cx - cw / 2, y0 - 8, cw, h + 16, cw / 2); ctx.clip();
  ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - cw / 2, y0 - 8, cw, h + 16);
  ctx.fillStyle = '#e63946';
  for (let yy = y0 - 40; yy < y0 + h + 40; yy += 44) {
    ctx.save(); ctx.translate(cx, yy); ctx.rotate(-0.42);
    ctx.fillRect(-cw, -11, cw * 2, 22); ctx.restore();
  }
  const sheen = ctx.createLinearGradient(cx - cw / 2, 0, cx + cw / 2, 0);
  sheen.addColorStop(0, 'rgba(120,20,40,.28)'); sheen.addColorStop(0.35, 'rgba(255,255,255,.55)');
  sheen.addColorStop(0.6, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(120,20,40,.30)');
  ctx.fillStyle = sheen; ctx.fillRect(cx - cw / 2, y0 - 8, cw, h + 16);
  ctx.restore();
  roundRect(ctx, cx - cw / 2, y0 - 8, cw, h + 16, cw / 2); outline(ctx, 2.4, 'rgba(120,20,40,.45)');
}
function snowBall(ctx, cx, cy, r, rnd) {
  const g = ctx.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.15, cx, cy, r * 1.2);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.65, '#eef7ff'); g.addColorStop(1, '#b9d6ee');
  ctx.fillStyle = g; circle(ctx, cx, cy, r); ctx.fill();
  outline(ctx, 2.2, 'rgba(110,155,195,.55)');
  ctx.fillStyle = 'rgba(255,255,255,.95)';
  for (let i = 0; i < 8; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * r * 0.75;
    starPath(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 3.2, rnd() * 3, 0.3); ctx.fill();
  }
}
function snowmanHead(ctx, cx, cy, r) {
  snowBall(ctx, cx, cy, r, rngFrom(4));
  // twig arms
  ctx.strokeStyle = '#6e4520'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(cx + s * r * 0.8, cy + r * 0.55);
    ctx.lineTo(cx + s * r * 1.75, cy - r * 0.15); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx + s * r * 1.45, cy + r * 0.05); ctx.lineTo(cx + s * r * 1.85, cy + r * 0.28); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + s * r * 1.55, cy - r * 0.05); ctx.lineTo(cx + s * r * 1.72, cy - r * 0.42); ctx.stroke();
    ctx.lineWidth = 4.4;
  }
  // coal eyes + smile, carrot nose
  ctx.fillStyle = '#22242c';
  circle(ctx, cx - r * 0.34, cy - r * 0.28, r * 0.11); ctx.fill();
  circle(ctx, cx + r * 0.34, cy - r * 0.28, r * 0.11); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  circle(ctx, cx - r * 0.38, cy - r * 0.33, r * 0.04); ctx.fill();
  circle(ctx, cx + r * 0.30, cy - r * 0.33, r * 0.04); ctx.fill();
  const cg = ctx.createLinearGradient(cx, cy, cx + r * 1.25, cy);
  cg.addColorStop(0, '#f77f00'); cg.addColorStop(1, '#d95d00');
  ctx.fillStyle = cg;
  ctx.beginPath(); ctx.moveTo(cx - r * 0.05, cy - r * 0.10);
  ctx.lineTo(cx + r * 1.30, cy + r * 0.08); ctx.lineTo(cx - r * 0.05, cy + r * 0.24);
  ctx.closePath(); ctx.fill(); outline(ctx, 1.8, 'rgba(140,70,0,.5)');
  ctx.fillStyle = '#22242c';
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.18 + i * 0.16);
    circle(ctx, cx + Math.cos(a) * r * 0.52, cy + Math.sin(a) * r * 0.52 + r * 0.08, r * 0.07); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,130,150,.55)';
  ellipse(ctx, cx - r * 0.62, cy + r * 0.22, r * 0.20, r * 0.13); ctx.fill();
  // scarf with stripes + hanging tail
  ctx.fillStyle = '#d62828';
  ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.88, r * 0.92, r * 0.30, 0, 0, Math.PI * 2); ctx.fill();
  outline(ctx, 2, 'rgba(110,15,30,.5)');
  ctx.fillStyle = '#ffd60a';
  for (const fx of [-0.55, -0.15, 0.25, 0.6]) ctx.fillRect(cx + fx * r - 3, cy + r * 0.66, 6, r * 0.44);
  ctx.fillStyle = '#d62828'; roundRect(ctx, cx + r * 0.42, cy + r * 0.95, r * 0.42, r * 0.85, 5); ctx.fill();
  ctx.fillStyle = '#ffd60a'; ctx.fillRect(cx + r * 0.42, cy + r * 1.55, r * 0.42, r * 0.14);
  // earmuff band instead of hat (gap-edge friendly)
  ctx.strokeStyle = '#4361ee'; ctx.lineWidth = r * 0.20;
  ctx.beginPath(); ctx.arc(cx, cy - r * 0.1, r * 0.98, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
  ctx.fillStyle = '#ffb703';
  circle(ctx, cx - r * 0.94, cy - r * 0.28, r * 0.30); ctx.fill();
  circle(ctx, cx + r * 0.94, cy - r * 0.28, r * 0.30); ctx.fill();
}
function brickWall(ctx, w, y0, h, rnd) {
  ctx.fillStyle = '#e8d8c8'; ctx.fillRect(4, y0, w - 8, h); // mortar
  const bh = 24, bw = 40;
  for (let row = 0, yy = y0; yy < y0 + h; row++, yy += bh) {
    const off = (row % 2) * bw / 2;
    for (let xx = 4 - off; xx < w - 4; xx += bw) {
      const tone = rnd();
      const col = tone < 0.33 ? '#b23a48' : tone < 0.66 ? '#a62f3d' : '#c04a52';
      const g = ctx.createLinearGradient(xx, yy, xx, yy + bh);
      g.addColorStop(0, mix(col, '#ffffff', 0.16)); g.addColorStop(1, shade(col, -30));
      ctx.fillStyle = g;
      roundRect(ctx, Math.max(4, xx + 2), yy + 2, Math.min(bw - 4, w - 4 - xx - 2), bh - 4, 3); ctx.fill();
    }
  }
  // soot + snow dusting + side shading
  const side = ctx.createLinearGradient(0, 0, w, 0);
  side.addColorStop(0, 'rgba(40,16,20,.35)'); side.addColorStop(0.3, 'rgba(255,255,255,.10)');
  side.addColorStop(1, 'rgba(40,16,20,.38)');
  ctx.fillStyle = side; ctx.fillRect(4, y0, w - 8, h);
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  for (let i = 0; i < 8; i++) { ellipse(ctx, 10 + rnd() * (w - 20), y0 + rnd() * h, 8 + rnd() * 10, 3); ctx.fill(); }
  ctx.strokeStyle = 'rgba(70,30,35,.5)'; ctx.lineWidth = 2.4;
  ctx.strokeRect(4, y0 - 4, w - 8, h + 8);
}
function iceWall(ctx, w, y0, h, rnd) {
  const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
  g.addColorStop(0, '#8fc7ee'); g.addColorStop(0.5, '#bde0fe'); g.addColorStop(1, '#e3f3ff');
  ctx.fillStyle = g; roundRect(ctx, 4, y0 - 6, w - 8, h + 12, 12); ctx.fill();
  ctx.save(); roundRect(ctx, 4, y0 - 6, w - 8, h + 12, 12); ctx.clip();
  // facet shards
  for (let i = 0; i < 14; i++) {
    const x = 6 + rnd() * (w - 12), y = y0 + rnd() * h, s = 12 + rnd() * 26;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.34)' : 'rgba(90,160,220,.26)';
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + s, y + s * 0.4); ctx.lineTo(x + s * 0.3, y + s);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const x = 10 + rnd() * (w - 20), y = y0 + rnd() * h;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 12 - rnd() * 24, y + 26 + rnd() * 30); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(12, y0, 9, h);
  ctx.restore();
  roundRect(ctx, 4, y0 - 6, w - 8, h + 12, 12); outline(ctx, 2.4, 'rgba(70,130,185,.55)');
}
function icicleSpike(ctx, ix, topY, len, halfW) {
  const g = ctx.createLinearGradient(ix - halfW, topY, ix + halfW, topY + len);
  g.addColorStop(0, 'rgba(190,228,255,.92)');
  g.addColorStop(0.5, 'rgba(225,246,255,.88)');
  g.addColorStop(1, 'rgba(160,210,248,.95)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(ix - halfW, topY);
  ctx.quadraticCurveTo(ix - halfW * 0.35, topY + len * 0.6, ix, topY + len);
  ctx.quadraticCurveTo(ix + halfW * 0.35, topY + len * 0.6, ix + halfW, topY);
  ctx.closePath(); ctx.fill();
  outline(ctx, 1.8, 'rgba(90,150,205,.55)');
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ix - halfW * 0.35, topY + 6);
  ctx.quadraticCurveTo(ix - halfW * 0.2, topY + len * 0.5, ix - 1, topY + len * 0.86); ctx.stroke();
  ctx.fillStyle = 'rgba(210,240,255,.9)';
  circle(ctx, ix, topY + len + 3, 3); ctx.fill(); // drip
}
function rollBody(ctx, w, y0, h, rnd) {
  const g = ctx.createLinearGradient(0, y0, w, y0);
  g.addColorStop(0, '#8a5a2b'); g.addColorStop(0.35, '#c98d4e');
  g.addColorStop(0.6, '#e0aa63'); g.addColorStop(1, '#7c4a20');
  ctx.fillStyle = g; roundRect(ctx, 3, y0 - 8, w - 6, h + 16, 24); ctx.fill();
  ctx.save(); roundRect(ctx, 3, y0 - 8, w - 6, h + 16, 24); ctx.clip();
  // baked scoring bands + poppy/walnut speckle
  for (let yy = y0 + 18; yy < y0 + h; yy += 46) {
    ctx.strokeStyle = 'rgba(255,240,210,.55)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(12, yy); ctx.quadraticCurveTo(w / 2, yy + 13, w - 12, yy); ctx.stroke();
    ctx.strokeStyle = 'rgba(110,66,20,.4)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(12, yy + 7); ctx.quadraticCurveTo(w / 2, yy + 20, w - 12, yy + 7); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(58,44,32,.75)';
  for (let i = 0; i < 26; i++) { circle(ctx, 10 + rnd() * (w - 20), y0 + rnd() * h, 2.2); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,.38)'; ctx.fillRect(15, y0, 10, h);
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  for (let i = 0; i < 7; i++) { ellipse(ctx, 12 + rnd() * (w - 24), y0 + rnd() * h, 9, 3.4); ctx.fill(); } // flour
  ctx.restore();
  roundRect(ctx, 3, y0 - 8, w - 6, h + 16, 24); outline(ctx, 2.6, 'rgba(110,66,20,.55)');
}

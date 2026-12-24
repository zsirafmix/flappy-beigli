// Procedural obstacle pairs (top + bottom) with Christmas-themed drawing.
// Gap is sized from the snake's current diameter so a pass is always possible.
import { CONFIG, OBSTACLE_TYPES } from './config.js';
import { clamp } from './physics.js';
import { roundRect } from './food.js';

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
  draw(ctx, time) {
    const [top, bottom] = this.rects();
    drawObstacle(ctx, this.topType, top, true, this.seed, time);
    drawObstacle(ctx, this.bottomType, bottom, false, this.seed + 7, time);
  }
}

// Computes a fair gap: never smaller than ~2.6 snake diameters.
export function fairGap(snakeRadius, beigliEaten, modeGapBonus) {
  const D = CONFIG.difficulty, gs = CONFIG.layout.gapScale;
  const wanted = (D.baseGap + modeGapBonus - beigliEaten * D.gapShrinkPerBeigli) * gs;
  return clamp(Math.max(wanted, snakeRadius * 5.4), D.minGap * gs, 320 * gs);
}

// Next gap centre: random walk limited by what the snake can climb/dive
// between two obstacles at current speed/impulse, so tracks stay passable.
export function nextGapCenter(prev, gapHeight, rng, climbBudget) {
  const H = CONFIG.world.height, ground = CONFIG.world.groundHeight;
  const lo = gapHeight / 2 + 36, hi = H - ground - gapHeight / 2 - 30;
  const delta = (rng() * 2 - 1) * climbBudget;
  return clamp(prev + delta, lo, Math.max(lo, hi));
}

function drawObstacle(ctx, type, rect, isTop, seed, time) {
  const { x, y, w, h } = rect;
  if (h <= 4) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(x - 14, y, w + 28, h); ctx.clip();
  const cx = x + w / 2;
  const edgeY = isTop ? y + h : y;           // edge facing the gap
  const dir = isTop ? -1 : 1;                // growth direction away from gap
  switch (type) {
    case 'tree': {
      ctx.fillStyle = '#7a4a21'; ctx.fillRect(cx - 9, edgeY + dir * 26 - (dir < 0 ? 0 : 26), 18, 26);
      for (let i = 0; i < 4; i++) {
        const ty = edgeY + dir * (i * 52), tw = w * (0.62 + i * 0.16);
        ctx.fillStyle = i % 2 ? '#1e7a46' : '#27a35c';
        ctx.beginPath();
        ctx.moveTo(cx, ty); ctx.lineTo(cx - tw / 2, ty + dir * 74); ctx.lineTo(cx + tw / 2, ty + dir * 74);
        ctx.closePath(); ctx.fill();
      }
      const cols = ['#ef476f', '#ffd60a', '#4cc9f0', '#ff8fa3'];
      for (let i = 0; i < 10; i++) {
        const px = cx + Math.sin(seed + i * 2.4) * w * 0.32;
        const py = edgeY + dir * (24 + (i * 37) % Math.max(40, h - 30));
        ctx.fillStyle = cols[i % 4];
        ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'ornament': {
      ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx, isTop ? 0 : CONFIG.world.height); ctx.lineTo(cx, edgeY - dir * 34); ctx.stroke();
      const grad = ctx.createRadialGradient(cx - 12, edgeY - dir * 12, 6, cx, edgeY, 46);
      grad.addColorStop(0, '#ff8fa3'); grad.addColorStop(1, '#c9184a');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(cx, edgeY - dir * 2, Math.min(44, w * 0.52), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath(); ctx.arc(cx - 15, edgeY - dir * 18, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd60a'; ctx.fillRect(cx - 10, edgeY - dir * 48 - (dir < 0 ? 0 : 12), 20, 12);
      // filler baubles so the column reads solid for collision fairness
      ctx.fillStyle = 'rgba(201,24,74,.55)';
      ctx.fillRect(x + 8, y, w - 16, h);
      break;
    }
    case 'gift': {
      const cols = ['#4361ee', '#ef476f', '#7209b7', '#f77f00'];
      let yy = isTop ? y + h : y;
      for (let i = 0; ; i++) {
        const bh = 64, bw = w - (i % 2) * 14;
        const by = isTop ? yy - bh : yy;
        if (isTop ? by < y - bh : by > y + h) break;
        ctx.fillStyle = cols[(i + Math.floor(seed)) % 4];
        roundRect(ctx, cx - bw / 2, by, bw, bh, 6); ctx.fill();
        ctx.fillStyle = '#ffd60a';
        ctx.fillRect(cx - 6, by, 12, bh); ctx.fillRect(cx - bw / 2, by + bh / 2 - 6, bw, 12);
        yy += isTop ? -bh : bh;
        if (i > 12) break;
      }
      break;
    }
    case 'gingerbread': {
      ctx.fillStyle = '#a8662f';
      const gy = edgeY - dir * 44;
      ctx.beginPath(); ctx.arc(cx, gy - dir * 34, 22, 0, Math.PI * 2); ctx.fill();       // head
      roundRect(ctx, cx - 20, gy - dir * 14 - (dir < 0 ? 58 : 0), 40, 58, 16); ctx.fill(); // body
      ctx.save(); ctx.translate(cx, gy); ctx.rotate(Math.sin(time * 2 + seed) * 0.08);
      ctx.fillRect(-46, -dir * 8 - 7, 92, 14); ctx.restore();                              // arms
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(cx - 8, gy - dir * 40, 3.4, 0, Math.PI * 2);
      ctx.arc(cx + 8, gy - dir * 40, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, gy - dir * 30, 8, dir < 0 ? 0.2 : Math.PI + 0.2, dir < 0 ? Math.PI - 0.2 : Math.PI * 2 - 0.2); ctx.stroke();
      ctx.fillStyle = 'rgba(168,102,47,.5)'; ctx.fillRect(x + 10, y, w - 20, h);
      break;
    }
    case 'rollingpin': {
      ctx.fillStyle = '#d9a05b';
      roundRect(ctx, cx - 26, y, 52, h, 20); ctx.fill();
      ctx.fillStyle = '#b5793b';
      ctx.fillRect(cx - 26, edgeY - dir * 30 - (dir < 0 ? 0 : 30), 52, 30);
      ctx.fillStyle = '#8a5a2b';
      roundRect(ctx, cx - 9, edgeY - (dir < 0 ? 0 : 34), 18, 34, 8); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.fillRect(cx - 16, y, 9, h);
      break;
    }
    case 'candycane': {
      ctx.lineWidth = 30; ctx.lineCap = 'round';
      for (let s = 0; s < h + 40; s += 34) {
        ctx.strokeStyle = (Math.floor(s / 34) % 2) ? '#e63946' : '#ffffff';
        ctx.beginPath();
        const y0 = isTop ? y + h - s : y + s;
        ctx.moveTo(cx, y0); ctx.lineTo(cx, y0 + dir * -34); ctx.stroke();
      }
      ctx.strokeStyle = '#e63946'; ctx.lineWidth = 26;
      ctx.beginPath(); ctx.arc(cx + 22, edgeY - dir * 4, 22, Math.PI, Math.PI * 2, !isTop); ctx.stroke();
      break;
    }
    case 'snowman': {
      let cy = edgeY - dir * 30;
      for (const r of [30, 40, 52]) {
        ctx.fillStyle = '#f4fbff'; ctx.strokeStyle = '#cfe8f5'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        cy += dir * r * 1.55;
        if (Math.abs(cy - edgeY) > h + 60) break;
      }
      const hy = edgeY - dir * 30;
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(cx - 10, hy - dir * 8, 3.6, 0, Math.PI * 2);
      ctx.arc(cx + 10, hy - dir * 8, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f77f00';
      ctx.beginPath(); ctx.moveTo(cx, hy); ctx.lineTo(cx + 26, hy + dir * 4); ctx.lineTo(cx, hy + dir * 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d62828'; ctx.fillRect(cx - 24, hy + dir * 22 - (dir < 0 ? 10 : 0), 48, 10);
      break;
    }
    case 'chimney': {
      ctx.fillStyle = '#b23a48'; ctx.fillRect(x + 6, y, w - 12, h);
      ctx.strokeStyle = 'rgba(255,235,220,.65)'; ctx.lineWidth = 2;
      for (let by = y + 14; by < y + h; by += 22) {
        ctx.beginPath(); ctx.moveTo(x + 6, by); ctx.lineTo(x + w - 6, by); ctx.stroke();
        for (let bx = x + 6 + ((by / 22) % 2) * 18; bx < x + w - 6; bx += 36) {
          ctx.beginPath(); ctx.moveTo(bx, by - 22); ctx.lineTo(bx, by); ctx.stroke();
        }
      }
      ctx.fillStyle = '#7f5539'; ctx.fillRect(x, edgeY - (dir < 0 ? 16 : 0), w, 16);
      ctx.fillStyle = '#fff'; ctx.fillRect(x, edgeY - (dir < 0 ? 22 : -16), w, 7);
      break;
    }
    case 'icicle': {
      for (let i = 0; i < 4; i++) {
        const ix = x + 12 + i * (w - 24) / 3, len = h * (0.55 + 0.4 * Math.abs(Math.sin(seed + i * 1.7)));
        const grad = ctx.createLinearGradient(0, isTop ? y : y + h, 0, edgeY);
        grad.addColorStop(0, '#bde0fe'); grad.addColorStop(1, '#eaf6ff');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(ix - 13, isTop ? y : y + h);
        ctx.lineTo(ix + 13, isTop ? y : y + h);
        ctx.lineTo(ix, (isTop ? y : y + h) + (isTop ? len : -len));
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(189,224,254,.45)'; ctx.fillRect(x + 6, y, w - 12, h);
      break;
    }
    default: { // giant beigli roll
      ctx.fillStyle = '#b5793b'; roundRect(ctx, x + 4, y, w - 8, h, 26); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,210,.9)';
      ctx.beginPath(); ctx.ellipse(cx, edgeY - dir * 6, w * 0.36, 20, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3a2c20'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 4; a += 0.4) {
        const rr = 3 + a * 2.1;
        const px = cx + Math.cos(a) * rr, py = edgeY - dir * 6 + Math.sin(a) * rr * 0.55 * -dir;
        a === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(x + 16, y, 10, h);
    }
  }
  ctx.restore();
}

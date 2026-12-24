// Pooled particles: rotating crumbs, sparkles, sweat drops, snow bursts,
// hearts, confetti, breath puffs, speed streaks, floating score text.
// Pooling avoids GC churn; count adapts to device speed (quality 0.45–1).
import { heartPath, starPath } from './art.js';

export class Particles {
  constructor(max = 520) {
    this.pool = Array.from({ length: max }, () => ({ alive: false }));
    this.texts = [];
    this.quality = 1;
  }
  spawn(x, y, opts = {}) {
    const count = Math.max(1, Math.round((opts.count ?? 10) * this.quality));
    let spawned = 0;
    for (const p of this.pool) {
      if (spawned >= count) break;
      if (p.alive) continue;
      const angle = opts.angle !== undefined
        ? opts.angle + (Math.random() * 2 - 1) * (opts.spread ?? 0.6)
        : Math.random() * Math.PI * 2;
      const speed = (opts.speed ?? 130) * (0.3 + Math.random() * 0.9);
      Object.assign(p, {
        alive: true, x: x + (Math.random() * 2 - 1) * (opts.jitterX ?? 0),
        y: y + (Math.random() * 2 - 1) * (opts.jitterY ?? 0),
        vx: Math.cos(angle) * speed + (opts.vx ?? 0),
        vy: Math.sin(angle) * speed + (opts.vy ?? -40),
        life: 0, ttl: (opts.ttl ?? 0.7) * (0.6 + Math.random() * 0.8),
        size: (opts.size ?? 4) * (0.6 + Math.random()),
        color: Array.isArray(opts.color) ? opts.color[Math.floor(Math.random() * opts.color.length)] : (opts.color ?? '#fff'),
        gravity: opts.gravity ?? 520, shape: opts.shape ?? 'circle',
        rot: Math.random() * Math.PI * 2, vr: (Math.random() * 2 - 1) * 9,
        drag: opts.drag ?? 0, grow: opts.grow ?? 0,
      });
      spawned++;
    }
  }
  crumbs(x, y, color) {
    this.spawn(x, y, { count: 18, color: [color, '#e8c98a', '#fff2d9', '#8a5a2b'], size: 4.2, speed: 165, shape: 'crumb' });
    this.spawn(x, y, { count: 5, color: '#fff7e0', size: 2.2, speed: 90, gravity: 260 });
  }
  sparkle(x, y, big = false) {
    this.spawn(x, y, { count: big ? 34 : 22, color: ['#ffe95e', '#fff7ae', '#ffb703', '#ffffff'], size: big ? 5 : 4, speed: big ? 230 : 175, gravity: -70, shape: 'star', ttl: 0.85 });
    this.spawn(x, y, { count: 8, color: '#fffbe8', size: 2, speed: 120, gravity: -30, ttl: 0.6 });
  }
  sweat(x, y) { this.spawn(x, y, { count: 3, color: ['#9fdcff', '#c9efff'], size: 3.6, speed: 70, vy: -110, shape: 'drop', ttl: 0.65 }); }
  snowBurst(x, y) {
    this.spawn(x, y, { count: 30, color: ['#ffffff', '#dff3ff', '#bcd9f2'], size: 5, speed: 225, shape: 'crumb' });
    this.spawn(x, y, { count: 10, color: 'rgba(255,255,255,.85)', size: 9, speed: 90, gravity: 120, shape: 'puff', grow: 14, ttl: 0.8 });
  }
  poof(x, y) {
    this.spawn(x, y, { count: 12, color: 'rgba(242,249,255,.9)', size: 8, speed: 80, angle: -Math.PI / 2, spread: 1.1, gravity: 60, shape: 'puff', grow: 16, ttl: 0.7, jitterX: 16 });
  }
  burpCloud(x, y) {
    this.spawn(x, y, { count: 13, color: ['#c8f7c5', '#eaffea', '#a7e8a0'], size: 8, speed: 95, gravity: -130, shape: 'puff', grow: 18, ttl: 0.9, vx: 60 });
    this.spawn(x, y, { count: 6, color: '#d8ffd2', size: 3, speed: 130, gravity: -60, vx: 80 });
  }
  breath(x, y) {
    this.spawn(x, y, { count: 4, color: 'rgba(230,245,255,.75)', size: 5.5, speed: 34, angle: 0.5, spread: 0.5, gravity: -26, shape: 'puff', grow: 13, ttl: 0.95, vx: 46 });
  }
  hearts(x, y, lost = true) {
    this.spawn(x, y, {
      count: lost ? 9 : 12, color: lost ? ['#ff5d7e', '#ff8fa3', '#c9184a'] : ['#ff8fa3', '#ffb3c2', '#ffe0e8'],
      size: 6.5, speed: 105, gravity: lost ? 300 : -90, shape: 'heart', ttl: 1.0,
    });
  }
  confetti(x, y) {
    this.spawn(x, y, {
      count: 46, color: ['#ef476f', '#ffd60a', '#4cc9f0', '#80ed99', '#ff9f5a', '#c77dff'],
      size: 5, speed: 265, vy: -190, gravity: 430, shape: 'confetti', ttl: 1.5, drag: 1.6, jitterX: 26,
    });
  }
  streak(x, y, len = 46) {
    this.spawn(x, y, { count: 1, color: 'rgba(220,240,255,.8)', size: len, speed: 0, vx: -260, vy: 0, gravity: 0, shape: 'streak', ttl: 0.32, jitterY: 30 });
  }
  trail(x, y, color = '#ffe95e') {
    this.spawn(x, y, { count: 2, color, size: 4.5, speed: 26, gravity: -40, shape: 'star', ttl: 0.5, jitterX: 8, jitterY: 10 });
  }
  floatText(x, y, text, color = '#fff', big = false) {
    this.texts.push({ x, y, text, color, life: 0, ttl: 1.15, big });
    if (this.texts.length > 14) this.texts.shift();
  }
  update(dt) {
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.life += dt;
      if (p.life >= p.ttl) { p.alive = false; continue; }
      p.vy += p.gravity * dt;
      if (p.drag) { const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vy *= (0.4 + 0.6 * d); }
      if (p.shape === 'confetti') p.vx += Math.sin(p.life * 11 + p.rot) * 130 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.grow) p.size += p.grow * dt;
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]; t.life += dt; t.y -= 48 * dt;
      if (t.life >= t.ttl) this.texts.splice(i, 1);
    }
  }
  draw(ctx, textsOnly = false) {
    // textsOnly: 3D mode draws particle shapes in WebGL; floating score
    // text stays on the crisp 2D overlay canvas.
    for (const p of textsOnly ? [] : this.pool) {
      if (!p.alive) continue;
      const k = p.life / p.ttl;
      ctx.globalAlpha = p.shape === 'puff' ? (1 - k) * 0.55 : 1 - k * k;
      ctx.fillStyle = p.color;
      switch (p.shape) {
        case 'star':
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          starPath(ctx, 0, 0, p.size * 1.5, 0, 0.42); ctx.fill(); ctx.restore();
          break;
        case 'heart':
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.sin(p.rot) * 0.5);
          heartPath(ctx, 0, 0, p.size); ctx.fill(); ctx.restore();
          break;
        case 'crumb': case 'confetti':
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          if (p.shape === 'confetti') ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(p.life * 9 + p.rot)));
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66); ctx.restore();
          break;
        case 'drop':
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx) + Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 1.5);
          ctx.quadraticCurveTo(p.size, 0, 0, p.size);
          ctx.quadraticCurveTo(-p.size, 0, 0, -p.size * 1.5);
          ctx.fill(); ctx.restore();
          break;
        case 'streak':
          ctx.strokeStyle = p.color; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.size, p.y); ctx.stroke();
          break;
        case 'puff':
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha *= 0.6;
          ctx.beginPath(); ctx.arc(p.x + p.size * 0.4, p.y - p.size * 0.3, p.size * 0.65, 0, Math.PI * 2); ctx.fill();
          break;
        default:
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const t of this.texts) {
      const k = t.life / t.ttl;
      const pop = 1 + Math.max(0, 0.45 - k * 1.8);
      ctx.save(); ctx.translate(t.x, t.y); ctx.scale(pop, pop);
      ctx.globalAlpha = k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35;
      ctx.font = `900 ${t.big ? 34 : 24}px system-ui, sans-serif`;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(46,24,4,.85)';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color; ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  clear() { for (const p of this.pool) p.alive = false; this.texts.length = 0; }
}

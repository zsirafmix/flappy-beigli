// Pooled particles: crumbs, sparkles, sweat, snow burst, floating score text.
// Pooling avoids GC churn; count adapts to device speed.
export class Particles {
  constructor(max = 420) {
    this.pool = Array.from({ length: max }, () => ({ alive: false }));
    this.texts = [];
    this.quality = 1; // 1 = full, lowered automatically on slow frames
  }
  spawn(x, y, opts = {}) {
    const count = Math.max(1, Math.round((opts.count ?? 10) * this.quality));
    let spawned = 0;
    for (const p of this.pool) {
      if (spawned >= count) break;
      if (p.alive) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = (opts.speed ?? 130) * (0.3 + Math.random() * 0.9);
      Object.assign(p, {
        alive: true, x, y,
        vx: Math.cos(angle) * speed + (opts.vx ?? 0),
        vy: Math.sin(angle) * speed + (opts.vy ?? -40),
        life: 0, ttl: (opts.ttl ?? 0.7) * (0.6 + Math.random() * 0.8),
        size: (opts.size ?? 4) * (0.6 + Math.random()),
        color: Array.isArray(opts.color) ? opts.color[Math.floor(Math.random() * opts.color.length)] : (opts.color ?? '#fff'),
        gravity: opts.gravity ?? 520, shape: opts.shape ?? 'circle',
      });
      spawned++;
    }
  }
  crumbs(x, y, color) { this.spawn(x, y, { count: 16, color: [color, '#e8c98a', '#fff2d9'], size: 4.5, speed: 150 }); }
  sparkle(x, y) { this.spawn(x, y, { count: 22, color: ['#ffe95e', '#fff7ae', '#ffb703'], size: 4, speed: 170, gravity: -60, shape: 'star' }); }
  sweat(x, y) { this.spawn(x, y, { count: 3, color: '#9fdcff', size: 3.5, speed: 60, vy: -90 }); }
  snowBurst(x, y) { this.spawn(x, y, { count: 30, color: ['#ffffff', '#dff3ff'], size: 5, speed: 210 }); }
  burpCloud(x, y) { this.spawn(x, y, { count: 14, color: ['#c8f7c5', '#eaffea'], size: 8, speed: 90, gravity: -120 }); }
  floatText(x, y, text, color = '#fff') { this.texts.push({ x, y, text, color, life: 0, ttl: 1.15 }); }
  update(dt) {
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.life += dt;
      if (p.life >= p.ttl) { p.alive = false; continue; }
      p.vy += p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]; t.life += dt; t.y -= 46 * dt;
      if (t.life >= t.ttl) this.texts.splice(i, 1);
    }
  }
  draw(ctx) {
    for (const p of this.pool) {
      if (!p.alive) continue;
      ctx.globalAlpha = 1 - p.life / p.ttl;
      ctx.fillStyle = p.color;
      if (p.shape === 'star') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.life * 6);
        ctx.fillRect(-p.size, -p.size / 3, p.size * 2, p.size * 0.66);
        ctx.fillRect(-p.size / 3, -p.size, p.size * 0.66, p.size * 2);
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 24px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (const t of this.texts) {
      ctx.globalAlpha = 1 - t.life / t.ttl;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(60,30,0,.75)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }
  clear() { for (const p of this.pool) p.alive = false; this.texts.length = 0; }
}

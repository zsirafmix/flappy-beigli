// Food / power-up items: weighted spawning + Canvas drawing of each type.
import { CONFIG, FOODS } from './config.js';

export function pickFoodType(rng, chaos = false) {
  const entries = Object.entries(FOODS).map(([id, f]) => [
    id, chaos && f.effect ? f.weight * 2.2 : f.weight,
  ]);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let roll = rng() * total;
  for (const [id, w] of entries) { roll -= w; if (roll <= 0) return id; }
  return 'walnut';
}

export class FoodItem {
  constructor(type, x, y) {
    this.type = type; this.x = x; this.y = y;
    this.def = FOODS[type]; this.r = this.def.radius * CONFIG.layout.entityScale;
    this.phase = Math.random() * Math.PI * 2; this.eaten = false;
  }
  update(dt, speed) { this.x -= speed * dt; this.phase += dt * 3; }
  get bobY() { return this.y + Math.sin(this.phase) * 5; }
  draw(ctx, time) {
    const { color, filling } = this.def, r = this.r;
    ctx.save(); ctx.translate(this.x, this.bobY); ctx.rotate(Math.sin(this.phase) * 0.12);
    if (this.type === 'star') {
      ctx.shadowColor = '#ffe95e'; ctx.shadowBlur = 18;
      ctx.fillStyle = color; starPath(ctx, r * 1.15); ctx.fill();
      ctx.fillStyle = filling; starPath(ctx, r * 0.55); ctx.fill();
    } else if (this.type === 'soda') {
      ctx.fillStyle = 'rgba(190,235,255,.85)';
      roundRect(ctx, -r * 0.55, -r * 0.9, r * 1.1, r * 1.8, 6); ctx.fill();
      ctx.fillStyle = color; ctx.fillRect(-r * 0.55, -r * 0.1, r * 1.1, r * 0.95);
      ctx.strokeStyle = '#ef476f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(r * 0.15, -r * 0.8); ctx.lineTo(r * 0.55, -r * 1.45); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-r * 0.25 + (i % 2) * r * 0.45, r * 0.55 - i * r * 0.32 + Math.sin(time * 5 + i) * 2, 2.6, 0, Math.PI * 2); ctx.fill(); }
    } else if (this.type === 'tea') {
      ctx.fillStyle = '#fff'; roundRect(ctx, -r * 0.85, -r * 0.45, r * 1.7, r * 1.05, 8); ctx.fill();
      ctx.fillStyle = filling; ctx.beginPath(); ctx.ellipse(0, -r * 0.42, r * 0.78, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(r * 0.95, r * 0.05, r * 0.32, -1.2, 1.2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2.5;
      for (const dx of [-r * 0.3, r * 0.25]) {
        ctx.beginPath(); ctx.moveTo(dx, -r * 0.75);
        ctx.quadraticCurveTo(dx + 5, -r * 1.05, dx, -r * 1.3); ctx.stroke();
      }
      ctx.fillStyle = '#2f7d4f'; ctx.font = `bold ${r * 0.7}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText('✿', 0, r * 0.42);
    } else {
      // Beigli slice / roll: golden crust ellipse with spiral filling.
      const wide = this.type === 'roll' ? 1.5 : 1.12;
      if (this.type === 'golden') { ctx.shadowColor = '#ffd94d'; ctx.shadowBlur = 20; }
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, 0, r * wide, r * 0.82, 0, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,240,210,.85)';
      ctx.beginPath(); ctx.ellipse(-r * wide * 0.55, 0, r * 0.52, r * 0.66, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = filling; ctx.lineWidth = r * 0.17; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 4.4; a += 0.35) {
        const rr = r * 0.5 * (a / (Math.PI * 4.4));
        const x = -r * wide * 0.55 + Math.cos(a) * rr, y = Math.sin(a) * rr * 1.15;
        a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
      // Crust shine + seeds for poppy
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath(); ctx.ellipse(r * 0.35, -r * 0.42, r * 0.55, r * 0.16, -0.25, 0, Math.PI * 2); ctx.fill();
      if (this.type === 'poppy') {
        ctx.fillStyle = '#26222b';
        for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(r * 0.1 + (i % 3) * r * 0.38, -r * 0.3 + Math.floor(i / 3) * r * 0.3, 2, 0, Math.PI * 2); ctx.fill(); }
      }
      if (this.type === 'burnt') { // smoke wisps
        ctx.strokeStyle = 'rgba(90,90,90,.7)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, -r * 0.8);
        ctx.quadraticCurveTo(7, -r * 1.15, -3, -r * 1.5); ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export function starPath(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * 0.48 : r, a = -Math.PI / 2 + i * Math.PI / 5;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
}
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

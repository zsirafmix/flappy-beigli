// Food / power-up items: weighted spawning + pre-rendered sprite drawing.
// Each type is rendered once to an offscreen canvas (supersampled) and then
// blitted with bob/rotation; steam, smoke, glow and bubbles animate on top.
import { CONFIG, FOODS } from './config.js';
import { PAL, shade, mix, alpha, ellipse, circle, starPath, heartPath, roundRect, cachedSprite, drawGlow, outline, rngFrom } from './art.js';

export function pickFoodType(rng, chaos = false) {
  const entries = Object.entries(FOODS).filter(([, f]) => f.weight > 0).map(([id, f]) => [
    id, chaos && f.effect ? f.weight * 2.2 : f.weight,
  ]);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let roll = rng() * total;
  for (const [id, w] of entries) { roll -= w; if (roll <= 0) return id; }
  return 'walnut';
}

const SPR = 64; // sprite logical size; item radius maps to ~SPR/2
function foodSprite(type, def) {
  return cachedSprite(`food:${type}`, SPR, SPR, (ctx) => {
    ctx.translate(SPR / 2, SPR / 2);
    const r = SPR / 2 - 7;
    if (type === 'heart') drawHeart(ctx, r, def);
    else if (type === 'star') drawStar(ctx, r, def);
    else if (type === 'soda') drawSoda(ctx, r, def);
    else if (type === 'tea') drawTea(ctx, r, def);
    else drawBeigli(ctx, r, type, def);
  }, 2);
}

function drawHeart(ctx, r, def) {
  // Glossy red heart with darker rim, pink inset and white highlight.
  ctx.fillStyle = 'rgba(24,44,74,.25)'; ellipse(ctx, r * 0.06, r * 0.92, r * 0.72, r * 0.16); ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.15, 0, 0, r * 1.35);
  g.addColorStop(0, '#ff8fa3'); g.addColorStop(0.45, def.color); g.addColorStop(1, '#a4133c');
  ctx.fillStyle = g; heartPath(ctx, 0, r * 0.08, r * 0.92); ctx.fill();
  outline(ctx, 2.6, 'rgba(120,10,40,.65)');
  ctx.fillStyle = 'rgba(255,143,163,.55)';
  heartPath(ctx, 0, r * 0.02, r * 0.66); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ellipse(ctx, -r * 0.38, -r * 0.42, r * 0.24, r * 0.13, -0.55); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  circle(ctx, -r * 0.18, -r * 0.58, r * 0.07); ctx.fill();
}
function drawStar(ctx, r, def) {
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, 2, 0, 0, r * 1.25);
  g.addColorStop(0, '#fff7ae'); g.addColorStop(0.55, def.color); g.addColorStop(1, '#f0a202');
  ctx.fillStyle = g; starPath(ctx, 0, 0, r * 1.12); ctx.fill();
  outline(ctx, 2.4, 'rgba(146,96,0,.65)');
  ctx.fillStyle = 'rgba(255,255,255,.5)'; starPath(ctx, -r * 0.10, -r * 0.14, r * 0.55); ctx.fill();
  // cute face
  ctx.fillStyle = '#7a4a00';
  circle(ctx, -r * 0.22, -r * 0.05, r * 0.09); ctx.fill();
  circle(ctx, r * 0.22, -r * 0.05, r * 0.09); ctx.fill();
  ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, r * 0.10, r * 0.24, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  ctx.fillStyle = 'rgba(255,130,150,.65)';
  ellipse(ctx, -r * 0.42, r * 0.16, r * 0.15, r * 0.10); ctx.fill();
  ellipse(ctx, r * 0.42, r * 0.16, r * 0.15, r * 0.10); ctx.fill();
}

function drawSoda(ctx, r, def) {
  // Glass bottle with fizzy liquid, label, straw
  ctx.strokeStyle = '#ef476f'; ctx.lineWidth = r * 0.20; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(r * 0.10, -r * 0.72); ctx.lineTo(r * 0.62, -r * 1.28); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = r * 0.07;
  ctx.beginPath(); ctx.moveTo(r * 0.16, -r * 0.80); ctx.lineTo(r * 0.60, -r * 1.22); ctx.stroke();
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(-r * 0.30, -r * 1.02); ctx.lineTo(r * 0.30, -r * 1.02);
    ctx.quadraticCurveTo(r * 0.34, -r * 0.55, r * 0.62, -r * 0.34);
    ctx.lineTo(r * 0.62, r * 0.92); ctx.quadraticCurveTo(r * 0.62, r * 1.08, r * 0.44, r * 1.08);
    ctx.lineTo(-r * 0.44, r * 1.08); ctx.quadraticCurveTo(-r * 0.62, r * 1.08, -r * 0.62, r * 0.92);
    ctx.lineTo(-r * 0.62, -r * 0.34); ctx.quadraticCurveTo(-r * 0.34, -r * 0.55, -r * 0.30, -r * 1.02);
    ctx.closePath();
  };
  body();
  const glass = ctx.createLinearGradient(-r * 0.62, 0, r * 0.62, 0);
  glass.addColorStop(0, 'rgba(160,220,250,.55)'); glass.addColorStop(0.4, 'rgba(220,245,255,.35)');
  glass.addColorStop(1, 'rgba(120,195,240,.6)');
  ctx.fillStyle = glass; ctx.fill();
  ctx.save(); body(); ctx.clip();
  const liquid = ctx.createLinearGradient(0, -r * 0.3, 0, r * 1.1);
  liquid.addColorStop(0, mix(def.color, '#ffffff', 0.25)); liquid.addColorStop(1, shade(def.color, -55));
  ctx.fillStyle = liquid; ctx.fillRect(-r * 0.62, -r * 0.22, r * 1.24, r * 1.32);
  ctx.fillStyle = 'rgba(255,255,255,.85)'; // foam
  for (let i = 0; i < 6; i++) { circle(ctx, -r * 0.5 + i * r * 0.2, -r * 0.24 + Math.sin(i * 2.4) * r * 0.05, r * 0.13); ctx.fill(); }
  // label
  ctx.fillStyle = '#fff8e6'; ctx.fillRect(-r * 0.62, r * 0.22, r * 1.24, r * 0.52);
  ctx.fillStyle = '#ef476f'; ctx.fillRect(-r * 0.62, r * 0.22, r * 1.24, r * 0.10);
  ctx.fillRect(-r * 0.62, r * 0.64, r * 1.24, r * 0.10);
  ctx.fillStyle = '#4361ee'; starPath(ctx, 0, r * 0.48, r * 0.17); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(-r * 0.48, -r * 0.95, r * 0.16, r * 1.95);
  ctx.restore();
  body(); outline(ctx, 2.2, 'rgba(40,90,130,.55)');
  ctx.fillStyle = '#ffd60a'; roundRect(ctx, -r * 0.34, -r * 1.16, r * 0.68, r * 0.20, 3); ctx.fill();
  outline(ctx, 1.8, 'rgba(146,96,0,.6)');
}

function drawTea(ctx, r, def) {
  // Saucer + cup + tea surface + lemon + mint
  ctx.fillStyle = 'rgba(24,44,74,.25)'; ellipse(ctx, 0, r * 0.86, r * 1.05, r * 0.20); ctx.fill();
  const saucer = ctx.createLinearGradient(0, r * 0.55, 0, r * 0.95);
  saucer.addColorStop(0, '#ffffff'); saucer.addColorStop(1, '#c9ddef');
  ctx.fillStyle = saucer; ellipse(ctx, 0, r * 0.72, r * 1.02, r * 0.26); ctx.fill();
  outline(ctx, 2, 'rgba(90,130,165,.5)');
  ctx.strokeStyle = '#f4fbff'; ctx.lineWidth = r * 0.20; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(r * 0.92, r * 0.08, r * 0.34, -1.25, 1.25); ctx.stroke();
  ctx.strokeStyle = 'rgba(90,130,165,.45)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(r * 0.92, r * 0.08, r * 0.45, -1.25, 1.25); ctx.stroke();
  const cup = ctx.createLinearGradient(-r * 0.9, 0, r * 0.9, 0);
  cup.addColorStop(0, '#dbeefb'); cup.addColorStop(0.35, '#ffffff'); cup.addColorStop(1, '#bcd9f2');
  ctx.fillStyle = cup;
  ctx.beginPath();
  ctx.moveTo(-r * 0.92, -r * 0.48); ctx.lineTo(r * 0.92, -r * 0.48);
  ctx.quadraticCurveTo(r * 0.86, r * 0.55, r * 0.45, r * 0.68);
  ctx.lineTo(-r * 0.45, r * 0.68); ctx.quadraticCurveTo(-r * 0.86, r * 0.55, -r * 0.92, -r * 0.48);
  ctx.closePath(); ctx.fill(); outline(ctx, 2.2, 'rgba(90,130,165,.55)');
  // festive band + snowflake
  ctx.save(); ctx.clip();
  ctx.fillStyle = '#d62828'; ctx.fillRect(-r * 0.92, r * 0.34, r * 1.84, r * 0.20);
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(-r * 0.70, -r * 0.48, r * 0.24, r * 1.2);
  ctx.restore();
  ctx.fillStyle = '#2f7d4f'; ctx.font = `bold ${r * 0.62}px system-ui`; ctx.textAlign = 'center';
  ctx.fillText('✿', 0, r * 0.22);
  // tea surface
  const tea = ctx.createRadialGradient(-r * 0.3, -r * 0.55, 2, 0, -r * 0.48, r * 0.95);
  tea.addColorStop(0, mix(def.filling, '#ffe9a8', 0.45)); tea.addColorStop(1, shade(def.filling, -30));
  ctx.fillStyle = tea; ellipse(ctx, 0, -r * 0.48, r * 0.92, r * 0.24); ctx.fill();
  outline(ctx, 2, 'rgba(90,130,165,.5)');
  // lemon slice on rim
  ctx.save(); ctx.translate(r * 0.78, -r * 0.58); ctx.rotate(0.5);
  ctx.fillStyle = '#ffe95e'; circle(ctx, 0, 0, r * 0.30); ctx.fill();
  ctx.fillStyle = '#fff7ae'; circle(ctx, 0, 0, r * 0.23); ctx.fill();
  ctx.strokeStyle = '#f0c202'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 0.23, Math.sin(a) * r * 0.23); ctx.stroke();
  }
  ctx.restore();
}

function drawBeigli(ctx, r, type, def) {
  const wide = type === 'roll' ? 1.42 : 1.14;
  const rnd = rngFrom(type.length * 31 + 7);
  // soft shadow
  ctx.fillStyle = 'rgba(24,44,74,.28)'; ellipse(ctx, r * 0.08, r * 0.88, r * wide * 0.92, r * 0.20); ctx.fill();
  // crust body with baked gradient + darker bottom
  const crust = ctx.createLinearGradient(0, -r, 0, r);
  crust.addColorStop(0, mix(def.color, '#ffe9a8', type === 'golden' ? 0.55 : 0.38));
  crust.addColorStop(0.45, def.color);
  crust.addColorStop(1, shade(def.color, type === 'burnt' ? -30 : -52));
  ctx.fillStyle = crust;
  ellipse(ctx, 0, 0, r * wide, r * 0.84); ctx.fill();
  outline(ctx, 2.4, type === 'burnt' ? 'rgba(30,18,10,.7)' : 'rgba(110,66,20,.55)');
  // scoring slashes on top crust
  ctx.strokeStyle = type === 'burnt' ? 'rgba(20,12,6,.8)' : 'rgba(255,240,210,.75)';
  ctx.lineWidth = r * 0.09; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const x = r * (0.05 + i * 0.42);
    ctx.beginPath(); ctx.moveTo(x, -r * 0.62 + i * r * 0.06);
    ctx.quadraticCurveTo(x + r * 0.16, -r * 0.30, x + r * 0.05, -r * 0.02); ctx.stroke();
  }
  // cut face with spiral filling (the money shot)
  const fx = -r * wide * 0.52;
  const face = ctx.createRadialGradient(fx - r * 0.15, -r * 0.2, 2, fx, 0, r * 0.78);
  face.addColorStop(0, '#fff8e6'); face.addColorStop(0.75, '#ffeecb'); face.addColorStop(1, '#f2d49b');
  ctx.fillStyle = face; ellipse(ctx, fx, 0, r * 0.54, r * 0.70); ctx.fill();
  outline(ctx, 2.2, 'rgba(140,95,40,.5)');
  ctx.save();
  ellipse(ctx, fx, 0, r * 0.54, r * 0.70); ctx.clip();
  ctx.strokeStyle = def.filling; ctx.lineCap = 'round';
  for (const [lw, off] of [[r * 0.20, 0], [r * 0.10, 0.5]]) {
    ctx.lineWidth = lw;
    ctx.globalAlpha = off ? 0.55 : 1;
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 4.6; a += 0.22) {
      const rr = r * 0.52 * (a / (Math.PI * 4.6));
      const x = fx + Math.cos(a + off) * rr * 0.82, y = Math.sin(a + off) * rr * 1.12;
      a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // filling texture dots
  ctx.fillStyle = alpha(def.filling, 0.8);
  for (let i = 0; i < 16; i++) {
    circle(ctx, fx + (rnd() * 2 - 1) * r * 0.42, (rnd() * 2 - 1) * r * 0.58, r * (0.035 + rnd() * 0.04)); ctx.fill();
  }
  ctx.restore();
  // glossy crust highlight + rim light
  ctx.fillStyle = 'rgba(255,255,255,.42)';
  ellipse(ctx, r * 0.42, -r * 0.46, r * 0.58, r * 0.17, -0.28); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.65)';
  ellipse(ctx, r * 0.30, -r * 0.54, r * 0.26, r * 0.08, -0.28); ctx.fill();
  if (type === 'poppy') { // poppy seeds sprinkled on crust
    ctx.fillStyle = '#26222b';
    for (let i = 0; i < 22; i++) {
      circle(ctx, r * (-0.1 + rnd() * 1.15), r * (-0.55 + rnd() * 0.95), r * 0.045); ctx.fill();
    }
  }
  if (type === 'chestnut') { // chestnut chunks
    ctx.fillStyle = '#7a4a21';
    for (let i = 0; i < 5; i++) {
      ellipse(ctx, r * (0.05 + rnd() * 0.85), r * (-0.4 + rnd() * 0.7), r * 0.11, r * 0.08, rnd() * 3); ctx.fill();
    }
  }
  if (type === 'walnut') { // walnut half on top
    ctx.save(); ctx.translate(r * 0.52, -r * 0.62); ctx.rotate(0.4);
    ctx.fillStyle = '#8a5a2b'; ellipse(ctx, 0, 0, r * 0.24, r * 0.30); ctx.fill();
    ctx.strokeStyle = '#5d3a17'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.28); ctx.quadraticCurveTo(r * 0.10, 0, 0, r * 0.28); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.14, -r * 0.18); ctx.quadraticCurveTo(-r * 0.04, 0, -r * 0.14, r * 0.18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 0.14, -r * 0.18); ctx.quadraticCurveTo(r * 0.04, 0, r * 0.14, r * 0.18); ctx.stroke();
    ctx.restore();
  }
  if (type === 'golden') { // sparkle studs
    ctx.fillStyle = '#fff7ae';
    for (let i = 0; i < 6; i++) {
      starPath(ctx, r * (-0.6 + rnd() * 1.5), r * (-0.55 + rnd() * 1.0), r * 0.11, rnd() * 3, 0.35); ctx.fill();
    }
  }
  if (type === 'burnt') { // char cracks + ember glow
    ctx.strokeStyle = 'rgba(15,9,5,.85)'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) {
      const x = r * (-0.2 + rnd() * 1.0), y = r * (-0.45 + rnd() * 0.8);
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.lineTo(x + r * 0.22, y + r * 0.14); ctx.lineTo(x + r * 0.34, y - r * 0.05); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,110,40,.75)';
    for (let i = 0; i < 5; i++) { circle(ctx, r * (-0.3 + rnd() * 1.2), r * (-0.3 + rnd() * 0.7), r * 0.05); ctx.fill(); }
  }
}

export class FoodItem {
  constructor(type, x, y) {
    this.type = type; this.x = x; this.y = y;
    this.def = FOODS[type]; this.r = this.def.radius * CONFIG.layout.entityScale;
    this.phase = Math.random() * Math.PI * 2; this.eaten = false;
  }
  update(dt, speed) { this.x -= speed * dt; this.phase += dt * 3; }
  get bobY() { return this.y + Math.sin(this.phase) * 5; }
  draw(ctx, time, quality = 1) {
    const r = this.r, y = this.bobY;
    // Glow / pulse for special items (cached glow sprite, no shadowBlur)
    if (this.type === 'golden' || this.type === 'star' || this.type === 'heart') {
      const pulse = 0.75 + 0.25 * Math.sin(time * 5 + this.phase);
      drawGlow(ctx, this.x, y, r * 2.6 * pulse,
        this.type === 'heart' ? '#ff5d7e' : this.type === 'golden' ? '#ffd94d' : '#ffe95e',
        this.type === 'heart' ? 0.75 : 0.85);
      if (quality > 0.5) { // orbiting sparkles
        ctx.fillStyle = 'rgba(255,247,174,.95)';
        for (let i = 0; i < 3; i++) {
          const a = time * 2.6 + i * (Math.PI * 2 / 3) + this.phase;
          starPath(ctx, this.x + Math.cos(a) * r * 1.55, y + Math.sin(a) * r * 1.25, r * 0.20, a, 0.35);
          ctx.fill();
        }
      }
    }
    const spr = foodSprite(this.type, this.def);
    const scale = (r * 2.35) / SPR * (this.type === 'roll' ? 1.18 : 1);
    ctx.save();
    ctx.translate(this.x, y);
    ctx.rotate(Math.sin(this.phase) * 0.10);
    const squash = 1 + Math.sin(this.phase * 2) * (this.type === 'heart' ? 0.085 : 0.025); // heartbeat
    ctx.scale(scale * squash, scale / squash);
    ctx.drawImage(spr.canvas, -SPR / 2, -SPR / 2, SPR, SPR);
    ctx.restore();
    // Animated overlays in world space
    if (this.type === 'tea' || (this.type !== 'soda' && this.type !== 'star' && this.type !== 'burnt' && this.type !== 'heart')) {
      this.steam(ctx, y - r * 0.95, time, this.type === 'tea' ? 2 : 1, 'rgba(255,255,255,.65)');
    }
    if (this.type === 'burnt') this.steam(ctx, y - r * 0.85, time, 2, 'rgba(70,70,80,.65)', true);
    if (this.type === 'soda') { // rising bubbles inside bottle
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      for (let i = 0; i < 6; i++) {
        const bt = ((time * 0.55 + i * 0.17 + this.phase * 0.1) % 1);
        circle(ctx, this.x + Math.sin(i * 2.7) * r * 0.34, y + r * 0.85 - bt * r * 1.55, 1.6 + (i % 3)); ctx.fill();
      }
    }
  }
  steam(ctx, baseY, time, count, color, dark = false) {
    ctx.strokeStyle = color; ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const dx = (i - (count - 1) / 2) * this.r * 0.55;
      const sway = Math.sin(time * 2.6 + this.phase + i * 1.7) * this.r * 0.16;
      ctx.lineWidth = dark ? 3.4 : 2.6;
      ctx.globalAlpha = 0.55 + 0.3 * Math.sin(time * 3 + i * 2);
      ctx.beginPath();
      ctx.moveTo(this.x + dx, baseY);
      ctx.bezierCurveTo(this.x + dx + sway, baseY - this.r * 0.45,
        this.x + dx - sway, baseY - this.r * 0.8,
        this.x + dx + sway * 1.4, baseY - this.r * 1.2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

export { starPath, roundRect };

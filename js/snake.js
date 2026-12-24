// The snake: kinematic head (flap physics) + Verlet elastic body.
// Mass growth weakens flap impulse (with a floor) and fattens/lengthens the body.
import { CONFIG } from './config.js';
import { VerletPoint, satisfyConstraints, clamp } from './physics.js';

export class Snake {
  constructor(character) {
    this.character = character;
    this.reset();
  }
  reset() {
    const P = CONFIG.physics;
    this.headX = CONFIG.world.width * CONFIG.layout.headXFraction; // left portion (0.36 portrait, 0.30 landscape)
    this.headY = CONFIG.world.height * 0.45;
    this.vy = 0;
    this.massKg = P.startMassKg;
    this.points = [];
    for (let i = 0; i < P.segments; i++) {
      this.points.push(new VerletPoint(this.headX - i * CONFIG.layout.segmentLength, this.headY));
    }
    this.wingPhase = 0; this.time = 0; this.expression = 'happy'; this.expressionTimer = 0;
    this.dead = false; this.tumble = 0; this.mouthOpen = 0;
  }
  get massFactor() { return this.massKg / CONFIG.physics.startMassKg; }
  // Body radius grows with sqrt of mass (area), capped for playability.
  get radius() { const e = CONFIG.layout.entityScale; return clamp(15 * e * Math.sqrt(this.massFactor), 15 * e, 34 * e); }
  get headRadius() { return this.radius * 1.08; }

  grow(massPct, modeGain = 1) {
    const before = this.massKg;
    this.massKg = Math.max(CONFIG.physics.startMassKg * 0.7,
      this.massKg + CONFIG.physics.startMassKg * massPct * modeGain);
    // Lengthen when crossing segment thresholds; slimming shortens a little.
    const target = Math.round(CONFIG.physics.segments + (this.massFactor - 1) * 9);
    while (this.points.length < clamp(target, 10, 34)) {
      const tail = this.points[this.points.length - 1];
      this.points.push(new VerletPoint(tail.x - CONFIG.layout.segmentLength, tail.y));
    }
    while (this.points.length > clamp(target, 10, 34)) this.points.pop();
    return this.massKg - before;
  }

  flap(lightFlight = false) {
    const P = CONFIG.physics;
    // Same wing force, more mass -> less acceleration; floor keeps it playable.
    const ps = CONFIG.layout.physicsScale; // taller portrait world: stronger flap, same timing
    let impulse = P.flapImpulse * ps / Math.pow(this.massFactor, 0.55);
    if (lightFlight) impulse *= 1.45;
    impulse = Math.max(impulse, P.minFlapImpulse * ps * (lightFlight ? 1.2 : 1));
    // A flap sets upward velocity to the (mass-weakened) impulse value,
    // unless the snake is already rising faster (e.g. burp rocket).
    this.vy = Math.min(this.vy, -impulse);
    this.wingPhase = 0;
    return impulse;
  }
  burpRocket() { const ps = CONFIG.layout.physicsScale; this.vy = Math.max(this.vy - 640 * ps, -(CONFIG.physics.maxRiseSpeed + 120) * ps); }

  update(dt, { gravityScale = 1, scrollSpeed = 0, autopilotY = null } = {}) {
    const P = CONFIG.physics;
    this.time += dt;
    if (this.expressionTimer > 0) { this.expressionTimer -= dt; if (this.expressionTimer <= 0) this.expression = this.massFactor > 3 ? 'desperate' : 'happy'; }
    this.mouthOpen = Math.max(0, this.mouthOpen - dt * 3);
    if (autopilotY !== null) { // menu demo flight
      this.vy += ((autopilotY - this.headY) * 6 - this.vy * 3.2) * dt;
    } else if (!this.dead) {
      this.vy += P.gravity * CONFIG.layout.physicsScale * gravityScale * dt;
    } else {
      this.vy += P.gravity * CONFIG.layout.physicsScale * 0.9 * dt;
    }
    const ps = CONFIG.layout.physicsScale;
    this.vy = clamp(this.vy, -(P.maxRiseSpeed + 160) * ps, P.maxFallSpeed * ps);
    this.headY += this.vy * dt;
    if (this.tumble > 0) this.tumble -= dt;

    // Wings flap faster the heavier the snake gets.
    this.wingPhase += dt * (14 + this.massFactor * 7);

    // Verlet body: gravity + undulation wave + drag from scrolling world.
    const wave = P.waveAmplitude * (1 + this.massFactor * 0.12);
    for (let i = 1; i < this.points.length; i++) {
      const p = this.points[i];
      const sway = Math.sin(this.time * P.waveFrequency - i * 0.75) * wave;
      const lift = Math.cos(this.time * P.waveFrequency * 0.8 - i * 0.6) * wave * 0.45;
      // Body points trail behind the head: soft spring toward the ideal
      // trailing slot + buoyancy toward head height keeps the chain elastic
      // without flipping over the head, while constraints do the real work.
      const idealX = this.headX - i * CONFIG.layout.segmentLength * 0.94;
      const trail = (idealX - p.x) * 18 - scrollSpeed * 0.18;
      const buoy = (this.headY - p.y) * 16;
      p.integrate(dt, sway * 0.3 + trail, P.gravity * CONFIG.layout.physicsScale * P.bodyGravityFactor * gravityScale + lift + buoy,
        P.bodyDamping);
    }
    const pin = () => { this.points[0].x = this.headX; this.points[0].y = this.headY; };
    satisfyConstraints(this.points, CONFIG.layout.segmentLength, P.constraintIterations, pin);
    // Keep body inside the world vertically (soft floor for tangling on crash).
    const floor = CONFIG.world.height - CONFIG.world.groundHeight;
    for (const p of this.points) if (p.y > floor - this.radius * 0.5) p.y = floor - this.radius * 0.5;
  }

  setExpression(name, seconds = 0.9) { this.expression = name; this.expressionTimer = seconds; }

  draw(ctx, { invincible = false } = {}) {
    const c = this.character, r = this.radius, pts = this.points;
    ctx.save();
    if (invincible) { ctx.shadowColor = '#ffe95e'; ctx.shadowBlur = 26; }
    // Tail-to-head tapered body with belly highlight; belly bulges mid-body.
    for (let i = pts.length - 1; i >= 1; i--) {
      const t = i / pts.length;
      const bellyBulge = 1 + Math.sin(t * Math.PI) * 0.38 * Math.min(1.6, this.massFactor * 0.55);
      const rad = r * (1 - t * 0.62) * bellyBulge;
      ctx.fillStyle = i % 2 ? c.body : shade(c.body, -14);
      ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y, rad, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c.belly; ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y + rad * 0.38, rad * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    this.drawWings(ctx, pts[2] || pts[0], r);
    this.drawHead(ctx, pts[0], r);
    ctx.restore();
  }

  drawWings(ctx, p, r) {
    const flap = Math.sin(this.wingPhase) * 0.9;
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(p.x - r * 0.2, p.y - r * 0.55);
      ctx.rotate(side * (0.5 + flap) * (side < 0 ? 1 : 0.55));
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.85, 0, r * 0.95, r * 0.34, -0.5, 0, Math.PI * 2);
      ctx.ellipse(-r * 0.6, r * 0.22, r * 0.7, r * 0.26, -0.3, 0, Math.PI * 2);
      ctx.fill(); ctx.restore();
    }
  }

  drawHead(ctx, p, r) {
    const c = this.character;
    const tilt = clamp(this.vy / 900, -0.45, 0.65) + (this.tumble > 0 ? Math.sin(this.time * 22) * 0.7 : 0);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(tilt);
    ctx.fillStyle = c.body;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.08, 0, Math.PI * 2); ctx.fill();
    // Snout + mouth (opens when eating)
    ctx.fillStyle = shade(c.body, 22);
    ctx.beginPath(); ctx.ellipse(r * 0.72, r * 0.34, r * 0.55, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7c2d3e';
    ctx.beginPath(); ctx.ellipse(r * 0.95, r * 0.42, r * 0.3, r * (0.08 + this.mouthOpen * 0.3), 0, 0, Math.PI * 2); ctx.fill();
    if (this.mouthOpen > 0.3) { // tongue
      ctx.fillStyle = '#ff7b9c';
      ctx.beginPath(); ctx.ellipse(r * 1.12, r * 0.55, r * 0.22, r * 0.1, 0.4, 0, Math.PI * 2); ctx.fill();
    }
    // Big expressive eyes; bulge with mass / desperation.
    const bulge = 1 + Math.min(0.45, (this.massFactor - 1) * 0.09) + (this.expression === 'desperate' ? 0.18 : 0);
    for (const [ex, ey, s] of [[r * 0.18, -r * 0.42, 1], [r * 0.72, -r * 0.34, 0.82]]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex, ey, r * 0.34 * s * bulge, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1d2430';
      const look = clamp(this.vy / 500, -1, 1) * r * 0.08;
      ctx.beginPath(); ctx.arc(ex + r * 0.1, ey + look, r * 0.15 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex + r * 0.15, ey - r * 0.05 + look, r * 0.05, 0, Math.PI * 2); ctx.fill();
      if (this.expression === 'dizzy') { // spiral-ish X eyes
        ctx.strokeStyle = '#1d2430'; ctx.lineWidth = 2.5;
        const d = r * 0.16 * s;
        ctx.beginPath();
        ctx.moveTo(ex - d, ey - d); ctx.lineTo(ex + d, ey + d);
        ctx.moveTo(ex + d, ey - d); ctx.lineTo(ex - d, ey + d); ctx.stroke();
      }
    }
    // Rosy cheeks when stuffed / happy
    if (this.expression === 'stuffed' || this.expression === 'happy') {
      ctx.fillStyle = 'rgba(255,120,150,.55)';
      ctx.beginPath(); ctx.arc(r * 0.45, r * 0.18, r * 0.2, 0, Math.PI * 2); ctx.fill();
    }
    this.drawAccessory(ctx, r);
    ctx.restore();
  }

  drawAccessory(ctx, r) {
    const kind = this.character.accessory;
    ctx.save(); ctx.translate(-r * 0.15, -r * 0.95); ctx.rotate(-0.25);
    if (kind === 'santa' || kind === 'scarf') {
      ctx.fillStyle = '#d62828';
      ctx.beginPath(); ctx.moveTo(-r * 0.75, r * 0.25); ctx.quadraticCurveTo(0, -r * 1.15, r * 0.95, -r * 0.55);
      ctx.quadraticCurveTo(r * 0.4, r * 0.1, r * 0.75, r * 0.25); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(-r * 0.8, r * 0.12, r * 1.6, r * 0.3);
      ctx.beginPath(); ctx.arc(r * 0.98, -r * 0.5, r * 0.26, 0, Math.PI * 2); ctx.fill();
      if (kind === 'scarf') { ctx.fillStyle = '#ffb703'; ctx.fillRect(-r * 0.5, r * 1.35, r * 1.5, r * 0.34); }
    } else if (kind === 'earmuffs') {
      ctx.strokeStyle = '#4361ee'; ctx.lineWidth = r * 0.22;
      ctx.beginPath(); ctx.arc(r * 0.15, r * 0.55, r * 0.95, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.fillStyle = '#ffb703';
      for (const x of [-r * 0.78, r * 1.05]) { ctx.beginPath(); ctx.arc(x, r * 0.62, r * 0.34, 0, Math.PI * 2); ctx.fill(); }
    } else if (kind === 'crown') {
      ctx.fillStyle = '#ffd60a'; ctx.strokeStyle = '#e0a800'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, r * 0.3); ctx.lineTo(-r * 0.7, -r * 0.45); ctx.lineTo(-r * 0.3, -r * 0.05);
      ctx.lineTo(0, -r * 0.7); ctx.lineTo(r * 0.3, -r * 0.05); ctx.lineTo(r * 0.7, -r * 0.45);
      ctx.lineTo(r * 0.7, r * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ef476f'; ctx.beginPath(); ctx.arc(0, r * 0.05, r * 0.14, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => clamp(v + amt, 0, 255);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

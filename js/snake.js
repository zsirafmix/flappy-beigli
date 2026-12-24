// The snake: kinematic head (flap physics) + Verlet elastic body.
// Mass growth weakens flap impulse (with a floor) and fattens/lengthens the body.
import { CONFIG } from './config.js';
import { VerletPoint, satisfyConstraints, clamp } from './physics.js';
import { PAL, shade, mix, alpha, ellipse, circle, starPath, drawGlow, outline } from './art.js';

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
    this.hatLag = 0; this.hatLagV = 0; // pompom spring (visual only)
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

    // Hat pompom lag: spring toward a velocity-based target (visual only).
    const hatTarget = clamp(-this.vy / 1400, -0.55, 0.55);
    this.hatLagV += ((hatTarget - this.hatLag) * 90 - this.hatLagV * 9) * dt;
    this.hatLag += this.hatLagV * dt;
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

  // ---- rendering: continuous ribbon body, glossy head, layered wings ----
  bodyRadii() {
    const r = this.radius, n = this.points.length, out = new Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      const belly = 1 + Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.34 * Math.min(1.6, this.massFactor * 0.55);
      out[i] = r * (1 - t * 0.68) * belly;
    }
    out[0] = r * 1.02;
    return out;
  }
  ribbonPath(ctx, radii, shrink = 1, yOff = 0) {
    const pts = this.points, n = pts.length;
    const left = [], right = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
      const rad = radii[i] * shrink;
      left.push([pts[i].x - dy * rad, pts[i].y + dx * rad + yOff]);
      right.push([pts[i].x + dy * rad, pts[i].y - dx * rad + yOff]);
    }
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i < n; i++) {
      const mx = (left[i - 1][0] + left[i][0]) / 2, my = (left[i - 1][1] + left[i][1]) / 2;
      ctx.quadraticCurveTo(left[i - 1][0], left[i - 1][1], mx, my);
    }
    ctx.lineTo(left[n - 1][0], left[n - 1][1]);
    // rounded tail cap
    ctx.quadraticCurveTo(pts[n - 1].x - radii[n - 1] * 1.5, pts[n - 1].y + yOff, right[n - 1][0], right[n - 1][1]);
    for (let i = n - 2; i >= 0; i--) {
      const mx = (right[i + 1][0] + right[i][0]) / 2, my = (right[i + 1][1] + right[i][1]) / 2;
      ctx.quadraticCurveTo(right[i + 1][0], right[i + 1][1], mx, my);
    }
    ctx.closePath();
    return { left, right };
  }
  draw(ctx, { invincible = false, quality = 1 } = {}) {
    const c = this.character, r = this.radius, pts = this.points;
    const radii = this.bodyRadii();
    const groundY = CONFIG.world.height - CONFIG.world.groundHeight;
    ctx.save();
    // Soft ground shadow (shrinks/fades with altitude)
    const alt = clamp(1 - (groundY - this.headY) / (CONFIG.world.height * 0.85), 0.12, 1);
    ctx.fillStyle = `rgba(24,44,74,${(0.30 * alt).toFixed(3)})`;
    ellipse(ctx, this.headX - r * 1.6, groundY + 10, r * (2.6 + this.massFactor * 0.5) * (0.6 + alt * 0.5), r * 0.34);
    ctx.fill();
    if (invincible) drawGlow(ctx, this.headX, this.headY, r * 4.4, '#ffe95e', 0.75 + 0.25 * Math.sin(this.time * 9));
    // Far wing behind body
    this.drawWing(ctx, pts[2] || pts[0], r, -1, true);
    // Body silhouette shadow offset (cheap depth, no shadowBlur)
    ctx.save(); ctx.translate(3, 6); ctx.fillStyle = 'rgba(16,34,58,.28)';
    this.ribbonPath(ctx, radii); ctx.fill(); ctx.restore();
    // Main ribbon with vertical light gradient (moon above, warm bounce below)
    const grad = ctx.createLinearGradient(0, this.headY - r * 1.7, 0, this.headY + r * 1.9);
    grad.addColorStop(0, mix(c.body, '#ffffff', 0.42));
    grad.addColorStop(0.32, mix(c.body, '#ffffff', 0.10));
    grad.addColorStop(0.72, c.body);
    grad.addColorStop(1, shade(c.body, -46));
    this.ribbonPath(ctx, radii);
    ctx.fillStyle = grad; ctx.fill();
    ctx.save(); this.ribbonPath(ctx, radii); ctx.clip();
    // Belly: cream underside ribbon + segment stripes
    const bellyGrad = ctx.createLinearGradient(0, this.headY, 0, this.headY + r * 2);
    bellyGrad.addColorStop(0, alpha(c.belly, 0.95)); bellyGrad.addColorStop(1, shade(c.belly, -38));
    this.ribbonPath(ctx, radii, 0.62, r * 0.52);
    ctx.fillStyle = bellyGrad; ctx.fill();
    ctx.strokeStyle = 'rgba(120,90,40,.35)'; ctx.lineWidth = Math.max(1.4, r * 0.07);
    for (let i = 2; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + radii[i] * 0.12);
      ctx.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 + radii[i] * 0.95, q.x, q.y + radii[i] * 0.12);
      ctx.stroke();
    }
    // Scale hints: staggered arcs on the upper body
    if (quality > 0.5) {
      ctx.strokeStyle = alpha(shade(c.body, -34).startsWith('rgb') ? c.body : c.body, 0.30);
      ctx.strokeStyle = 'rgba(20,50,40,.22)'; ctx.lineWidth = Math.max(1.2, r * 0.06);
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i], rad = radii[i];
        for (const fx of [-0.42, 0, 0.42]) {
          ctx.beginPath();
          ctx.arc(p.x + fx * rad + (i % 2 ? rad * 0.16 : 0), p.y - rad * 0.34, rad * 0.30, Math.PI * 0.15, Math.PI * 0.85);
          ctx.stroke();
        }
      }
    }
    // Warm belly glow when very stuffed (comic heat)
    if (this.massFactor > 2.6) {
      ctx.fillStyle = `rgba(255,150,80,${Math.min(0.20, (this.massFactor - 2.6) * 0.05)})`;
      ellipse(ctx, pts[3].x, pts[3].y + r * 0.5, r * 1.7, r * 0.95); ctx.fill();
    }
    ctx.restore();
    // Outline + moon rim light along the top edge
    this.ribbonPath(ctx, radii); outline(ctx, Math.max(1.6, r * 0.09));
    ctx.strokeStyle = 'rgba(220,240,255,.75)'; ctx.lineWidth = Math.max(1.6, r * 0.11); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b.x - a.x, dy = b.y - a.y; const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
      // top side = normal pointing up-ish
      const s = dy > 0 ? 1 : -1;
      const x = pts[i].x + dy * radii[i] * 0.92 * s, y = pts[i].y - dx * radii[i] * 0.92 * s;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
    // Tail rattle tip: tiny star bauble
    const tail = pts[pts.length - 1];
    ctx.fillStyle = PAL.gold; starPath(ctx, tail.x - radii[radii.length - 1] * 1.2, tail.y, r * 0.30, this.time * 2);
    ctx.fill(); outline(ctx, 1.4, 'rgba(122,74,0,.6)');
    this.drawWing(ctx, pts[2] || pts[0], r, 1, false);
    if (c.accessory === 'scarf') this.drawScarfTail(ctx, r);
    this.drawHead(ctx, pts[0], r);
    ctx.restore();
  }
  drawWing(ctx, p, r, side, far) {
    const flap = Math.sin(this.wingPhase + (far ? 0.5 : 0));
    const baseX = p.x - r * 0.15, baseY = p.y - r * (far ? 0.72 : 0.55);
    ctx.save(); ctx.translate(baseX, baseY);
    ctx.rotate((far ? -0.55 : -0.25) + flap * (far ? 0.75 : 0.95) * side * -1);
    if (far) ctx.scale(0.82, 0.82);
    // Motion-blur arcs behind the wing at flap extremes
    if (Math.abs(Math.cos(this.wingPhase)) > 0.55) {
      ctx.strokeStyle = 'rgba(230,245,255,.35)'; ctx.lineWidth = r * 0.13; ctx.lineCap = 'round';
      for (const rr of [1.15, 1.45]) {
        ctx.beginPath(); ctx.arc(0, 0, r * rr, Math.PI * 0.72, Math.PI * 1.12); ctx.stroke();
      }
    }
    // Three feather layers, back to front
    const layers = [
      { len: 1.55, wid: 0.40, ang: -0.42, col: far ? '#b9cfe2' : '#d7e8f5' },
      { len: 1.30, wid: 0.36, ang: -0.16, col: far ? '#d3e4f2' : '#eef7ff' },
      { len: 1.02, wid: 0.32, ang: 0.10, col: '#ffffff' },
    ];
    for (const L of layers) {
      ctx.save(); ctx.rotate(L.ang);
      const g = ctx.createLinearGradient(0, 0, -r * L.len, 0);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, L.col);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-r * L.len * 0.55, -r * L.wid * 1.5, -r * L.len, -r * L.wid * 0.25);
      ctx.quadraticCurveTo(-r * L.len * 0.6, r * L.wid * 0.75, 0, r * L.wid * 0.55);
      ctx.closePath(); ctx.fill();
      outline(ctx, 1.5, 'rgba(90,130,165,.45)');
      // feather barbs
      ctx.strokeStyle = 'rgba(130,165,195,.5)'; ctx.lineWidth = 1.3;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-r * L.len * (0.25 + i * 0.18), -r * L.wid * 0.28);
        ctx.lineTo(-r * L.len * (0.34 + i * 0.18), r * L.wid * 0.34);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  drawScarfTail(ctx, r) {
    // Flowing scarf behind the neck, wave-lagged segments
    const p = this.points[1] || this.points[0];
    ctx.save(); ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? '#ffb703' : '#e08e00';
      ctx.lineWidth = r * (pass ? 0.34 : 0.44);
      ctx.beginPath(); ctx.moveTo(p.x - r * 0.2, p.y + r * 0.55);
      for (let i = 1; i <= 4; i++) {
        const x = p.x - r * (0.2 + i * 0.55);
        const y = p.y + r * 0.55 + Math.sin(this.time * 7 - i * 1.15) * r * 0.20 + i * r * 0.10;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // fringe
    const ex = p.x - r * 2.4, ey = p.y + r * 0.95 + Math.sin(this.time * 7 - 4.6) * r * 0.20;
    ctx.strokeStyle = '#e08e00'; ctx.lineWidth = 2.4;
    for (const dy of [-0.14, 0, 0.14]) {
      ctx.beginPath(); ctx.moveTo(ex, ey + dy * r); ctx.lineTo(ex - r * 0.34, ey + dy * r * 1.8); ctx.stroke();
    }
    ctx.restore();
  }
  drawHead(ctx, p, r) {
    const c = this.character;
    const tilt = clamp(this.vy / 900, -0.45, 0.65) + (this.tumble > 0 ? Math.sin(this.time * 22) * 0.7 : 0);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(tilt);
    // Head with radial light (moon upper-right)
    const hg = ctx.createRadialGradient(r * 0.45, -r * 0.55, r * 0.2, 0, 0, r * 1.35);
    hg.addColorStop(0, mix(c.body, '#ffffff', 0.45));
    hg.addColorStop(0.55, c.body);
    hg.addColorStop(1, shade(c.body, -40));
    ctx.fillStyle = hg;
    ellipse(ctx, 0, 0, r * 1.12, r * 1.04); ctx.fill(); outline(ctx, Math.max(1.6, r * 0.09));
    // Cheek blush (stronger when stuffed / heavy)
    const blush = this.expression === 'stuffed' ? 0.75 : this.massFactor > 2.4 ? 0.55 : 0.34;
    ctx.fillStyle = `rgba(255,110,140,${blush})`;
    ellipse(ctx, r * 0.38, r * 0.30, r * 0.30, r * 0.19, -0.2); ctx.fill();
    ellipse(ctx, -r * 0.52, r * 0.26, r * 0.22, r * 0.14, 0.2); ctx.fill();
    // Snout
    const sg = ctx.createRadialGradient(r * 0.85, r * 0.12, r * 0.1, r * 0.72, r * 0.34, r * 0.75);
    sg.addColorStop(0, mix(c.belly, '#ffffff', 0.35)); sg.addColorStop(1, shade(c.belly, -26));
    ctx.fillStyle = sg;
    ellipse(ctx, r * 0.74, r * 0.36, r * 0.58, r * 0.42); ctx.fill();
    outline(ctx, 1.5, PAL.inkSoft);
    // Nostrils (flare when panting/desperate)
    const flare = this.expression === 'desperate' || this.massFactor > 3 ? 1.5 : 1;
    ctx.fillStyle = 'rgba(70,45,30,.8)';
    ellipse(ctx, r * 1.08, r * 0.20, r * 0.055 * flare, r * 0.085 * flare, 0.3); ctx.fill();
    ellipse(ctx, r * 0.92, r * 0.13, r * 0.045 * flare, r * 0.07 * flare, 0.3); ctx.fill();
    // Mouth per expression
    const open = this.mouthOpen;
    ctx.lineCap = 'round';
    if (open > 0.12 || this.expression === 'stuffed') {
      const mo = Math.max(open, this.expression === 'stuffed' ? 0.35 : 0);
      ctx.fillStyle = '#7c2d3e';
      ellipse(ctx, r * 0.92, r * 0.52, r * 0.30, r * (0.10 + mo * 0.30)); ctx.fill();
      ctx.fillStyle = '#ff7b9c'; // tongue
      ellipse(ctx, r * 0.98, r * (0.58 + mo * 0.16), r * 0.20, r * 0.10, 0.25); ctx.fill();
      ctx.fillStyle = '#fff'; // fang
      ctx.beginPath(); ctx.moveTo(r * 0.74, r * 0.40); ctx.lineTo(r * 0.84, r * 0.40); ctx.lineTo(r * 0.79, r * 0.56); ctx.closePath(); ctx.fill();
    } else if (this.expression === 'desperate') {
      ctx.strokeStyle = '#5d2a35'; ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.beginPath(); // wavy strained mouth
      for (let i = 0; i <= 4; i++) {
        const x = r * (0.66 + i * 0.13), y = r * 0.58 + Math.sin(i * 2.2 + this.time * 14) * r * 0.045;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (this.expression === 'dizzy') {
      ctx.strokeStyle = '#5d2a35'; ctx.lineWidth = Math.max(2, r * 0.09);
      ellipse(ctx, r * 0.90, r * 0.58, r * 0.13, r * 0.16); ctx.stroke();
    } else {
      ctx.strokeStyle = '#5d2a35'; ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.beginPath(); ctx.arc(r * 0.82, r * 0.42, r * 0.26, Math.PI * 0.12, Math.PI * 0.78); ctx.stroke();
    }
    // Tongue flick (periodic, happy only)
    const flick = (this.time % 3.7);
    if (this.expression === 'happy' && open <= 0.12 && flick < 0.32) {
      const ext = Math.sin((flick / 0.32) * Math.PI) * r * 0.55;
      ctx.strokeStyle = '#ff5d7e'; ctx.lineWidth = Math.max(2, r * 0.10);
      ctx.beginPath(); ctx.moveTo(r * 1.14, r * 0.50); ctx.lineTo(r * 1.14 + ext, r * 0.52); ctx.stroke();
      ctx.lineWidth = Math.max(1.6, r * 0.07);
      ctx.beginPath();
      ctx.moveTo(r * 1.14 + ext, r * 0.52); ctx.lineTo(r * 1.14 + ext + r * 0.16, r * 0.42);
      ctx.moveTo(r * 1.14 + ext, r * 0.52); ctx.lineTo(r * 1.14 + ext + r * 0.16, r * 0.62);
      ctx.stroke();
    }
    // Eyes: glossy, bulging with mass, blinking, brows per expression
    const bulge = 1 + Math.min(0.45, (this.massFactor - 1) * 0.09) + (this.expression === 'desperate' ? 0.18 : 0);
    const blinkPhase = this.time % 3.4;
    const blink = blinkPhase < 0.13 ? Math.sin((blinkPhase / 0.13) * Math.PI) : 0;
    const lid = this.expression === 'stuffed' ? 0.45 : blink;
    for (const [ex, ey, s] of [[r * 0.14, -r * 0.44, 1], [r * 0.70, -r * 0.36, 0.84]]) {
      const er = r * 0.35 * s * bulge;
      ctx.fillStyle = '#ffffff'; circle(ctx, ex, ey, er); ctx.fill();
      outline(ctx, 1.6, PAL.inkSoft);
      if (this.expression === 'dizzy') {
        ctx.strokeStyle = '#1d2430'; ctx.lineWidth = Math.max(2.2, r * 0.11);
        const d = er * 0.52;
        ctx.beginPath();
        ctx.moveTo(ex - d, ey - d); ctx.lineTo(ex + d, ey + d);
        ctx.moveTo(ex + d, ey - d); ctx.lineTo(ex - d, ey + d); ctx.stroke();
      } else {
        const lookY = clamp(this.vy / 520, -1, 1) * er * 0.34;
        const lookX = er * 0.30;
        const iris = ctx.createRadialGradient(ex + lookX, ey + lookY, 1, ex + lookX, ey + lookY, er * 0.55);
        iris.addColorStop(0, '#4a3220'); iris.addColorStop(0.7, '#241a12'); iris.addColorStop(1, '#0d0a08');
        ctx.fillStyle = iris; circle(ctx, ex + lookX, ey + lookY, er * 0.52); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.95)';
        circle(ctx, ex + lookX + er * 0.20, ey + lookY - er * 0.22, er * 0.17); ctx.fill();
        ctx.fillStyle = 'rgba(190,230,255,.8)';
        circle(ctx, ex + lookX - er * 0.16, ey + lookY + er * 0.20, er * 0.09); ctx.fill();
      }
      if (lid > 0.03) { // eyelid sweep
        ctx.fillStyle = shade(c.body, -12);
        ctx.beginPath();
        ctx.arc(ex, ey, er * 1.02, Math.PI, Math.PI * 2);
        ctx.quadraticCurveTo(ex, ey + er * (2 * lid - 0.4), ex - er * 1.02, ey);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = PAL.inkSoft; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(ex - er, ey + er * (lid - 0.2)); ctx.quadraticCurveTo(ex, ey + er * (lid + 0.25), ex + er, ey + er * (lid - 0.2)); ctx.stroke();
      }
      // Eyebrow
      ctx.strokeStyle = 'rgba(40,60,40,.85)'; ctx.lineWidth = Math.max(2.2, r * 0.11);
      const browY = ey - er * 1.28;
      ctx.beginPath();
      if (this.expression === 'desperate') { // worried /\
        ctx.moveTo(ex - er * 0.8, browY + er * 0.34); ctx.lineTo(ex + er * 0.75, browY - er * 0.22);
      } else if (this.expression === 'stuffed') { // blissful arc
        ctx.arc(ex, browY + er * 0.42, er * 0.78, Math.PI * 1.12, Math.PI * 1.88);
      } else if (this.expression === 'dizzy') {
        ctx.moveTo(ex - er * 0.8, browY); ctx.lineTo(ex + er * 0.8, browY + er * 0.3);
      } else {
        ctx.arc(ex, browY + er * 0.55, er * 0.85, Math.PI * 1.18, Math.PI * 1.82);
      }
      ctx.stroke();
    }
    this.drawAccessory(ctx, r);
    ctx.restore();
  }
  drawAccessory(ctx, r) {
    const kind = this.character.accessory;
    ctx.save();
    if (kind === 'santa' || kind === 'scarf') {
      ctx.translate(-r * 0.18, -r * 0.88); ctx.rotate(-0.22 + this.hatLag * 0.35);
      // Floppy cone with lagging tip
      const tipX = r * (0.95 + this.hatLag * 0.8), tipY = -r * (0.52 - Math.abs(this.hatLag) * 0.3);
      const hg = ctx.createLinearGradient(-r, 0, r, -r);
      hg.addColorStop(0, PAL.redDark); hg.addColorStop(0.55, PAL.red); hg.addColorStop(1, '#ef476f');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(-r * 0.82, r * 0.30);
      ctx.quadraticCurveTo(-r * 0.55, -r * 0.95, r * 0.15, -r * 1.02);
      ctx.quadraticCurveTo(r * 0.75, -r * 1.0, tipX, tipY);
      ctx.quadraticCurveTo(r * 0.45, -r * 0.28, r * 0.80, r * 0.30);
      ctx.closePath(); ctx.fill(); outline(ctx, 1.8, 'rgba(90,10,25,.5)');
      // Fur trim: bumpy white band
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i <= 6; i++) {
        circle(ctx, -r * 0.78 + i * r * 0.27, r * 0.30 + Math.sin(i * 2.1) * r * 0.045, r * 0.20); ctx.fill();
      }
      ctx.fillStyle = 'rgba(200,225,245,.8)';
      for (let i = 0; i <= 6; i++) { circle(ctx, -r * 0.78 + i * r * 0.27, r * 0.40, r * 0.13); ctx.fill(); }
      // Pompom (fluffy cluster) at lagging tip
      ctx.fillStyle = '#ffffff';
      for (const [dx, dy, rr] of [[0, 0, 0.30], [-0.16, 0.10, 0.20], [0.16, 0.08, 0.20], [0.02, -0.16, 0.19]]) {
        circle(ctx, tipX + dx * r, tipY + dy * r, rr * r); ctx.fill();
      }
      ctx.fillStyle = 'rgba(200,225,245,.7)';
      circle(ctx, tipX + r * 0.08, tipY + r * 0.14, r * 0.16); ctx.fill();
      if (kind === 'scarf') { // neck wrap (tail drawn separately)
        ctx.fillStyle = '#ffb703';
        ctx.beginPath(); ctx.ellipse(r * 0.15, r * 1.62, r * 0.95, r * 0.30, 0.12, 0, Math.PI * 2); ctx.fill();
        outline(ctx, 1.8, 'rgba(140,85,0,.55)');
        ctx.strokeStyle = 'rgba(200,120,0,.7)'; ctx.lineWidth = r * 0.09;
        for (const fx of [-0.5, -0.1, 0.3, 0.65]) {
          ctx.beginPath(); ctx.moveTo(r * (0.15 + fx), r * 1.40); ctx.lineTo(r * (0.10 + fx), r * 1.84); ctx.stroke();
        }
      }
    } else if (kind === 'earmuffs') {
      ctx.translate(0, -r * 0.1);
      ctx.strokeStyle = '#4361ee'; ctx.lineWidth = r * 0.20; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(r * 0.05, r * 0.15, r * 1.02, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = r * 0.07;
      ctx.beginPath(); ctx.arc(r * 0.05, r * 0.15, r * 1.10, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      for (const x of [-r * 0.92, r * 1.02]) {
        const g = ctx.createRadialGradient(x - r * 0.12, -r * 0.05, 2, x, r * 0.18, r * 0.5);
        g.addColorStop(0, '#ffe29a'); g.addColorStop(1, '#f77f00');
        ctx.fillStyle = g; circle(ctx, x, r * 0.18, r * 0.40); ctx.fill();
        outline(ctx, 1.8, 'rgba(140,80,0,.5)');
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        for (let i = 0; i < 7; i++) {
          const a = i / 7 * Math.PI * 2;
          circle(ctx, x + Math.cos(a) * r * 0.36, r * 0.18 + Math.sin(a) * r * 0.36, r * 0.11); ctx.fill();
        }
      }
    } else if (kind === 'crown') {
      ctx.translate(-r * 0.05, -r * 0.92); ctx.rotate(-0.10 + this.hatLag * 0.2);
      const g = ctx.createLinearGradient(0, -r * 0.8, 0, r * 0.35);
      g.addColorStop(0, '#ffe95e'); g.addColorStop(0.6, '#ffd60a'); g.addColorStop(1, '#e0a800');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-r * 0.74, r * 0.34); ctx.lineTo(-r * 0.74, -r * 0.48); ctx.lineTo(-r * 0.32, -r * 0.04);
      ctx.lineTo(0, -r * 0.78); ctx.lineTo(r * 0.32, -r * 0.04); ctx.lineTo(r * 0.74, -r * 0.48);
      ctx.lineTo(r * 0.74, r * 0.34); ctx.closePath(); ctx.fill();
      outline(ctx, 2, 'rgba(140,95,0,.65)');
      ctx.fillStyle = '#fff3b0';
      for (const [x, y] of [[-0.74, -0.52], [0, -0.82], [0.74, -0.52]]) { circle(ctx, x * r, y * r, r * 0.11); ctx.fill(); }
      const gems = [['#ef476f', 0], ['#4cc9f0', -0.42], ['#80ed99', 0.42]];
      for (const [col, fx] of gems) {
        ctx.fillStyle = col; circle(ctx, fx * r, r * 0.10, r * 0.13); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.9)'; circle(ctx, fx * r - r * 0.04, r * 0.05, r * 0.045); ctx.fill();
      }
      // Sparkle glints
      const tw = 0.5 + 0.5 * Math.sin(this.time * 5.2);
      ctx.fillStyle = `rgba(255,255,230,${0.35 + tw * 0.6})`;
      starPath(ctx, r * 0.55, -r * 0.62, r * (0.10 + tw * 0.09), this.time * 2, 0.30); ctx.fill();
      starPath(ctx, -r * 0.55, -r * 0.30, r * (0.07 + (1 - tw) * 0.07), -this.time * 2, 0.30); ctx.fill();
    }
    ctx.restore();
  }
}

export { shade };

// Rich parallax Christmas-night background, pre-rendered into repeating
// tiles (mountains / pine forest / village / ground) cached per world size.
// Animated overlays (twinkling stars, aurora, chimney smoke, window flicker,
// string-light glow, layered snowfall with gusts) stay cheap and are
// quality-gated by frame time. Portrait worlds get more sky, not stretch.
import { PAL, shade, mix, ellipse, circle, starPath, roundRect, cachedSprite, drawGlow, rngFrom } from './art.js';
import { clamp } from './physics.js';

export class Background {
  constructor() {
    this.key = '';
    this.stars = [];
    const rnd = rngFrom(1234);
    for (let i = 0; i < 130; i++) {
      this.stars.push({ x: rnd(), y: Math.pow(rnd(), 1.5) * 0.62, r: 0.7 + rnd() * 1.7, ph: rnd() * 6.28, big: rnd() < 0.08 });
    }
    this.snow = [];
    for (let i = 0; i < 170; i++) {
      const layer = i % 3; // 0 far, 1 mid, 2 near (bigger, faster, softer)
      this.snow.push({
        x: Math.random(), y: Math.random(), layer,
        r: [1.1, 2.0, 3.4][layer] * (0.7 + Math.random() * 0.7),
        v: [26, 46, 78][layer] * (0.75 + Math.random() * 0.6),
        ph: Math.random() * 6.28,
      });
    }
  }
  resize(W, H, GROUND) {
    const key = `${W}x${H}x${GROUND}`;
    if (key === this.key) return;
    this.key = key; this.W = W; this.H = H; this.GROUND = GROUND;
    this.skyGrad = null; // rebuilt lazily with a ctx
    this.vignette = null;
  }
  draw(ctx, scroll, time, quality = 1) {
    const { W, H, GROUND } = this;
    const groundY = H - GROUND;
    if (!this.skyGrad) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, PAL.skyTop); g.addColorStop(0.42, PAL.skyMid);
      g.addColorStop(0.78, PAL.skyLow); g.addColorStop(1, PAL.horizon);
      this.skyGrad = g;
    }
    ctx.fillStyle = this.skyGrad; ctx.fillRect(0, 0, W, H);
    this.drawStars(ctx, time, quality);
    if (quality > 0.45) this.drawAurora(ctx, time);
    this.drawMoon(ctx, time, quality);
    // Parallax tile layers, far → near
    this.tileLayer(ctx, this.mountainTile(), 0.10, scroll, groundY);
    this.tileLayer(ctx, this.pineTile(), 0.26, scroll, groundY + 4);
    this.tileLayer(ctx, this.villageTile(), 0.52, scroll, groundY + 6);
    if (quality > 0.45) this.villageOverlay(ctx, scroll, time);
    this.tileLayer(ctx, this.groundTile(), 1.0, scroll, H);
    // Foreground soft drifts (out-of-focus feel); long period + low alpha
    // so it reads as continuous snow, not repeating patches.
    ctx.fillStyle = 'rgba(240,250,255,.13)';
    const fo = -((scroll * 1.35) % 1040);
    for (let x = fo - 1040; x < W + 1040; x += 1040) {
      ellipse(ctx, x + 180, H + 30, 300, 54); ctx.fill();
      ellipse(ctx, x + 560, H + 40, 250, 46); ctx.fill();
      ellipse(ctx, x + 880, H + 26, 210, 50); ctx.fill();
    }
  }
  tileLayer(ctx, tile, factor, scroll, baseY) {
    const off = -((scroll * factor) % tile.w);
    for (let x = off - tile.w; x < this.W + tile.w; x += tile.w) {
      ctx.drawImage(tile.canvas, x, baseY - tile.h, tile.w, tile.h);
    }
  }
  drawStars(ctx, time, quality) {
    // Batched into 4 alpha buckets = 4 fills instead of ~130.
    const { W, H } = this;
    const n = quality > 0.7 ? this.stars.length : Math.floor(this.stars.length * 0.55);
    ctx.fillStyle = '#ffffff';
    for (let bucket = 0; bucket < 4; bucket++) {
      ctx.globalAlpha = 0.22 + bucket * 0.26;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const s = this.stars[i];
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * (0.9 + (i % 5) * 0.23) + s.ph));
        if (Math.min(3, Math.floor(tw * 4)) !== bucket) continue;
        const x = s.x * W, y = s.y * H;
        ctx.moveTo(x + s.r, y);
        ctx.arc(x, y, s.r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    if (quality > 0.5) { // big sparkle stars
      ctx.fillStyle = '#ffe9b8';
      for (let i = 0; i < n; i++) {
        const s = this.stars[i];
        if (!s.big) continue;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.3 + s.ph));
        ctx.globalAlpha = tw * 0.85;
        starPath(ctx, s.x * W, s.y * H, s.r * 4.2, time * 0.4 + s.ph, 0.16); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  drawAurora(ctx, time) {
    const { W, H } = this;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let band = 0; band < 3; band++) {
      const baseY = H * (0.10 + band * 0.055);
      const amp = H * 0.035;
      const grad = ctx.createLinearGradient(0, baseY - amp * 2, 0, baseY + amp * 3.2);
      const col = band === 1 ? PAL.auroraB : PAL.auroraA;
      grad.addColorStop(0, `${col}0)`);
      grad.addColorStop(0.32, `${col}${0.30 - band * 0.06})`);
      grad.addColorStop(0.55, `${col}${0.20 - band * 0.04})`);
      grad.addColorStop(1, `${col}0)`);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(-20, baseY);
      for (let x = 0; x <= W + 40; x += 40) {
        ctx.lineTo(x, baseY + Math.sin(x * 0.006 + time * 0.35 + band * 1.7) * amp
          + Math.sin(x * 0.017 - time * 0.22 + band) * amp * 0.4);
      }
      for (let x = W + 40; x >= -20; x -= 40) {
        ctx.lineTo(x, baseY + amp * 2.6 + Math.sin(x * 0.006 + time * 0.35 + band * 1.7) * amp);
      }
      ctx.closePath(); ctx.fill();
      // Bright lower edge of the curtain (the part the eye catches first)
      ctx.strokeStyle = `${col}${0.34 - band * 0.07})`;
      ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let x = -20; x <= W + 40; x += 24) {
        const y = baseY + amp * 1.15 + Math.sin(x * 0.006 + time * 0.35 + band * 1.7) * amp
          + Math.sin(x * 0.017 - time * 0.22 + band) * amp * 0.4;
        if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // Vertical curtain rays, shimmering
      ctx.lineWidth = 5;
      for (let x = 10; x < W; x += 46) {
        const sway = Math.sin(x * 0.006 + time * 0.35 + band * 1.7) * amp;
        const a = 0.05 + 0.05 * (0.5 + 0.5 * Math.sin(time * 0.8 + x * 0.05 + band * 2));
        ctx.strokeStyle = `${col}${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(x, baseY + sway - amp * 0.6);
        ctx.lineTo(x + 8, baseY + sway + amp * 2.2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  drawMoon(ctx, time, quality) {
    const { W, H } = this;
    const r = clamp(Math.min(W, H) * 0.075, 26, 46);
    const x = W - r * 2.1, y = r * 1.9;
    if (quality > 0.45) drawGlow(ctx, x, y, r * 3.6, '#fdf3cf', 0.55);
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r * 1.15);
    g.addColorStop(0, '#fffdf0'); g.addColorStop(0.7, PAL.moon); g.addColorStop(1, PAL.moonShade);
    ctx.fillStyle = g; circle(ctx, x, y, r); ctx.fill();
    ctx.fillStyle = 'rgba(205,188,140,.55)';
    for (const [dx, dy, rr] of [[-0.34, -0.18, 0.20], [0.30, 0.34, 0.15], [0.12, -0.48, 0.12], [-0.08, 0.52, 0.10], [0.52, -0.10, 0.09]]) {
      circle(ctx, x + dx * r, y + dy * r, rr * r); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      circle(ctx, x + dx * r - rr * r * 0.3, y + dy * r - rr * r * 0.3, rr * r * 0.55); ctx.fill();
      ctx.fillStyle = 'rgba(205,188,140,.55)';
    }
    // Sleepy moon face
    ctx.strokeStyle = 'rgba(150,128,80,.75)'; ctx.lineWidth = Math.max(1.8, r * 0.055); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x - r * 0.30, y - r * 0.05, r * 0.16, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + r * 0.34, y - r * 0.05, r * 0.16, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + r * 0.02, y + r * 0.28, r * 0.20, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
    ctx.fillStyle = 'rgba(255,170,160,.4)';
    ellipse(ctx, x - r * 0.48, y + r * 0.26, r * 0.16, r * 0.10); ctx.fill();
    ellipse(ctx, x + r * 0.55, y + r * 0.26, r * 0.16, r * 0.10); ctx.fill();
    void time;
  }
  mountainTile() {
    const { H, GROUND } = this;
    const h = Math.round((H - GROUND) * 0.62), w = 680;
    return cachedSprite(`bg-mtn:${h}`, w, h, (ctx) => {
      const rnd = rngFrom(77);
      const range = (base, peakMin, peakMax, colFar, colNear, snowA) => {
        let x = -40;
        while (x < w + 60) {
          const pw = 190 + rnd() * 170, peak = peakMin + rnd() * (peakMax - peakMin);
          const px = x + pw * (0.38 + rnd() * 0.24);
          // shadow face
          ctx.fillStyle = colFar;
          ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(px, base - peak); ctx.lineTo(x + pw, base); ctx.closePath(); ctx.fill();
          // moonlit face
          ctx.fillStyle = colNear;
          ctx.beginPath(); ctx.moveTo(px, base - peak); ctx.lineTo(x + pw, base); ctx.lineTo(px + pw * 0.10, base); ctx.closePath(); ctx.fill();
          // snow cap with jagged edge
          const capH = peak * 0.30;
          ctx.fillStyle = `rgba(238,247,255,${snowA})`;
          ctx.beginPath();
          ctx.moveTo(px - pw * 0.16, base - peak + capH);
          ctx.lineTo(px, base - peak);
          ctx.lineTo(px + pw * 0.17, base - peak + capH);
          ctx.lineTo(px + pw * 0.07, base - peak + capH * 0.72);
          ctx.lineTo(px + pw * 0.01, base - peak + capH * 1.12);
          ctx.lineTo(px - pw * 0.07, base - peak + capH * 0.70);
          ctx.closePath(); ctx.fill();
          x += pw * 0.72;
        }
      };
      range(h, h * 0.55, h * 0.97, PAL.mountainFar, mix(PAL.mountainFar, '#9fc6e4', 0.35), 0.85);
      range(h, h * 0.30, h * 0.58, PAL.mountainNear, mix(PAL.mountainNear, '#9fc6e4', 0.30), 0.95);
    }, 1.5);
  }
  pineTile() {
    const { H, GROUND } = this;
    const h = Math.round(clamp((H - GROUND) * 0.34, 130, 260)), w = 560;
    return cachedSprite(`bg-pine:${h}`, w, h, (ctx) => {
      const rnd = rngFrom(99);
      const pine = (x, ph, col, decorated) => {
        const base = h;
        ctx.fillStyle = '#5d3a1e'; ctx.fillRect(x - 4, base - ph * 0.14, 8, ph * 0.14);
        for (let k = 0; k < 4; k++) {
          const tw = ph * (0.62 - k * 0.13), ty = base - ph * 0.10 - k * ph * 0.21;
          ctx.fillStyle = k % 2 ? mix(col, '#7be0a3', 0.16) : col;
          ctx.beginPath();
          ctx.moveTo(x, ty - ph * 0.34);
          ctx.quadraticCurveTo(x + tw * 0.30, ty - ph * 0.10, x + tw / 2, ty);
          ctx.quadraticCurveTo(x, ty + ph * 0.05, x - tw / 2, ty);
          ctx.quadraticCurveTo(x - tw * 0.30, ty - ph * 0.10, x, ty - ph * 0.34);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(240,250,255,.75)';
          ellipse(ctx, x - tw * 0.22, ty - ph * 0.05, tw * 0.20, 3.4); ctx.fill();
          ellipse(ctx, x + tw * 0.20, ty - ph * 0.08, tw * 0.16, 3); ctx.fill();
        }
        if (decorated) {
          for (let i = 0; i < 9; i++) {
            const t = rnd(), yy = base - ph * (0.18 + t * 0.66);
            const xx = x + (rnd() * 2 - 1) * ph * 0.26 * (1 - t * 0.6);
            ctx.fillStyle = PAL.bulb[Math.floor(rnd() * PAL.bulb.length)];
            circle(ctx, xx, yy, 3); ctx.fill();
          }
          ctx.fillStyle = PAL.gold; starPath(ctx, x, base - ph * 0.99, 7); ctx.fill();
        }
      };
      for (let x = 24; x < w; x += 52 + rnd() * 44) {
        pine(x, h * (0.55 + rnd() * 0.45), rnd() < 0.5 ? PAL.pineFar : PAL.pineNear, rnd() < 0.22);
      }
    }, 1.5);
  }
  villageTile() {
    const { H, GROUND } = this;
    const h = Math.round(clamp((H - GROUND) * 0.30, 120, 230)), w = 760;
    return cachedSprite(`bg-village:${h}`, w, h, (ctx) => {
      const rnd = rngFrom(4242);
      const houses = [];
      let x = 6;
      while (x < w - 90) {
        const bw = 104 + rnd() * 64, bh = h * (0.42 + rnd() * 0.26);
        houses.push({ x, bw, bh, wall: PAL.houseWall[Math.floor(rnd() * PAL.houseWall.length)], seed: rnd() * 100 });
        x += bw + 14 + rnd() * 26;
      }
      for (const hs of houses) this.drawHouse(ctx, hs, h, rnd);
      // String lights catenary between neighbouring roofs
      for (let i = 0; i < houses.length - 1; i++) {
        const a = houses[i], b = houses[i + 1];
        const x0 = a.x + a.bw - 6, y0 = h - a.bh - 26, x1 = b.x + 6, y1 = h - b.bh - 26;
        ctx.strokeStyle = 'rgba(20,30,50,.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + 30, x1, y1); ctx.stroke();
        for (let k = 1; k < 7; k++) {
          const t = k / 7;
          const px = x0 + (x1 - x0) * t;
          const py = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (Math.max(y0, y1) + 30) + t * t * y1;
          ctx.fillStyle = PAL.bulb[k % PAL.bulb.length];
          circle(ctx, px, py + 5, 3.6); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.85)'; circle(ctx, px - 1, py + 3.6, 1.3); ctx.fill();
        }
      }
      // Street lamp + tiny snowman + fence
      const lampX = 40 + rnd() * (w - 80);
      ctx.strokeStyle = '#26324a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(lampX, h); ctx.lineTo(lampX, h - 74);
      ctx.quadraticCurveTo(lampX, h - 88, lampX + 18, h - 88); ctx.stroke();
      drawGlow(ctx, lampX + 20, h - 84, 44, '#ffd97a', 0.8);
      ctx.fillStyle = PAL.windowHot; circle(ctx, lampX + 20, h - 84, 7); ctx.fill();
      const sx = 90 + rnd() * (w - 180);
      ctx.fillStyle = '#f4fbff';
      circle(ctx, sx, h - 16, 17); ctx.fill(); circle(ctx, sx, h - 42, 12); ctx.fill();
      ctx.fillStyle = '#d62828'; ctx.fillRect(sx - 12, h - 36, 24, 6);
      ctx.fillStyle = '#22242c';
      circle(ctx, sx - 4, h - 46, 1.8); ctx.fill(); circle(ctx, sx + 4, h - 46, 1.8); ctx.fill();
      ctx.fillStyle = '#f77f00';
      ctx.beginPath(); ctx.moveTo(sx, h - 42); ctx.lineTo(sx + 13, h - 40); ctx.lineTo(sx, h - 38); ctx.closePath(); ctx.fill();
    }, 1.5);
  }
  drawHouse(ctx, hs, tileH, rnd) {
    const { x, bw, bh, wall } = hs;
    const by = tileH - bh;
    const g = ctx.createLinearGradient(x, by, x + bw, by + bh);
    g.addColorStop(0, mix(wall, '#ffffff', 0.14)); g.addColorStop(1, shade(wall, -30));
    ctx.fillStyle = g; ctx.fillRect(x, by, bw, bh);
    // timber beams
    ctx.strokeStyle = 'rgba(46,32,28,.45)'; ctx.lineWidth = 4;
    ctx.strokeRect(x + 3, by + 3, bw - 6, bh - 3);
    ctx.beginPath(); ctx.moveTo(x + 3, by + bh * 0.5); ctx.lineTo(x + bw - 3, by + bh * 0.5); ctx.stroke();
    // chimney with snow
    const chx = x + bw * (0.18 + (hs.seed % 0.5));
    ctx.fillStyle = '#8a4a52'; ctx.fillRect(chx, by - 44, 17, 34);
    ctx.fillStyle = PAL.snow; roundRect(ctx, chx - 3, by - 50, 23, 9, 4); ctx.fill();
    // roof + thick snow
    const roofH = 34 + (hs.seed % 14);
    ctx.fillStyle = PAL.roofDark;
    ctx.beginPath();
    ctx.moveTo(x - 10, by + 2); ctx.lineTo(x + bw / 2, by - roofH); ctx.lineTo(x + bw + 10, by + 2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PAL.roof;
    ctx.beginPath();
    ctx.moveTo(x + bw / 2, by - roofH); ctx.lineTo(x + bw + 10, by + 2); ctx.lineTo(x + bw / 2 + 8, by + 2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PAL.snow;
    ctx.beginPath();
    ctx.moveTo(x - 10, by + 2); ctx.lineTo(x + bw / 2, by - roofH); ctx.lineTo(x + bw + 10, by + 2);
    ctx.lineTo(x + bw - 2, by - 3); ctx.lineTo(x + bw / 2, by - roofH + 11); ctx.lineTo(x + 2, by - 3);
    ctx.closePath(); ctx.fill();
    // icicles on eaves
    ctx.fillStyle = 'rgba(210,240,255,.9)';
    for (let i = 0; i < 6; i++) {
      const ix = x + 8 + i * (bw - 16) / 5, len = 8 + ((hs.seed * (i + 3)) % 9);
      ctx.beginPath(); ctx.moveTo(ix - 3, by + 2); ctx.lineTo(ix + 3, by + 2); ctx.lineTo(ix, by + 2 + len);
      ctx.closePath(); ctx.fill();
    }
    // windows: warm glow, cross frames, some dark
    const cols = Math.max(2, Math.floor(bw / 44)), rows = bh > 105 ? 2 : 1;
    for (let rI = 0; rI < rows; rI++) for (let cI = 0; cI < cols; cI++) {
      const wx = x + 14 + cI * ((bw - 28) / Math.max(1, cols - 1 || 1)) - (cols === 1 ? 0 : 11);
      const wy = by + 16 + rI * 42;
      const lit = ((hs.seed + rI * 3 + cI * 7) % 4) !== 0;
      if (lit) drawGlow(ctx, wx + 11, wy + 13, 30, '#ffb703', 0.5);
      ctx.fillStyle = lit ? PAL.windowWarm : PAL.windowDark;
      roundRect(ctx, wx, wy, 22, 26, 3); ctx.fill();
      if (lit) {
        ctx.fillStyle = PAL.windowHot; ctx.fillRect(wx + 3, wy + 3, 7, 9);
        ctx.fillStyle = 'rgba(255,255,255,.85)'; // curtain
        ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + 9, wy); ctx.lineTo(wx, wy + 14); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(46,32,28,.8)'; ctx.lineWidth = 2.4;
      roundRect(ctx, wx, wy, 22, 26, 3); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(wx + 11, wy); ctx.lineTo(wx + 11, wy + 26);
      ctx.moveTo(wx, wy + 13); ctx.lineTo(wx + 22, wy + 13); ctx.stroke();
      ctx.fillStyle = PAL.snow; roundRect(ctx, wx - 2, wy - 5, 26, 6, 3); ctx.fill();
    }
    // door + wreath
    const dx = x + bw / 2 - 13;
    ctx.fillStyle = '#5d3a1e'; roundRect(ctx, dx, tileH - 46, 26, 46, 5); ctx.fill();
    ctx.strokeStyle = '#2e7d4f'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(dx + 13, tileH - 32, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ef476f';
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      circle(ctx, dx + 13 + Math.cos(a) * 8, tileH - 32 + Math.sin(a) * 8, 2); ctx.fill();
    }
    ctx.fillStyle = PAL.gold; circle(ctx, dx + 20, tileH - 22, 2.6); ctx.fill();
    void rnd;
  }
  villageOverlay(ctx, scroll, time) {
    // Animated chimney smoke + string-light glow pulses (positions match tile)
    const tile = this.villageTile();
    const groundY = this.H - this.GROUND;
    const off = -((scroll * 0.52) % tile.w);
    for (let x = off - tile.w; x < this.W + tile.w; x += tile.w) {
      for (const fx of [0.16, 0.52, 0.84]) {
        const cx = x + tile.w * fx, cy = groundY - tile.h * 0.78;
        for (let i = 0; i < 3; i++) {
          const k = ((time * 0.22 + i * 0.33 + fx) % 1);
          ctx.fillStyle = `rgba(235,242,250,${(0.30 * (1 - k)).toFixed(3)})`;
          circle(ctx, cx - k * 26 + Math.sin(time + i * 2) * 4, cy - k * 52, 6 + k * 13); ctx.fill();
        }
      }
      const tw = 0.5 + 0.5 * Math.sin(time * 4.4);
      drawGlow(ctx, x + tile.w * 0.34, groundY - tile.h * 0.62, 52, '#ffb703', 0.16 + tw * 0.14);
      drawGlow(ctx, x + tile.w * 0.70, groundY - tile.h * 0.58, 52, '#ef476f', 0.12 + (1 - tw) * 0.14);
    }
  }
  groundTile() {
    const { GROUND } = this;
    // Wide tile + every element wrap-drawn at x-w / x / x+w, so nothing is
    // clipped at the tile edge: no vertical seams, no rectangular patches.
    const h = GROUND + 26, w = 840;
    return cachedSprite(`bg-ground2:${h}`, w, h, (ctx) => {
      const rnd = rngFrom(31337);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, PAL.snow);
      g.addColorStop(1, PAL.snowDeep);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      const wrapped = (x, draw) => { draw(x - w); draw(x); draw(x + w); };
      // Long soft shadow bands (very low alpha, break up the flat fill)
      for (let i = 0; i < 5; i++) {
        const x = rnd() * w, y = 14 + rnd() * (h - 24), rx = 150 + rnd() * 170;
        ctx.fillStyle = 'rgba(150,190,228,.16)';
        wrapped(x, (xx) => { ellipse(ctx, xx, y, rx, 16); ctx.fill(); });
      }
      // drifts: bright crest + blue shadow lip, wrap-drawn
      for (let i = 0; i < 11; i++) {
        const x = rnd() * w, y = 8 + rnd() * (h - 18), rx = 55 + rnd() * 110, ry = 9 + rnd() * 8;
        ctx.fillStyle = 'rgba(255,255,255,.8)';
        wrapped(x, (xx) => { ellipse(ctx, xx, y, rx, ry); ctx.fill(); });
        ctx.fillStyle = 'rgba(150,190,228,.4)';
        wrapped(x + rx * 0.25, (xx) => { ellipse(ctx, xx, y + 7, rx * 0.7, 6); ctx.fill(); });
      }
      // sparkle glints
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      for (let i = 0; i < 48; i++) {
        const x = rnd() * w, y = 4 + rnd() * (h - 10), r = 2.6 + rnd() * 2.4, rot = rnd() * 3;
        wrapped(x, (xx) => { starPath(ctx, xx, y, r, rot, 0.3); ctx.fill(); });
      }
      // tiny footprints trail (spacing divides the tile width: seamless)
      ctx.fillStyle = 'rgba(150,190,228,.5)';
      for (let i = 0; i < 20; i++) {
        const x = 21 + i * 42, y = h * 0.55 + (i % 2 ? 7 : -5), rot = i % 2 ? 0.4 : -0.4;
        wrapped(x, (xx) => { ellipse(ctx, xx, y, 7, 3.6, rot); ctx.fill(); });
      }
      // warm light pools from village (wrap-drawn: glow never clips)
      for (let i = 0; i < 4; i++) {
        const x = 105 + i * 210 + (i % 2) * 46;
        wrapped(x, (xx) => drawGlow(ctx, xx, 16, 72, '#ffb703', 0.16));
      }
    }, 1.5);
  }
  drawSnowfall(ctx, dt, time, quality, scrollSpeed = 0) {
    // Update all flakes, then batch-draw per depth layer (3 fills + halo).
    const { W, H } = this;
    const gust = Math.sin(time * 0.45) * 26 + Math.max(0, Math.sin(time * 0.13 + 2)) ** 3 * 85;
    const count = Math.floor(this.snow.length * clamp(quality, 0.35, 1));
    for (let i = 0; i < count; i++) {
      const s = this.snow[i];
      s.y += (s.v * dt) / H;
      s.x += ((Math.sin(time * 1.5 + s.ph) * 14 + gust * (0.4 + s.layer * 0.35) - scrollSpeed * (0.05 + s.layer * 0.06)) * dt) / W;
      if (s.y > 1.02) { s.y = -0.02; s.x = Math.random(); }
      if (s.x > 1.03) s.x -= 1.06; if (s.x < -0.03) s.x += 1.06;
    }
    ctx.fillStyle = '#ffffff';
    for (let layer = 0; layer < 3; layer++) {
      ctx.globalAlpha = [0.45, 0.72, 0.92][layer];
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const s = this.snow[i];
        if (s.layer !== layer) continue;
        const x = s.x * W, y = s.y * H;
        ctx.moveTo(x + s.r, y);
        ctx.arc(x, y, s.r, 0, Math.PI * 2);
      }
      ctx.fill();
      if (layer === 2) { // soft halo on near flakes
        ctx.globalAlpha = 0.26;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const s = this.snow[i];
          if (s.layer !== 2) continue;
          const x = s.x * W, y = s.y * H;
          ctx.moveTo(x + s.r * 2.1, y);
          ctx.arc(x, y, s.r * 2.1, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  drawVignette(ctx) {
    const { W, H } = this;
    if (!this.vignette) {
      const g = ctx.createRadialGradient(W / 2, H * 0.46, Math.min(W, H) * 0.42, W / 2, H * 0.52, Math.max(W, H) * 0.78);
      g.addColorStop(0, 'rgba(6,12,28,0)');
      g.addColorStop(1, 'rgba(6,12,28,.30)');
      this.vignette = g;
    }
    ctx.fillStyle = this.vignette; ctx.fillRect(0, 0, W, H);
  }
}

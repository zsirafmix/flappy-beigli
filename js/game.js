// Game orchestration: fixed-timestep loop, spawning, collisions, effects,
// ranks, modes, parallax background and the animated menu demo.
import { CONFIG, FOODS, RANKS, CHARACTERS, ACHIEVEMENTS, setWorldSize } from './config.js';
import { Snake } from './snake.js';
import { ObstaclePair, fairGap, nextGapCenter } from './obstacles.js';
import { FoodItem, pickFoodType } from './food.js';
import { Particles } from './particles.js';
import { clamp, circleRectHit, seededRng, dateSeed, dateKey } from './physics.js';
import { Background } from './background.js';
import { GlRenderer, DEBUG_3D, warn3d } from './gl3d.js';

// Logical world size is dynamic (portrait phones get a taller world), so
// W/H/GROUND are module-level lets refreshed by resize() via setWorldSize().
let W = CONFIG.world.width, H = CONFIG.world.height, GROUND = CONFIG.world.groundHeight;
const STEP = 1 / 120; // fixed physics timestep, independent of refresh rate

export class Game {
  constructor(canvas, { storage, i18n, audio, ui }) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    // 3D WebGL layer under the 2D canvas (which becomes a text/flash
    // overlay). If WebGL is unavailable the 2D renderer below is used.
    this.glCanvas = null; this.glRenderer = null;
    try {
      this.glCanvas = document.getElementById('gl-canvas');
      if (!this.glCanvas && canvas.parentNode) {
        this.glCanvas = document.createElement('canvas');
        this.glCanvas.id = 'gl-canvas';
        canvas.parentNode.insertBefore(this.glCanvas, canvas);
      }
      if (this.glCanvas && CONFIG.graphics3d.enabled) {
        this.glRenderer = new GlRenderer(this.glCanvas);
      } else if (!CONFIG.graphics3d.enabled) {
        this.glFallbackReason = 'graphics3d.enabled=false in config';
      } else {
        this.glFallbackReason = 'no #gl-canvas element';
      }
    } catch (err) {
      // Never swallow this silently: it is exactly how a 3D failure hid
      // behind a perfect-looking 2D scene.
      this.glRenderer = null;
      this.glFallbackReason = `GlRenderer constructor threw: ${err && err.message || err}`;
      warn3d('falling back to 2D:', this.glFallbackReason);
    }
    if (DEBUG_3D) this._setupDebugOverlay();
    this.reducedMotion = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
    this.storage = storage; this.i18n = i18n; this.audio = audio; this.ui = ui;
    this.particles = new Particles();
    this.state = 'menu'; // menu | ready | playing | paused | dying | over
    this.mode = 'classic';
    this.time = 0; this.accumulator = 0; this.lastTs = 0;
    this.scroll = 0; this.frameEma = 16; this.quality = 1; this.frameDt = 1 / 60;
    this.bg = new Background(); this.breathTimer = 1.2;
    this.resize(); // sets logical world from the real stage size first
    this.setCharacter(storage.get('selectedCharacter'));
    this.resetRun();
    this.demoFoods = []; this.demoTimer = 0;
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 60));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause(true);
    });
    requestAnimationFrame((ts) => this.frame(ts));
  }

  // ?debug3d=1 diagnostics overlay (normal users never see it).
  _setupDebugOverlay() {
    const el = document.createElement('div');
    el.id = 'debug3d-overlay';
    el.style.cssText = 'position:absolute;left:8px;bottom:8px;z-index:99;' +
      'max-width:min(92vw,560px);padding:8px 10px;border-radius:8px;' +
      'background:rgba(4,10,24,.86);color:#b8f7c5;font:12px/1.45 monospace;' +
      'white-space:pre-wrap;word-break:break-word;pointer-events:none';
    (this.canvas.parentNode || document.body).appendChild(el);
    this._debugEl = el;
    this._debugTimer = 0;
    this._updateDebugOverlay(true);
  }
  _updateDebugOverlay(force = false) {
    if (!this._debugEl) return;
    const now = performance.now();
    if (!force && now - this._debugTimer < 500) return;
    this._debugTimer = now;
    const d = this.glRenderer && this.glRenderer.diagnostics;
    const mode = this.glRenderer && this.glRenderer.active ? '3D' : '2D';
    const lines = [
      `[FlappyBeigli3D] mode: ${mode}`,
      `reason: ${(d && d.reason) || this.glFallbackReason || '(none)'}`,
    ];
    if (d) {
      if (d.vendor || d.renderer) lines.push(`GL: ${d.vendor} / ${d.renderer}`);
      if (d.contextAttrs) lines.push(`context: ${d.contextAttrs}`);
      lines.push(`OES_element_index_uint: ${d.uint32}  simpleShader: ${d.simpleShader}  glError: ${d.glError}`);
      if (d.shaderError) lines.push(`shaderError: ${d.shaderError}`);
    }
    if (this.glRenderer && this.glRenderer.stats) {
      lines.push(`drawCalls: ${this.glRenderer.stats.drawCalls}  triangles: ${Math.round(this.glRenderer.stats.triangles)}`);
    }
    this._debugEl.textContent = lines.join('\n');
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const oldW = W, oldH = H, oldPortrait = CONFIG.layout.portrait;
    const oldSpeedScale = CONFIG.layout.speedScale;
    setWorldSize(rect.width, rect.height);
    W = CONFIG.world.width; H = CONFIG.world.height; GROUND = CONFIG.world.groundHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.bg.resize(W, H, GROUND);
    this.canvas.width = Math.max(280, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(280, Math.round(rect.height * dpr));
    if (this.glRenderer) this.glRenderer.resize(rect.width, rect.height, this.quality);
    if (!this.snake || (oldW === W && oldH === H)) return;
    // Mid-game resize / orientation change: rescale every live entity
    // proportionally so nothing jumps out of bounds or NaNs, and pause if
    // the orientation flipped so the player can re-orient.
    const sx = W / oldW, sy = H / oldH;
    const clampY = (y) => clamp(y, 30, H - GROUND - 30);
    const oldHeadX = this.snake.headX;
    this.snake.headX = W * CONFIG.layout.headXFraction;
    this.snake.headY = clampY(this.snake.headY * sy);
    this.snake.vy *= Math.sqrt(sy);
    for (const p of this.snake.points) {
      p.x = this.snake.headX - (oldHeadX - p.x) * sx;
      p.y = clampY(p.y * sy); p.px = p.x; p.py = p.y;
    }
    for (const o of this.obstacles || []) {
      o.x *= sx; o.width = CONFIG.layout.obstacleWidth;
      o.gapCenter = clampY(o.gapCenter * sy); o.gapHeight *= sy;
    }
    for (const f of [...(this.foods || []), ...(this.demoFoods || [])]) {
      f.x *= sx; f.y = clampY(f.y * sy); f.r = f.def.radius * CONFIG.layout.entityScale;
    }
    if (this.lastGapCenter) this.lastGapCenter = clampY(this.lastGapCenter * sy);
    if (this.spawnIn) this.spawnIn *= sx;
    if (this.speed) this.speed *= CONFIG.layout.speedScale / oldSpeedScale;
    if (this.state === 'playing' && oldPortrait !== CONFIG.layout.portrait) this.pause();
  }
  setCharacter(id) {
    const ch = CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
    if (this.snake) this.snake.character = ch; else this.snake = new Snake(ch);
    this.character = ch;
  }

  resetRun() {
    this.snake.reset();
    this.obstacles = []; this.foods = [];
    this.score = 0; this.beigli = 0; this.distance = 0; this.elapsed = 0;
    this.speed = CONFIG.difficulty.startSpeed * CONFIG.layout.speedScale * CONFIG.modes[this.mode].speed;
    this.spawnIn = Math.max(W * 0.55, CONFIG.layout.obstacleSpacing * 1.15); this.lastGapCenter = H * 0.45;
    this.effects = { light: 0, invincible: 0 };
    this.lives = CONFIG.lives.start; this.livesLost = 0;
    this.heartTimer = CONFIG.heartPickup.firstAfterSec; // first heart pickup
    this.hitInvincible = 0; this.shake = 0; this.flash = 0;
    this.groundLock = false; // no second ground life-loss until airborne again
    this.chaosGravity = 1; this.chaosTimer = 5;
    this.rankIndex = 0; this.dyingTimer = 0; this.noiseTimer = 4;
    this.rng = this.mode === 'daily' ? seededRng(dateSeed()) : Math.random;
    this.particles.clear();
  }
  start(mode) {
    this.mode = mode;
    this.resetRun();
    // Unique id per run: leaderboard duplicate-submit guard.
    this.runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    this.state = 'ready';
    this.ui.showHud(); this.ui.setPaused(false);
    this.audio.ensure(); this.audio.startMusic();
    this.updateHud();
  }
  toMenu() {
    this.state = 'menu'; this.mode = 'classic'; this.resetRun();
    this.ui.showMenu();
  }
  pause(force) {
    if (this.state === 'playing' || force) {
      if (this.state !== 'playing' && !force) return;
      this.state = 'paused'; this.ui.setPaused(true); this.ui.toast(`⏸ ${this.i18n.t('pause')}`);
    } else if (this.state === 'paused') {
      this.state = 'playing'; this.ui.setPaused(false);
    }
  }
  flap() {
    this.audio.ensure(); this.audio.startMusic();
    if (this.state === 'ready') { this.state = 'playing'; this.ui.hideTapHint(); }
    if (this.state !== 'playing') return;
    this.snake.flap(this.effects.light > 0);
    this.audio.flap(this.snake.massFactor);
    if (this.snake.massFactor > 2.6 && Math.random() < 0.3) this.audio.strain();
  }

  // ---- spawning -----------------------------------------------------------
  spawnObstacle() {
    const modeCfg = CONFIG.modes[this.mode];
    const gap = fairGap(this.snake.radius, this.beigli, modeCfg.gapBonus);
    this.lastGapHeight = gap;
    // Climb budget: what the current (mass-weakened) flap can cover in time.
    const ps = CONFIG.layout.physicsScale;
    const impulse = Math.max(CONFIG.physics.minFlapImpulse * ps,
      CONFIG.physics.flapImpulse * ps / Math.pow(this.snake.massFactor, 0.55));
    const travelTime = CONFIG.layout.obstacleSpacing / this.speed;
    const climb = clamp(impulse * travelTime * 0.24, 85 * ps, 140 * ps);
    this.lastGapCenter = nextGapCenter(this.lastGapCenter, gap, this.rng, climb);
    const pair = new ObstaclePair(W + 90 * CONFIG.layout.entityScale, this.lastGapCenter, gap, this.rng);
    this.obstacles.push(pair);
    // Food between this and the next obstacle; sometimes on a risky line
    // near the gap edge so the player trades safety for points.
    const foodCount = Math.round((1 + this.rng() * 1.6) * modeCfg.foodRate);
    for (let i = 0; i < foodCount; i++) {
      const fx = W + 90 * CONFIG.layout.entityScale + CONFIG.layout.obstacleSpacing * (0.32 + 0.36 * (i / Math.max(1, foodCount)));
      const risky = this.rng() < 0.32;
      const fy = risky
        ? this.lastGapCenter + (this.rng() < 0.5 ? -1 : 1) * (gap / 2 - 26)
        : clamp(this.lastGapCenter + (this.rng() * 2 - 1) * gap * 0.34, 60, H - GROUND - 50);
      this.foods.push(new FoodItem(pickFoodType(this.rng, modeCfg.chaos), fx, fy));
    }
  }

  // Red heart pickup: +1 life up to the cap; at full lives +10 points so
  // collecting one never feels wasted. Spawned on its own timer (step()),
  // on a reachable line near the current gap, sometimes near its edge.
  spawnHeart() {
    const gap = this.lastGapHeight || CONFIG.difficulty.baseGap;
    const risky = this.rng() < 0.30;
    const y = risky
      ? this.lastGapCenter + (this.rng() < 0.5 ? -1 : 1) * Math.max(0, gap / 2 - 34)
      : clamp(this.lastGapCenter + (this.rng() * 2 - 1) * gap * 0.26, 60, H - GROUND - 50);
    this.foods.push(new FoodItem('heart', W + 130 * CONFIG.layout.entityScale, y));
  }
  collectHeart(food) {
    food.eaten = true;
    const max = CONFIG.lives.max ?? CONFIG.lives.start;
    this.snake.mouthOpen = 1;
    this.snake.setExpression('happy', 1.1);
    this.particles.hearts(food.x, food.bobY, false);
    this.particles.sparkle(food.x, food.bobY);
    this.audio.heart();
    if (this.lives < max) {
      this.lives += 1;
      this.particles.floatText(food.x, food.bobY - 34, '+1 ❤️', '#ff8fa3', true);
      this.ui.toast(`❤️ ${this.i18n.t('lifeGained')} ${this.lives} ❤️`, 1500);
    } else {
      this.score += CONFIG.heartPickup.fullLifePoints;
      this.particles.floatText(food.x, food.bobY - 34,
        `+${CONFIG.heartPickup.fullLifePoints}`, '#ffb3c2', true);
    }
    this.updateHud();
  }

  // ---- eating & effects ---------------------------------------------------
  eat(food) {
    if (food.type === 'heart') return this.collectHeart(food);
    const def = FOODS[food.type], modeCfg = CONFIG.modes[this.mode];
    food.eaten = true;
    this.score += def.points;
    const isBeigli = !['soda', 'tea', 'star', 'heart'].includes(food.type);
    if (isBeigli) this.beigli += 1;
    if (def.massPct) this.snake.grow(def.massPct, def.massPct > 0 ? modeCfg.massGain : 1);
    this.snake.mouthOpen = 1;
    this.snake.setExpression(def.effect === 'tumble' ? 'dizzy' : 'stuffed', 1.1);
    this.particles.crumbs(food.x, food.bobY, def.color);
    if (def.points >= 25) this.particles.sparkle(food.x, food.bobY);
    if (def.points) this.particles.floatText(food.x, food.bobY - 30, `+${def.points}`, def.color === '#ffd94d' ? '#ffd94d' : '#fff', def.points >= 50);
    this.audio.bite(); setTimeout(() => this.audio.chew(), 90);
    if (def.points >= 50) this.audio.score();
    switch (def.effect) {
      case 'light': this.effects.light = def.effectSeconds; this.powerToast('power_light'); this.audio.power(); break;
      case 'invincible': this.effects.invincible = Math.max(this.effects.invincible, def.effectSeconds); this.powerToast('power_invincible'); this.particles.sparkle(food.x, food.bobY, true); this.particles.hearts(food.x, food.bobY, false); this.audio.power(); break;
      case 'tumble': this.snake.tumble = def.effectSeconds; this.snake.vy += 190 * CONFIG.layout.physicsScale; this.powerToast('power_tumble'); this.audio.hiccup(); break;
      case 'burp': this.snake.burpRocket(); this.particles.burpCloud(this.snake.headX + 30, this.snake.headY + 16); this.particles.poof(this.snake.headX - 26, this.snake.headY + 22); this.powerToast('power_burp'); this.audio.burp(); break;
      case 'slim': this.powerToast('power_slim'); this.particles.sparkle(food.x, food.bobY); this.audio.power(); break;
      default: break;
    }
    this.checkRank();
    this.updateHud();
  }
  powerToast(key) { this.ui.toast(`✨ ${this.i18n.t(key)}`, 1600); }
  checkRank() {
    let idx = 0;
    RANKS.forEach((r, i) => { if (this.snake.massFactor >= r.min) idx = i; });
    if (idx > this.rankIndex) {
      this.rankIndex = idx;
      this.ui.rankBanner(`👑 ${this.i18n.t('rankUp')}: ${this.i18n.t(RANKS[idx].id)}!`);
      this.particles.sparkle(this.snake.headX, this.snake.headY - 40, true);
      this.particles.confetti(this.snake.headX, this.snake.headY - 30);
      this.audio.rankUp();
    } else if (idx < this.rankIndex) this.rankIndex = idx;
  }
  get rankKey() { return RANKS[this.rankIndex].id; }

  get invincibleNow() { return this.effects.invincible > 0 || this.hitInvincible > 0; }
  // Lose one heart instead of dying; brief grace + recovery bounce.
  hit(kind, obstacle = null) {
    if (this.state !== 'playing' || this.invincibleNow) return false;
    if (kind === 'ground' && this.groundLock) return false; // still recovering
    if (obstacle) obstacle.graceHit = true; // one obstacle pass = at most one life
    this.lives -= 1; this.livesLost += 1;
    this.audio.thud();
    this.snake.setExpression('dizzy', 1.2);
    this.particles.snowBurst(this.snake.headX, this.snake.headY);
    this.particles.hearts(this.snake.headX + 24, this.snake.headY - 26, true);
    this.shake = 0.45; this.flash = 0.35;
    if (this.lives <= 0) { this.updateHud(); this.crash(); return true; }
    const ps = CONFIG.layout.physicsScale;
    if (kind === 'ground') {
      // Decisive bounce + lock: no further ground life-loss until the snake
      // has genuinely been airborne again (head well above the floor).
      this.hitInvincible = Math.max(this.hitInvincible, 3);
      this.groundLock = true;
      this.snake.headY = H - GROUND - this.snake.headRadius - 10;
      this.snake.vy = -CONFIG.physics.flapImpulse * 1.38 * ps;
      this.particles.poof(this.snake.headX, H - GROUND - 4);
    } else {
      this.hitInvincible = CONFIG.lives.invincibleSeconds;
      this.snake.vy = Math.min(this.snake.vy, -CONFIG.physics.minFlapImpulse * 0.55 * ps);
    }
    this.particles.floatText(this.snake.headX + 30, this.snake.headY - 52,
      `-1 ❤️ (${this.lives})`, '#ff8fa3', true);
    this.ui.toast(`💔 ${this.i18n.t('lifeLost')} ${this.lives} ❤️`, 1500);
    this.updateHud();
    return true;
  }
  crash() {
    if (this.state !== 'playing') return;
    this.state = 'dying'; this.dyingTimer = 1.15;
    this.snake.dead = true; this.snake.tumble = 1.2;
    this.snake.setExpression('dizzy', 2);
    this.particles.snowBurst(this.snake.headX, this.snake.headY);
    this.audio.thud();
  }
  finishRun() {
    this.state = 'over';
    const result = {
      score: this.score, beigli: this.beigli, massKg: this.snake.massKg,
      distance: this.distance, rankKey: this.rankKey, mode: this.mode, livesLost: this.livesLost,
      durationSec: Math.round(this.elapsed),
      runId: this.runId || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    };
    const { isRecord } = this.storage.recordRun({ ...result, dateKey: dateKey() });
    result.isRecord = isRecord;
    this.lastResult = result;
    // Unlocks + achievements from lifetime stats.
    const s = this.storage;
    for (const c of CHARACTERS) {
      if (c.unlock && s.get(c.unlock.stat) >= c.unlock.value && s.unlockCharacter(c.id)) {
        this.ui.toast(`🐍 ${this.i18n.t(`char_${c.id}`)}!`, 3200);
      }
    }
    for (const a of ACHIEVEMENTS) {
      if (s.get(a.stat) >= a.value) s.grantAchievement(a.id);
    }
    if (isRecord && this.score > 0) {
      this.audio.newRecord();
      this.particles.confetti(W / 2, H * 0.35);
      this.particles.sparkle(W / 2, H * 0.35, true);
    }
    this.ui.showGameOver({ ...result, defeat: this.i18n.defeatMessage() });
  }

  updateHud() {
    const powers = [];
    if (this.effects.invincible > 0) powers.push(`⭐ ${this.i18n.t('power_invincible')} ${this.effects.invincible.toFixed(0)}s`);
    if (this.effects.light > 0) powers.push(`🪶 ${this.i18n.t('power_light')} ${this.effects.light.toFixed(0)}s`);
    if (this.snake.tumble > 0) powers.push(`🌀 ${this.i18n.t('power_tumble')}`);
    this.ui.updateHud({
      score: this.score, beigli: this.beigli, massKg: this.snake.massKg,
      distance: this.distance, rankKey: this.rankKey, powerText: powers.join('  '),
      lives: this.lives, maxLives: CONFIG.lives.max ?? CONFIG.lives.start,
    });
  }

  // ---- simulation ---------------------------------------------------------
  step(dt) {
    this.time += dt;
    const modeCfg = CONFIG.modes[this.mode];
    if (this.state === 'menu') return this.stepMenu(dt);
    if (this.state === 'paused' || this.state === 'over') { this.particles.update(dt); return; }

    if (this.state === 'ready') {
      this.scroll += 40 * CONFIG.layout.speedScale * dt;
      this.snake.update(dt, { autopilotY: H * 0.45 + Math.sin(this.time * 2.2) * 26, scrollSpeed: 40 * CONFIG.layout.speedScale });
      this.particles.update(dt);
      return;
    }
    // playing or dying
    this.elapsed += dt;
    if (this.state === 'playing') {
      const ss = CONFIG.layout.speedScale;
      this.speed = Math.min(CONFIG.difficulty.maxSpeed * ss * modeCfg.speed,
        this.speed + CONFIG.difficulty.speedGainPerSecond * ss * dt);
      this.distance += this.speed * dt / (50 * ss); // 50 landscape-px = 1 m, aspect-independent
      this.spawnIn -= this.speed * dt;
      if (this.spawnIn <= 0) { this.spawnObstacle(); this.spawnIn += CONFIG.layout.obstacleSpacing; }
      // Heart pickups: occasional, much more likely while hurt.
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        const hp = CONFIG.heartPickup;
        this.heartTimer = hp.intervalMinSec + this.rng() * (hp.intervalMaxSec - hp.intervalMinSec);
        const max = CONFIG.lives.max ?? CONFIG.lives.start;
        if (this.lives < max || this.rng() < hp.chanceWhenFull) this.spawnHeart();
      }
      for (const key of Object.keys(this.effects)) this.effects[key] = Math.max(0, this.effects[key] - dt);
      this.hitInvincible = Math.max(0, this.hitInvincible - dt);
      this.shake = Math.max(0, this.shake - dt); this.flash = Math.max(0, this.flash - dt);
      if (modeCfg.chaos) {
        this.chaosTimer -= dt;
        if (this.chaosTimer <= 0) {
          this.chaosTimer = 5 + Math.random() * 5;
          this.chaosGravity = [0.55, 0.8, 1, 1.3, 1.55][Math.floor(Math.random() * 5)];
          this.particles.floatText(W / 2, 90, `🌀 g×${this.chaosGravity.toFixed(2)}`, '#cdb4ff');
          this.audio.power();
        }
      }
      // Occasional burp / hiccup / strain, more often when heavy.
      this.noiseTimer -= dt;
      if (this.noiseTimer <= 0) {
        this.noiseTimer = Math.max(2.2, 7 - this.snake.massFactor);
        const roll = Math.random();
        if (roll < 0.4) this.audio.burp(); else if (roll < 0.7) this.audio.hiccup(); else this.audio.strain();
        if (roll < 0.4) this.particles.burpCloud(this.snake.headX + 34, this.snake.headY + 14);
      }
      if (this.snake.massFactor > 2.2 && Math.random() < dt * 2.4) {
        this.particles.sweat(this.snake.headX + 6, this.snake.headY - this.snake.radius);
      }
      // Cold-air breath puffs (faster panting when heavy)
      this.breathTimer -= dt;
      if (this.breathTimer <= 0) {
        this.breathTimer = Math.max(0.55, 1.7 - this.snake.massFactor * 0.28);
        this.particles.breath(this.snake.headX + this.snake.headRadius * 1.15, this.snake.headY + this.snake.radius * 0.45);
      }
      // Speed streaks + invincibility trail
      const psNow = CONFIG.layout.physicsScale;
      if ((this.snake.vy > 520 * psNow || this.snake.vy < -560 * psNow) && Math.random() < dt * 22) {
        this.particles.streak(this.snake.headX + 70 + Math.random() * 130,
          this.snake.headY + (Math.random() * 2 - 1) * 90, 40 + Math.random() * 42);
      }
      if (this.effects.invincible > 0 && Math.random() < dt * 26) {
        this.particles.trail(this.snake.headX - this.snake.radius, this.snake.headY);
      }
      // Ground lock clears only once genuinely airborne again.
      if (this.groundLock && this.snake.headY < H - GROUND - this.snake.headRadius * 3.4) {
        this.groundLock = false;
      }
    }
    const speedNow = this.state === 'dying' ? this.speed * 0.25 : this.speed;
    this.scroll += speedNow * dt;
    this.snake.update(dt, { gravityScale: modeCfg.gravity * this.chaosGravity, scrollSpeed: speedNow });
    for (const o of this.obstacles) o.update(dt, speedNow);
    for (const f of this.foods) f.update(dt, speedNow);
    this.obstacles = this.obstacles.filter((o) => o.x + o.width > -60);
    this.foods = this.foods.filter((f) => !f.eaten && f.x > -60);
    this.particles.update(dt);

    if (this.state === 'dying') {
      this.dyingTimer -= dt;
      if (this.snake.headY > H - GROUND - this.snake.headRadius) this.snake.headY = H - GROUND - this.snake.headRadius;
      if (this.dyingTimer <= 0) this.finishRun();
      return;
    }
    // Ceiling is soft; ground is fatal.
    if (this.snake.headY < this.snake.headRadius) { this.snake.headY = this.snake.headRadius; this.snake.vy = Math.max(this.snake.vy, 0); }
    if (this.snake.headY + this.snake.headRadius * 0.8 >= H - GROUND) {
      if (this.invincibleNow || this.groundLock) {
        // Grace/star/recovery: bounce decisively off the snow, no heart lost.
        this.snake.headY = H - GROUND - this.snake.headRadius - 6;
        this.snake.vy = Math.min(this.snake.vy,
          -CONFIG.physics.flapImpulse * 1.25 * CONFIG.layout.physicsScale);
        if (Math.random() < 0.5) this.particles.poof(this.snake.headX, H - GROUND - 4);
      } else { this.hit('ground'); if (this.state !== 'playing') return; }
    }
    // Food pickup
    for (const f of this.foods) {
      const d = Math.hypot(f.x - this.snake.headX, f.bobY - this.snake.headY);
      if (d < this.snake.headRadius + f.r * 0.85) this.eat(f);
    }
    // Obstacle pass + collision (head and every 3rd body point, shrunk rects)
    for (const o of this.obstacles) {
      if (!o.passed && o.x + o.width < this.snake.headX) {
        o.passed = true; this.score += 5;
        this.particles.floatText(this.snake.headX + 40, this.snake.headY - 44, '+5', '#b8f7c5');
        this.updateHud();
      }
      if (o.graceHit) continue; // already cost a life: this pass is safe now
      if (o.x > this.snake.headX + 60 || o.x + o.width < this.snake.headX - 320) continue;
      const rects = o.rects().map((r) => ({ x: r.x + 7, y: r.y, w: r.w - 14, h: r.h }));
      let hit = false;
      // Head + front two-thirds of the body collide; the tail tip is forgiving.
      const collideUpTo = Math.ceil(this.snake.points.length * 0.66);
      for (let i = 0; i < collideUpTo && !hit; i += (i === 0 ? 1 : 2)) {
        const p = this.snake.points[i];
        const pr = i === 0 ? this.snake.headRadius * 0.82 : this.snake.radius * 0.62;
        for (const r of rects) if (circleRectHit(p.x, p.y, pr, r)) { hit = true; break; }
      }
      if (hit) {
        if (this.effects.invincible > 0) { // star: smash through, no heart lost
          if (!o.smashed) { o.smashed = true; this.particles.sparkle(this.snake.headX + 30, this.snake.headY, true); this.particles.snowBurst(this.snake.headX + 34, this.snake.headY); this.audio.thud(); }
        } else if (this.hitInvincible > 0) {
          // post-hit grace: pass through the same obstacle, no extra heart
        } else { this.hit('obstacle', o); if (this.state !== 'playing') return; }
      }
    }
    this.updateHud();
  }

  stepMenu(dt) {
    this.scroll += 85 * CONFIG.layout.speedScale * dt;
    const targetY = H * 0.42 + Math.sin(this.time * 1.7) * Math.min(95, H * 0.14);
    this.snake.update(dt, { autopilotY: targetY, scrollSpeed: 85 * CONFIG.layout.speedScale });
    this.demoTimer -= dt;
    if (this.demoTimer <= 0) {
      this.demoTimer = 1.5;
      const types = ['walnut', 'poppy', 'chestnut', 'golden', 'star', 'heart'];
      this.demoFoods.push(new FoodItem(types[Math.floor(Math.random() * types.length)], W + 60, targetY + (Math.random() * 60 - 30)));
    }
    for (const f of this.demoFoods) {
      f.update(dt, 150 * CONFIG.layout.speedScale);
      if (Math.hypot(f.x - this.snake.headX, f.bobY - this.snake.headY) < this.snake.headRadius + f.r) {
        f.eaten = true; this.snake.mouthOpen = 1; this.snake.setExpression('stuffed', 1);
        this.particles.crumbs(f.x, f.bobY, f.def.color);
        this.snake.grow(0.05);
        if (this.snake.massFactor > 2.1) { const ch = this.snake.character; this.snake.reset(); this.snake.character = ch; }
      }
    }
    this.demoFoods = this.demoFoods.filter((f) => !f.eaten && f.x > -60);
    this.particles.update(dt);
  }

  frame(ts) {
    requestAnimationFrame((t) => this.frame(t));
    const frameMs = ts - (this.lastTs || ts);
    this.lastTs = ts;
    this.frameEma = this.frameEma * 0.95 + Math.min(frameMs, 100) * 0.05;
    this.quality = this.frameEma > 26 ? 0.45 : this.frameEma > 19 ? 0.7 : 1;
    this.particles.quality = this.quality;
    this.frameDt = clamp(frameMs / 1000, 0.001, 0.05);
    this.accumulator += Math.min(frameMs / 1000, 0.1);
    while (this.accumulator >= STEP) { this.step(STEP); this.accumulator -= STEP; }
    this.draw();
  }

  // ---- rendering ----------------------------------------------------------
  draw() {
    const ctx = this.ctx;
    if (DEBUG_3D) this._updateDebugOverlay();
    if (this.glRenderer && this.glRenderer.active) {
      if (this.glCanvas) this.glCanvas.style.display = 'block';
      const blinking = this.hitInvincible > 0 && Math.floor(this.time * 10) % 2 === 0;
      const ok = this.glRenderer.render({
        W, H, GROUND, scroll: this.scroll, time: this.time, dt: this.frameDt,
        quality: this.quality, state: this.state, snake: this.snake,
        obstacles: this.obstacles,
        foods: this.state === 'menu' ? this.demoFoods : this.foods,
        particles: this.particles, shake: this.shake,
        invincible: this.effects.invincible > 0, blinking,
        speed: this.state === 'playing' ? this.speed : 85 * CONFIG.layout.speedScale,
        reducedMotion: this.reducedMotion,
      });
      if (ok) {
        // 2D overlay: floating score text, hit flash, vignette.
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.setTransform(this.canvas.width / W, 0, 0, this.canvas.height / H, 0, 0);
        if (this.flash > 0) {
          const fg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.72);
          fg.addColorStop(0, 'rgba(230,30,50,0)');
          fg.addColorStop(1, `rgba(230,30,50,${(this.flash * 1.15).toFixed(3)})`);
          ctx.fillStyle = fg; ctx.fillRect(-30, -30, W + 60, H + 60);
        }
        this.particles.draw(ctx, true);
        this.bg.drawVignette(ctx);
        return;
      }
    }
    if (this.glCanvas) this.glCanvas.style.display = 'none';
    ctx.setTransform(this.canvas.width / W, 0, 0, this.canvas.height / H, 0, 0);
    if (this.shake > 0) {
      const m = this.shake * 22 * (this.shake / 0.45);
      ctx.translate((Math.random() * 2 - 1) * m, (Math.random() * 2 - 1) * m);
    }
    this.bg.draw(ctx, this.scroll, this.time, this.quality);
    for (const o of this.obstacles) if (o.x > -160 && o.x < W + 160) o.draw(ctx, this.time, this.quality);
    const foods = this.state === 'menu' ? this.demoFoods : this.foods;
    for (const f of foods) if (f.x > -80 && f.x < W + 80) f.draw(ctx, this.time, this.quality);
    const blinking = this.hitInvincible > 0 && Math.floor(this.time * 10) % 2 === 0;
    ctx.save(); if (blinking) ctx.globalAlpha = 0.38;
    this.snake.draw(ctx, { invincible: this.effects.invincible > 0, quality: this.quality });
    ctx.restore();
    if (this.flash > 0) {
      const fg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.72);
      fg.addColorStop(0, 'rgba(230,30,50,0)');
      fg.addColorStop(1, `rgba(230,30,50,${(this.flash * 1.15).toFixed(3)})`);
      ctx.fillStyle = fg; ctx.fillRect(-30, -30, W + 60, H + 60);
    }
    this.particles.draw(ctx);
    const speedNow = this.state === 'playing' ? this.speed : 60 * CONFIG.layout.speedScale;
    this.bg.drawSnowfall(ctx, this.state === 'paused' ? 0 : this.frameDt, this.time, this.quality, speedNow);
    this.bg.drawVignette(ctx);
  }
}

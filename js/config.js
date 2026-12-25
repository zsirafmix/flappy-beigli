// Flappy Beigli – central configuration.
// Tune gameplay here; no other file needs to change for balancing.
export const CONFIG = {
  version: '1.8.0',
  // Public leaderboard backend: Supabase (free tier, EU Frankfurt), table
  // public.scores, RLS = anon SELECT + INSERT only. The publishable key is
  // public by design — it only grants what RLS allows (see README
  // "Nyilvános ranglista"). enabled:false / empty values = local list only,
  // submissions queue in localStorage until configured again.
  leaderboard: {
    supabaseUrl: 'https://dmforcrkborskzjrolhx.supabase.co',
    publishableKey: 'sb_publishable_ZyT-onGDop2cdDWA0uhOoA_OXkpSqNq',
    enabled: true,
  },
  // Logical world size is ADAPTIVE (see setWorldSize below): landscape keeps
  // the tuned 960x540 proportions, portrait phones get a narrower, taller
  // world so the game fills the whole screen without stretching entities.
  world: { width: 960, height: 540, groundHeight: 54 },
  layout: {
    aspect: 16 / 9, portrait: false, widthScale: 1, physicsScale: 1,
    speedScale: 1, obstacleSpacing: 430, obstacleWidth: 86,
    entityScale: 1, segmentLength: 20, headXFraction: 0.30, gapScale: 1,
  },
  physics: {
    gravity: 1250,          // px/s^2, constant regardless of mass
    flapImpulse: 455,       // base upward velocity change at starting mass
    minFlapImpulse: 320,    // floor so a huge snake stays playable
    maxFallSpeed: 720,
    maxRiseSpeed: 620,
    startMassKg: 2.0,       // displayed mass; growth % is relative to this
    segments: 12,           // starting body segments
    segmentLength: 20,      // px between Verlet points
    constraintIterations: 4,
    bodyGravityFactor: 0.35,
    bodyDamping: 0.985,
    waveAmplitude: 260,     // sideways/vertical undulation force
    waveFrequency: 6.5,
  },
  lives: { start: 5, max: 5, invincibleSeconds: 2 }, // hearts per run + post-hit grace
  // Red heart pickups: +1 life up to lives.max; at full lives +10 points.
  heartPickup: {
    firstAfterSec: 18,        // first heart appears around this run time
    intervalMinSec: 26,       // then every 26-42 s (more likely when hurt:
    intervalMaxSec: 42,       //   at full lives only chanceWhenFull spawn)
    chanceWhenFull: 0.35,
    radius: 19,
    fullLifePoints: 10,
  },
  graphics3d: {
    enabled: true,        // WebGL 3D renderer; false = Canvas 2D graphics
    maxPixelRatio: 2,     // DPR cap (adaptive quality lowers it further)
    snowCount: 380,       // 3D snowfall flakes at full quality
  },
  difficulty: {
    startSpeed: 185,        // px/s scroll speed
    speedGainPerSecond: 1.6,
    maxSpeed: 330,
    obstacleSpacing: 430,   // px between obstacle pairs
    baseGap: 222,           // px, before snake-size compensation
    minGap: 150,
    gapShrinkPerBeigli: 0.7,
  },
  modes: {
    classic:  { foodRate: 1.0, massGain: 1.0, gravity: 1.0, gapBonus: 0,   speed: 1.0, chaos: false },
    feast:    { foodRate: 2.1, massGain: 1.6, gravity: 1.0, gapBonus: 6,   speed: 1.0, chaos: false },
    chaos:    { foodRate: 1.4, massGain: 1.15, gravity: 1.0, gapBonus: 14, speed: 1.05, chaos: true },
    practice: { foodRate: 0.9, massGain: 0.55, gravity: 0.78, gapBonus: 55, speed: 0.78, chaos: false },
    daily:    { foodRate: 1.15, massGain: 1.0, gravity: 1.0, gapBonus: 0,  speed: 1.0, chaos: false },
  },
};

// Food table from the design spec. massPct is relative to startMassKg.
// Add a new food by adding an entry here + a draw case in food.js + locale names.
export const FOODS = {
  walnut:   { points: 10,  massPct: 0.05, weight: 30, radius: 20, color: '#b5793b', filling: '#6b4423' },
  poppy:    { points: 15,  massPct: 0.08, weight: 26, radius: 20, color: '#c98d4e', filling: '#2e2a33' },
  chestnut: { points: 25,  massPct: 0.12, weight: 14, radius: 21, color: '#a8662f', filling: '#e8c98a' },
  roll:     { points: 50,  massPct: 0.25, weight: 6,  radius: 30, color: '#b5793b', filling: '#3a2c20' },
  golden:   { points: 100, massPct: 0.02, weight: 3,  radius: 21, color: '#ffd94d', filling: '#fff3b0', effect: 'light', effectSeconds: 5 },
  burnt:    { points: 30,  massPct: 0.06, weight: 6,  radius: 20, color: '#4a3524', filling: '#1c1410', effect: 'tumble', effectSeconds: 2.2 },
  soda:     { points: 0,   massPct: 0,    weight: 5,  radius: 17, color: '#7fd4ff', filling: '#eaf9ff', effect: 'burp' },
  tea:      { points: 0,   massPct: -0.18, weight: 5, radius: 18, color: '#8fe3a8', filling: '#2f7d4f', effect: 'slim' },
  star:     { points: 50,  massPct: 0,    weight: 3,  radius: 20, color: '#ffe95e', filling: '#ffb703', effect: 'invincible', effectSeconds: 5 },
  // Heart pickup: weight 0 = never from the food table; game.js spawns it
  // on its own timer (CONFIG.heartPickup). +1 life (max 5) or +10 points.
  heart:    { points: 0,   massPct: 0,    weight: 0,  radius: 19, color: '#e63946', filling: '#ff8fa3', effect: 'heart' },
};

// Characters: unlock conditions are checked against lifetime stats.
// Add a character by adding an entry here + locale name; drawing is parametric.
export const CHARACTERS = [
  { id: 'classic', body: '#35d93f', belly: '#f4ffd2', accessory: 'santa', unlock: null },
  { id: 'crimson', body: '#e05252', belly: '#ffd9c2', accessory: 'scarf', unlock: { stat: 'totalBeigli', value: 25 } },
  { id: 'frost',   body: '#4db8e8', belly: '#e3f7ff', accessory: 'earmuffs', unlock: { stat: 'bestScore', value: 300 } },
  { id: 'royal',   body: '#9b5de5', belly: '#f1e4ff', accessory: 'crown', unlock: { stat: 'maxMassKg', value: 8 } },
];

// Rank thresholds by mass multiplier (mass / startMass).
export const RANKS = [
  { id: 'rank0', min: 1.0 }, { id: 'rank1', min: 1.35 }, { id: 'rank2', min: 1.8 },
  { id: 'rank3', min: 2.4 }, { id: 'rank4', min: 3.2 }, { id: 'rank5', min: 4.2 },
  { id: 'rank6', min: 5.5 }, { id: 'rank7', min: 7.0 },
];

export const OBSTACLE_TYPES = [
  'tree', 'ornament', 'gift', 'gingerbread', 'rollingpin',
  'candycane', 'snowman', 'chimney', 'icicle', 'beigliroll',
];

export const ACHIEVEMENTS = [
  { id: 'first_bite', stat: 'totalBeigli', value: 1 },
  { id: 'snack25', stat: 'totalBeigli', value: 25 },
  { id: 'feast100', stat: 'totalBeigli', value: 100 },
  { id: 'score300', stat: 'bestScore', value: 300 },
  { id: 'score1000', stat: 'bestScore', value: 1000 },
  { id: 'heavy8', stat: 'maxMassKg', value: 8 },
  { id: 'far1000', stat: 'longestDistance', value: 1000 },
  { id: 'games20', stat: 'gamesPlayed', value: 20 },
];

// Recompute the logical world for a stage of cssWidth x cssHeight CSS px.
// Called on load and on every resize/orientation change. Mutates
// CONFIG.world + CONFIG.layout; every module reads them live, so no module
// may cache width/height at import time.
//
// Design: keep the *time* geometry fair across aspect ratios.
// - Landscape (>= ~1.2 aspect): height pinned at 540, width follows aspect.
// - Portrait: height grows (capped 800) and width shrinks with aspect, so a
//   390x844 phone plays in a ~360x780 world: full-screen, no letterbox strip,
//   entities stay big enough to see and tap around.
// - physicsScale (= height/540) scales gravity+impulse together, so flap
//   timing is unchanged and rise height grows with the taller world.
// - speedScale/spacing shrink sub-linearly with width, so obstacle approach
//   and pass-to-pass travel time stay close to the landscape tuning instead
//   of portrait becoming impossibly fast or sparse.
export function setWorldSize(cssWidth, cssHeight) {
  const aspect = Math.max(0.3, Math.min(3.2, cssWidth / Math.max(1, cssHeight)));
  const portrait = aspect < 1.2;
  let height = portrait
    ? Math.min(800, Math.max(540, 540 * Math.sqrt((16 / 9) / aspect)))
    : 540;
  let width = height * aspect;
  if (width < 320) { width = 320; height = width / aspect; }
  const widthScale = width / 960;
  const physicsScale = height / 540;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  CONFIG.world.width = Math.round(width);
  CONFIG.world.height = Math.round(height);
  CONFIG.world.groundHeight = Math.round(clamp(54 * physicsScale, 44, 80));
  const L = CONFIG.layout;
  L.aspect = aspect;
  L.portrait = portrait;
  L.widthScale = widthScale;
  L.physicsScale = physicsScale;
  L.speedScale = clamp(Math.pow(widthScale, 0.62), 0.56, 1.02);
  L.obstacleSpacing = Math.round(CONFIG.difficulty.obstacleSpacing *
    clamp(Math.pow(widthScale, 0.62), 0.62, 1.02));
  L.obstacleWidth = Math.round(clamp(86 * Math.sqrt(widthScale), 54, 92));
  L.entityScale = clamp(Math.pow(widthScale, 0.18), 0.78, 1);
  L.segmentLength = clamp(CONFIG.physics.segmentLength * Math.pow(widthScale, 0.35), 14, 21);
  L.headXFraction = width < 600 ? 0.36 : 0.30;
  L.gapScale = clamp(Math.pow(physicsScale, 0.65), 1, 1.35);
  return CONFIG.world;
}

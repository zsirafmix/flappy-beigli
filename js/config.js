// Flappy Beigli – central configuration.
// Tune gameplay here; no other file needs to change for balancing.
export const CONFIG = {
  world: { width: 960, height: 540, groundHeight: 54 },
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
};

// Characters: unlock conditions are checked against lifetime stats.
// Add a character by adding an entry here + locale name; drawing is parametric.
export const CHARACTERS = [
  { id: 'classic', body: '#57c84c', belly: '#d9f7b2', accessory: 'santa', unlock: null },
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

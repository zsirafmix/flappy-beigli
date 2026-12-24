// LocalStorage persistence: stats, settings, unlocks, daily results, leaderboard.
const KEY = 'flappy-beigli-v1';
const DEFAULTS = {
  bestScore: 0, gamesPlayed: 0, totalBeigli: 0, maxMassKg: 0, longestDistance: 0,
  unlockedCharacters: ['classic'], selectedCharacter: 'classic', achievements: [],
  language: 'hu', musicOn: true, sfxOn: true, dailyResults: {}, leaderboard: [],
  playerName: '', autoSubmit: false,
  leaderboardQueue: [], submittedRuns: [], submittedEntryIds: [],
};

export class Storage {
  constructor() {
    this.data = { ...structuredClone(DEFAULTS) };
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) Object.assign(this.data, JSON.parse(raw));
    } catch { /* private mode / corrupt data: play with defaults */ }
  }
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* quota */ }
  }
  get(key) { return this.data[key]; }
  set(key, value) { this.data[key] = value; this.save(); }

  // Records a finished run; returns { isRecord, newAchievements }.
  recordRun({ score, beigli, massKg, distance, mode, dateKey }) {
    const d = this.data;
    const isRecord = score > d.bestScore;
    d.bestScore = Math.max(d.bestScore, score);
    d.gamesPlayed += 1;
    d.totalBeigli += beigli;
    d.maxMassKg = Math.max(d.maxMassKg, massKg);
    d.longestDistance = Math.max(d.longestDistance, Math.round(distance));
    d.leaderboard.push({ score, beigli, massKg: +massKg.toFixed(1), distance: Math.round(distance), mode, date: new Date().toISOString().slice(0, 10) });
    d.leaderboard.sort((a, b) => b.score - a.score);
    d.leaderboard = d.leaderboard.slice(0, 10);
    if (mode === 'daily' && dateKey) {
      const prev = d.dailyResults[dateKey];
      if (!prev || score > prev.score) d.dailyResults[dateKey] = { score, beigli };
    }
    this.save();
    return { isRecord };
  }
  unlockCharacter(id) {
    if (!this.data.unlockedCharacters.includes(id)) {
      this.data.unlockedCharacters.push(id); this.save(); return true;
    }
    return false;
  }
  grantAchievement(id) {
    if (!this.data.achievements.includes(id)) {
      this.data.achievements.push(id); this.save(); return true;
    }
    return false;
  }
}

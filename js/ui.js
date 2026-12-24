// DOM UI: menus, HUD, panels, game-over screen. Game logic lives in game.js;
// UI only renders state and forwards button events through callbacks.
import { CHARACTERS, ACHIEVEMENTS } from './config.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor({ storage, i18n, callbacks }) {
    this.storage = storage; this.i18n = i18n; this.cb = callbacks;
    this.els = {
      menu: $('menu'), hud: $('hud'), gameOver: $('game-over'), panel: $('panel'),
      panelTitle: $('panel-title'), panelBody: $('panel-body'),
      bestLine: $('best-line'), modeSelect: $('mode-select'),
      hudScore: $('hud-score'), hudRecord: $('hud-record'), hudBeigli: $('hud-beigli'),
      hudMass: $('hud-mass'), hudDistance: $('hud-distance'), hudRank: $('hud-rank'), hudLives: $('hud-lives'),
      hudPower: $('hud-power'), toast: $('toast'), rankBanner: $('rank-banner'),
      tapHint: $('tap-hint'),
    };
    this.bind();
    this.refreshTexts();
  }
  bind() {
    $('btn-start').addEventListener('click', () => this.cb.onStart(this.els.modeSelect.value));
    $('btn-characters').addEventListener('click', () => this.showCharacters());
    $('btn-rules').addEventListener('click', () => this.showRules());
    $('btn-settings').addEventListener('click', () => this.showSettings());
    $('btn-leaderboard').addEventListener('click', () => this.showLeaderboard());
    $('btn-fullscreen').addEventListener('click', () => this.cb.onFullscreen());
    $('btn-lang').addEventListener('click', () => this.cb.onLanguage());
    $('btn-pause').addEventListener('click', (e) => { e.stopPropagation(); this.cb.onPause(); });
    $('btn-restart').addEventListener('click', () => this.cb.onRestart());
    $('btn-share').addEventListener('click', () => this.cb.onShare());
    $('btn-menu').addEventListener('click', () => this.cb.onMenu());
    $('panel-close').addEventListener('click', () => this.hidePanel());
    // Buttons must never trigger a flap.
    document.querySelectorAll('button, select').forEach((el) => {
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
    });
  }
  refreshTexts() {
    const t = (k) => this.i18n.t(k);
    document.title = `${t('title')} – ${t('slogan')}`;
    $('logo').textContent = t('title');
    $('slogan').textContent = t('slogan');
    $('btn-start').textContent = `▶ ${t('start')}`;
    $('btn-characters').textContent = `🐍 ${t('characters')}`;
    $('btn-rules').textContent = `📜 ${t('rules')}`;
    $('btn-settings').textContent = `⚙️ ${t('settings')}`;
    $('btn-leaderboard').textContent = `🏆 ${t('leaderboard')}`;
    $('btn-fullscreen').textContent = `⛶ ${t('fullscreen')}`;
    $('btn-lang').textContent = this.i18n.lang === 'hu' ? '🇬🇧 English' : '🇭🇺 Magyar';
    $('mode-label').textContent = t('mode');
    for (const opt of this.els.modeSelect.options) opt.textContent = t(`mode_${opt.value}`);
    this.els.bestLine.textContent = `${t('best')}: ${this.storage.get('bestScore')}`;
    $('btn-restart').textContent = `↻ ${t('restart')}`;
    $('btn-share').textContent = `📤 ${t('share')}`;
    $('btn-menu').textContent = `🏠 ${t('menu')}`;
    this.els.tapHint.textContent = t('tapToStart');
  }
  showMenu() {
    this.els.menu.classList.remove('hidden');
    this.els.hud.classList.add('hidden');
    this.els.gameOver.classList.add('hidden');
    this.hidePanel(); this.refreshTexts();
  }
  showHud() {
    this.els.menu.classList.add('hidden');
    this.els.gameOver.classList.add('hidden');
    this.els.hud.classList.remove('hidden');
    this.els.tapHint.classList.remove('hidden');
  }
  hideTapHint() { this.els.tapHint.classList.add('hidden'); }
  updateHud({ score, beigli, massKg, distance, rankKey, powerText, lives = 5, maxLives = 5 }) {
    const t = (k) => this.i18n.t(k);
    this.els.hudScore.textContent = `${t('score')}: ${score}`;
    if (this.els.hudLives) {
      if (this._lastLives !== undefined && lives < this._lastLives) {
        this.els.hudLives.classList.remove('heart-pop'); void this.els.hudLives.offsetWidth;
        this.els.hudLives.classList.add('heart-pop');
      }
      this._lastLives = lives;
      this.els.hudLives.textContent = '❤️'.repeat(Math.max(0, lives)) + '🖤'.repeat(Math.max(0, maxLives - lives));
      this.els.hudLives.setAttribute('aria-label', `${t('lives')}: ${lives}/${maxLives}`);
    }
    this.els.hudRecord.textContent = `${t('record')}: ${Math.max(score, this.storage.get('bestScore'))}`;
    this.els.hudBeigli.textContent = `🥐 ${beigli}`;
    this.els.hudMass.textContent = `⚖️ ${massKg.toFixed(1)} kg`;
    this.els.hudDistance.textContent = `📏 ${Math.floor(distance)} m`;
    this.els.hudRank.textContent = `👑 ${t(rankKey)}`;
    this.els.hudPower.textContent = powerText || '';
    this.els.hudPower.classList.toggle('hidden', !powerText);
  }
  setPaused(paused) { $('btn-pause').textContent = paused ? '▶' : '⏸'; }
  showGameOver({ score, beigli, massKg, distance, rankKey, isRecord, defeat, livesLost = 0 }) {
    const t = (k) => this.i18n.t(k);
    this.els.hud.classList.add('hidden');
    this.els.gameOver.classList.remove('hidden');
    $('go-title').textContent = t('gameOver');
    $('go-defeat').textContent = defeat;
    $('go-record').textContent = isRecord ? `🎉 ${t('newRecord')}` : '';
    $('go-stats').innerHTML = [
      [t('finalScore'), score], [t('best'), this.storage.get('bestScore')],
      [t('beigli'), beigli], [t('mass'), `${massKg.toFixed(1)} kg`],
      [t('distance'), `${Math.floor(distance)} m`], [t('rank'), t(rankKey)],
      [t('livesLost'), `💔 ${livesLost}`],
    ].map(([k, v]) => `<div class="stat"><span>${k}</span><strong>${v}</strong></div>`).join('');
  }
  toast(text, ms = 2200) {
    this.els.toast.textContent = text;
    this.els.toast.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.els.toast.classList.add('hidden'), ms);
  }
  rankBanner(text) {
    const el = this.els.rankBanner;
    el.textContent = text;
    el.classList.remove('hidden', 'pop'); void el.offsetWidth; el.classList.add('pop');
    clearTimeout(this._rankTimer);
    this._rankTimer = setTimeout(() => el.classList.add('hidden'), 1900);
  }
  showPanel(title, html) {
    this.els.panelTitle.textContent = title;
    this.els.panelBody.innerHTML = html;
    this.els.panel.classList.remove('hidden');
  }
  hidePanel() { this.els.panel.classList.add('hidden'); }
  showRules() { this.showPanel(this.i18n.t('rules'), `<p>${this.i18n.t('rulesText')}</p>`); }
  showCharacters() {
    const t = (k) => this.i18n.t(k);
    const unlocked = this.storage.get('unlockedCharacters');
    const selected = this.storage.get('selectedCharacter');
    const html = CHARACTERS.map((c) => {
      const isUnlocked = unlocked.includes(c.id);
      const lock = isUnlocked ? (c.id === selected ? `✅ ${t('selected')}` : '')
        : `🔒 ${t('unlockAt')}: ${c.unlock.stat} ≥ ${c.unlock.value}`;
      return `<button class="char-card" data-char="${c.id}" ${isUnlocked ? '' : 'disabled'}>
        <span class="char-swatch" style="background:${c.body}"></span>
        <span>${t(`char_${c.id}`)}</span><small>${lock}</small></button>`;
    }).join('');
    this.showPanel(t('characters'), `<div class="char-grid">${html}</div>`);
    this.els.panelBody.querySelectorAll('[data-char]').forEach((btn) => {
      btn.addEventListener('click', () => { this.cb.onCharacter(btn.dataset.char); this.showCharacters(); });
    });
  }
  showSettings() {
    const t = (k) => this.i18n.t(k);
    this.showPanel(t('settings'), `
      <label class="setting"><span>🎵 ${t('music')}</span>
        <input type="checkbox" id="set-music" ${this.storage.get('musicOn') ? 'checked' : ''}></label>
      <label class="setting"><span>🔊 ${t('sfx')}</span>
        <input type="checkbox" id="set-sfx" ${this.storage.get('sfxOn') ? 'checked' : ''}></label>
      <label class="setting"><span>🌍 ${t('language')}</span>
        <select id="set-lang">
          <option value="hu" ${this.i18n.lang === 'hu' ? 'selected' : ''}>Magyar</option>
          <option value="en" ${this.i18n.lang === 'en' ? 'selected' : ''}>English</option>
        </select></label>`);
    $('set-music').addEventListener('change', (e) => this.cb.onSetting('musicOn', e.target.checked));
    $('set-sfx').addEventListener('change', (e) => this.cb.onSetting('sfxOn', e.target.checked));
    $('set-lang').addEventListener('change', (e) => this.cb.onLanguage(e.target.value));
  }
  showLeaderboard() {
    const t = (k) => this.i18n.t(k), s = this.storage;
    const rows = s.get('leaderboard');
    const table = rows.length
      ? `<table class="board"><tr><th>#</th><th>${t('score')}</th><th>🥐</th><th>kg</th><th>m</th><th>${t('mode')}</th><th></th></tr>${
        rows.map((r, i) => `<tr><td>${i + 1}</td><td>${r.score}</td><td>${r.beigli}</td><td>${r.massKg}</td><td>${r.distance}</td><td>${t(`mode_${r.mode}`)}</td><td>${r.date}</td></tr>`).join('')}</table>`
      : `<p>${t('noScores')}</p>`;
    const ach = ACHIEVEMENTS.map((a) => {
      const got = s.get('achievements').includes(a.id);
      return `<li class="${got ? 'got' : ''}">${got ? '🏅' : '⬜'} ${t(`ach_${a.id}`)}</li>`;
    }).join('');
    this.showPanel(t('leaderboard'), `${table}
      <h3>${t('stats')}</h3>
      <div class="stat"><span>${t('games')}</span><strong>${s.get('gamesPlayed')}</strong></div>
      <div class="stat"><span>${t('totalBeigli')}</span><strong>${s.get('totalBeigli')}</strong></div>
      <div class="stat"><span>${t('maxMass')}</span><strong>${s.get('maxMassKg').toFixed(1)} kg</strong></div>
      <div class="stat"><span>${t('longest')}</span><strong>${s.get('longestDistance')} m</strong></div>
      <h3>${t('achievements')}</h3><ul class="ach">${ach}</ul>`);
  }
}

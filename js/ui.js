// DOM UI: menus, HUD, panels, game-over screen. Game logic lives in game.js;
// UI only renders state and forwards button events through callbacks.
import { CHARACTERS, ACHIEVEMENTS } from './config.js';
import { sanitizeName, LB_MODES } from './leaderboard.js';

const $ = (id) => document.getElementById(id);
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class UI {
  constructor({ storage, i18n, callbacks, leaderboard = null }) {
    this.storage = storage; this.i18n = i18n; this.cb = callbacks;
    this.leaderboard = leaderboard; this.currentResult = null; this._submitting = false;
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
    // Tap on the dim backdrop (outside the card) also closes the panel.
    this.els.panel.addEventListener('pointerdown', (e) => {
      if (e.target === this.els.panel) this.hidePanel();
    });
    $('btn-submit-score').addEventListener('click', () => this.submitScore());
    $('go-name').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.submitScore();
    });
    $('go-name').addEventListener('pointerdown', (e) => e.stopPropagation());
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
    $('go-name-label').textContent = `🏆 ${t('playerName')}`;
    $('go-name').placeholder = t('namePlaceholder');
    $('btn-submit-score').textContent = `🏆 ${t('submitScore')}`;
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
      if (this._lastLives !== undefined && lives !== this._lastLives) { // pop on loss AND heart gain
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
  showGameOver(result) {
    const { score, beigli, massKg, distance, rankKey, isRecord, defeat, livesLost = 0 } = result;
    const t = (k) => this.i18n.t(k);
    this.currentResult = { ...result, rankTitle: t(rankKey) };
    this._submitting = false;
    $('go-name').value = this.storage.get('playerName') || '';
    $('go-submit-status').textContent = '';
    $('go-top').innerHTML = '';
    $('btn-submit-score').disabled = false;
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
    if (this.storage.get('autoSubmit') && sanitizeName(this.storage.get('playerName'))) {
      this.submitScore();
    }
  }
  // --- public leaderboard -------------------------------------------------
  _isOwn(entry) {
    const ids = this.storage.get('submittedEntryIds') || [];
    if (entry.id != null && ids.includes(entry.id)) return true;
    const runs = this.storage.get('submittedRuns') || [];
    if (entry.runId && runs.includes(entry.runId)) return true;
    const mine = sanitizeName(this.storage.get('playerName')).toLowerCase();
    return !!mine && sanitizeName(entry.name).toLowerCase() === mine;
  }
  boardTable(entries, { compact = false } = {}) {
    const t = (k) => this.i18n.t(k);
    const medal = (i) => ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;
    const rows = entries.map((e, i) => {
      const own = this._isOwn(e);
      const date = String(e.createdAt || e.date || '').slice(0, 10);
      return `<tr class="${own ? 'own' : ''}"><td>${medal(i)}</td>
        <td class="lb-name">${own ? '⭐ ' : ''}${escapeHtml(e.name)}</td>
        <td><strong>${Number(e.score) || 0}</strong></td><td>${Number(e.beigli) || 0}</td>
        <td>${(Number(e.massKg) || 0).toFixed(1)}</td><td>${Number(e.distanceM ?? e.distance) || 0}</td>
        ${compact ? '' : `<td>${escapeHtml(t(`mode_${e.mode}`))}</td><td>${escapeHtml(date)}</td>`}</tr>`;
    }).join('');
    return `<div class="board-wrap"><table class="board lb-board">
      <tr><th>#</th><th>${escapeHtml(t('playerName').split(' ')[0])}</th><th>${t('score')}</th><th>🥐</th><th>kg</th><th>m</th>
      ${compact ? '' : `<th>${t('mode')}</th><th>${t('lbDate')}</th>`}</tr>${rows}</table></div>`;
  }
  async submitScore() {
    const t = (k, v) => this.i18n.t(k, v);
    if (!this.currentResult || this._submitting || !this.leaderboard) return;
    const name = sanitizeName($('go-name').value);
    const status = $('go-submit-status');
    if (!name) { status.textContent = t('enterName'); $('go-name').focus?.(); return; }
    this.storage.set('playerName', name);
    $('go-name').value = name;
    this._submitting = true;
    $('btn-submit-score').disabled = true;
    status.textContent = `⏳ ${t('submitting')}`;
    try {
      const r = await this.leaderboard.submit(this.currentResult, name);
      if (r.status === 'submitted') {
        status.textContent = t('submitted', { rank: r.rank ?? '?' });
        const top = (r.top || []).slice(0, 5);
        $('go-top').innerHTML = top.length
          ? `<h3>🏆 ${t('lbTop')}</h3>${this.boardTable(top, { compact: true })}` : '';
      } else if (r.status === 'duplicate') {
        status.textContent = t('submitDuplicate');
      } else if (r.status === 'rejected' || r.status === 'invalid') {
        status.textContent = t('submitRejected');
        $('btn-submit-score').disabled = false;
      } else { // queued
        status.textContent = r.reason === 'no-endpoint' ? t('submitComingSoon') : t('submitQueued');
      }
    } catch {
      status.textContent = t('submitQueued');
    } finally { this._submitting = false; }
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
      <label class="setting"><span>🏆 ${t('playerName')}</span>
        <input type="text" id="set-name" maxlength="20" autocomplete="nickname"
          placeholder="${escapeHtml(t('namePlaceholder'))}"
          value="${escapeHtml(this.storage.get('playerName') || '')}"></label>
      <label class="setting"><span>📤 ${t('autoSubmit')}</span>
        <input type="checkbox" id="set-autosubmit" ${this.storage.get('autoSubmit') ? 'checked' : ''}></label>
      <label class="setting"><span>🌍 ${t('language')}</span>
        <select id="set-lang">
          <option value="hu" ${this.i18n.lang === 'hu' ? 'selected' : ''}>Magyar</option>
          <option value="en" ${this.i18n.lang === 'en' ? 'selected' : ''}>English</option>
        </select></label>`);
    $('set-music').addEventListener('change', (e) => this.cb.onSetting('musicOn', e.target.checked));
    $('set-sfx').addEventListener('change', (e) => this.cb.onSetting('sfxOn', e.target.checked));
    $('set-lang').addEventListener('change', (e) => this.cb.onLanguage(e.target.value));
    $('set-name').addEventListener('change', (e) => {
      const name = sanitizeName(e.target.value);
      e.target.value = name;
      this.cb.onSetting('playerName', name);
    });
    $('set-name').addEventListener('keydown', (e) => e.stopPropagation());
    $('set-autosubmit').addEventListener('change', (e) => this.cb.onSetting('autoSubmit', e.target.checked));
  }
  async showLeaderboard(mode = 'all') {
    const t = (k, v) => this.i18n.t(k, v), s = this.storage;
    this._lbMode = LB_MODES.includes(mode) ? mode : 'all';
    // Local list + stats + achievements (always available, offline too).
    const rows = s.get('leaderboard');
    const localTable = rows.length
      ? this.boardTable(rows.map((r) => ({ ...r, name: s.get('playerName') || '🐍' })), { compact: false })
      : `<p>${t('noScores')}</p>`;
    const ach = ACHIEVEMENTS.map((a) => {
      const got = s.get('achievements').includes(a.id);
      return `<li class="${got ? 'got' : ''}">${got ? '🏅' : '⬜'} ${t(`ach_${a.id}`)}</li>`;
    }).join('');
    const queued = (s.get('leaderboardQueue') || []).length;
    const modeOptions = ['all', ...LB_MODES].map((m) =>
      `<option value="${m}" ${m === this._lbMode ? 'selected' : ''}>${m === 'all' ? t('lbAllModes') : t(`mode_${m}`)}</option>`).join('');
    this.showPanel(`🏆 ${t('leaderboard')}`, `
      <div class="lb-controls">
        <select id="lb-mode" aria-label="${escapeHtml(t('mode'))}">${modeOptions}</select>
        <button id="lb-refresh">↻ ${t('lbRefresh')}</button>
      </div>
      <div id="lb-public"><p>${t('lbLoading')}</p></div>
      ${queued ? `<p class="submit-status">📥 ${t('lbQueued', { count: queued })}</p>` : ''}
      <h3>${t('localLeaderboard')}</h3>${localTable}
      <h3>${t('stats')}</h3>
      <div class="stat"><span>${t('games')}</span><strong>${s.get('gamesPlayed')}</strong></div>
      <div class="stat"><span>${t('totalBeigli')}</span><strong>${s.get('totalBeigli')}</strong></div>
      <div class="stat"><span>${t('maxMass')}</span><strong>${s.get('maxMassKg').toFixed(1)} kg</strong></div>
      <div class="stat"><span>${t('longest')}</span><strong>${s.get('longestDistance')} m</strong></div>
      <h3>${t('achievements')}</h3><ul class="ach">${ach}</ul>`);
    $('lb-mode').addEventListener('change', (e) => this.showLeaderboard(e.target.value));
    $('lb-refresh').addEventListener('click', () => this.showLeaderboard(this._lbMode));
    // Public list (async; failures degrade to a message, panel stays usable).
    const box = $('lb-public');
    if (!this.leaderboard || !this.leaderboard.configured) {
      box.innerHTML = `<p>${t('lbComingSoon')}</p>`;
      return;
    }
    try {
      const { entries } = await this.leaderboard.fetchTop(this._lbMode, 100);
      if (!box.isConnected && box !== $('lb-public')) return; // panel re-rendered meanwhile
      box.innerHTML = entries.length ? this.boardTable(entries) : `<p>${t('lbEmpty')}</p>`;
    } catch {
      box.innerHTML = `<p>${t('lbError')}</p>`;
    }
  }

}

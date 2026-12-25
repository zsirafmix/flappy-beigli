// Entry point: wires storage, localization, audio, UI and the game,
// and owns input (Pointer Events + keyboard, no hold-to-fly).
import { Storage } from './storage.js';
import { Localization } from './localization.js';
import { GameAudio } from './audio.js';
import { UI } from './ui.js';
import { Game } from './game.js';
import { Leaderboard } from './leaderboard.js';

const storage = new Storage();
const i18n = new Localization(storage.get('language'));
const audio = new GameAudio(storage);
const leaderboard = new Leaderboard({ storage });
let game;

const ui = new UI({
  storage, i18n, leaderboard,
  callbacks: {
    onStart: (mode) => game.start(mode),
    onRestart: () => game.start(game.mode),
    onMenu: () => game.toMenu(),
    onPause: () => game.pause(),
    onCharacter: (id) => { storage.set('selectedCharacter', id); game.setCharacter(id); audio.ensure(); audio.score(); },
    onSetting: (key, value) => { storage.set(key, value); audio.ensure(); audio.refreshMusic(); },
    onLanguage: async (lang) => {
      const next = lang || (i18n.lang === 'hu' ? 'en' : 'hu');
      await i18n.load(next);
      storage.set('language', next);
      ui.refreshTexts(); ui.hidePanel(); game.updateHud();
    },
    onFullscreen: async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.getElementById('stage').requestFullscreen();
      } catch { ui.toast('⛶ ✖'); }
    },
    onShare: async () => {
      const r = game.lastResult;
      if (!r) return;
      const text = i18n.t('shareText', { score: r.score, beigli: r.beigli, mass: r.massKg.toFixed(1) });
      const url = location.href;
      try {
        if (navigator.share) await navigator.share({ title: 'Flappy Beigli', text, url });
        else { await navigator.clipboard.writeText(`${text} ${url}`); ui.toast(i18n.t('copied')); }
      } catch { /* user cancelled share sheet */ }
    },
  },
});

game = new Game(document.getElementById('game-canvas'), { storage, i18n, audio, ui });
ui.showMenu();
// Retry any queued leaderboard submissions (offline / pre-launch results).
leaderboard.flushQueue().catch(() => { /* queue stays for next time */ });
window.addEventListener('online', () => leaderboard.flushQueue().catch(() => {}));
i18n.load(storage.get('language')).then(() => { ui.refreshTexts(); game.updateHud(); });

// --- Input: one press = one flap. Holding never auto-flies. ---
const stage = document.getElementById('stage');
let pointerHeld = false;
stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button, select, input, .panel, .menu-card, .over-card')) return;
  e.preventDefault();
  if (pointerHeld) return;
  pointerHeld = true;
  audio.ensure(); audio.startMusic();
  if (game.state === 'ready' || game.state === 'playing') game.flap();
});
window.addEventListener('pointerup', () => { pointerHeld = false; });
window.addEventListener('pointercancel', () => { pointerHeld = false; });
// Prevent scroll / zoom / selection / context menu on the play area.
stage.addEventListener('touchmove', (e) => {
  // Panels/cards must scroll natively (leaderboard list!): only the play
  // area blocks touchmove. Blocking it here was why the leaderboard list
  // could not be scrolled on phones.
  if (e.target.closest('.panel, .menu-card, .over-card')) return;
  e.preventDefault();
}, { passive: false });
stage.addEventListener('contextmenu', (e) => e.preventDefault());
stage.addEventListener('dblclick', (e) => e.preventDefault());

const heldKeys = new Set();
window.addEventListener('keydown', (e) => {
  // Typing a leaderboard name must never flap / restart the game.
  if (e.target.closest?.('input, textarea, select')) return;
  if (e.code === 'Space' || e.code === 'ArrowUp') {
    e.preventDefault();
    if (e.repeat || heldKeys.has(e.code)) return;
    heldKeys.add(e.code);
    audio.ensure(); audio.startMusic();
    if (game.state === 'ready' || game.state === 'playing') game.flap();
    else if (game.state === 'menu') game.start(ui.els.modeSelect.value);
    else if (game.state === 'over') game.start(game.mode);
  } else if (e.code === 'Escape' && !document.getElementById('panel').classList.contains('hidden')) {
    ui.hidePanel(); // Esc closes leaderboard/rules/settings panel first
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (game.state === 'playing' || game.state === 'paused') game.pause();
  } else if (e.code === 'Enter' && game.state === 'menu') {
    game.start(ui.els.modeSelect.value);
  }
});
window.addEventListener('keyup', (e) => heldKeys.delete(e.code));

// PWA: register service worker (relative path -> GitHub Pages subpath safe).
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // When a new worker takes over an already-controlled page, reload once so
  // the fresh HTML/JS actually runs (skipWaiting+clients.claim alone do not
  // re-execute already-loaded modules). Guarded against reload loops and
  // skipped on first install (no previous controller).
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    try {
      if (sessionStorage.getItem('fb-sw-reloaded')) return;
      sessionStorage.setItem('fb-sw-reloaded', '1');
    } catch { /* storage unavailable: still reload once via flag */ }
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => { /* offline is optional */ });
  });
}

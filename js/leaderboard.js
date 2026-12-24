// Public leaderboard client. Talks to a tiny PHP+SQLite endpoint on the
// owner's own hosting (see README "Nyilvános ranglista"). Design rules:
// - Empty endpoint / offline / server error NEVER breaks gameplay: the
//   submission is queued in localStorage and retried later.
// - One run = one submission (runId guard, also enforced server-side).
import { CONFIG } from './config.js';

export const LB_MODES = ['classic', 'feast', 'chaos', 'practice', 'daily'];

export function sanitizeName(raw) {
  return String(raw ?? '')
    .replace(/[<>&"'`\\]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
}

const num = (v, lo, hi) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};

// Basic plausibility: generous bounds, mirrored (tighter) on the server.
export function plausible(p) {
  if (!p || !sanitizeName(p.name)) return false;
  if (!LB_MODES.includes(p.mode)) return false;
  if (!(p.score >= 0 && p.score <= 100000)) return false;
  if (!(p.beigli >= 0 && p.beigli <= 2000)) return false;
  if (!(p.massKg >= 0.5 && p.massKg <= 200)) return false;
  if (!(p.distanceM >= 0 && p.distanceM <= 100000)) return false;
  if (!(p.durationSec >= 0 && p.durationSec <= 86400)) return false;
  // Score sources: food (<=100/beigli + stars) + 5 per obstacle (~0.6/m).
  if (p.score > 120 * p.beigli + p.distanceM + 1000) return false;
  // Scroll speed tops out ~6.6 m/s; 12 m/s leaves generous headroom.
  if (p.durationSec > 0 && p.distanceM > p.durationSec * 12 + 200) return false;
  return true;
}

export class Leaderboard {
  constructor({ storage, config = CONFIG.leaderboard, fetchFn = null } = {}) {
    this.storage = storage;
    this.config = config || { endpoint: '', enabled: true };
    this.fetchFn = fetchFn || ((...a) => fetch(...a));
  }
  get endpoint() { return String(this.config.endpoint || '').trim().replace(/\/+$/, ''); }
  get enabled() { return this.config.enabled !== false; }
  get configured() { return this.enabled && /^https?:\/\//.test(this.endpoint); }

  buildPayload(result, name) {
    return {
      name: sanitizeName(name),
      score: Math.round(num(result.score, 0, 100000)),
      beigli: Math.round(num(result.beigli, 0, 2000)),
      massKg: +num(result.massKg, 0.5, 200).toFixed(1),
      distanceM: Math.round(num(result.distance, 0, 100000)),
      mode: LB_MODES.includes(result.mode) ? result.mode : 'classic',
      rankTitle: String(result.rankTitle || '').slice(0, 40),
      durationSec: Math.round(num(result.durationSec, 0, 86400)),
      runId: String(result.runId || '').slice(0, 64),
      version: CONFIG.version || '',
      ts: Date.now(),
    };
  }

  _queue() { return this.storage.get('leaderboardQueue') || []; }
  _saveQueue(q) { this.storage.set('leaderboardQueue', q.slice(-20)); }
  _submitted() { return this.storage.get('submittedRuns') || []; }

  _enqueue(payload) {
    const q = this._queue().filter((p) => p.runId !== payload.runId);
    q.push(payload);
    this._saveQueue(q);
  }
  _markSubmitted(runId, entryId) {
    const runs = this._submitted().filter((r) => r !== runId);
    runs.push(runId);
    this.storage.set('submittedRuns', runs.slice(-50));
    if (entryId != null) {
      const ids = (this.storage.get('submittedEntryIds') || []).filter((i) => i !== entryId);
      ids.push(entryId);
      this.storage.set('submittedEntryIds', ids.slice(-50));
    }
    this._saveQueue(this._queue().filter((p) => p.runId !== runId));
  }

  async _request(url, options = {}) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    try {
      const res = await this.fetchFn(url, { ...options, signal: ctrl?.signal });
      let data = null;
      try { data = await res.json(); } catch { /* non-JSON error page */ }
      if (!res.ok || !data || data.ok !== true) {
        const err = new Error(data?.error || `http_${res.status}`);
        err.code = data?.error || `http_${res.status}`;
        err.status = res.status;
        throw err;
      }
      return data;
    } finally { if (timer) clearTimeout(timer); }
  }

  // Returns { status: 'submitted'|'queued'|'duplicate'|'invalid'|'rejected',
  //           rank?, top?, entryId?, reason? } — never throws.
  async submit(result, name) {
    const payload = this.buildPayload(result, name);
    if (!payload.name || !payload.runId || !plausible(payload)) return { status: 'invalid' };
    if (this._submitted().includes(payload.runId)) return { status: 'duplicate' };
    if (!this.configured) {
      if (this.enabled) this._enqueue(payload);
      return { status: 'queued', reason: this.enabled ? 'no-endpoint' : 'disabled' };
    }
    try {
      const data = await this._request(`${this.endpoint}?action=submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      this._markSubmitted(payload.runId, data.entryId);
      return { status: 'submitted', rank: data.rank, top: data.top || [], entryId: data.entryId };
    } catch (e) {
      // Server-side validation/profanity rejections are final; anything else
      // (offline, 5xx, rate limit) is queued for a later retry.
      if (e.status === 422) return { status: 'rejected', reason: e.code };
      this._enqueue(payload);
      return { status: 'queued', reason: e.code || 'network' };
    }
  }

  // Retry queued submissions (call on menu load / coming back online).
  async flushQueue() {
    if (!this.configured) return { sent: 0, left: this._queue().length };
    let sent = 0;
    for (const payload of [...this._queue()]) {
      if (this._submitted().includes(payload.runId)) {
        this._saveQueue(this._queue().filter((p) => p.runId !== payload.runId));
        continue;
      }
      try {
        const data = await this._request(`${this.endpoint}?action=submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        this._markSubmitted(payload.runId, data.entryId);
        sent += 1;
      } catch (e) {
        if (e.status === 422) { // permanently invalid: drop, don't retry forever
          this._saveQueue(this._queue().filter((p) => p.runId !== payload.runId));
        } else break; // still offline / rate-limited: keep the rest queued
      }
    }
    return { sent, left: this._queue().length };
  }

  // Returns { entries: [...] } or throws on network/server error.
  async fetchTop(mode = 'all', limit = 100) {
    if (!this.configured) return { entries: [], configured: false };
    const m = LB_MODES.includes(mode) ? mode : 'all';
    const data = await this._request(
      `${this.endpoint}?action=list&mode=${encodeURIComponent(m)}&limit=${Math.min(100, Math.max(1, limit))}`);
    return { entries: Array.isArray(data.entries) ? data.entries : [], configured: true };
  }
}

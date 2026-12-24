// Public leaderboard client. Backend: Supabase (Postgres + PostgREST),
// table public.scores with RLS allowing anon SELECT + INSERT only.
// The publishable key is public by design (see README "Nyilvános ranglista").
// Design rules:
// - Offline / backend error NEVER breaks gameplay: the submission is queued
//   in localStorage and retried later (flushQueue on start / 'online').
// - One run = one submission (run_id unique in DB; 409 = already submitted).
import { CONFIG } from './config.js';

export const LB_MODES = ['classic', 'feast', 'chaos', 'practice', 'daily'];

export function sanitizeName(raw) {
  return String(raw ?? '')
    .replace(/[<>&"'`\\]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20)
    .trim();
}

// Small HU/EN profanity filter (accent-folded substring match). The DB only
// checks length; this keeps obvious abuse off the public board.
const PROFANITY = [
  'fasz', 'picsa', 'kurva', 'geci', 'szar', 'baszd', 'baszni', 'seggfej',
  'buzi', 'nigger', 'fuck', 'shit', 'bitch', 'cunt', 'whore', 'porn',
];
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function isCleanName(name) {
  const folded = fold(sanitizeName(name)).replace(/[^a-z]/g, '');
  return !!folded && !PROFANITY.some((w) => folded.includes(w));
}

const num = (v, lo, hi) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};

// Plausibility pre-check, aligned with the DB check constraints so a legit
// run is never rejected by the database:
//   score  <= beigli * 130 + meters + 1000
//   meters <= duration * 15 + 100
export function plausible(p) {
  if (!p || !isCleanName(p.name)) return false;
  if (!LB_MODES.includes(p.mode)) return false;
  if (!(p.score >= 0 && p.score <= 100000)) return false;
  if (!(p.beigli >= 0 && p.beigli <= 2000)) return false;
  if (!(p.massKg >= 0.5 && p.massKg <= 200)) return false;
  if (!(p.distanceM >= 0 && p.distanceM <= 100000)) return false;
  if (!(p.durationSec >= 0 && p.durationSec <= 86400)) return false;
  if (p.score > p.beigli * 130 + p.distanceM + 1000) return false;
  if (p.distanceM > p.durationSec * 15 + 100) return false;
  return true;
}

// 4xx validation errors are final (check constraint, RLS, bad request):
// retrying would never succeed. 408/429 and 5xx/network are transient.
const isPermanent = (status) =>
  status >= 400 && status < 500 && status !== 408 && status !== 429;

export class Leaderboard {
  constructor({ storage, config = CONFIG.leaderboard, fetchFn = null } = {}) {
    this.storage = storage;
    this.config = config || { supabaseUrl: '', publishableKey: '', enabled: true };
    this.fetchFn = fetchFn || ((...a) => fetch(...a));
  }
  get baseUrl() { return String(this.config.supabaseUrl || '').trim().replace(/\/+$/, ''); }
  get enabled() { return this.config.enabled !== false; }
  get configured() {
    return this.enabled && /^https?:\/\//.test(this.baseUrl) && !!this.config.publishableKey;
  }
  get _tableUrl() { return `${this.baseUrl}/rest/v1/scores`; }
  _headers(extra = {}) {
    return {
      apikey: this.config.publishableKey,
      Authorization: `Bearer ${this.config.publishableKey}`,
      ...extra,
    };
  }

  buildPayload(result, name) {
    return {
      name: sanitizeName(name),
      score: Math.round(num(result.score, 0, 100000)),
      beigli: Math.round(num(result.beigli, 0, 2000)),
      massKg: +num(result.massKg, 0.5, 200).toFixed(1),
      distanceM: Math.round(num(result.distance, 0, 100000)),
      mode: LB_MODES.includes(result.mode) ? result.mode : 'classic',
      rankTitle: String(result.rankTitle || result.rankKey || '').slice(0, 40),
      durationSec: Math.round(num(result.durationSec, 0, 86400)),
      runId: String(result.runId || '').slice(0, 64),
      version: CONFIG.version || '',
      ts: Date.now(),
    };
  }

  // Internal payload (also the queued shape) -> public.scores row.
  _toRow(p) {
    return {
      run_id: p.runId,
      name: sanitizeName(p.name),
      score: Math.round(num(p.score, 0, 100000)),
      beigli: Math.round(num(p.beigli, 0, 2000)),
      kg: +num(p.massKg, 0.5, 200).toFixed(1),
      meters: Math.round(num(p.distanceM, 0, 100000)),
      mode: LB_MODES.includes(p.mode) ? p.mode : 'classic',
      rank_title: String(p.rankTitle || '').slice(0, 40),
      duration: Math.round(num(p.durationSec, 0, 86400)),
      version: String(p.version || CONFIG.version || '').slice(0, 20),
    };
  }

  // public.scores row -> UI entry shape.
  _fromRow(r) {
    return {
      id: r.id ?? null,
      runId: r.run_id || '',
      name: String(r.name || ''),
      score: Number(r.score) || 0,
      beigli: Number(r.beigli) || 0,
      massKg: Number(r.kg) || 0,
      distanceM: Number(r.meters) || 0,
      mode: LB_MODES.includes(r.mode) ? r.mode : 'classic',
      rankTitle: String(r.rank_title || ''),
      createdAt: String(r.created_at || ''),
      date: String(r.created_at || '').slice(0, 10),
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

  // Raw request with timeout; returns { status, data, headers }.
  // Throws only on network failure / abort.
  async _request(url, options = {}) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    try {
      const res = await this.fetchFn(url, { ...options, signal: ctrl?.signal });
      let data = null;
      try { data = await res.json(); } catch { /* empty / non-JSON body */ }
      return { status: res.status, ok: res.ok, data, headers: res.headers };
    } finally { if (timer) clearTimeout(timer); }
  }

  // POST one payload. Returns { outcome: 'inserted'|'duplicate'|'rejected',
  // entryId? } or throws { status } on transient failure.
  async _insert(payload) {
    const { status, data } = await this._request(this._tableUrl, {
      method: 'POST',
      headers: this._headers({
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      }),
      body: JSON.stringify(this._toRow(payload)),
    });
    if (status >= 200 && status < 300) {
      const row = Array.isArray(data) ? data[0] : data;
      return { outcome: 'inserted', entryId: row?.id ?? null };
    }
    if (status === 409) return { outcome: 'duplicate', entryId: null }; // run_id unique
    if (isPermanent(status)) return { outcome: 'rejected', reason: data?.code || `http_${status}` };
    const err = new Error(data?.message || `http_${status}`);
    err.status = status;
    throw err;
  }

  // Global rank: count of rows with a higher score, +1. Null on failure.
  async _fetchRank(score) {
    try {
      const { status, headers } = await this._request(
        `${this._tableUrl}?select=id&score=gt.${Math.round(num(score, 0, 100000))}`,
        { headers: this._headers({ Prefer: 'count=exact', Range: '0-0', 'Range-Unit': 'items' }) });
      if (status < 200 || status >= 300) return null;
      const range = headers?.get?.('content-range') || '';
      const total = Number(range.split('/')[1]);
      return Number.isFinite(total) ? total + 1 : null;
    } catch { return null; }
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
      const r = await this._insert(payload);
      if (r.outcome === 'rejected') return { status: 'rejected', reason: r.reason };
      // 'inserted' or 'duplicate' (409): the result is on the board either way.
      this._markSubmitted(payload.runId, r.entryId);
      const [rank, top] = await Promise.all([
        this._fetchRank(payload.score),
        this.fetchTop('all', 5).then((d) => d.entries).catch(() => []),
      ]);
      return {
        status: 'submitted', rank: rank ?? undefined, top,
        entryId: r.entryId, duplicate: r.outcome === 'duplicate',
      };
    } catch (e) {
      this._enqueue(payload);
      return { status: 'queued', reason: e.status ? `http_${e.status}` : 'network' };
    }
  }

  // Retry queued submissions (call on menu load / coming back online).
  async flushQueue() {
    if (!this.configured) return { sent: 0, left: this._queue().length };
    let sent = 0;
    for (const payload of [...this._queue()]) {
      if (this._submitted().includes(payload.runId) || !plausible(payload)) {
        // Already on the board, or can never pass validation: drop it.
        this._saveQueue(this._queue().filter((p) => p.runId !== payload.runId));
        continue;
      }
      try {
        const r = await this._insert(payload);
        if (r.outcome === 'rejected') {
          this._saveQueue(this._queue().filter((p) => p.runId !== payload.runId));
        } else {
          this._markSubmitted(payload.runId, r.entryId);
          sent += 1;
        }
      } catch { break; } // still offline / 5xx: keep the rest queued
    }
    return { sent, left: this._queue().length };
  }

  // Returns { entries: [...] } or throws on network/server error.
  async fetchTop(mode = 'all', limit = 100) {
    if (!this.configured) return { entries: [], configured: false };
    const m = LB_MODES.includes(mode) ? mode : 'all';
    const params = new URLSearchParams({
      select: 'id,run_id,name,score,beigli,kg,meters,mode,rank_title,created_at',
      order: 'score.desc,created_at.asc',
      limit: String(Math.min(100, Math.max(1, limit))),
    });
    if (m !== 'all') params.set('mode', `eq.${m}`);
    const { status, data } = await this._request(`${this._tableUrl}?${params}`, {
      headers: this._headers(),
    });
    if (status < 200 || status >= 300 || !Array.isArray(data)) {
      const err = new Error(data?.message || `http_${status}`);
      err.status = status;
      throw err;
    }
    return { entries: data.map((r) => this._fromRow(r)), configured: true };
  }
}

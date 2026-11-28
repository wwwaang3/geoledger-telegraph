import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function buildCacheKey(intent, query, params = null) {
  const normalized = JSON.stringify({
    intent: String(intent || '').trim().toUpperCase(),
    query: String(query || '').trim().toLowerCase().replace(/\s+/g, ' '),
    params: params ? Object.keys(params).sort().reduce((acc, k) => {
      acc[k] = typeof params[k] === 'string' ? params[k].trim().toLowerCase() : params[k];
      return acc;
    }, {}) : null,
  });
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export class ProvenanceCache {
  constructor(filePath, defaultTtlSeconds = 900) {
    this.filePath = filePath;
    this.defaultTtlSeconds = defaultTtlSeconds;
    this.entries = {};
    this._load();
  }

  _load() {
    try {
      if (this.filePath && fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') this.entries = parsed;
      }
    } catch {
      this.entries = {};
    }
  }

  _save() {
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.entries, null, 2) + '\n', 'utf8');
    } catch {
      // non-fatal for read-only or ephemeral test environments
    }
  }

  get(key, ttlSeconds = this.defaultTtlSeconds, nowMs = Date.now()) {
    const entry = this.entries[key];
    if (!entry) return null;
    const ageMs = nowMs - entry.cachedAtMs;
    if (ageMs < 0 || ageMs > ttlSeconds * 1000) {
      return null;
    }
    return {
      ...entry.value,
      cacheHit: true,
      cacheAgeSeconds: Math.round(ageMs / 1000),
      originalCostUsd: entry.value.costUsd || 0,
      costUsd: 0,
    };
  }

  set(key, value, nowMs = Date.now()) {
    if (!value || value.error) return;
    this.entries[key] = {
      cachedAtMs: nowMs,
      cachedAt: new Date(nowMs).toISOString(),
      value,
    };
    this._save();
  }

  stats(nowMs = Date.now(), ttlSeconds = this.defaultTtlSeconds) {
    const keys = Object.keys(this.entries);
    const fresh = keys.filter((k) => nowMs - this.entries[k].cachedAtMs <= ttlSeconds * 1000);
    return { totalEntries: keys.length, freshEntries: fresh.length, ttlSeconds };
  }
}

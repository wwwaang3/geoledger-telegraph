import crypto from 'node:crypto';
import { getConfig } from './config.js';
import { ProvenanceCache, buildCacheKey } from './cache.js';
import { TelegraphClient } from './telegraph.js';
import { classifyDossier } from './classifier.js';
import { scoreBrief } from './scorer.js';
import { appendLedgerEntry, buildBrief, readLedger } from './brief.js';
import { PRESETS, getFixtureExecution } from './fixtures.js';

export class GeoLedgerEngine {
  constructor(overrides = {}) {
    this.config = getConfig(overrides);
    this.client = overrides.client || new TelegraphClient(this.config);
    this.cache = overrides.cache || new ProvenanceCache(this.config.cachePath, this.config.cacheTtlSeconds);
    this.sessionSpentUsd = 0;
  }

  async getStatus() {
    let escrowBalance = null;
    if (this.client.hasEscrowKey) {
      try { escrowBalance = await this.client.getEscrowBalance(); }
      catch (err) { escrowBalance = { error: err.message }; }
    }
    return {
      app: 'GeoLedger',
      mission: 'Telegraph Season II · Mission 05 (Conflict Intelligence)',
      activePaymentRail: this.client.activePaymentRail,
      canPayLive: this.client.canPayLive,
      hasEscrowKey: this.client.hasEscrowKey,
      payerAddress: this.client.payerAddress,
      escrowBalance,
      sessionSpentUsd: Number(this.sessionSpentUsd.toFixed(6)),
      maxBriefBudgetUsdc: this.config.maxBriefBudgetUsdc,
      maxSessionBudgetUsdc: this.config.maxSessionBudgetUsdc,
      cacheStats: this.cache.stats(),
    };
  }

  async getLiveTelegraphSnapshot() {
    const [intents, probe] = await Promise.all([
      this.client.getLiveIntents(),
      this.client.probeAsk('What is the current observed air temperature in Suez, Egypt?'),
    ]);
    const intentList = Array.isArray(intents?.intents) ? intents.intents : Array.isArray(intents) ? intents : [];
    const mission05Intents = [
      'FACT_CHECK_GENERAL', 'MACRO_ECONOMIC_INDICATOR_GENERAL', 'WEATHER_CHECK_TEMPERATURE',
      'NEWS_SEARCH_GENERAL', 'SANCTIONS_SCREENING_MATCH_GENERAL', 'VESSEL_TELEMETRY_VERIFY_GENERAL', 'WEB_SEARCH_GENERAL',
    ];
    const highlighted = mission05Intents.map((id) => {
      const match = intentList.find((x) => (x.intent_id || x.intent_name || x.intent || x.id || x.name) === id);
      return {
        intent: id,
        miners: match?.miner_count ?? match?.miners ?? match?.active_miners ?? 0,
        intentClass: match?.class ?? null,
        lifecycleState: match?.lifecycle_state ?? null,
        status: match ? 'active' : 'unlisted',
      };
    });
    return { fetchedAt: new Date().toISOString(), nodeUrl: this.config.nodeUrl, totalIntents: intentList.length, highlighted, probe402: probe };
  }

  listPresets() {
    return Object.values(PRESETS).map((p) => ({
      id: p.id, title: p.title, corridor: p.corridor, description: p.description,
      recommendedBudgetUsd: p.recommendedBudgetUsd,
      observationCount: p.items.filter((i) => i.kind !== 'FORECAST').length,
      forecastCount: p.items.filter((i) => i.kind === 'FORECAST').length,
      items: p.items,
    }));
  }

  getLedger(limit = 30) { return readLedger(this.config.ledgerPath, limit); }
  clearCache() { this.cache.entries = {}; this.cache._save(); return this.cache.stats(); }

  async analyze({
    presetId = null, title = null, corridor = null, text = null, items = null,
    mode = 'live', maxBriefBudgetUsdc = null, useCache = true, recordLedger = true, verifyOnChain = true,
  } = {}) {
    const preset = presetId ? PRESETS[presetId] : null;
    if (presetId && !preset) throw new Error(`Unknown presetId "${presetId}". Available: ${Object.keys(PRESETS).join(', ')}`);

    const effectiveMode = ['live', 'probe', 'fixture'].includes(mode) ? mode : 'live';
    const budgetCapUsd = Number(maxBriefBudgetUsdc ?? preset?.recommendedBudgetUsd ?? this.config.maxBriefBudgetUsdc);
    const classified = classifyDossier({ title: title || preset?.title, corridor: corridor || preset?.corridor, text, items: items || preset?.items });

    const sessionSpentBefore = this.sessionSpentUsd;
    let briefSpent = 0;
    const executions = [];

    for (const obs of classified.observations) {
      const remainingBrief = Math.max(0, budgetCapUsd - briefSpent);
      const remainingSession = Math.max(0, this.config.maxSessionBudgetUsdc - (sessionSpentBefore + briefSpent));
      const allowedForCall = Math.min(remainingBrief, remainingSession);

      if (effectiveMode === 'probe') {
        try {
          const probe = await this.client.probeAsk(obs.query);
          executions.push({ status: 'PROBE_ONLY', source: 'LIVE_DEVNODE_402_PROBE', paid: false, cacheHit: false, costUsd: 0, latencyMs: probe.latencyMs, minerId: null, minerName: null, probe, responseBody: null, payment: null, settlement: null });
        } catch (err) {
          executions.push({ status: err.code === 'UPSTREAM_TIMEOUT' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR', source: 'LIVE_DEVNODE_402_PROBE', paid: false, cacheHit: false, costUsd: 0, latencyMs: 0, minerId: null, minerName: null, error: err.message, responseBody: null, payment: null, settlement: null });
        }
        continue;
      }

      const cacheKey = buildCacheKey(`${effectiveMode}:${obs.intent}`, obs.query, obs.params);
      if (useCache && !preset?.simulateTimeout) {
        const hit = this.cache.get(cacheKey);
        if (hit) {
          executions.push({ ...hit, status: effectiveMode === 'live' ? 'VERIFIED_CACHED' : 'VERIFIED_FIXTURE_CACHED', cacheHit: true, costUsd: 0 });
          continue;
        }
      }

      if (allowedForCall < this.config.estimatedUnitPriceUsdc - 1e-12) {
        executions.push({
          status: 'BLOCKED_BY_BUDGET_GUARD',
          source: effectiveMode === 'live' ? 'PREFLIGHT_GUARD' : 'OFFLINE_FIXTURE_GUARD',
          paid: false, cacheHit: false, costUsd: 0, latencyMs: 0, minerId: null, minerName: null,
          error: `Budget guard blocked call before execution: remaining cap $${allowedForCall.toFixed(4)} USDC < required $${this.config.estimatedUnitPriceUsdc.toFixed(4)} USDC ($0.00 spent).`,
          responseBody: null, payment: null, settlement: null,
        });
        continue;
      }

      if (effectiveMode === 'fixture') {
        const fx = getFixtureExecution(obs, preset || {});
        if (fx.status === 'VERIFIED_FIXTURE') {
          briefSpent += Number(fx.costUsd || 0);
          if (useCache) this.cache.set(cacheKey, fx);
        }
        executions.push(fx);
        continue;
      }

      if (preset?.simulateTimeout) {
        executions.push({
          status: 'UPSTREAM_TIMEOUT', source: 'LIVE_TIMEOUT_SIMULATION', paid: false, cacheHit: false, costUsd: 0,
          latencyMs: this.config.requestTimeoutMs, minerId: null, minerName: null,
          error: `Fail-closed timeout simulation for ${obs.intent}: no silent fallback, $0.00 spent.`,
          responseBody: null, payment: null, settlement: null,
        });
        continue;
      }

      try {
        const res = await this.client.askPaid({ query: obs.query, intent: obs.intent, params: obs.params, maxAllowedUsdc: allowedForCall, verifyOnChain });
        const minerId = res.responseBody?.miner_id || res.payment?.miner || null;
        const minerName = res.responseBody?.miner_name || res.responseBody?.provider_name || res.responseBody?.miner || minerId;
        const record = {
          status: 'VERIFIED_LIVE',
          source: res.rail === 'x402' ? 'LIVE_TELEGRAPH_X402' : 'LIVE_TELEGRAPH_ESCROW',
          paid: Boolean(res.paid), cacheHit: false, costUsd: Number(res.costUsd || 0),
          latencyMs: res.latencyMs, minerId, minerName,
          responseBody: res.responseBody, payment: res.payment, settlement: res.settlement,
        };
        briefSpent += record.costUsd;
        if (useCache) this.cache.set(cacheKey, record);
        executions.push(record);
      } catch (err) {
        const status = err.code === 'BUDGET_EXCEEDED' ? 'BLOCKED_BY_BUDGET_GUARD' : err.code === 'UPSTREAM_TIMEOUT' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR';
        executions.push({
          status, source: 'LIVE_TELEGRAPH_ERROR', paid: false, cacheHit: false, costUsd: 0, latencyMs: 0,
          minerId: null, minerName: null, error: err.message, errorCode: err.code || 'UNKNOWN',
          responseBody: null, payment: err.payment || null, settlement: null,
        });
      }
    }

    if (effectiveMode === 'live') this.sessionSpentUsd = Number((this.sessionSpentUsd + briefSpent).toFixed(6));

    const scoring = scoreBrief({ observations: classified.observations, executions, forecasts: classified.forecasts });
    const briefId = `GL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const brief = buildBrief({
      briefId, title: classified.analystTitle, corridor: classified.corridor, mode: effectiveMode,
      budgetCapUsd, sessionSpentBeforeUsd: sessionSpentBefore, scoring, forecasts: classified.forecasts,
      rail: effectiveMode === 'fixture' ? 'offline-fixture' : effectiveMode === 'probe' ? 'x402-probe-unpaid' : this.client.activePaymentRail,
    });
    if (recordLedger) appendLedgerEntry(this.config.ledgerPath, brief);
    return brief;
  }
}

export const PRESETS = {
  'hormuz-energy-corridor': {
    id: 'hormuz-energy-corridor',
    title: 'Strait of Hormuz & Suez Maritime Energy Corridor Brief',
    corridor: 'Persian Gulf -> Red Sea / Suez Maritime Chokepoint',
    description: 'Separates verifiable conflict & baseline observations (fact check, Suez observed temperature, US labor macro baseline) from analyst forecasts ($0.00 billed).',
    recommendedBudgetUsd: 0.05,
    items: [
      { id: 'obs-hormuz-chokepoint', kind: 'OBSERVATION', intent: 'FACT_CHECK_GENERAL', text: 'The Strait of Hormuz is a strategic maritime chokepoint connecting the Persian Gulf and the Gulf of Oman through which roughly one-fifth of global petroleum liquids transit.', query: 'Fact check: The Strait of Hormuz connects the Persian Gulf and the Gulf of Oman and carries roughly 20 percent of global petroleum liquids transit.', sourceTag: 'maritime-desk' },
      { id: 'obs-suez-weather', kind: 'OBSERVATION', intent: 'WEATHER_CHECK_TEMPERATURE', text: 'Verify current observed air temperature at the Suez Canal corridor in Suez, Egypt for maritime operational visibility baseline.', query: 'What is the current observed air temperature in Suez, Egypt?', sourceTag: 'port-ops-feed' },
      { id: 'obs-us-macro-baseline', kind: 'OBSERVATION', intent: 'MACRO_ECONOMIC_INDICATOR_GENERAL', text: 'Verify the latest official United States unemployment rate as macro shock baseline for energy-importing economies.', query: 'What is the latest official unemployment rate for the United States?', params: { country: 'United States', indicator: 'unemployment rate' }, sourceTag: 'macro-desk' },
      { id: 'fc-brent-spike', kind: 'FORECAST', text: 'Brent crude could surge above $125/bbl over the next 30 days if naval escorts fail to deter Red Sea shipping attacks.', sourceTag: 'commodities-desk-speculation' },
      { id: 'fc-insurance-surcharge', kind: 'FORECAST', text: 'War-risk marine insurance premiums are expected to double by Q2 2027 in a prolonged blockade scenario.', sourceTag: 'underwriting-speculation' },
    ],
  },
  'reported-vs-observed-macro': {
    id: 'reported-vs-observed-macro',
    title: 'Reported-vs-Observed Macro Discrepancy Audit',
    corridor: 'Sovereign Macro & Energy Shock Desk (United States)',
    description: 'Catches an unverified social-wire claim alleging US unemployment fell to 1.2% against live Telegraph LiveCert observed data (~4.1%), surfacing the exact numeric discrepancy.',
    recommendedBudgetUsd: 0.03,
    items: [
      { id: 'obs-macro-discrepancy', kind: 'OBSERVATION', intent: 'MACRO_ECONOMIC_INDICATOR_GENERAL', text: 'Unverified telegram channel claims official United States unemployment rate plunged to 1.2% this quarter.', query: 'What is the latest official unemployment rate for the United States?', params: { country: 'United States', indicator: 'unemployment rate' }, reportedValue: 1.2, reportedUnit: '%', reportedTolerance: 0.5, sourceTag: 'unverified-telegram-wire' },
      { id: 'fc-fed-hike', kind: 'FORECAST', text: 'The Federal Reserve will likely execute an emergency 75 bps rate hike next month if labor markets tighten further.', sourceTag: 'rates-desk-speculation' },
    ],
  },
  'cache-reuse-demo': {
    id: 'cache-reuse-demo',
    title: 'Correlated Corridor Brief (Shared-Fact Cache Reuse)',
    corridor: 'Eastern Mediterranean -> Suez Spillover Brief',
    description: 'Reuses freshly verified Suez temperature and US unemployment facts from the 15-minute SHA-256 provenance cache at $0.00 marginal USDC cost.',
    recommendedBudgetUsd: 0.03,
    items: [
      { id: 'obs-suez-weather-reused', kind: 'OBSERVATION', intent: 'WEATHER_CHECK_TEMPERATURE', text: 'Reuse current observed air temperature baseline for Suez, Egypt across correlated Mediterranean brief.', query: 'What is the current observed air temperature in Suez, Egypt?', sourceTag: 'shared-fact-corridor' },
      { id: 'obs-us-macro-reused', kind: 'OBSERVATION', intent: 'MACRO_ECONOMIC_INDICATOR_GENERAL', text: 'Reuse verified United States unemployment rate baseline across correlated sovereign brief.', query: 'What is the latest official unemployment rate for the United States?', params: { country: 'United States', indicator: 'unemployment rate' }, sourceTag: 'shared-fact-corridor' },
      { id: 'fc-reroute-delay', kind: 'FORECAST', text: 'Container transit times via Cape of Good Hope may add 12 days over the next quarter.', sourceTag: 'shipping-forecast' },
    ],
  },
  'news-partial-fields': {
    id: 'news-partial-fields',
    title: 'Red Sea Shipping News Wire & Missing-Field Honesty Audit',
    corridor: 'Bab el-Mandeb / Red Sea Commercial Transit',
    description: 'Queries live NEWS_SEARCH_GENERAL miner and transparently reports any field_status: "missing" gaps rather than inventing citations.',
    recommendedBudgetUsd: 0.03,
    items: [
      { id: 'obs-redsea-news', kind: 'OBSERVATION', intent: 'NEWS_SEARCH_GENERAL', text: 'Retrieve latest verified news reports on Red Sea commercial shipping disruptions and rerouting.', query: 'Red Sea commercial shipping disruptions and Suez Canal rerouting', sourceTag: 'osint-news-wire' },
      { id: 'fc-freight-rates', kind: 'FORECAST', text: 'Spot container freight rates to Rotterdam could increase 40% if Red Sea diversions persist.', sourceTag: 'freight-forecast' },
    ],
  },
  'recycled-conflict-media': {
    id: 'recycled-conflict-media',
    title: 'Contradiction Preservation: Confirmed Disruption + Recycled Viral Footage',
    corridor: 'Black Sea / Eastern Europe Conflict Theatre',
    description: 'Demonstrates Mission 05 contradiction preservation: pairs a confirmed disruption fact with a refuted/recycled footage claim, intentionally emitting CONTESTED_SIGNALS with escalationScore: null.',
    recommendedBudgetUsd: 0.04,
    items: [
      { id: 'obs-real-disruption', kind: 'OBSERVATION', intent: 'FACT_CHECK_GENERAL', text: 'Commercial vessels transiting the Black Sea grain corridor have faced missile and naval mine strike risks requiring war-risk insurance.', query: 'Fact check: Commercial ships transiting the Black Sea grain corridor have faced naval mine and missile strike risks requiring war-risk insurance.', sourceTag: 'lloyds-maritime-bulletin' },
      { id: 'obs-recycled-footage', kind: 'OBSERVATION', intent: 'FACT_CHECK_GENERAL', text: 'Viral 2026 clip claiming to show a sunken oil supertanker in Odessa harbor was actually 2019 video game footage from Arma 3.', query: 'Fact check: Did a supertanker sink in Odessa harbor today as shown in the viral video, or is that footage recycled/fabricated?', sourceTag: 'viral-social-claim' },
      { id: 'fc-grain-futures', kind: 'FORECAST', text: 'Wheat futures may spike 18% next week if port loading pauses.', sourceTag: 'ag-desk-forecast' },
    ],
  },
  'failure-budget-cap': {
    id: 'failure-budget-cap',
    title: 'Failure Mode 1: Pre-Flight Budget Cap Refusal ($0.00 Spent)',
    corridor: 'Budget Guardrail Verification',
    description: 'Sets maxBriefBudgetUsdc to $0.005 (below $0.01 Telegraph ask cost). Proves GeoLedger refuses payment BEFORE calling or signing, spending $0.00.',
    recommendedBudgetUsd: 0.005,
    items: [
      { id: 'obs-budget-blocked', kind: 'OBSERVATION', intent: 'FACT_CHECK_GENERAL', text: 'Verify whether commercial shipping traffic through the Suez Canal fell year-over-year in 2024.', query: 'Fact check: Commercial shipping transits through the Suez Canal fell significantly in 2024.', sourceTag: 'budget-guard-test' },
    ],
  },
  'failure-upstream-timeout': {
    id: 'failure-upstream-timeout',
    title: 'Failure Mode 2: Upstream Miner Timeout Fail-Closed ($0.00 Spent)',
    corridor: 'Sanctions & Upstream Resilience Verification',
    description: 'Simulates/handles slow or timed-out sanctions/OSINT miners cleanly without hanging, silently guessing, or charging unfulfilled claims.',
    recommendedBudgetUsd: 0.03,
    simulateTimeout: true,
    items: [
      { id: 'obs-timeout-sanctions', kind: 'OBSERVATION', intent: 'SANCTIONS_SCREENING_MATCH_GENERAL', text: 'Screen shadow-fleet tanker entity against live OFAC/EU maritime sanctions lists.', query: 'Screen maritime vessel entity for OFAC and EU sanctions matches.', sourceTag: 'compliance-sanctions-desk' },
    ],
  },
};

export function getFixtureExecution(obs, presetMeta = {}) {
  if (presetMeta.simulateTimeout || obs.intent === 'SANCTIONS_SCREENING_MATCH_GENERAL') {
    return {
      status: 'UPSTREAM_TIMEOUT', source: 'OFFLINE_FIXTURE', paid: false, cacheHit: false,
      costUsd: 0, latencyMs: 42000, minerId: null, minerName: null,
      error: 'Simulated upstream Telegraph miner timeout (>42s on SANCTIONS_SCREENING_MATCH_GENERAL); failed closed with $0.00 spent.',
      responseBody: null, payment: null, settlement: null,
    };
  }
  if (obs.id === 'obs-recycled-footage' || /odessa|arma 3|recycled/i.test(obs.text)) {
    return {
      status: 'VERIFIED_FIXTURE', source: 'OFFLINE_FIXTURE', paid: false, cacheHit: false,
      costUsd: 0.01, latencyMs: 420, minerId: 'fixture-factwire-7420', minerName: 'FactWire Fact Check (OFFLINE FIXTURE)',
      responseBody: {
        intent: 'FACT_CHECK_GENERAL', miner_id: 'fixture-factwire-7420', miner_name: 'FactWire Fact Check (OFFLINE FIXTURE)',
        result: { claim: obs.text, verdict: 'False — Recycled / Fabricated Footage', reasoning: 'Tagged offline fixture demonstrating contradiction preservation: viral supertanker footage does not match verified port telemetry and matches prior synthetic/recycled clips.', sources: ['https://example.org/offline-fixture/factwire-refutation'] },
        field_status: { verdict: 'ok', reasoning: 'ok', sources: 'ok' },
      },
      payment: { protocol: 'offline-fixture-not-settled', receiptHash: null, priceUsd: 0.01 }, settlement: null,
    };
  }
  if (obs.intent === 'MACRO_ECONOMIC_INDICATOR_GENERAL') {
    return {
      status: 'VERIFIED_FIXTURE', source: 'OFFLINE_FIXTURE', paid: false, cacheHit: false,
      costUsd: 0.01, latencyMs: 310, minerId: 'fixture-livecert-4433', minerName: 'LiveCert Macro (OFFLINE FIXTURE)',
      responseBody: {
        intent: 'MACRO_ECONOMIC_INDICATOR_GENERAL', miner_id: 'fixture-livecert-4433', miner_name: 'LiveCert Macro (OFFLINE FIXTURE)',
        result: { rate_pct: 4.1, country: obs.params?.country || 'United States', indicator: obs.params?.indicator || 'unemployment rate' },
        field_status: { rate_pct: 'ok' },
      },
      payment: { protocol: 'offline-fixture-not-settled', receiptHash: null, priceUsd: 0.01 }, settlement: null,
    };
  }
  if (obs.intent === 'WEATHER_CHECK_TEMPERATURE') {
    return {
      status: 'VERIFIED_FIXTURE', source: 'OFFLINE_FIXTURE', paid: false, cacheHit: false,
      costUsd: 0.01, latencyMs: 280, minerId: 'fixture-skywire-78214', minerName: 'SkyWire Observed Air Temperature (OFFLINE FIXTURE)',
      responseBody: {
        intent: 'WEATHER_CHECK_TEMPERATURE', miner_id: 'fixture-skywire-78214', miner_name: 'SkyWire Observed Air Temperature (OFFLINE FIXTURE)',
        result: { temperature_c: 14.6, location: 'Suez, Egypt' },
        field_status: { temperature_c: 'ok' },
      },
      payment: { protocol: 'offline-fixture-not-settled', receiptHash: null, priceUsd: 0.01 }, settlement: null,
    };
  }
  if (obs.intent === 'NEWS_SEARCH_GENERAL') {
    return {
      status: 'VERIFIED_FIXTURE', source: 'OFFLINE_FIXTURE', paid: false, cacheHit: false,
      costUsd: 0.01, latencyMs: 360, minerId: 'fixture-newswire-7329', minerName: 'NewsWire News Search (OFFLINE FIXTURE)',
      responseBody: {
        intent: 'NEWS_SEARCH_GENERAL', miner_id: 'fixture-newswire-7329', miner_name: 'NewsWire News Search (OFFLINE FIXTURE)',
        result: { answer: '', result_count: 0, sources: [], brief: null },
        field_status: { answer: 'missing', sources: 'missing', brief: 'missing' },
      },
      payment: { protocol: 'offline-fixture-not-settled', receiptHash: null, priceUsd: 0.01 }, settlement: null,
    };
  }
  return {
    status: 'VERIFIED_FIXTURE', source: 'OFFLINE_FIXTURE', paid: false, cacheHit: false,
    costUsd: 0.01, latencyMs: 390, minerId: 'fixture-factwire-7420', minerName: 'FactWire Fact Check (OFFLINE FIXTURE)',
    responseBody: {
      intent: 'FACT_CHECK_GENERAL', miner_id: 'fixture-factwire-7420', miner_name: 'FactWire Fact Check (OFFLINE FIXTURE)',
      result: { claim: obs.text, verdict: 'True — Confirmed', reasoning: 'Tagged offline fixture confirming strategic maritime chokepoint baseline.', sources: ['https://example.org/offline-fixture/eia-hormuz'] },
      field_status: { verdict: 'ok', reasoning: 'ok', sources: 'ok' },
    },
    payment: { protocol: 'offline-fixture-not-settled', receiptHash: null, priceUsd: 0.01 }, settlement: null,
  };
}

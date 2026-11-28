import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ethers } from 'ethers';
import { classifyDossier } from '../src/classifier.js';
import { ProvenanceCache, buildCacheKey } from '../src/cache.js';
import { GeoLedgerEngine } from '../src/engine.js';
import { createGeoLedgerServer } from '../src/server.js';
import { decodePaymentRequired, signX402Payment } from '../src/x402.js';

function tmpPaths() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geoledger-test-'));
  return {
    dir,
    ledgerPath: path.join(dir, 'ledger.jsonl'),
    cachePath: path.join(dir, 'cache.json'),
  };
}

test('1. Classifier strictly separates verifiable observations from $0.00 forecasts', () => {
  const result = classifyDossier({
    corridor: 'Red Sea -> Suez',
    text: [
      'Unverified wire claims official United States unemployment rate dropped to 1.2% this quarter.',
      'Current observed air temperature in Suez, Egypt is 15 degrees Celsius.',
      'Brent crude could surge above $120/bbl over the next 30 days if escorts fail.',
      'Analysts expect marine war-risk insurance premiums to double by Q2 2027.',
    ].join('\n'),
  });

  assert.equal(result.observations.length, 2);
  assert.equal(result.forecasts.length, 2);
  assert.equal(result.observations[0].intent, 'MACRO_ECONOMIC_INDICATOR_GENERAL');
  assert.equal(result.observations[0].reportedValue, 1.2);
  assert.equal(result.observations[1].intent, 'WEATHER_CHECK_TEMPERATURE');
  assert.ok(result.forecasts.every((f) => f.quarantined === true && f.costUsd === 0));
});

test('2. ProvenanceCache reuses fresh facts at $0.00 marginal cost and expires after TTL', () => {
  const { dir, cachePath } = tmpPaths();
  try {
    const cache = new ProvenanceCache(cachePath, 60);
    const key = buildCacheKey('live:MACRO_ECONOMIC_INDICATOR_GENERAL', 'US unemployment?', {
      country: 'United States',
      indicator: 'unemployment rate',
    });
    cache.set(key, { status: 'VERIFIED_LIVE', costUsd: 0.01, minerId: '4433' }, 1_000_000);

    const hit = cache.get(key, 60, 1_030_000);
    assert.ok(hit);
    assert.equal(hit.cacheHit, true);
    assert.equal(hit.costUsd, 0);
    assert.equal(hit.originalCostUsd, 0.01);
    assert.equal(hit.cacheAgeSeconds, 30);

    const expired = cache.get(key, 60, 1_065_000);
    assert.equal(expired, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('3. Reported-vs-Observed numeric macro discrepancy is flagged with exact delta', async () => {
  const { dir, ledgerPath, cachePath } = tmpPaths();
  try {
    const engine = new GeoLedgerEngine({ ledgerPath, cachePath });
    const brief = await engine.analyze({
      presetId: 'reported-vs-observed-macro',
      mode: 'fixture',
    });

    assert.equal(brief.assessment.posture, 'HIGH_DISCREPANCY_ALERT');
    assert.equal(brief.assessment.counts.discrepancies, 1);
    assert.equal(brief.forecasts.length, 1);
    assert.equal(brief.paymentSummary.forecastSpendUsd, 0);
    const obs = brief.observations[0];
    assert.equal(obs.evaluation.assessment, 'REPORTED_VS_OBSERVED_DISCREPANCY');
    assert.equal(obs.evaluation.discrepancy.reported, 1.2);
    assert.equal(obs.evaluation.discrepancy.observed, 4.1);
    assert.equal(obs.evaluation.discrepancy.delta, 2.9);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('4. Shared-fact cache reuse saves 100% marginal cost across correlated corridor briefs', async () => {
  const { dir, ledgerPath, cachePath } = tmpPaths();
  try {
    const engine = new GeoLedgerEngine({ ledgerPath, cachePath });
    const first = await engine.analyze({
      presetId: 'hormuz-energy-corridor',
      mode: 'fixture',
    });
    assert.equal(first.paymentSummary.totalCostUsd, 0.03);
    assert.equal(first.paymentSummary.cacheHits, 0);

    const second = await engine.analyze({
      presetId: 'cache-reuse-demo',
      mode: 'fixture',
    });
    assert.equal(second.paymentSummary.totalCostUsd, 0);
    assert.equal(second.paymentSummary.cacheHits, 2);
    assert.equal(second.paymentSummary.cacheSavingsUsd, 0.02);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('5. Contradiction preservation withholds escalationScore on mixed confirmed + recycled media', async () => {
  const { dir, ledgerPath, cachePath } = tmpPaths();
  try {
    const engine = new GeoLedgerEngine({ ledgerPath, cachePath });
    const brief = await engine.analyze({
      presetId: 'recycled-conflict-media',
      mode: 'fixture',
    });

    assert.equal(brief.assessment.posture, 'CONTESTED_SIGNALS');
    assert.equal(brief.assessment.escalationScore, null);
    assert.ok(brief.assessment.contradictions.length >= 1);
    assert.equal(brief.assessment.counts.confirmedEscalations, 1);
    assert.equal(brief.assessment.counts.refuted, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('6. Pre-flight budget guard blocks overspend BEFORE calling Telegraph ($0.00 spent)', async () => {
  const { dir, ledgerPath, cachePath } = tmpPaths();
  try {
    const engine = new GeoLedgerEngine({ ledgerPath, cachePath });
    const brief = await engine.analyze({
      presetId: 'failure-budget-cap',
      mode: 'live',
      maxBriefBudgetUsdc: 0.005,
    });

    assert.equal(brief.assessment.posture, 'INSUFFICIENT_EVIDENCE');
    assert.equal(brief.assessment.escalationScore, null);
    assert.equal(brief.paymentSummary.totalCostUsd, 0);
    assert.equal(brief.observations[0].execution.status, 'BLOCKED_BY_BUDGET_GUARD');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('7. Upstream timeout & missing fields fail closed honestly without fabricating data', async () => {
  const { dir, ledgerPath, cachePath } = tmpPaths();
  try {
    const engine = new GeoLedgerEngine({ ledgerPath, cachePath });
    const timeoutBrief = await engine.analyze({
      presetId: 'failure-upstream-timeout',
      mode: 'fixture',
    });
    assert.equal(timeoutBrief.observations[0].execution.status, 'UPSTREAM_TIMEOUT');
    assert.equal(timeoutBrief.paymentSummary.totalCostUsd, 0);
    assert.equal(timeoutBrief.assessment.evidenceCompletenessPct, 0);

    const partialBrief = await engine.analyze({
      presetId: 'news-partial-fields',
      mode: 'fixture',
    });
    assert.equal(partialBrief.observations[0].evaluation.assessment, 'PARTIAL_MISSING_FIELDS');
    assert.ok(partialBrief.observations[0].evaluation.missingFields.includes('sources'));
    assert.equal(partialBrief.assessment.posture, 'PARTIAL_EVIDENCE');
    assert.equal(partialBrief.assessment.escalationScore, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('8. x402 v2 EIP-3009 signer enforces cap and produces verifiable signature', async () => {
  const wallet = ethers.Wallet.createRandom();
  const sampleChallenge = {
    x402Version: 2,
    accepts: [
      {
        scheme: 'exact',
        network: 'eip155:84532',
        amount: '10000',
        asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
        payTo: '0x1111111111111111111111111111111111111111',
        maxTimeoutSeconds: 60,
        extra: { name: 'USDC', version: '2' },
      },
    ],
  };

  const b64 = Buffer.from(JSON.stringify(sampleChallenge)).toString('base64');
  const decoded = decodePaymentRequired(b64);
  assert.equal(decoded.x402Version, 2);

  await assert.rejects(
    () => signX402Payment({ challenge: decoded, wallet, chainId: 84532, maxAllowedUsdc: 0.005 }),
    (err) => err.code === 'BUDGET_EXCEEDED',
  );

  const signed = await signX402Payment({ challenge: decoded, wallet, chainId: 84532, maxAllowedUsdc: 0.02 });
  assert.equal(signed.priceUsd, 0.01);
  const parsedHeader = JSON.parse(Buffer.from(signed.header, 'base64').toString('utf8'));
  assert.equal(parsedHeader.payload.authorization.from, wallet.address);
});

test('9. HTTP server serves UI, presets, analyze API, and persistent JSONL audit ledger', async () => {
  const { dir, ledgerPath, cachePath } = tmpPaths();
  const { server } = createGeoLedgerServer({ ledgerPath, cachePath, anjomanApiKey: '', agentPrivateKey: '' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(await htmlRes.text(), /GeoLedger/);

    const analyzeRes = await fetch(`${base}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presetId: 'reported-vs-observed-macro', mode: 'fixture' }),
    });
    assert.equal(analyzeRes.status, 200);
    const brief = await analyzeRes.json();
    assert.equal(brief.assessment.posture, 'HIGH_DISCREPANCY_ALERT');
    assert.ok(brief.digestSha256 && brief.digestSha256.length === 64);

    const ledgerRes = await fetch(`${base}/api/ledger`);
    const ledger = await ledgerRes.json();
    assert.equal(ledger.entries.length, 1);
    assert.equal(ledger.entries[0].briefId, brief.briefId);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

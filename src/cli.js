#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { GeoLedgerEngine } from './engine.js';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

function writeOut(outPath, payload) {
  if (!outPath) return;
  const resolved = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Saved output to ${resolved}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'help';
  const engine = new GeoLedgerEngine();

  if (cmd === 'probe') {
    const snap = await engine.getLiveTelegraphSnapshot();
    console.log(JSON.stringify(snap, null, 2));
    writeOut(args.out, snap);
    return;
  }

  if (cmd === 'presets') {
    const mode = args.mode || 'fixture';
    const list = engine.listPresets();
    if (args.list) {
      console.log(JSON.stringify(list, null, 2));
      return;
    }
    const results = [];
    for (const p of list) {
      const brief = await engine.analyze({
        presetId: p.id, mode,
        useCache: args['no-cache'] ? false : true,
        recordLedger: false,
      });
      results.push({
        presetId: p.id, briefId: brief.briefId, mode: brief.mode,
        posture: brief.assessment.posture,
        escalationScore: brief.assessment.escalationScore,
        completenessPct: brief.assessment.evidenceCompletenessPct,
        totalCostUsd: brief.paymentSummary.totalCostUsd,
        cacheHits: brief.paymentSummary.cacheHits,
        cacheSavingsUsd: brief.paymentSummary.cacheSavingsUsd,
        quarantinedForecasts: brief.forecasts.length,
        contradictions: brief.assessment.contradictions.length,
      });
    }
    console.table(results);
    writeOut(args.out, results);
    return;
  }

  if (cmd === 'analyze') {
    const brief = await engine.analyze({
      presetId: args.preset || null,
      title: args.title || null,
      corridor: args.corridor || null,
      text: args.text || null,
      mode: args.mode || 'live',
      maxBriefBudgetUsdc: args.budget ? Number(args.budget) : null,
      useCache: args['no-cache'] ? false : true,
      recordLedger: args['no-ledger'] ? false : true,
    });

    if (args.markdown) {
      console.log(brief.markdown);
    } else {
      console.log(JSON.stringify({
        briefId: brief.briefId, title: brief.title, mode: brief.mode,
        assessment: brief.assessment, paymentSummary: brief.paymentSummary,
        digestSha256: brief.digestSha256,
        observations: brief.observations.map((o) => ({
          id: o.id, intent: o.intent, status: o.execution.status,
          assessment: o.evaluation.assessment,
          miner: o.execution.minerName || o.execution.minerId,
          costUsd: o.execution.costUsd, cacheHit: o.execution.cacheHit,
          receiptHash: o.execution.payment?.receiptHash || null,
          summary: o.evaluation.summary,
        })),
        forecasts: brief.forecasts,
      }, null, 2));
    }
    writeOut(args.out, brief);
    return;
  }

  if (cmd === 'ledger') {
    console.log(JSON.stringify(engine.getLedger(Number(args.limit || 20)), null, 2));
    return;
  }

  if (cmd === 'cache') {
    if (args.clear) {
      console.log(JSON.stringify({ cleared: true, stats: engine.clearCache() }, null, 2));
      return;
    }
    console.log(JSON.stringify(engine.cache.stats(), null, 2));
    return;
  }

  console.log(`GeoLedger CLI (Telegraph Season II · Mission 05: Conflict Intelligence)
Commands:
  probe [--out file.json]                               Live devnode intents & HTTP 402 quote probe
  presets [--mode fixture|probe] [--list]               Run all curated presets
  analyze --preset <id> [--mode live|probe|fixture] [--budget 0.05] [--no-cache] [--markdown] [--out file.json]
  analyze --text "<dossier>" --corridor "<region>" [--mode live|probe|fixture]
  ledger [--limit 20]                                   Show cumulative JSONL audit ledger
  cache [--clear]                                       Inspect or clear SHA-256 provenance cache`);
}

main().catch((err) => {
  console.error(`GeoLedger CLI error: ${err.message}`);
  process.exit(1);
});

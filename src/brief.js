import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function computeBriefDigest(briefCore) {
  return crypto.createHash('sha256').update(JSON.stringify(briefCore)).digest('hex');
}

export function renderAnalystMarkdown(brief) {
  const lines = [];
  lines.push(`# GeoLedger Intelligence Brief — ${brief.title}`);
  lines.push('');
  lines.push(`- **Brief ID**: \`${brief.briefId}\``);
  lines.push(`- **Corridor / Country**: ${brief.corridor}`);
  lines.push(`- **Generated (UTC)**: ${brief.generatedAt}`);
  lines.push(`- **Execution Mode**: \`${brief.mode}\` (Payment Rail: \`${brief.paymentSummary.rail}\`)`);
  lines.push(
    `- **Posture**: **${brief.assessment.posture}** | **Escalation Score**: ${brief.assessment.escalationScore === null ? 'WITHHELD (transparent uncertainty)' : `${brief.assessment.escalationScore}/100`} | **Evidence Completeness**: ${brief.assessment.evidenceCompletenessPct}%`,
  );
  lines.push(
    `- **Priced Brief Accounting**: Actual Spend **$${brief.paymentSummary.totalCostUsd.toFixed(4)} USDC** | Cache Savings **$${brief.paymentSummary.cacheSavingsUsd.toFixed(4)} USDC** (${brief.paymentSummary.cacheHits} reused fact(s)) | Budget Cap **$${brief.paymentSummary.budgetCapUsd.toFixed(4)} USDC**`,
  );
  lines.push(`- **SHA-256 Digest**: \`${brief.digestSha256}\``);
  lines.push('');
  lines.push(`> **Recommended Action**: ${brief.assessment.recommendedAction}`);
  lines.push('');

  if (brief.assessment.contradictions.length > 0) {
    lines.push('## Contradictions & Discrepancies (Preserved — Never Smoothed)');
    for (const c of brief.assessment.contradictions) {
      lines.push(`- ${c}`);
    }
    lines.push('');
  }

  lines.push('## Verified Observations (Priced Per Fact via Telegraph)');
  lines.push('');
  lines.push('| ID | Intent | Status | Assessment | Miner | Cost (USDC) | Receipt / Cache |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const obs of brief.observations) {
    const exec = obs.execution;
    const miner = exec.minerName || exec.minerId || '—';
    const receiptCol = exec.cacheHit
      ? `CACHE HIT (${exec.cacheAgeSeconds}s old, saved $${Number(exec.originalCostUsd || 0).toFixed(4)})`
      : exec.payment?.receiptHash
        ? `\`${String(exec.payment.receiptHash).slice(0, 14)}...\` `
        : exec.settlement?.txHash
          ? `\`${String(exec.settlement.txHash).slice(0, 14)}...\` `
          : exec.status;
    lines.push(
      `| ${obs.id} | \`${obs.intent}\` | \`${exec.status}\` | **${obs.evaluation.assessment}** | ${miner} | $${Number(exec.costUsd || 0).toFixed(4)} | ${receiptCol} |`,
    );
  }
  lines.push('');

  for (const obs of brief.observations) {
    lines.push(`### ${obs.id}: ${obs.text}`);
    lines.push(`- **Summary**: ${obs.evaluation.summary}`);
    if (obs.evaluation.missingFields.length > 0) {
      lines.push(`- **Missing Upstream Fields**: \`${obs.evaluation.missingFields.join(', ')}\``);
    }
    if (obs.evaluation.discrepancy) {
      const d = obs.evaluation.discrepancy;
      lines.push(
        `- **Reported vs Observed**: Claimed \`${d.reported}${d.unit}\` vs Verified \`${d.observed}${d.unit}\` (delta \`${d.delta >= 0 ? '+' : ''}${d.delta}${d.unit}\`, tolerance \`±${d.tolerance}${d.unit}\`)`,
      );
    }
    lines.push('');
  }

  lines.push('## Quarantined Forecasts & Speculation ($0.00 Spent — Isolated From Verified Facts)');
  lines.push('');
  if (brief.forecasts.length === 0) {
    lines.push('_None submitted in this dossier._');
  } else {
    for (const fc of brief.forecasts) {
      lines.push(`- **[FORECAST · $0.00]** ${fc.text} — _${fc.rationale}_`);
    }
  }
  lines.push('');

  return lines.join('\n');
}

export function buildBrief({
  briefId, title, corridor, mode, budgetCapUsd, sessionSpentBeforeUsd, scoring, forecasts, rail,
}) {
  const generatedAt = new Date().toISOString();
  const totalCostUsd = Number(
    scoring.evaluatedObservations.reduce((acc, o) => acc + Number(o.execution.costUsd || 0), 0).toFixed(6),
  );
  const cacheHits = scoring.evaluatedObservations.filter((o) => o.execution.cacheHit).length;
  const cacheSavingsUsd = Number(
    scoring.evaluatedObservations
      .reduce((acc, o) => acc + (o.execution.cacheHit ? Number(o.execution.originalCostUsd || 0) : 0), 0)
      .toFixed(6),
  );
  const paidCalls = scoring.evaluatedObservations.filter((o) => o.execution.paid && !o.execution.cacheHit).length;
  const receiptHashes = scoring.evaluatedObservations
    .map((o) => o.execution.payment?.receiptHash || o.execution.settlement?.txHash)
    .filter(Boolean);

  const briefCore = {
    schemaVersion: 'geoledger-brief-v1',
    mission: 'Telegraph Season II · Mission 05 (Conflict Intelligence)',
    briefId, title, corridor, generatedAt, mode,
    assessment: {
      posture: scoring.posture,
      escalationScore: scoring.escalationScore,
      recommendedAction: scoring.recommendedAction,
      evidenceCompletenessPct: scoring.evidenceCompletenessPct,
      counts: scoring.counts,
      contradictions: scoring.contradictions,
    },
    paymentSummary: {
      rail,
      budgetCapUsd: Number(budgetCapUsd),
      totalCostUsd,
      remainingBriefBudgetUsd: Number(Math.max(0, Number(budgetCapUsd) - totalCostUsd).toFixed(6)),
      sessionSpentTotalUsd: Number((sessionSpentBeforeUsd + totalCostUsd).toFixed(6)),
      paidCalls, cacheHits, cacheSavingsUsd, forecastSpendUsd: 0, receiptHashes,
    },
    observations: scoring.evaluatedObservations,
    forecasts,
  };

  const digestSha256 = computeBriefDigest(briefCore);
  const brief = { ...briefCore, digestSha256 };
  return { ...brief, markdown: renderAnalystMarkdown(brief) };
}

export function appendLedgerEntry(ledgerPath, brief) {
  if (!ledgerPath) return;
  const entry = {
    timestamp: brief.generatedAt,
    briefId: brief.briefId,
    title: brief.title,
    corridor: brief.corridor,
    mode: brief.mode,
    rail: brief.paymentSummary.rail,
    posture: brief.assessment.posture,
    escalationScore: brief.assessment.escalationScore,
    evidenceCompletenessPct: brief.assessment.evidenceCompletenessPct,
    totalCostUsd: brief.paymentSummary.totalCostUsd,
    cacheHits: brief.paymentSummary.cacheHits,
    cacheSavingsUsd: brief.paymentSummary.cacheSavingsUsd,
    paidCalls: brief.paymentSummary.paidCalls,
    quarantinedForecasts: brief.forecasts.length,
    receiptHashes: brief.paymentSummary.receiptHashes,
    digestSha256: brief.digestSha256,
  };
  try {
    fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
    fs.appendFileSync(ledgerPath, JSON.stringify(entry) + '\n', 'utf8');
  } catch {}
}

export function readLedger(ledgerPath, limit = 30) {
  if (!ledgerPath || !fs.existsSync(ledgerPath)) return [];
  try {
    const lines = fs.readFileSync(ledgerPath, 'utf8').split(/\r?\n/).filter((l) => l.trim().length > 0);
    return lines.slice(-limit).reverse().map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}

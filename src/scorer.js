function extractNumericObserved(intent, result) {
  if (!result || typeof result !== 'object') return null;
  if (intent === 'MACRO_ECONOMIC_INDICATOR_GENERAL') {
    const val = result.rate_pct ?? result.value ?? result.indicator_value ?? null;
    if (typeof val === 'number' && Number.isFinite(val)) return { value: val, unit: '%' };
  }
  if (intent === 'WEATHER_CHECK_TEMPERATURE') {
    const val = result.temperature_c ?? result.temp_c ?? null;
    if (typeof val === 'number' && Number.isFinite(val)) return { value: val, unit: '°C' };
  }
  return null;
}

function classifyMinerObservation(obs, execution) {
  const result = execution?.responseBody?.result || execution?.responseBody || {};
  const fieldStatus = execution?.responseBody?.field_status || result?.field_status || null;
  const missingFields = [];

  if (fieldStatus && typeof fieldStatus === 'object') {
    for (const [k, v] of Object.entries(fieldStatus)) {
      if (String(v).toLowerCase() === 'missing' || String(v).toLowerCase() === 'null') missingFields.push(k);
    }
  }

  if (execution.status === 'BLOCKED_BY_BUDGET_GUARD') {
    return { assessment: 'UNVERIFIED_BUDGET_CAP', severity: 'info', discrepancy: null, missingFields, summary: execution.error || 'Blocked by pre-flight budget cap ($0.00 spent).' };
  }
  if (execution.status === 'UPSTREAM_TIMEOUT' || execution.status === 'UPSTREAM_ERROR') {
    return { assessment: 'UNVERIFIED_UPSTREAM_GAP', severity: 'warning', discrepancy: null, missingFields, summary: execution.error || 'Upstream Telegraph miner unavailable or timed out ($0.00 spent).' };
  }
  if (execution.status === 'PROBE_ONLY') {
    return { assessment: 'PROBED_UNPAID', severity: 'info', discrepancy: null, missingFields, summary: `Live x402 quote observed ($${Number(execution.probe?.quoteUsd ?? 0.01).toFixed(4)} USDC) without executing paid call.` };
  }

  const observed = extractNumericObserved(obs.intent, result);
  if (observed !== null) {
    if (obs.reportedValue !== null && Number.isFinite(obs.reportedValue)) {
      const delta = Number((observed.value - obs.reportedValue).toFixed(2));
      const absDelta = Math.abs(delta);
      const tolerance = obs.reportedTolerance ?? (observed.unit === '%' ? 0.5 : 3.0);
      if (absDelta > tolerance) {
        return {
          assessment: 'REPORTED_VS_OBSERVED_DISCREPANCY', severity: 'high',
          discrepancy: { reported: obs.reportedValue, observed: observed.value, unit: observed.unit, delta, tolerance },
          missingFields,
          summary: `Discrepancy detected: dossier reported ${obs.reportedValue}${observed.unit}, while Telegraph miner observed ${observed.value}${observed.unit} (delta ${delta >= 0 ? '+' : ''}${delta}${observed.unit}, tolerance ±${tolerance}${observed.unit}).`,
        };
      }
      return {
        assessment: 'CORROBORATED', severity: 'low',
        discrepancy: { reported: obs.reportedValue, observed: observed.value, unit: observed.unit, delta, tolerance },
        missingFields,
        summary: `Corroborated within tolerance: dossier ${obs.reportedValue}${observed.unit} vs Telegraph observed ${observed.value}${observed.unit}.`,
      };
    }
    return { assessment: 'VERIFIED_MEASUREMENT', severity: 'low', discrepancy: null, missingFields, summary: `Verified Telegraph observation: ${observed.value}${observed.unit}.` };
  }

  if (obs.intent === 'FACT_CHECK_GENERAL' || result.verdict) {
    const verdict = String(result.verdict || '').toLowerCase();
    const reasoning = String(result.reasoning || result.explanation || result.answer || '').trim();
    if (/\b(false|fake|fabricated|recycled|misleading|debunked|manipulated|refuted)\b/.test(verdict)) {
      return { assessment: 'REFUTED_CLAIM', severity: 'high', discrepancy: null, missingFields, summary: `Fact-check refuted (${result.verdict}): ${reasoning.slice(0, 220) || 'Claim contradicts verified sources.'}` };
    }
    if (/\b(true|verified|confirmed|accurate|supported)\b/.test(verdict)) {
      const escalationText = `${obs.text} ${reasoning}`.toLowerCase();
      const isEscalationEvent = /\b(attack|strike|seizure|blockade|closure|missile|drone|disruption|rerout|sanction|escalation|mine|tanker)\b/.test(escalationText);
      return {
        assessment: isEscalationEvent ? 'CONFIRMED_ESCALATION_EVENT' : 'CORROBORATED',
        severity: isEscalationEvent ? 'elevated' : 'low',
        discrepancy: null, missingFields,
        summary: `Fact-check confirmed (${result.verdict}): ${reasoning.slice(0, 220) || 'Verified by Telegraph fact-check miner.'}`,
      };
    }
    if (/\b(mixed|unverified|disputed|unclear|partly|partially)\b/.test(verdict)) {
      return { assessment: 'DISPUTED_CLAIM', severity: 'warning', discrepancy: null, missingFields, summary: `Fact-check disputed (${result.verdict}): ${reasoning.slice(0, 220) || 'Conflicting open-source evidence.'}` };
    }
  }

  if (obs.intent === 'NEWS_SEARCH_GENERAL') {
    const sources = Array.isArray(result.sources) ? result.sources : [];
    const answer = String(result.answer || result.brief || '').trim();
    if (missingFields.length > 0 && sources.length === 0 && !answer) {
      return { assessment: 'PARTIAL_MISSING_FIELDS', severity: 'warning', discrepancy: null, missingFields, summary: `Telegraph news miner returned HTTP 200 with missing fields (${missingFields.join(', ')}); surfaced honestly without fabricating citations.` };
    }
    return {
      assessment: missingFields.length > 0 ? 'PARTIAL_CORROBORATION' : 'CORROBORATED',
      severity: missingFields.length > 0 ? 'warning' : 'low',
      discrepancy: null, missingFields,
      summary: answer.slice(0, 220) || `News search returned ${sources.length} source(s)${missingFields.length ? ` (missing fields: ${missingFields.join(', ')})` : ''}.`,
    };
  }

  return {
    assessment: missingFields.length > 0 ? 'PARTIAL_MISSING_FIELDS' : 'VERIFIED_MEASUREMENT',
    severity: missingFields.length > 0 ? 'warning' : 'low',
    discrepancy: null, missingFields,
    summary: String(result.answer || result.summary || 'Structured Telegraph miner payload recorded.').slice(0, 220),
  };
}

export function scoreBrief({ observations, executions, forecasts }) {
  const evaluated = observations.map((obs, idx) => {
    const exec = executions[idx];
    return { ...obs, execution: exec, evaluation: classifyMinerObservation(obs, exec) };
  });

  const discrepancies = evaluated.filter((e) => e.evaluation.assessment === 'REPORTED_VS_OBSERVED_DISCREPANCY');
  const refuted = evaluated.filter((e) => e.evaluation.assessment === 'REFUTED_CLAIM');
  const confirmedEscalations = evaluated.filter((e) => e.evaluation.assessment === 'CONFIRMED_ESCALATION_EVENT');
  const disputed = evaluated.filter((e) => e.evaluation.assessment === 'DISPUTED_CLAIM');
  const corroborated = evaluated.filter((e) => ['CORROBORATED', 'VERIFIED_MEASUREMENT', 'PARTIAL_CORROBORATION'].includes(e.evaluation.assessment));
  const unverified = evaluated.filter((e) => ['UNVERIFIED_BUDGET_CAP', 'UNVERIFIED_UPSTREAM_GAP', 'PROBED_UNPAID'].includes(e.evaluation.assessment));
  const partialMissing = evaluated.filter((e) => e.evaluation.missingFields.length > 0);

  const verifiedCount = evaluated.length - unverified.length;
  const completenessRaw = evaluated.length === 0 ? 0 : evaluated.reduce((sum, e) => {
    if (['UNVERIFIED_BUDGET_CAP', 'UNVERIFIED_UPSTREAM_GAP', 'PROBED_UNPAID'].includes(e.evaluation.assessment)) return sum;
    if (e.evaluation.assessment === 'PARTIAL_MISSING_FIELDS') return sum + 0.4;
    if (e.evaluation.missingFields.length > 0) return sum + 0.75;
    return sum + 1;
  }, 0) / evaluated.length;

  const evidenceCompletenessPct = Math.round(completenessRaw * 100);

  const contradictions = [];
  if (confirmedEscalations.length > 0 && refuted.length > 0) {
    contradictions.push(`Mixed operational picture: ${confirmedEscalations.length} escalation claim(s) confirmed while ${refuted.length} claim(s) were refuted/recycled. Score intentionally withheld rather than smoothed.`);
  }
  if (disputed.length > 0) contradictions.push(`${disputed.length} observation(s) returned a disputed/mixed fact-check verdict from Telegraph miners.`);
  for (const d of discrepancies) {
    contradictions.push(`Numeric mismatch on "${d.id}": dossier claimed ${d.evaluation.discrepancy.reported}${d.evaluation.discrepancy.unit} vs Telegraph verified ${d.evaluation.discrepancy.observed}${d.evaluation.discrepancy.unit}.`);
  }

  let posture = 'LOW_RISK';
  let escalationScore = 22;
  let recommendedAction = 'Monitor corridor baseline; no corroborated escalation beyond routine thresholds.';
  const hasMixedContradiction = (confirmedEscalations.length > 0 && refuted.length > 0) || disputed.length > 0;

  if (verifiedCount === 0) {
    posture = 'INSUFFICIENT_EVIDENCE';
    escalationScore = null;
    recommendedAction = 'Hold decision: zero observations were verified due to budget guard, probe-only mode, or upstream timeout ($0.00 wasted on unverified calls).';
  } else if (hasMixedContradiction) {
    posture = 'CONTESTED_SIGNALS';
    escalationScore = null;
    recommendedAction = 'Escalate to senior desk review: conflicting/recycled intelligence detected alongside live operational signals. Do not trade or reroute on a blended score.';
  } else if (discrepancies.length > 0 || refuted.length > 0) {
    posture = 'HIGH_DISCREPANCY_ALERT';
    escalationScore = Math.min(92, 68 + discrepancies.length * 12 + refuted.length * 10);
    recommendedAction = 'Reject unverified source claims: material discrepancy or fabricated intelligence caught against verified Telegraph miner measurements.';
  } else if (confirmedEscalations.length >= 2) {
    posture = 'HIGH_ESCALATION';
    escalationScore = Math.min(95, 72 + confirmedEscalations.length * 8);
    recommendedAction = 'Trigger corridor contingency protocol: multiple independent conflict observations corroborated by paid Telegraph miners.';
  } else if (confirmedEscalations.length === 1) {
    posture = 'ELEVATED';
    escalationScore = 58;
    recommendedAction = 'Maintain heightened posture and watch maritime/macro follow-through; verified baseline signals remain mixed-to-elevated.';
  } else if (partialMissing.length === verifiedCount && partialMissing.length > 0) {
    posture = 'PARTIAL_EVIDENCE';
    escalationScore = null;
    recommendedAction = 'Upstream miner returned incomplete fields (field_status: missing); supplement with secondary intent before acting.';
  } else {
    posture = 'BASELINE_VERIFIED';
    escalationScore = 24;
    recommendedAction = 'Baseline observations corroborated with zero discrepancies. Keep forecasts isolated from verified risk triggers.';
  }

  return {
    posture, escalationScore, recommendedAction, evidenceCompletenessPct,
    counts: {
      totalObservations: evaluated.length, verifiedObservations: verifiedCount,
      corroborated: corroborated.length, confirmedEscalations: confirmedEscalations.length,
      discrepancies: discrepancies.length, refuted: refuted.length, disputed: disputed.length,
      unverified: unverified.length, partialMissingFields: partialMissing.length,
      quarantinedForecasts: forecasts.length,
    },
    contradictions, evaluatedObservations: evaluated,
  };
}

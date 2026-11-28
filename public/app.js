const els = {
  railValue: document.getElementById('railValue'),
  balanceValue: document.getElementById('balanceValue'),
  cacheValue: document.getElementById('cacheValue'),
  sessionSpend: document.getElementById('sessionSpend'),
  presetSelect: document.getElementById('presetSelect'),
  presetDesc: document.getElementById('presetDesc'),
  corridorInput: document.getElementById('corridorInput'),
  modeSelect: document.getElementById('modeSelect'),
  budgetInput: document.getElementById('budgetInput'),
  useCacheToggle: document.getElementById('useCacheToggle'),
  customDossier: document.getElementById('customDossier'),
  btnProbeNetwork: document.getElementById('btnProbeNetwork'),
  btnAnalyze: document.getElementById('btnAnalyze'),
  btnClearCache: document.getElementById('btnClearCache'),
  btnRefreshLedger: document.getElementById('btnRefreshLedger'),
  runStatus: document.getElementById('runStatus'),
  networkPanel: document.getElementById('networkPanel'),
  emptyState: document.getElementById('emptyState'),
  briefContent: document.getElementById('briefContent'),
  briefMetaTags: document.getElementById('briefMetaTags'),
  kpiGrid: document.getElementById('kpiGrid'),
  contradictionBox: document.getElementById('contradictionBox'),
  recommendedAction: document.getElementById('recommendedAction'),
  obsTbody: document.querySelector('#obsTable tbody'),
  forecastList: document.getElementById('forecastList'),
  markdownMemo: document.getElementById('markdownMemo'),
  ledgerTbody: document.querySelector('#ledgerTable tbody'),
};

let presets = [];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function postureColor(posture) {
  if (['CONTESTED_SIGNALS', 'HIGH_DISCREPANCY_ALERT', 'HIGH_ESCALATION'].includes(posture)) return '#f87171';
  if (['ELEVATED', 'PARTIAL_EVIDENCE', 'INSUFFICIENT_EVIDENCE'].includes(posture)) return '#fbbf24';
  return '#34d399';
}

async function loadStatus() {
  const res = await fetch('/api/status');
  const s = await res.json();
  els.railValue.textContent = s.activePaymentRail.toUpperCase();
  const bal =
    s.escrowBalance?.effectiveBalance ??
    s.escrowBalance?.escrowBalance ??
    s.escrowBalance?.balance_usd ??
    s.escrowBalance?.balanceUsd ??
    null;
  els.balanceValue.textContent = bal !== null ? `$${Number(bal).toFixed(2)} USDC` : (s.canPayLive ? 'Active' : 'No Key');
  els.cacheValue.textContent = `${s.cacheStats.freshEntries} fresh / ${s.cacheStats.ttlSeconds}s`;
  els.sessionSpend.textContent = `$${Number(s.sessionSpentUsd || 0).toFixed(4)}`;
}

async function loadPresets() {
  const res = await fetch('/api/presets');
  const data = await res.json();
  presets = data.presets || [];
  els.presetSelect.innerHTML = presets
    .map(
      (p) =>
        `<option value="${escapeHtml(p.id)}">${escapeHtml(p.title)} (${p.observationCount} obs · ${p.forecastCount} fc)</option>`,
    )
    .join('');
  syncSelectedPreset();
}

function syncSelectedPreset() {
  const p = presets.find((x) => x.id === els.presetSelect.value);
  if (!p) return;
  els.presetDesc.textContent = p.description;
  els.corridorInput.value = p.corridor;
  els.budgetInput.value = p.recommendedBudgetUsd;
}

async function loadLedger() {
  const res = await fetch('/api/ledger?limit=25');
  const data = await res.json();
  const entries = data.entries || [];
  if (entries.length === 0) {
    els.ledgerTbody.innerHTML = '<tr><td colspan="8" class="muted">No briefs recorded yet.</td></tr>';
    return;
  }
  els.ledgerTbody.innerHTML = entries
    .map(
      (e) => `<tr>
        <td class="mono">${escapeHtml(e.timestamp.slice(11, 19))}Z</td>
        <td><strong>${escapeHtml(e.briefId)}</strong><br><span class="muted">${escapeHtml(e.corridor)}</span></td>
        <td><span class="badge ${e.mode === 'live' ? 'badge-live' : 'badge-fixture'}">${escapeHtml(e.mode.toUpperCase())}</span></td>
        <td class="mono" style="color:${postureColor(e.posture)}">${escapeHtml(e.posture)} (${e.escalationScore === null ? 'WITHHELD' : `${e.escalationScore}/100`})</td>
        <td class="mono">${e.evidenceCompletenessPct}%</td>
        <td class="mono">${e.paidCalls} paid / ${e.cacheHits} cached</td>
        <td class="mono">$${Number(e.totalCostUsd).toFixed(4)} / <span style="color:#34d399">saved $${Number(e.cacheSavingsUsd).toFixed(4)}</span></td>
        <td class="mono">${escapeHtml(String(e.digestSha256).slice(0, 14))}…</td>
      </tr>`,
    )
    .join('');
}

async function probeNetwork() {
  els.runStatus.textContent = 'Probing devnode.telegraphprotocol.com...';
  els.btnProbeNetwork.disabled = true;
  try {
    const res = await fetch('/api/telegraph/live');
    const snap = await res.json();
    const pills = (snap.highlighted || []).map((h) => `${h.intent}: ${h.miners} miners`).join(' | ');
    els.networkPanel.classList.remove('hidden');
    els.networkPanel.innerHTML = `
      <div><strong>LIVE DEVNODE HTTP 402 PROBE (${snap.probe402.latencyMs}ms)</strong> ·
      x402 v${snap.probe402.x402Version} · Quote: <strong>$${Number(snap.probe402.quoteUsd).toFixed(4)} USDC</strong> ·
      Network: <code>${escapeHtml(snap.probe402.network)}</code> ·
      Total Canonical Intents: <strong>${snap.totalIntents}</strong></div>
      <div style="margin-top:6px;color:#93c5fd">${escapeHtml(pills)}</div>
    `;
    els.runStatus.textContent = 'Live devnode verified';
  } catch (err) {
    els.runStatus.textContent = `Probe failed: ${err.message}`;
  } finally {
    els.btnProbeNetwork.disabled = false;
  }
}

function renderBrief(brief) {
  els.emptyState.classList.add('hidden');
  els.briefContent.classList.remove('hidden');

  els.briefMetaTags.innerHTML = `
    <span class="badge ${brief.mode === 'live' ? 'badge-live' : 'badge-fixture'}">${escapeHtml(brief.mode.toUpperCase())} · ${escapeHtml(brief.paymentSummary.rail)}</span>
    <span class="badge badge-mission">${escapeHtml(brief.briefId)}</span>
  `;

  const scoreDisplay = brief.assessment.escalationScore === null ? 'WITHHELD' : `${brief.assessment.escalationScore} / 100`;

  els.kpiGrid.innerHTML = `
    <div class="kpi-card">
      <div class="k-label">Risk Posture</div>
      <div class="k-val" style="color:${postureColor(brief.assessment.posture)}">${escapeHtml(brief.assessment.posture)}</div>
      <div class="k-sub">Score: ${scoreDisplay}</div>
    </div>
    <div class="kpi-card">
      <div class="k-label">Actual Brief Spend</div>
      <div class="k-val">$${Number(brief.paymentSummary.totalCostUsd).toFixed(4)}</div>
      <div class="k-sub">Cap: $${Number(brief.paymentSummary.budgetCapUsd).toFixed(4)} · ${brief.paymentSummary.paidCalls} paid call(s)</div>
    </div>
    <div class="kpi-card">
      <div class="k-label">Shared-Fact Cache Savings</div>
      <div class="k-val" style="color:#34d399">$${Number(brief.paymentSummary.cacheSavingsUsd).toFixed(4)}</div>
      <div class="k-sub">${brief.paymentSummary.cacheHits} reused fact(s) @ $0.00</div>
    </div>
    <div class="kpi-card">
      <div class="k-label">Evidence Completeness</div>
      <div class="k-val">${brief.assessment.evidenceCompletenessPct}%</div>
      <div class="k-sub">${brief.assessment.counts.verifiedObservations}/${brief.assessment.counts.totalObservations} obs · ${brief.forecasts.length} forecast(s) @ $0</div>
    </div>
  `;

  if (brief.assessment.contradictions && brief.assessment.contradictions.length > 0) {
    els.contradictionBox.classList.remove('hidden');
    els.contradictionBox.innerHTML = `
      <strong>Contradictions &amp; Discrepancies Preserved (Never Smoothed):</strong>
      <ul>${brief.assessment.contradictions.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
    `;
  } else {
    els.contradictionBox.classList.add('hidden');
  }

  els.recommendedAction.innerHTML = `<strong>Analyst Action:</strong> ${escapeHtml(brief.assessment.recommendedAction)}`;

  els.obsTbody.innerHTML = brief.observations
    .map((obs) => {
      const exec = obs.execution;
      const receiptLine = exec.cacheHit
        ? `<span class="badge badge-cache">CACHE HIT (${exec.cacheAgeSeconds}s)</span>`
        : exec.payment?.receiptHash
          ? `<span class="mono">${escapeHtml(String(exec.payment.receiptHash).slice(0, 16))}…</span>`
          : `<span class="muted">${escapeHtml(exec.source || exec.status)}</span>`;

      const assessClass = ['REPORTED_VS_OBSERVED_DISCREPANCY', 'REFUTED_CLAIM'].includes(obs.evaluation.assessment)
        ? 'badge-alert'
        : ['UNVERIFIED_UPSTREAM_GAP', 'PARTIAL_MISSING_FIELDS', 'DISPUTED_CLAIM', 'CONFIRMED_ESCALATION_EVENT'].includes(obs.evaluation.assessment)
          ? 'badge-warn'
          : 'badge-obs';

      return `<tr>
        <td><strong>${escapeHtml(obs.id)}</strong><br>${escapeHtml(obs.text)}</td>
        <td class="mono">${escapeHtml(obs.intent)}</td>
        <td class="mono">${escapeHtml(exec.status)}</td>
        <td><span class="badge ${assessClass}">${escapeHtml(obs.evaluation.assessment)}</span><br><span class="muted">${escapeHtml(obs.evaluation.summary)}</span></td>
        <td>${escapeHtml(exec.minerName || exec.minerId || '—')}<br>${receiptLine}</td>
        <td class="mono">$${Number(exec.costUsd || 0).toFixed(4)}</td>
      </tr>`;
    })
    .join('');

  if (brief.forecasts.length === 0) {
    els.forecastList.innerHTML = '<li class="muted">No forward-looking forecasts submitted in this dossier.</li>';
  } else {
    els.forecastList.innerHTML = brief.forecasts
      .map(
        (f) => `<li class="forecast-item">
          <span class="badge badge-fc">FORECAST · $0.00</span>
          <strong>${escapeHtml(f.id)}</strong>: ${escapeHtml(f.text)}
          <div class="muted" style="margin-top:4px;font-size:11.5px">${escapeHtml(f.rationale)}</div>
        </li>`,
      )
      .join('');
  }

  els.markdownMemo.textContent = brief.markdown;
}

async function runAnalysis() {
  els.btnAnalyze.disabled = true;
  els.runStatus.textContent = 'Routing observations via Telegraph Protocol...';
  try {
    const customText = els.customDossier.value.trim();
    const payload = {
      presetId: customText ? null : els.presetSelect.value,
      corridor: els.corridorInput.value.trim() || null,
      text: customText || null,
      mode: els.modeSelect.value,
      maxBriefBudgetUsdc: Number(els.budgetInput.value),
      useCache: els.useCacheToggle.checked,
    };

    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const brief = await res.json();
    if (!res.ok) throw new Error(brief.error || `HTTP ${res.status}`);
    renderBrief(brief);
    await Promise.all([loadStatus(), loadLedger()]);
    els.runStatus.textContent = `Completed ${brief.briefId} ($${Number(brief.paymentSummary.totalCostUsd).toFixed(4)} spent, $${Number(brief.paymentSummary.cacheSavingsUsd).toFixed(4)} saved)`;
  } catch (err) {
    els.runStatus.textContent = `Error: ${err.message}`;
  } finally {
    els.btnAnalyze.disabled = false;
  }
}

els.presetSelect.addEventListener('change', syncSelectedPreset);
els.btnProbeNetwork.addEventListener('click', probeNetwork);
els.btnAnalyze.addEventListener('click', runAnalysis);
els.btnRefreshLedger.addEventListener('click', loadLedger);
els.btnClearCache.addEventListener('click', async () => {
  await fetch('/api/cache/clear', { method: 'POST' });
  await loadStatus();
  els.runStatus.textContent = 'Provenance cache cleared';
});

Promise.all([loadStatus(), loadPresets(), loadLedger()]);

const FORECAST_PATTERNS = [
  /\b(will likely|likely to|expected to|projected to|forecast|forecasts|predict|predicts|predicted|could escalate|may trigger|might close|could rise to|could surge|in the next \d+|over the next \d+|by q[1-4]\s*20\d\d|by 20[3-9]\d|probability of|scenario)\b/i,
  /\b(analysts expect|markets anticipate|traders expect|desk estimate|if .* then .* will)\b/i,
];

const WEATHER_PATTERNS = [
  /\b(temperature|air temperature|weather|degrees celsius|°c|heatwave|visibility|wind|suez|strait of hormuz|bandar abbas|port said|red sea)\b/i,
];

const MACRO_PATTERNS = [
  /\b(unemployment rate|inflation rate|cpi|gdp growth|interest rate|policy rate|sovereign macro|labor market)\b/i,
];

const NEWS_PATTERNS = [
  /\b(latest news|recent developments|recent coverage|news search|media reports|press coverage|wire reports)\b/i,
];

const KNOWN_COUNTRIES = [
  'United States','United Kingdom','Germany','France','Japan','China','India',
  'Egypt','Iran','Saudi Arabia','Turkey','Ukraine','Poland','Brazil',
];

function extractReportedNumber(text) {
  const pctMatch = String(text).match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) return { value: Number.parseFloat(pctMatch[1]), unit: '%' };
  const tempMatch = String(text).match(/(-?\d+(?:\.\d+)?)\s*(?:°c|degrees?\s*c(?:elsius)?)/i);
  if (tempMatch) return { value: Number.parseFloat(tempMatch[1]), unit: '°C' };
  return null;
}

function inferCountry(text, fallback = 'United States') {
  const lower = String(text).toLowerCase();
  if (/\bu\.?s\.?\b|\bunited states\b|\bamerican\b/.test(lower)) return 'United States';
  if (/\bu\.?k\.?\b|\bunited kingdom\b|\bbritish\b/.test(lower)) return 'United Kingdom';
  for (const c of KNOWN_COUNTRIES) {
    if (lower.includes(c.toLowerCase())) return c;
  }
  return fallback;
}

function inferMacroIndicator(text) {
  const lower = String(text).toLowerCase();
  if (lower.includes('unemployment')) return 'unemployment rate';
  if (lower.includes('inflation') || lower.includes('cpi')) return 'inflation rate';
  if (lower.includes('gdp')) return 'gdp growth';
  return 'unemployment rate';
}

function inferWeatherLocation(text) {
  const m = String(text).match(/\bin\s+([A-Z][a-zA-Z\s,-]{2,40}?)(?:\s+(?:is|was|at|near|today|currently|with|above|below)|[.?!,]|$)/);
  if (m && m[1]) return m[1].trim();
  if (/suez/i.test(text)) return 'Suez, Egypt';
  if (/hormuz|bandar abbas/i.test(text)) return 'Bandar Abbas, Iran';
  if (/aden/i.test(text)) return 'Aden, Yemen';
  if (/kyiv|kiev/i.test(text)) return 'Kyiv, Ukraine';
  return 'Suez, Egypt';
}

export function classifyDossier(input) {
  const corridor = String(input?.corridor || input?.region || 'Unspecified Corridor').trim();
  const analystTitle = String(input?.title || `${corridor} Intelligence Brief`).trim();

  let rawItems = [];
  if (Array.isArray(input?.items) && input.items.length > 0) {
    rawItems = input.items.map((item, idx) => ({
      id: item.id || `item-${idx + 1}`,
      text: String(item.text || item.claim || '').trim(),
      declaredKind: item.kind ? String(item.kind).toUpperCase() : null,
      declaredIntent: item.intent ? String(item.intent).toUpperCase() : null,
      params: item.params || null,
      query: item.query ? String(item.query).trim() : null,
      reportedValue: item.reportedValue ?? null,
      reportedUnit: item.reportedUnit ?? null,
      reportedTolerance: item.reportedTolerance ?? null,
      sourceTag: item.sourceTag || 'analyst-dossier',
      cacheKeyHint: item.cacheKeyHint || null,
    }));
  } else {
    const rawText = String(input?.text || input?.dossier || '').trim();
    const lines = rawText
      .split(/\r?\n|(?<=[.?!])\s+(?=[A-Z])/)
      .map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter((s) => s.length >= 12);

    rawItems = lines.map((line, idx) => ({
      id: `item-${idx + 1}`,
      text: line,
      declaredKind: null, declaredIntent: null, params: null, query: null,
      reportedValue: null, reportedUnit: null, reportedTolerance: null,
      sourceTag: 'free-text-dossier', cacheKeyHint: null,
    }));
  }

  const observations = [];
  const forecasts = [];

  for (const item of rawItems) {
    if (!item.text) continue;
    const matchesForecast = FORECAST_PATTERNS.some((re) => re.test(item.text));
    const kind =
      item.declaredKind === 'FORECAST'
        ? 'FORECAST'
        : item.declaredKind === 'OBSERVATION'
          ? 'OBSERVATION'
          : matchesForecast
            ? 'FORECAST'
            : 'OBSERVATION';

    if (kind === 'FORECAST') {
      forecasts.push({
        id: item.id, kind: 'FORECAST', text: item.text, sourceTag: item.sourceTag,
        quarantined: true, costUsd: 0,
        rationale: 'Forward-looking projection or scenario separated from verified observations ($0.00 billed to Telegraph miners).',
      });
      continue;
    }

    let intent = item.declaredIntent || null;
    let params = item.params ? { ...item.params } : null;
    let query = item.query || item.text;

    if (!intent) {
      if (MACRO_PATTERNS.some((re) => re.test(item.text))) {
        intent = 'MACRO_ECONOMIC_INDICATOR_GENERAL';
        const country = inferCountry(item.text);
        const indicator = inferMacroIndicator(item.text);
        params = { country, indicator };
        query = `What is the latest official ${indicator} for ${country}?`;
      } else if (WEATHER_PATTERNS.some((re) => re.test(item.text)) && /temperature|°c|degrees/i.test(item.text)) {
        intent = 'WEATHER_CHECK_TEMPERATURE';
        const location = inferWeatherLocation(item.text);
        query = `What is the current observed air temperature in ${location}?`;
      } else if (NEWS_PATTERNS.some((re) => re.test(item.text))) {
        intent = 'NEWS_SEARCH_GENERAL';
      } else {
        intent = 'FACT_CHECK_GENERAL';
        if (!/^fact[- ]?check\b/i.test(query)) {
          query = `Fact check this geopolitical claim: ${item.text}`;
        }
      }
    }

    const parsedNum = extractReportedNumber(item.text);
    const reportedValue = item.reportedValue !== null ? Number(item.reportedValue) : parsedNum?.value ?? null;
    const reportedUnit = item.reportedUnit ?? parsedNum?.unit ?? null;
    const reportedTolerance =
      item.reportedTolerance !== null
        ? Number(item.reportedTolerance)
        : reportedUnit === '%' ? 0.5 : reportedUnit === '°C' ? 3.0 : null;

    observations.push({
      id: item.id, kind: 'OBSERVATION', text: item.text, sourceTag: item.sourceTag,
      intent, params, query, reportedValue, reportedUnit, reportedTolerance,
    });
  }

  return { corridor, analystTitle, totalItems: rawItems.length, observations, forecasts };
}

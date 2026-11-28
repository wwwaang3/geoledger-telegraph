import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');

export const BASE_SEPOLIA = {
  chainId: 84532,
  network: 'eip155:84532',
  usdcX402: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
  basescanUrl: 'https://sepolia.basescan.org',
};

function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env) || process.env[key] === '') {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

export function getConfig(overrides = {}) {
  const port = Number(overrides.port ?? process.env.GEOLEDGER_PORT ?? 8788);
  const nodeUrl = (
    overrides.nodeUrl ??
    process.env.TELEGRAPH_NODE_URL ??
    'https://devnode.telegraphprotocol.com'
  ).replace(/\/$/, '');
  return {
    port: Number.isFinite(port) ? port : 8788,
    backendUrl: (
      overrides.backendUrl ??
      process.env.TELEGRAPH_BACKEND_URL ??
      'https://backend.telegraphprotocol.com'
    ).replace(/\/$/, ''),
    nodeUrl,
    engineUrl: `${nodeUrl}/engine`,
    rpcUrl: overrides.rpcUrl ?? process.env.BASE_SEPOLIA_RPC_URL ?? 'https://sepolia.base.org',
    chainId: Number(overrides.chainId ?? process.env.BASE_SEPOLIA_CHAIN_ID ?? BASE_SEPOLIA.chainId),
    anjomanApiKey: overrides.anjomanApiKey ?? process.env.ANJOMAN_API_KEY ?? '',
    agentPrivateKey: overrides.agentPrivateKey ?? process.env.AGENT_PRIVATE_KEY ?? '',
    preferredRail: overrides.preferredRail ?? process.env.TELEGRAPH_PAYMENT_RAIL ?? 'auto',
    estimatedUnitPriceUsdc: Number(
      overrides.estimatedUnitPriceUsdc ?? process.env.ESTIMATED_UNIT_PRICE_USDC ?? 0.01,
    ),
    maxBriefBudgetUsdc: Number(overrides.maxBriefBudgetUsdc ?? process.env.MAX_BRIEF_BUDGET_USDC ?? 0.06),
    maxSessionBudgetUsdc: Number(overrides.maxSessionBudgetUsdc ?? process.env.MAX_SESSION_BUDGET_USDC ?? 0.5),
    cacheTtlSeconds: Number(overrides.cacheTtlSeconds ?? process.env.CACHE_TTL_SECONDS ?? 900),
    requestTimeoutMs: Number(overrides.requestTimeoutMs ?? process.env.REQUEST_TIMEOUT_MS ?? 60000),
    settleVerifyTimeoutMs: Number(overrides.settleVerifyTimeoutMs ?? process.env.SETTLE_VERIFY_TIMEOUT_MS ?? 45000),
    ledgerPath: overrides.ledgerPath ?? path.join(ROOT_DIR, 'evidence', 'ledger.jsonl'),
    cachePath: overrides.cachePath ?? path.join(ROOT_DIR, 'evidence', 'claim-cache.json'),
  };
}

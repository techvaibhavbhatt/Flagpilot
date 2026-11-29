const BASE = 'https://api.flagsmith.com/api/v1';
const FUT = 'https://api.flagsmith.com/api/__future__';
const P = () => process.env.FLAGSMITH_PROJECT_ID;
const E = () => process.env.FLAGSMITH_ENV_KEY;
const SCHEME = () => process.env.FLAGSMITH_AUTH_SCHEME || 'Token'; // organisation key ho to Api-Key
export const isDry = () => !process.env.FLAGSMITH_ADMIN_KEY;
const sim = { exists: false, enabled: false, percent: 0 };

async function call(url, opts = {}) {
  const r = await fetch(url, {
    ...opts,
    headers: { Authorization: `${SCHEME()} ${process.env.FLAGSMITH_ADMIN_KEY}`, 'Content-Type': 'application/json' },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`Flagsmith ${r.status}: ${t.slice(0, 400)}`);
  return t ? JSON.parse(t) : null;
}

async function find(name) {
  const d = await call(`${BASE}/projects/${P()}/features/?search=${encodeURIComponent(name)}`);
  return (d.results || []).find((f) => f.name === name) || null;
}

// Idempotent: flag pehle se ho to wahi milta hai
export async function ensureFeature(name) {
  if (isDry()) { sim.exists = true; return { name }; }
  return (await find(name)) || call(`${BASE}/projects/${P()}/features/`, {
    method: 'POST',
    body: JSON.stringify({
      name, description: 'Created by FlagPilot', default_enabled: false, initial_value: 'old',
      type: 'MULTIVARIATE',
      multivariate_options: [{ type: 'unicode', string_value: 'new', default_percentage_allocation: 0 }],
    }),
  });
}

async function flagId(name) {
  const f = await find(name);
  if (!f) throw new Error(`Flag ${name} not found`);
  return f.id;
}
const flagUrl = (id) => `${FUT}/environments/${E()}/features/${id}/`;

// Flag ka poora state (v1 aur v2 versioning dono me chalta hai)
export async function getState(name) {
  if (isDry()) return { environment_default: { enabled: sim.enabled, variants: [{ id: 1, weight: sim.percent }] } };
  return call(flagUrl(await flagId(name)));
}

export async function setEnabled(name, enabled) {
  if (isDry()) { sim.enabled = enabled; if (!enabled) sim.percent = 0; return sim; }
  return call(flagUrl(await flagId(name)), { method: 'PATCH', body: JSON.stringify({ environment_default: { enabled } }) });
}

// Rollout %: variant ka weight set karo (docs ke hisaab se saare variants bhejne zaruri hain)
export async function setRollout(name, percent) {
  await ensureFeature(name);
  if (isDry()) { sim.enabled = percent > 0; sim.percent = percent; return sim; }
  const id = await flagId(name);
  const cur = await call(flagUrl(id));
  const variants = (cur.environment_default?.variants || []).map((v) => ({ id: v.id, weight: percent }));
  const environment_default = { enabled: percent > 0 };
  if (variants.length) environment_default.variants = variants;
  return call(flagUrl(id), { method: 'PATCH', body: JSON.stringify({ environment_default }) });
}

// Execute ke baad dobara padh ke confirm karo
export async function verify(name, want) {
  const d = (await getState(name)).environment_default || {};
  const pct = (d.variants || [])[0]?.weight ?? null;
  const ok = !!d.enabled === want.enabled && (want.percent === undefined || pct === null || pct === want.percent);
  return { verified: ok, enabled: !!d.enabled, percent: pct, simulated: isDry() };
}
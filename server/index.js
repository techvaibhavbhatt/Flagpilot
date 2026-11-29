import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { planFromPrompt, validatePlan, explainRisk } from './ai.js';
import * as fl from './flagsmith.js';
import * as db from './store.js';

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), '../public')));

const live = { flag: null, enabled: false, percent: 0 };
const THRESH = +(process.env.RISK_THRESHOLD || 5), MIN = +(process.env.RISK_MIN_SAMPLES || 20), WIN = 30000;
const log = (id, actor, event, detail) => db.addAudit({ action_id: String(id ?? ''), actor, event, detail });

function stats() {
  const ev = db.recentEvents(WIN).filter((e) => e.variant === 'new');
  const started = ev.filter((e) => e.type === 'checkout_started').length;
  const failed = ev.filter((e) => e.type === 'payment_failed').length;
  return { started, failed, rate: started ? (failed / started) * 100 : 0, threshold: THRESH, min: MIN };
}

// 1. PLAN: sirf pending action banta hai, Flagsmith ko kuch nahi chhua jata
app.post('/api/plan', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim().slice(0, 300);
  if (!prompt) return res.status(400).json({ error: 'Write a command first.' });
  const plan = await planFromPrompt(prompt);
  const err = validatePlan(plan);
  if (err) return res.status(422).json({ error: `Plan blocked by guardrail: ${err}` });
  for (const a of await db.listActions()) if (a.status === 'pending' && a.action !== 'rollback') await db.updateAction(a.id, { status: 'superseded' });
  const a = await db.createAction({ action: plan.action, flag: plan.flag, percent: plan.percent, reason: String(plan.reason || '').slice(0, 300), source: plan.source });
  await log(a.id, 'AI', 'plan_created', `${a.action} ${a.flag} ${a.percent}% via ${plan.source}`);
  res.json(a);
});

// 2. APPROVE: yahin pehli baar Flagsmith me real change hota hai
app.post('/api/approve/:id', async (req, res) => {
  const a = await db.getAction(req.params.id);
  if (!a || a.status !== 'pending') return res.status(409).json({ error: 'Action is not pending.' });
  try {
    let result;
    if (a.action === 'rollback') { await fl.setEnabled(a.flag, false); result = await fl.verify(a.flag, { enabled: false }); }
    else if (a.action === 'create_flag') { await fl.ensureFeature(a.flag); result = { verified: true, simulated: fl.isDry() }; }
    else { await fl.setRollout(a.flag, a.percent); result = await fl.verify(a.flag, { enabled: a.percent > 0, percent: a.percent }); }
    const done = await db.updateAction(a.id, { status: 'executed', result });
    live.flag = a.flag; live.enabled = a.action === 'set_rollout' && a.percent > 0; live.percent = live.enabled ? a.percent : 0;
    await log(a.id, 'Human', 'cleared', `${a.action} ${a.flag} ${a.percent}% | verified=${result.verified}`);
    res.json(done);
  } catch (e) {
    await db.updateAction(a.id, { status: 'failed', result: { error: e.message } });
    await log(a.id, 'System', 'failed', e.message);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/reject/:id', async (req, res) => {
  const a = await db.getAction(req.params.id);
  if (!a || a.status !== 'pending') return res.status(409).json({ error: 'Action is not pending.' });
  await db.updateAction(a.id, { status: 'rejected' });
  await log(a.id, 'Human', 'aborted', `${a.action} ${a.flag} rejected`);
  res.json({ ok: true });
});

app.post('/api/events', (req, res) => {
  const { variant = 'new', type } = req.body || {};
  if (!['checkout_started', 'payment_failed'].includes(type)) return res.status(400).json({ error: 'bad type' });
  db.addEvent({ variant, type });
  res.json({ ok: true });
});

app.get('/api/state', async (_q, res) => {
  const acts = await db.listActions();
  const pend = acts.filter((a) => a.status === 'pending');
  res.json({ live, dry: fl.isDry(), ai: !!process.env.GROQ_API_KEY, db: db.usingSupabase, metrics: stats(),
    pending: pend.find((a) => a.action === 'rollback') || pend[0] || null,
    last: acts.find((a) => a.status !== 'pending' && a.status !== 'superseded') || null,
    audit: (await db.listAudit()).slice(0, 14) });
});
app.get('/api/debug/state/:flag', async (req, res) => {
  try { res.json(await fl.getState(req.params.flag)); } catch (e) { res.status(500).json({ error: e.message }); }
});

// 3. RISK MONITOR: threshold cross hua to rollback ka pending action (human approve karega)
setInterval(async () => {
  try {
    const s = stats();
    if (!live.enabled || s.started < MIN || s.rate <= THRESH) return;
    if ((await db.listActions()).some((a) => a.status === 'pending' && a.action === 'rollback')) return;
    const reason = await explainRisk(s);
    const a = await db.createAction({ action: 'rollback', flag: live.flag, percent: 0, reason, source: 'risk_monitor' });
    await log(a.id, 'AI', 'risk_detected', reason);
  } catch (e) { console.error('monitor:', e.message); }
}, 3000);

app.listen(process.env.PORT || 4000, () => console.log(`FlagPilot on :${process.env.PORT || 4000} | ${fl.isDry() ? 'DRY RUN' : 'LIVE Flagsmith'}`));

// Use: npm start (alag terminal) phir npm run e2e
const B = process.env.API || 'http://localhost:4000/api';
const j = (p, b) => fetch(B + p, b === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => ({ s: r.status, d: await r.json() }));
let fail = 0; const ck = (n, c) => { console.log(c ? 'PASS' : 'FAIL', n); if (!c) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let r = await j('/plan', { prompt: '' }); ck('empty prompt rejected', r.s === 400);
r = await j('/plan', { prompt: 'launch new checkout for 20% of users' }); ck('plan pending 20%', r.d.status === 'pending' && r.d.percent === 20);
const id = r.d.id;
r = await j('/approve/' + id, {}); ck('approve executed and verified', r.d.status === 'executed' && r.d.result.verified === true);
r = await j('/approve/' + id, {}); ck('double approve blocked', r.s === 409);
let s = (await j('/state')).d; ck('live 20%', s.live.enabled && s.live.percent === 20);
for (let i = 0; i < 30; i++) { await j('/events', { variant: 'new', type: 'checkout_started' }); if (i % 2) await j('/events', { variant: 'new', type: 'payment_failed' }); }
await wait(3500); s = (await j('/state')).d;
ck('risk monitor raised rollback', s.pending && s.pending.action === 'rollback' && s.pending.source === 'risk_monitor');
r = await j('/approve/' + s.pending.id, {}); ck('rollback executed and verified', r.d.status === 'executed' && r.d.result.verified);
s = (await j('/state')).d; ck('flag OFF after rollback', !s.live.enabled && s.live.percent === 0);
ck('audit has entries', s.audit.length >= 4);
r = await j('/plan', { prompt: 'x' }); await j('/reject/' + r.d.id, {}); s = (await j('/state')).d; ck('reject leaves flag OFF', !s.live.enabled && s.last.status === 'rejected');
process.exit(fail);

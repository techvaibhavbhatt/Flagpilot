const ACTIONS = ['create_flag', 'set_rollout', 'rollback'];
const flags = () => (process.env.ALLOWED_FLAGS || 'new_checkout').split(',').map((s) => s.trim());
const hasAI = () => !!process.env.GROQ_API_KEY;

export function validatePlan(p) {
  if (!p || !ACTIONS.includes(p.action)) return 'action not allowed';
  if (!flags().includes(p.flag)) return 'flag not allowed';
  if (!Number.isInteger(p.percent) || p.percent < 0 || p.percent > 100) return 'percent must be 0-100';
  return null;
}

async function groq(text) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: text }],
      response_format: { type: 'json_object' },
      temperature: 0.2,
    }),
  });
  if (!r.ok) throw new Error('Groq ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return (await r.json()).choices?.[0]?.message?.content || '';
}

function rules(prompt) {
  const m = prompt.match(/(\d{1,3})\s*%/);
  const rb = /roll\s?back|pause|stop|abort|kill/i.test(prompt);
  const percent = rb ? 0 : m ? Math.min(100, +m[1]) : 20;
  return { action: rb ? 'rollback' : 'set_rollout', flag: flags()[0], percent, source: 'rules',
    reason: rb ? 'You asked to stop the release, so the flag goes OFF.' : `Start small: if the release is buggy, only ${percent}% of users feel it.` };
}

export async function planFromPrompt(prompt) {
  if (!hasAI()) return rules(prompt);
  try {
    const p = JSON.parse(await groq(`You are a release engineer agent. Reply ONLY with a JSON object {"action":"create_flag|set_rollout|rollback","flag":"one of ${flags().join(',')}","percent":integer 0-100,"reason":"one plain sentence"}. For rollback percent is 0. Request: ${prompt}`));
    return { ...p, source: 'groq' };
  } catch (e) {
    console.error('AI planner failed, using rules:', e.message);
    return rules(prompt);
  }
}

export async function explainRisk(s) {
  const base = `Payment failures reached ${s.rate.toFixed(1)}% (${s.failed} of ${s.started} checkouts), above the ${s.threshold}% limit. Turning the flag off restores the old checkout.`;
  if (!hasAI()) return base;
  try {
    return JSON.parse(await groq(`Return a JSON object {"reason":"..."}: one plain sentence on why rolling back is wise. Data ${JSON.stringify(s)}`)).reason || base;
  } catch { return base; }
}
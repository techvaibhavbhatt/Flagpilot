import { createClient } from '@supabase/supabase-js';
const sb = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY) : null;
export const usingSupabase = !!sb;
const mem = { actions: [], audit: [], events: [] };
let n = 1;
export async function createAction(a) {
  const row = { status: 'pending', ...a };
  if (sb) { const { data, error } = await sb.from('actions').insert(row).select().single(); if (error) throw error; return data; }
  row.id = String(n++); row.created_at = new Date().toISOString(); mem.actions.unshift(row); return row;
}
export async function getAction(id) {
  return sb ? (await sb.from('actions').select('*').eq('id', id).single()).data : mem.actions.find((a) => a.id === id);
}
export async function updateAction(id, patch) {
  if (sb) { const { data, error } = await sb.from('actions').update(patch).eq('id', id).select().single(); if (error) throw error; return data; }
  return Object.assign(mem.actions.find((x) => x.id === id), patch);
}
export async function listActions() {
  return sb ? (await sb.from('actions').select('*').order('created_at', { ascending: false }).limit(50)).data || [] : mem.actions;
}
export async function addAudit(e) {
  if (sb) { await sb.from('audit_logs').insert(e); return; }
  mem.audit.unshift({ ...e, created_at: new Date().toISOString() });
}
export async function listAudit() {
  return sb ? (await sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(40)).data || [] : mem.audit;
}
export function addEvent(e) { mem.events.push({ ...e, t: Date.now() }); if (mem.events.length > 5000) mem.events.splice(0, 1000); }
export const recentEvents = (ms) => mem.events.filter((e) => e.t >= Date.now() - ms);

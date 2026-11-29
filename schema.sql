create table actions (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending',
  action text not null, flag text not null, percent int not null default 0,
  reason text, source text default 'user', result jsonb,
  created_at timestamptz default now()
);
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  action_id text, actor text, event text, detail text,
  created_at timestamptz default now()
);

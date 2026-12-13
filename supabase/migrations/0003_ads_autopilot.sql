-- Piloto automático de anúncios: decisões diárias do agente (com histórico e aprovação).
create table if not exists ad_decisions (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  campaign_id uuid references ad_campaigns(id) on delete cascade,
  day date not null default current_date,
  action text not null check (action in ('aumentar','manter','reduzir','pausar','trocar_criativo')),
  old_budget numeric,
  new_budget numeric,
  reason text,
  status text not null default 'pending' check (status in ('applied','pending','rejected','skipped','failed')),
  error text,
  created_at timestamptz not null default now()
);
create index if not exists ad_decisions_brand on ad_decisions(brand_id, created_at desc);
alter table ad_decisions enable row level security;
drop policy if exists ad_decisions_rw on ad_decisions;
create policy ad_decisions_rw on ad_decisions for all using (can_brand(brand_id)) with check (can_brand(brand_id));

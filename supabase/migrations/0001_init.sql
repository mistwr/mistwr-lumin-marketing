-- LUMIN Marketing — esquema completo
-- Correr no Supabase: SQL Editor → colar tudo → Run.

create extension if not exists pgcrypto;

-- ───────────── Organizações e equipa ─────────────
create table if not exists orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Workspace',
  plan text not null default 'founder',
  credits integer not null default 500,
  created_at timestamptz not null default now()
);

create table if not exists members (
  org_id uuid not null references orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','admin','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

-- ───────────── Marca (Brand DNA) ─────────────
create table if not exists brands (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  name text not null default 'Nova marca',
  url text,
  logo_url text,
  colors jsonb not null default '[]',         -- ["#07070b", "#a0ffb8", ...]
  fonts jsonb not null default '[]',
  niche text,
  tone text,
  audience text,
  pains jsonb not null default '[]',
  value_props jsonb not null default '[]',
  usps jsonb not null default '[]',
  dos jsonb not null default '[]',
  donts jsonb not null default '[]',
  languages text[] not null default array['pt-PT'],
  goal text,
  dna jsonb not null default '{}',            -- perfil completo devolvido pela IA
  autopilot jsonb not null default '{"enabled":false,"posts_per_week":5,"batch_size":12,"auto_approve":false,"video_share":0.2,"channels":[],"post_hours":[12,19]}',
  status text not null default 'new' check (status in ('new','scanning','ready','error')),
  created_at timestamptz not null default now()
);

create table if not exists brand_assets (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  kind text not null default 'image' check (kind in ('logo','image','product','backdrop','font','upload')),
  url text not null,
  tags text[] not null default '{}',
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  name text not null,
  description text,
  price numeric,
  currency text default 'EUR',
  url text,
  image_url text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ───────────── Biblioteca de referências (os "templates") ─────────────
-- brand_id null + org_id null = biblioteca global LUMIN
create table if not exists refs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references orgs(id) on delete cascade,
  brand_id uuid references brands(id) on delete cascade,
  kind text not null default 'image' check (kind in ('image','video','email','blog')),
  name text not null,
  niche text not null default 'geral',
  format text not null default 'feed' check (format in ('square','feed','story','landscape','email','blog')),
  angle text,
  blueprint text not null,          -- descrição da estrutura (layout, hierarquia, hook)
  image_url text,                   -- imagem de referência (opcional)
  source text not null default 'library' check (source in ('library','upload','competitor','asset')),
  score numeric not null default 1,
  uses integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists angles (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  name text not null,
  description text not null,
  score numeric not null default 1
);

-- ───────────── Concorrentes ─────────────
create table if not exists competitors (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  name text not null,
  page_id text,
  country text not null default 'PT',
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists competitor_ads (
  id uuid primary key default gen_random_uuid(),
  competitor_id uuid not null references competitors(id) on delete cascade,
  brand_id uuid not null references brands(id) on delete cascade,
  ad_archive_id text not null,
  page_name text,
  body text,
  title text,
  image_url text,
  snapshot_url text,
  started_at timestamptz,
  days_running integer,
  raw jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (competitor_id, ad_archive_id)
);

-- ───────────── Conteúdo gerado (Library) ─────────────
create table if not exists assets (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  kind text not null check (kind in ('image','carousel','video','email','blog','copy')),
  status text not null default 'generating' check (status in ('generating','ready','failed')),
  swipe text not null default 'pending' check (swipe in ('pending','approved','rejected','saved')),
  method text not null default 'create',      -- create, clone, url, variation, translate, batch, chat, ugc, image_to_video, swipe
  title text,
  caption text,
  hashtags text[] not null default '{}',
  copy jsonb not null default '{}',
  prompt text,
  media text[] not null default '{}',         -- URLs públicas (imagens / vídeo)
  html text,                                   -- emails
  markdown text,                               -- blog
  language text not null default 'pt-PT',
  aspect text not null default 'feed',
  angle text,
  product_id uuid references products(id) on delete set null,
  ref_id uuid references refs(id) on delete set null,
  parent_id uuid references assets(id) on delete set null,
  provider_job text,                           -- id de job externo (vídeo)
  score numeric,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists assets_brand_idx on assets(brand_id, created_at desc);
create index if not exists assets_swipe_idx on assets(brand_id, swipe, status);

create table if not exists feedback (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  asset_id uuid references assets(id) on delete cascade,
  action text not null,       -- approve, reject, save, edit, instruction
  note text,
  created_at timestamptz not null default now()
);

-- ───────────── Canais, calendário, ads ─────────────
create table if not exists channels (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  provider text not null check (provider in ('facebook','instagram','linkedin','tiktok','meta_ads','wordpress','webhook','resend')),
  account_id text not null,
  name text,
  token_enc text,
  refresh_enc text,
  expires_at timestamptz,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (brand_id, provider, account_id)
);

create table if not exists calendar (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  asset_id uuid not null references assets(id) on delete cascade,
  channel_id uuid references channels(id) on delete set null,
  scheduled_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('draft','scheduled','publishing','published','failed')),
  external_id text,
  permalink text,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists calendar_due_idx on calendar(status, scheduled_at);

create table if not exists ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  channel_id uuid references channels(id) on delete set null,
  asset_id uuid references assets(id) on delete set null,
  name text not null,
  objective text not null default 'OUTCOME_TRAFFIC',
  daily_budget numeric not null default 5,
  link text,
  countries text[] not null default array['PT'],
  age_min integer default 18,
  age_max integer default 65,
  status text not null default 'draft' check (status in ('draft','creating','paused','active','failed','archived')),
  meta_campaign_id text,
  meta_adset_id text,
  meta_ad_id text,
  error text,
  created_at timestamptz not null default now()
);

create table if not exists metrics (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  asset_id uuid references assets(id) on delete cascade,
  calendar_id uuid references calendar(id) on delete cascade,
  campaign_id uuid references ad_campaigns(id) on delete cascade,
  provider text not null,
  day date not null default current_date,
  impressions integer default 0,
  reach integer default 0,
  clicks integer default 0,
  likes integer default 0,
  comments integer default 0,
  shares integer default 0,
  saves integer default 0,
  spend numeric default 0,
  conversions integer default 0,
  raw jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create unique index if not exists metrics_unique on metrics(coalesce(calendar_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(campaign_id, '00000000-0000-0000-0000-000000000000'::uuid), day);

create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  kind text not null check (kind in ('audit','strategy','daily','weekly','monthly')),
  content jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists seo_keywords (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  keyword text not null,
  cluster text,
  intent text,
  priority integer default 2,
  used boolean not null default false,
  created_at timestamptz not null default now(),
  unique (brand_id, keyword)
);

create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists scheduled_tasks (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  name text not null,
  instruction text not null,               -- ex.: "Todas as segundas, 3 posts de oferta"
  cron_days integer[] not null default array[1],  -- 0=domingo..6=sábado
  hour integer not null default 8,
  active boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);

-- ───────────── Fila de jobs ─────────────
create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references orgs(id) on delete cascade,
  brand_id uuid references brands(id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued','running','done','failed')),
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  run_at timestamptz not null default now(),
  locked_at timestamptz,
  result jsonb,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists jobs_queue_idx on jobs(status, run_at);

create table if not exists usage (
  id bigserial primary key,
  org_id uuid references orgs(id) on delete cascade,
  kind text not null,
  units integer not null default 1,
  created_at timestamptz not null default now()
);

-- Reclama jobs com segurança (vários workers em paralelo)
create or replace function claim_jobs(n integer default 5)
returns setof jobs language plpgsql security definer as $$
begin
  -- recupera jobs presos há mais de 20 minutos
  update jobs set status = 'queued', locked_at = null
   where status = 'running' and locked_at < now() - interval '20 minutes' and attempts < max_attempts;
  return query
  update jobs set status = 'running', locked_at = now(), attempts = attempts + 1
   where id in (
     select id from jobs
      where status = 'queued' and run_at <= now()
      order by run_at
      for update skip locked
      limit n)
  returning *;
end $$;

-- ───────────── Segurança (RLS) ─────────────
create or replace function is_member(o uuid) returns boolean
language sql stable security definer as $$
  select exists(select 1 from members where org_id = o and user_id = auth.uid());
$$;

create or replace function can_brand(b uuid) returns boolean
language sql stable security definer as $$
  select exists(select 1 from brands br join members m on m.org_id = br.org_id
                where br.id = b and m.user_id = auth.uid());
$$;

alter table orgs enable row level security;
alter table members enable row level security;
alter table brands enable row level security;
alter table brand_assets enable row level security;
alter table products enable row level security;
alter table refs enable row level security;
alter table angles enable row level security;
alter table competitors enable row level security;
alter table competitor_ads enable row level security;
alter table assets enable row level security;
alter table feedback enable row level security;
alter table channels enable row level security;
alter table calendar enable row level security;
alter table ad_campaigns enable row level security;
alter table metrics enable row level security;
alter table reports enable row level security;
alter table seo_keywords enable row level security;
alter table chat_messages enable row level security;
alter table scheduled_tasks enable row level security;
alter table jobs enable row level security;
alter table usage enable row level security;

create policy orgs_rw on orgs for all using (is_member(id)) with check (is_member(id));
create policy members_r on members for select using (is_member(org_id));
create policy members_w on members for all using (exists(select 1 from members m where m.org_id = members.org_id and m.user_id = auth.uid() and m.role in ('owner','admin')));
create policy brands_rw on brands for all using (is_member(org_id)) with check (is_member(org_id));
create policy angles_r on angles for select using (true);
create policy refs_r on refs for select using (org_id is null or is_member(org_id));
create policy refs_w on refs for all using (org_id is not null and is_member(org_id)) with check (org_id is not null and is_member(org_id));
create policy jobs_r on jobs for select using (is_member(org_id));
create policy usage_r on usage for select using (is_member(org_id));

do $$
declare t text;
begin
  foreach t in array array['brand_assets','products','competitors','competitor_ads','assets','feedback','calendar','ad_campaigns','metrics','reports','seo_keywords','chat_messages','scheduled_tasks']
  loop
    execute format('create policy %I on %I for all using (can_brand(brand_id)) with check (can_brand(brand_id))', t || '_rw', t);
  end loop;
end $$;
-- channels: tokens só no servidor (service role). O cliente vê nome/provider via API.
create policy channels_r on channels for select using (can_brand(brand_id));

-- Novo utilizador → workspace próprio
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  insert into orgs(name) values (coalesce(split_part(new.email, '@', 1), 'Workspace')) returning id into o;
  insert into members(org_id, user_id, role) values (o, new.id, 'owner');
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Storage público para media
insert into storage.buckets (id, name, public) values ('media', 'media', true)
  on conflict (id) do nothing;

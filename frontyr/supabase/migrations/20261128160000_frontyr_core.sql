-- Frontyr on Supabase: accounts, projects, credits, video jobs, payments, rate limits and media.
-- Every table has RLS on and no policies: only the server (secret key) reads or writes them.
-- Every function is revoked from anon/authenticated, so the publishable key cannot call them.

create table if not exists public.users (
  id            text primary key,              -- "google:<sub>"
  name          text not null,
  email         text,
  picture       text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

create table if not exists public.projects (
  id          text primary key,
  user_id     text not null references public.users(id) on delete cascade,
  title       text not null default 'Untitled',
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists projects_user_updated on public.projects (user_id, updated_at desc) where deleted_at is null;

create table if not exists public.credits (
  user_id    text primary key,
  balance    integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.credit_ledger (
  id         bigserial primary key,
  user_id    text not null,
  delta      integer not null,
  reason     text not null,
  ref        text,
  created_at timestamptz not null default now()
);
create index if not exists credit_ledger_user_time on public.credit_ledger (user_id, created_at desc);

-- Video jobs. `input` snapshots the provider and model at submission, so a deploy never re-routes an old job.
-- needs_review: the paid submission could not be confirmed; never resubmit or refund automatically.
create table if not exists public.video_jobs (
  id           text primary key,
  user_id      text not null,
  project_id   text not null,
  segment_id   text not null,
  request_key  text not null,
  option       text not null,
  provider     text not null check (provider in ('minimax', 'replicate')),
  provider_id  text,
  input        jsonb not null default '{}'::jsonb,
  status       text not null check (status in ('dispatching', 'queued', 'running', 'succeeded', 'failed', 'cancelled', 'needs_review')),
  credits      integer not null,
  video_url    text,
  error        text,
  refunded     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, request_key)
);
create index if not exists video_jobs_user_time on public.video_jobs (user_id, created_at desc);

-- Paystack checkouts. Credits are granted once per reference (webhook or return page, whichever is first).
create table if not exists public.payments (
  reference  text primary key,
  user_id    text not null,
  item       text not null,
  amount     integer not null check (amount > 0),   -- kobo
  credits    integer not null check (credits > 0),
  status     text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  paid_at    timestamptz
);
create index if not exists payments_user_time on public.payments (user_id, created_at desc);

-- Async generation jobs other than video: Tripo models and rigs, UniMate and Blender motion on RunPod.
-- `ref` is the provider's task id. Failed jobs are refunded once (fy_refund_gen).
create table if not exists public.gen_jobs (
  id          text primary key,
  user_id     text not null,
  kind        text not null check (kind in ('tripo_model', 'tripo_rig', 'unimate', 'blender')),
  ref         text not null,
  status      text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  credits     integer not null,
  output_url  text,
  error       text,
  refunded    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists gen_jobs_user_time on public.gen_jobs (user_id, created_at desc);
alter table public.gen_jobs enable row level security;

create table if not exists public.rate_limits (
  scope        text primary key,
  window_start timestamptz not null,
  hits         integer not null
);

alter table public.users enable row level security;
alter table public.projects enable row level security;
alter table public.credits enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.video_jobs enable row level security;
alter table public.payments enable row level security;
alter table public.rate_limits enable row level security;

-- Balance, granting the sign-up credits exactly once.
create or replace function public.fy_balance(p_user text, p_grant integer)
returns integer language plpgsql security definer set search_path = public as $$
declare b integer;
begin
  insert into credits (user_id, balance) values (p_user, greatest(p_grant, 0)) on conflict (user_id) do nothing;
  if found and p_grant > 0 then
    insert into credit_ledger (user_id, delta, reason) values (p_user, p_grant, 'signup');
  end if;
  select balance into b from credits where user_id = p_user;
  return b;
end $$;

-- Atomic debit: a single conditional UPDATE, so concurrent requests cannot overspend.
create or replace function public.fy_charge(p_user text, p_amount integer, p_reason text, p_ref text, p_grant integer)
returns integer language plpgsql security definer set search_path = public as $$
declare b integer;
begin
  if p_amount <= 0 then return fy_balance(p_user, p_grant); end if;
  perform fy_balance(p_user, p_grant);
  update credits set balance = balance - p_amount, updated_at = now() where user_id = p_user and balance >= p_amount returning balance into b;
  if b is null then raise exception 'INSUFFICIENT_CREDITS'; end if;
  insert into credit_ledger (user_id, delta, reason, ref) values (p_user, -p_amount, p_reason, p_ref);
  return b;
end $$;

create or replace function public.fy_credit(p_user text, p_amount integer, p_reason text, p_ref text)
returns integer language plpgsql security definer set search_path = public as $$
declare b integer;
begin
  if p_amount <= 0 then select balance into b from credits where user_id = p_user; return coalesce(b, 0); end if;
  insert into credits (user_id, balance) values (p_user, p_amount)
    on conflict (user_id) do update set balance = credits.balance + excluded.balance, updated_at = now()
    returning balance into b;
  insert into credit_ledger (user_id, delta, reason, ref) values (p_user, p_amount, p_reason, p_ref);
  return b;
end $$;

-- Refund a failed video job exactly once.
create or replace function public.fy_refund_job(p_job text, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare j video_jobs;
begin
  update video_jobs set refunded = true, updated_at = now() where id = p_job and refunded = false returning * into j;
  if j.id is null then return false; end if;
  perform fy_credit(j.user_id, j.credits, p_reason, p_job);
  return true;
end $$;

create or replace function public.fy_refund_gen(p_job text, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare j gen_jobs;
begin
  update gen_jobs set refunded = true, updated_at = now() where id = p_job and refunded = false returning * into j;
  if j.id is null then return false; end if;
  perform fy_credit(j.user_id, j.credits, p_reason, p_job);
  return true;
end $$;

-- Grant a Paystack payment's credits once; the paid amount must match the checkout.
create or replace function public.fy_fulfil_payment(p_reference text, p_amount integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p payments;
begin
  select * into p from payments where reference = p_reference for update;
  if p.reference is null then raise exception 'PAYMENT_NOT_FOUND'; end if;
  if p.status = 'paid' then return jsonb_build_object('fresh', false, 'credits', p.credits); end if;
  if p.amount <> p_amount then raise exception 'PAYMENT_AMOUNT_MISMATCH'; end if;
  update payments set status = 'paid', paid_at = now() where reference = p_reference;
  perform fy_credit(p.user_id, p.credits, 'topup:' || p.item, p_reference);
  return jsonb_build_object('fresh', true, 'credits', p.credits);
end $$;

-- Fixed-window limiter shared by every serverless instance.
create or replace function public.fy_rate_limit(p_scope text, p_limit integer, p_seconds integer, p_cost integer default 1)
returns boolean language plpgsql security definer set search_path = public as $$
declare h integer;
begin
  insert into rate_limits (scope, window_start, hits) values (p_scope, now(), p_cost)
  on conflict (scope) do update set
    hits = case when rate_limits.window_start < now() - make_interval(secs => p_seconds) then p_cost else rate_limits.hits + p_cost end,
    window_start = case when rate_limits.window_start < now() - make_interval(secs => p_seconds) then now() else rate_limits.window_start end
  returning hits into h;
  return h <= p_limit;
end $$;

-- Save a project only if it is new or already belongs to this user.
create or replace function public.fy_save_project(p_user text, p_id text, p_title text, p_data jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare ok text;
begin
  if pg_column_size(p_data) > 5000000 then raise exception 'PROJECT_TOO_LARGE'; end if;
  insert into projects (id, user_id, title, data) values (p_id, p_user, p_title, p_data)
  on conflict (id) do update set title = excluded.title, data = excluded.data, updated_at = now(), deleted_at = null
    where projects.user_id = p_user
  returning id into ok;
  return ok is not null;
end $$;

revoke all on function public.fy_balance(text, integer) from public, anon, authenticated;
revoke all on function public.fy_charge(text, integer, text, text, integer) from public, anon, authenticated;
revoke all on function public.fy_credit(text, integer, text, text) from public, anon, authenticated;
revoke all on function public.fy_refund_job(text, text) from public, anon, authenticated;
revoke all on function public.fy_refund_gen(text, text) from public, anon, authenticated;
revoke all on function public.fy_fulfil_payment(text, integer) from public, anon, authenticated;
revoke all on function public.fy_rate_limit(text, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.fy_save_project(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.fy_balance(text, integer) to service_role;
grant execute on function public.fy_charge(text, integer, text, text, integer) to service_role;
grant execute on function public.fy_credit(text, integer, text, text) to service_role;
grant execute on function public.fy_refund_job(text, text) to service_role;
grant execute on function public.fy_refund_gen(text, text) to service_role;
grant execute on function public.fy_fulfil_payment(text, integer) to service_role;
grant execute on function public.fy_rate_limit(text, integer, integer, integer) to service_role;
grant execute on function public.fy_save_project(text, text, text, jsonb) to service_role;

-- Private media bucket (served through signed URLs). 50 MB matches the Supabase free-plan file cap.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('frontyr-media', 'frontyr-media', false, 52428800,
  array['image/png', 'image/jpeg', 'image/webp', 'audio/mpeg', 'audio/wav', 'audio/webm', 'video/mp4', 'video/webm', 'video/quicktime', 'model/gltf-binary'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

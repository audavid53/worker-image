-- Frontyr database (Postgres / Neon). Run once: psql "$DATABASE_URL" -f db/schema.sql
create table if not exists users (
  id            text primary key,              -- "google:<sub>"
  name          text not null,
  email         text,
  picture       text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

create table if not exists projects (
  id          text primary key,
  user_id     text not null references users(id) on delete cascade,
  title       text not null default 'Untitled',
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create index if not exists projects_user_updated on projects (user_id, updated_at desc) where deleted_at is null;

-- Optional: per-call AI audit trail.
create table if not exists ai_events (
  id         bigserial primary key,
  user_id    text not null references users(id) on delete cascade,
  kind       text not null,
  model      text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_events_user_time on ai_events (user_id, created_at desc);

-- Credits: one balance per user + an append-only ledger (every debit/refund is auditable).
create table if not exists credits (
  user_id    text primary key references users(id) on delete cascade,
  balance    integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists credit_ledger (
  id         bigserial primary key,
  user_id    text not null references users(id) on delete cascade,
  delta      integer not null,
  reason     text not null,
  ref        text,
  created_at timestamptz not null default now()
);
create index if not exists credit_ledger_user_time on credit_ledger (user_id, created_at desc);

-- Video generation jobs (submitted to the aggregator, polled until done).
create table if not exists video_jobs (
  id          text primary key,
  user_id     text not null references users(id) on delete cascade,
  project_id  text not null,
  segment_id  text not null,
  model       text not null,
  provider_id text not null,
  status      text not null,
  credits     integer not null,
  video_url   text,
  error       text,
  refunded    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists video_jobs_user_time on video_jobs (user_id, created_at desc);

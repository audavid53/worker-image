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

-- Optional: an audit trail of AI spend per user (wire up when you add credits/billing).
create table if not exists ai_events (
  id         bigserial primary key,
  user_id    text not null references users(id) on delete cascade,
  kind       text not null,
  model      text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_events_user_time on ai_events (user_id, created_at desc);

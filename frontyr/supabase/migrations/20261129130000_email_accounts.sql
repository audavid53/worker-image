-- Email + password accounts alongside Google. Ids are "email:<uuid>"; only the server reads users.
alter table public.users add column if not exists password_hash text;

-- One password account per email address (Google accounts with the same email stay separate).
create unique index if not exists users_email_password_key on public.users (lower(email)) where password_hash is not null;

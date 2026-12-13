-- Blaps database setup. Paste all of this into Supabase → SQL Editor → New query, then press Run.

-- 1. Where everything is saved (servers, channels, messages, profiles, settings…)
create table if not exists public.docs (
  coll text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (coll, id)
);
create index if not exists docs_coll_idx on public.docs (coll);

-- 2. Who owns Blaps (you)
create table if not exists public.admins (uid uuid primary key);

-- 3. Rules (same as Blaps had on Claude)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where uid = auth.uid())
$$;

create or replace function public.can_read(p_coll text, p_id text) returns boolean
language sql stable as $$
  select case
    when p_coll = 'reports' then public.is_admin() or p_id = auth.uid()::text
    when p_coll like 'data/users/%' then split_part(p_coll, '/', 3) = auth.uid()::text
    when p_coll = 'pvisits' then p_id like auth.uid()::text || '~%' or p_id like '%~' || auth.uid()::text
    else true
  end
$$;

create or replace function public.can_write(p_coll text, p_id text) returns boolean
language sql stable as $$
  select case
    when p_coll = 'profiles' then p_id = auth.uid()::text or public.is_admin()
    when p_coll = 'config' then public.is_admin()
    when p_coll = 'reports' then public.is_admin() or p_id = auth.uid()::text
    when p_coll like 'data/users/%' then split_part(p_coll, '/', 3) = auth.uid()::text
    when p_coll = 'pvisits' then p_id like auth.uid()::text || '~%'
    else true
  end
$$;

alter table public.docs enable row level security;
alter table public.admins enable row level security;

drop policy if exists docs_read on public.docs;
drop policy if exists docs_add on public.docs;
drop policy if exists docs_change on public.docs;
drop policy if exists docs_remove on public.docs;
drop policy if exists admins_read on public.admins;
create policy docs_read   on public.docs for select to authenticated using (public.can_read(coll, id));
create policy docs_add    on public.docs for insert to authenticated with check (public.can_write(coll, id));
create policy docs_change on public.docs for update to authenticated using (public.can_write(coll, id)) with check (public.can_write(coll, id));
create policy docs_remove on public.docs for delete to authenticated using (public.can_write(coll, id));
create policy admins_read on public.admins for select to authenticated using (true);

-- 4. Safe "change a few fields" helper
create or replace function public.doc_update(p_coll text, p_id text, p_patch jsonb) returns boolean
language plpgsql security invoker set search_path = public as $$
begin
  update public.docs set data = data || p_patch, updated_at = now() where coll = p_coll and id = p_id;
  return found;
end $$;
grant execute on function public.doc_update(text, text, jsonb) to authenticated;

-- 5. Live updates (new messages show up instantly)
alter table public.docs replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

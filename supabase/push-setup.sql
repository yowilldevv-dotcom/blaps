-- Blaps push notifications
create table if not exists push_subs(endpoint text primary key, uid uuid not null references auth.users on delete cascade, sub jsonb not null, created_at timestamptz default now());
alter table push_subs enable row level security;
drop policy if exists push_subs_own on push_subs;
create policy push_subs_own on push_subs for all using (uid = auth.uid()) with check (uid = auth.uid());
create table if not exists push_keys(id int primary key, pub text not null, priv text not null);
alter table push_keys enable row level security;
create table if not exists push_sent(mid text primary key, at timestamptz default now());
alter table push_sent enable row level security;
create extension if not exists pg_net;
create or replace function blaps_push() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.coll like '%/msgs' then
    perform net.http_post(
      url := 'https://npqntbnonlawhhnoyhhy.supabase.co/functions/v1/push',
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5wcW50Ym5vbmxhd2hobm95aGh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMjQwODAsImV4cCI6MjExMjYwMDA4MH0.jFXVYerFiQNfI7aojUfdj2pdb8CtN1IQS0bqz2zl-kE'),
      body := jsonb_build_object('coll', new.coll, 'id', new.id));
  end if;
  return new;
end $$;
drop trigger if exists docs_push on docs;
create trigger docs_push after insert on docs for each row execute function blaps_push();

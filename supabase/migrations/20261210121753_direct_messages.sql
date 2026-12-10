-- Личные сообщения между пользователями.
create table public.messages (
  id bigint generated always as identity primary key,
  from_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  to_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (from_id <> to_id)
);
create index messages_pair on public.messages (from_id, to_id, id);
create index messages_unread on public.messages (to_id) where read_at is null;
alter table public.messages enable row level security;

-- переписку видят только её участники
create policy "messages: read own" on public.messages for select to authenticated
  using ((select auth.uid()) in (from_id, to_id));
-- писать можно только от своего имени
create policy "messages: send own" on public.messages for insert to authenticated
  with check ((select auth.uid()) = from_id);
-- отметить прочитанным может только получатель
create policy "messages: mark read" on public.messages for update to authenticated
  using ((select auth.uid()) = to_id) with check ((select auth.uid()) = to_id);

revoke all on public.messages from anon, authenticated;
grant select, insert (to_id, body) on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;

-- не больше 30 сообщений в минуту от одного пользователя
create or replace function public.messages_rate_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.messages where from_id = new.from_id and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'too_many_messages' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger messages_rate_limit before insert on public.messages
  for each row execute function public.messages_rate_limit();
revoke execute on function public.messages_rate_limit() from public, anon, authenticated;

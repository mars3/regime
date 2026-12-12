-- Журнал ошибок браузера. Клиент только добавляет свои строки; читать их могут лишь владельцы проекта в панели Supabase.
create table public.client_errors (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  message text not null check (char_length(message) between 1 and 500),
  stack text check (char_length(stack) <= 4000),
  path text check (char_length(path) <= 200),
  ua text check (char_length(ua) <= 300),
  build text check (char_length(build) <= 40)
);
create index client_errors_user_time on public.client_errors (user_id, created_at);
comment on table public.client_errors is 'Ошибки браузера: клиент только добавляет свои строки, читает их владелец проекта в панели Supabase.';

alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;
grant insert (message, stack, path, ua, build) on public.client_errors to authenticated;

create policy "users add their own errors" on public.client_errors
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- Не больше 20 записей в час на пользователя (лишние тихо отбрасываются) и хранение 30 дней.
create or replace function public.client_errors_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.client_errors where user_id = new.user_id and created_at > now() - interval '1 hour') >= 20 then
    return null;
  end if;
  delete from public.client_errors where created_at < now() - interval '30 days';
  return new;
end;
$$;
revoke all on function public.client_errors_guard() from public, anon, authenticated;
create trigger client_errors_guard before insert on public.client_errors
  for each row execute function public.client_errors_guard();

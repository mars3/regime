-- Общие доски «Бюро»: видят и правят все вошедшие пользователи, архивирует и удаляет автор.
create table public.team_boards (
  id text primary key check (char_length(id) between 1 and 64),
  owner_id uuid default auth.uid() references auth.users(id) on delete set null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 2000000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users(id) on delete set null
);
alter table public.team_boards enable row level security;

create policy "team_boards: read" on public.team_boards for select to authenticated using (true);
create policy "team_boards: create" on public.team_boards for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "team_boards: edit" on public.team_boards for update to authenticated using (true) with check (true);
create policy "team_boards: delete own" on public.team_boards for delete to authenticated
  using ((select auth.uid()) = owner_id);

revoke all on public.team_boards from anon, authenticated;
grant select, delete on public.team_boards to authenticated;
grant insert (id, data) on public.team_boards to authenticated;
grant update (data) on public.team_boards to authenticated;

-- служебные поля ставит сервер; архив меняет только автор
create or replace function public.team_boards_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.owner_id := auth.uid(); new.version := 1; new.created_at := now();
  else
    if (old.data -> 'archived') is distinct from (new.data -> 'archived') and auth.uid() is distinct from old.owner_id then
      raise exception 'not_owner' using errcode = 'P0001';
    end if;
    new.id := old.id; new.owner_id := old.owner_id; new.created_at := old.created_at; new.version := old.version + 1;
  end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  new.data := jsonb_set(new.data, '{space}', '"team"');
  return new;
end $$;
create trigger team_boards_stamp before insert or update on public.team_boards
  for each row execute function public.team_boards_stamp();
revoke execute on function public.team_boards_stamp() from public, anon, authenticated;

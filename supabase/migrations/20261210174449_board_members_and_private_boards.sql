-- Участники досок бюро и приватные доски.
-- Открытую доску видят все вошедшие, а править её могут только участники (присоединиться может любой).
-- Приватную доску видно в списке (название, число участников), но содержимое отдаётся только участникам;
-- стать участником приватной доски можно только по приглашению.

create schema if not exists private;
grant usage on schema private to authenticated;

alter table public.team_boards add column if not exists private boolean not null default false;

create table public.board_members (
  board_id text not null references public.team_boards (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (board_id, user_id)
);
create index board_members_user_idx on public.board_members (user_id);

create table public.board_invites (
  board_id text not null references public.team_boards (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);
create index board_invites_user_idx on public.board_invites (user_id);
create index board_invites_by_idx on public.board_invites (invited_by);

alter table public.board_members enable row level security;
alter table public.board_invites enable row level security;

-- Проверка участия. SECURITY DEFINER, чтобы политики не зацикливались на board_members; схема private не открыта в API.
create or replace function private.is_board_member(bid text)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.board_members m where m.board_id = bid and m.user_id = (select auth.uid())) $$;
revoke all on function private.is_board_member(text) from public, anon;
grant execute on function private.is_board_member(text) to authenticated;

-- team_boards: содержимое приватной доски — только участникам; правят только участники.
drop policy "team_boards: read" on public.team_boards;
drop policy "team_boards: edit" on public.team_boards;
create policy "team_boards: read" on public.team_boards for select to authenticated
  using (not private or owner_id = (select auth.uid()) or private.is_board_member(id));
create policy "team_boards: edit" on public.team_boards for update to authenticated
  using (owner_id = (select auth.uid()) or private.is_board_member(id))
  with check (owner_id = (select auth.uid()) or private.is_board_member(id));
grant insert (private) on public.team_boards to authenticated;

-- Участники видны тем, кому видна доска.
create policy "board_members: read" on public.board_members for select to authenticated
  using (exists (select 1 from public.team_boards t where t.id = board_id));
grant select on public.board_members to authenticated;

-- Приглашение видят приглашённый и участники доски; отклонить может приглашённый, отозвать — пригласивший.
create policy "board_invites: read" on public.board_invites for select to authenticated
  using (user_id = (select auth.uid()) or private.is_board_member(board_id));
create policy "board_invites: drop" on public.board_invites for delete to authenticated
  using (user_id = (select auth.uid()) or invited_by = (select auth.uid()));
grant select, delete on public.board_invites to authenticated;

-- Автор новой доски сразу становится её участником.
create or replace function private.board_add_owner()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.board_members (board_id, user_id, role) values (new.id, new.owner_id, 'owner')
  on conflict (board_id, user_id) do update set role = 'owner';
  return null;
end $$;
revoke all on function private.board_add_owner() from public, anon, authenticated;
create trigger team_boards_owner after insert on public.team_boards for each row execute function private.board_add_owner();

-- Список всех досок бюро: у приватных без доступа — только название и число участников.
create or replace function public.board_directory()
returns table (id text, title text, private boolean, owner_id uuid, member_count int, members uuid[], is_member boolean, invited_by uuid)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.data ->> 'title', t.private, t.owner_id,
    (select count(*)::int from public.board_members m where m.board_id = t.id),
    case when not t.private or me.user_id is not null
      then (select array_agg(m.user_id order by m.joined_at) from public.board_members m where m.board_id = t.id) end,
    me.user_id is not null,
    (select i.invited_by from public.board_invites i where i.board_id = t.id and i.user_id = (select auth.uid()))
  from public.team_boards t
  left join public.board_members me on me.board_id = t.id and me.user_id = (select auth.uid())
  where (select auth.uid()) is not null
  order by t.created_at desc
$$;

-- Присоединиться: к открытой доске — сам, к приватной — только по приглашению.
create or replace function public.join_board(bid text)
returns void language plpgsql security definer set search_path = ''
as $$
declare me uuid := (select auth.uid()); priv boolean;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select t.private into priv from public.team_boards t where t.id = bid;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if priv and not exists (select 1 from public.board_invites i where i.board_id = bid and i.user_id = me) then
    raise exception 'invite_required' using errcode = '42501';
  end if;
  insert into public.board_members (board_id, user_id) values (bid, me) on conflict do nothing;
  delete from public.board_invites i where i.board_id = bid and i.user_id = me;
end $$;

-- Пригласить: любой участник доски, любого зарегистрированного пользователя.
create or replace function public.invite_to_board(bid text, uid uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare me uuid := (select auth.uid());
begin
  if me is null or not exists (select 1 from public.board_members m where m.board_id = bid and m.user_id = me) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = uid) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.board_members m where m.board_id = bid and m.user_id = uid) then return; end if;
  insert into public.board_invites (board_id, user_id, invited_by) values (bid, uid, me)
  on conflict (board_id, user_id) do update set invited_by = excluded.invited_by, created_at = now();
end $$;

-- Выйти из доски (автор выйти не может) или убрать участника (только автор).
create or replace function public.leave_board(bid text, uid uuid default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare me uuid := (select auth.uid()); target uuid := coalesce(uid, (select auth.uid())); own uuid;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select t.owner_id into own from public.team_boards t where t.id = bid;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if target = own then raise exception 'owner_stays' using errcode = '42501'; end if;
  if target <> me and me is distinct from own then raise exception 'not_owner' using errcode = '42501'; end if;
  delete from public.board_members m where m.board_id = bid and m.user_id = target;
end $$;

-- Сделать доску приватной или открытой — только автор.
create or replace function public.set_board_private(bid text, val boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.team_boards t set private = val where t.id = bid and t.owner_id = (select auth.uid());
  if not found then raise exception 'not_owner' using errcode = '42501'; end if;
end $$;

revoke all on function public.board_directory() from public, anon;
revoke all on function public.join_board(text) from public, anon;
revoke all on function public.invite_to_board(text, uuid) from public, anon;
revoke all on function public.leave_board(text, uuid) from public, anon;
revoke all on function public.set_board_private(text, boolean) from public, anon;
grant execute on function public.board_directory() to authenticated;
grant execute on function public.join_board(text) to authenticated;
grant execute on function public.invite_to_board(text, uuid) to authenticated;
grant execute on function public.leave_board(text, uuid) to authenticated;
grant execute on function public.set_board_private(text, boolean) to authenticated;

-- Существующие доски: автор и все назначенные на карточки становятся участниками.
insert into public.board_members (board_id, user_id, role)
select t.id, t.owner_id, 'owner' from public.team_boards t where t.owner_id is not null
on conflict do nothing;
insert into public.board_members (board_id, user_id)
select distinct t.id, u.id
from public.team_boards t
cross join lateral jsonb_array_elements(coalesce(t.data -> 'cards', '[]')) c
join auth.users u on 'u-' || u.id::text = c ->> 'assigneeId'
on conflict do nothing;

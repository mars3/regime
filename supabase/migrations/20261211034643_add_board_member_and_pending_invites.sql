-- Автор доски может сразу добавить сотрудника в участники (без приглашения) и отозвать любое приглашение на свою доску.
-- В каталоге участникам доски видно, кто приглашён и ещё не принял приглашение.

create or replace function public.add_board_member(bid text, uid uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare me uuid := (select auth.uid());
begin
  if me is null or not exists (select 1 from public.team_boards t where t.id = bid and t.owner_id = me) then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = uid) then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.board_members (board_id, user_id) values (bid, uid) on conflict do nothing;
  delete from public.board_invites i where i.board_id = bid and i.user_id = uid;
end $$;
revoke all on function public.add_board_member(text, uuid) from public, anon;
grant execute on function public.add_board_member(text, uuid) to authenticated;

drop policy "board_invites: drop" on public.board_invites;
create policy "board_invites: drop" on public.board_invites for delete to authenticated
  using (user_id = (select auth.uid()) or invited_by = (select auth.uid())
    or exists (select 1 from public.team_boards t where t.id = board_id and t.owner_id = (select auth.uid())));

drop function public.board_directory();
create function public.board_directory()
returns table (id text, title text, private boolean, owner_id uuid, member_count int, members uuid[], is_member boolean, invited_by uuid, invited uuid[])
language sql stable security definer set search_path = ''
as $$
  select t.id, t.data ->> 'title', t.private, t.owner_id,
    (select count(*)::int from public.board_members m where m.board_id = t.id),
    case when not t.private or me.user_id is not null
      then (select array_agg(m.user_id order by m.joined_at) from public.board_members m where m.board_id = t.id) end,
    me.user_id is not null,
    (select i.invited_by from public.board_invites i where i.board_id = t.id and i.user_id = (select auth.uid())),
    case when me.user_id is not null
      then (select array_agg(i.user_id order by i.created_at) from public.board_invites i where i.board_id = t.id) end
  from public.team_boards t
  left join public.board_members me on me.board_id = t.id and me.user_id = (select auth.uid())
  where (select auth.uid()) is not null
  order by t.created_at desc
$$;
revoke all on function public.board_directory() from public, anon;
grant execute on function public.board_directory() to authenticated;

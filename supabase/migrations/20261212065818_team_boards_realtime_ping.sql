-- Realtime-сигнал «доски изменились»: клиенты сразу сверяют версии вместо опроса каждые 6 с.
-- Сообщение пустое — ни id, ни содержимого досок в канал не попадает; права на сами доски по-прежнему проверяет RLS при чтении.
create or replace function public.team_boards_ping()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'changed', 'team-boards', true);
  return null;
end;
$$;
revoke all on function public.team_boards_ping() from public, anon, authenticated;

drop trigger if exists team_boards_ping on public.team_boards;
create trigger team_boards_ping
  after insert or update or delete on public.team_boards
  for each statement execute function public.team_boards_ping();

-- Слушать канал team-boards может только вошедший пользователь; писать в него клиентам нельзя (нет insert-политики).
drop policy if exists "signed-in users receive team-boards pings" on realtime.messages;
create policy "signed-in users receive team-boards pings"
  on realtime.messages for select to authenticated
  using ((select realtime.topic()) = 'team-boards' and realtime.messages.extension = 'broadcast');

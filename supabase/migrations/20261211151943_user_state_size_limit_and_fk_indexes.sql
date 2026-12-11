-- Личные данные: не больше ~5 МБ на пользователя (общие доски уже ограничены 2 МБ)
alter table public.user_state
  add constraint user_state_size check (jsonb_typeof(state) = 'object' and pg_column_size(state) < 5000000);

-- Индексы под внешние ключи общих досок
create index if not exists team_boards_owner_idx on public.team_boards (owner_id);
create index if not exists team_boards_updated_by_idx on public.team_boards (updated_by);

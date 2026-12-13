-- 1. Защита от HTML-вставок через id. Клиент вставляет id доски, колонок, карточек, меток и людей в атрибуты разметки.
--    Разрешены только латиница, цифры, «_» и «-», до 64 символов: для id доски и для всех полей id / *Id / *Ids в данных.
create or replace function public.board_ids_ok(j jsonb, depth int default 0)
returns boolean language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb;
begin
  if depth > 40 then return false; end if;
  if jsonb_typeof(j) = 'object' then
    for k, v in select * from jsonb_each(j) loop
      if (k = 'id' or k ~ 'Id$') and jsonb_typeof(v) = 'string' and (v #>> '{}') !~ '^[A-Za-z0-9_-]{1,64}$' then return false; end if;
      if k ~ 'Ids$' and jsonb_typeof(v) = 'array' and exists (
        select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) = 'string' and (e #>> '{}') !~ '^[A-Za-z0-9_-]{1,64}$') then return false; end if;
      if jsonb_typeof(v) in ('object', 'array') and not public.board_ids_ok(v, depth + 1) then return false; end if;
    end loop;
  elsif jsonb_typeof(j) = 'array' then
    for v in select * from jsonb_array_elements(j) loop
      if jsonb_typeof(v) in ('object', 'array') and not public.board_ids_ok(v, depth + 1) then return false; end if;
    end loop;
  end if;
  return true;
end $$;
revoke execute on function public.board_ids_ok(jsonb, int) from public, anon;
grant execute on function public.board_ids_ok(jsonb, int) to authenticated, service_role; -- нужна для проверки при записи доски

alter table public.team_boards
  add constraint team_boards_id_format check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  add constraint team_boards_data_ids check (public.board_ids_ok(data));

-- 4. board_members меняется только через функции join_board / add_board_member / leave_board (SECURITY DEFINER).
--    Прямые права на запись не нужны: RLS их и так не пропускал, теперь их нет совсем.
revoke all on table public.board_members from anon;
revoke insert, update, delete, truncate, references, trigger on table public.board_members from authenticated;

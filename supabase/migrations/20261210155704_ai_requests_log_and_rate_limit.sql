-- Журнал вопросов к ИИ: кто, когда, какие инструменты вызывались. Клиентам таблица не видна.
create table public.ai_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  question text not null check (char_length(question) <= 2000),
  path text,
  tools jsonb not null default '[]'::jsonb,
  status text not null default 'running' check (status in ('running', 'ok', 'error')),
  error text,
  ms int
);
create index ai_requests_user_time on public.ai_requests (user_id, created_at desc);
alter table public.ai_requests enable row level security; -- политик нет: напрямую не читается и не пишется
revoke all on public.ai_requests from anon, authenticated;

-- Занять «слот»: не больше 20 вопросов в час и 100 в сутки на пользователя. Возвращает id записи журнала.
create or replace function public.ai_take_slot(p_question text, p_path text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_id bigint;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  if (select count(*) from public.ai_requests where user_id = v_uid and created_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.ai_requests where user_id = v_uid and created_at > now() - interval '1 day') >= 100 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.ai_requests (user_id, question, path)
  values (v_uid, left(coalesce(p_question, ''), 2000), left(p_path, 200)) returning id into v_id;
  return v_id;
end $$;

-- Закрыть запись: какие инструменты вызывались и чем кончилось. Только свою и только незакрытую.
create or replace function public.ai_finish(p_id bigint, p_tools jsonb, p_status text, p_error text, p_ms int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.ai_requests
     set tools = coalesce(p_tools, '[]'::jsonb), status = case when p_status in ('ok', 'error') then p_status else 'error' end,
         error = left(p_error, 500), ms = p_ms
   where id = p_id and user_id = auth.uid() and status = 'running';
end $$;

revoke all on function public.ai_take_slot(text, text), public.ai_finish(bigint, jsonb, text, text, int) from public, anon;
grant execute on function public.ai_take_slot(text, text), public.ai_finish(bigint, jsonb, text, text, int) to authenticated;

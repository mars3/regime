-- Все вошедшие пользователи видят ники друг друга (только id, nick, created_at).
drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read all" on public.profiles for select to authenticated using (true);
-- профили создаёт только функция register; клиентам — только чтение
revoke insert, update, delete, truncate, references, trigger on public.profiles from authenticated, anon;
revoke truncate, references, trigger on public.user_state from authenticated, anon;

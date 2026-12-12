-- Лимит 500 изображений на пользователя. Подзапрос к storage.objects внутри его же правила зацикливается,
-- поэтому считаем в функции схемы private (через API она не видна).
create or replace function private.card_image_count()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from storage.objects where bucket_id = 'card-images' and owner_id = (select auth.uid())::text
$$;
revoke all on function private.card_image_count() from public, anon;
grant execute on function private.card_image_count() to authenticated;

drop policy "card images: add" on storage.objects;
create policy "card images: add" on storage.objects for insert to authenticated with check (
  bucket_id = 'card-images'
  and storage.extension(name) in ('webp', 'jpg')
  and (
    ((storage.foldername(name))[1] = 'u' and (storage.foldername(name))[2] = (select auth.uid())::text)
    or ((storage.foldername(name))[1] = 'b' and exists (
      select 1 from public.team_boards t
      where t.id = (storage.foldername(name))[2] and (t.owner_id = (select auth.uid()) or private.is_board_member(t.id))))
  )
  and (select private.card_image_count()) < 500
);

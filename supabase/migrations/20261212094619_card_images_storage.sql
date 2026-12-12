-- Изображения в карточках: приватная корзина card-images.
-- Пути: u/<user_id>/<image>.<ext> для личных досок, b/<board_id>/<image>.<ext> для общих.
-- Файлы сжимает клиент, здесь лишь потолок 2 МБ и два формата.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('card-images', 'card-images', false, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

-- Читать: свою папку или папку доски, которую пользователь видит (RLS team_boards).
create policy "card images: read" on storage.objects for select to authenticated using (
  bucket_id = 'card-images' and (
    ((storage.foldername(name))[1] = 'u' and (storage.foldername(name))[2] = (select auth.uid())::text)
    or ((storage.foldername(name))[1] = 'b' and exists (
      select 1 from public.team_boards t where t.id = (storage.foldername(name))[2]))
  )
);

-- Добавлять: свою папку или доску, где пользователь владелец или участник.
-- (В первой версии лимит считался подзапросом к storage.objects прямо в правиле и зацикливался;
-- исправлено в 20261212094704_card_images_quota_fn.)
create policy "card images: add" on storage.objects for insert to authenticated with check (
  bucket_id = 'card-images'
  and storage.extension(name) in ('webp', 'jpg')
  and (
    ((storage.foldername(name))[1] = 'u' and (storage.foldername(name))[2] = (select auth.uid())::text)
    or ((storage.foldername(name))[1] = 'b' and exists (
      select 1 from public.team_boards t
      where t.id = (storage.foldername(name))[2] and (t.owner_id = (select auth.uid()) or private.is_board_member(t.id))))
  )
);

create policy "card images: delete" on storage.objects for delete to authenticated using (
  bucket_id = 'card-images' and (
    ((storage.foldername(name))[1] = 'u' and (storage.foldername(name))[2] = (select auth.uid())::text)
    or ((storage.foldername(name))[1] = 'b' and exists (
      select 1 from public.team_boards t
      where t.id = (storage.foldername(name))[2] and (t.owner_id = (select auth.uid()) or private.is_board_member(t.id))))
  )
);

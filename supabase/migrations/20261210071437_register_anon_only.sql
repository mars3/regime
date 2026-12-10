-- Регистрация нужна только гостям; вошедшим пользователям функция не нужна
revoke execute on function public.register(text, text) from authenticated;

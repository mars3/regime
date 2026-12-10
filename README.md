# regime

**Русский · [Қазақша](#қазақша) · [English](#english)**

### Русский

**Режим не обсуждается. Режим соблюдается.**

Каждая задача — на доске. Каждый срок — под контролем. Каждое решение — записано и не теряется.
Здесь не ждут вдохновения и не ищут, кто виноват. Здесь открывают доску, берут карточку и доводят её до конца.
Просрочка видна всем. Готовое видно всем. Работа идёт каждый день, а не когда придётся.

Проект двигается тогда, когда двигаешься ты. Открывай regime и делай.

regime — проектная доска бюро: доски, карточки, сроки, карта участка. Вход по нику и паролю, данные хранятся в Supabase.

### Қазақша

**Режим талқыланбайды. Режим сақталады.**

Әр тапсырма — тақтада. Әр мерзім — бақылауда. Әр шешім — жазылған және жоғалмайды.
Мұнда шабыт күтпейді, кінәлі іздемейді. Мұнда тақтаны ашады, карточканы алады және оны соңына дейін жеткізеді.
Мерзімі өткені бәріне көрінеді. Біткені бәріне көрінеді. Жұмыс реті келгенде емес, күн сайын жүреді.

Сен қозғалғанда ғана жоба алға жылжиды. regime-ді аш та, істе.

regime — бюроның жобалық тақтасы: тақталар, карточкалар, мерзімдер, учаске картасы. Кіру лақап ат пен құпиясөз арқылы, деректер Supabase-те сақталады.

### English

**The regime is not up for debate. The regime is kept.**

Every task is on the board. Every deadline is under control. Every decision is written down and never lost.
Nobody here waits for inspiration or looks for someone to blame. Here you open the board, take a card and see it through.
What is overdue, everyone sees. What is done, everyone sees. The work happens every day, not when it suits.

The project moves when you move. Open regime and get it done.

regime is a project board for an architecture studio: boards, cards, deadlines, a site map. Sign in with a nickname and password; data is stored in Supabase.

---

Приложение — один статический файл `index.html` без зависимостей. Его можно открыть в браузере или выложить на любой статический хостинг: GitHub Pages, Netlify, Cloudflare Pages, Vercel или свой сервер.

## Что внутри

| Путь | Что это |
|---|---|
| `index.html` | готовое приложение (собирается из `src/`, в репозитории хранится собранная версия) |
| `src/app.html` | исходник: разметка, стили Liquid Glass, весь JS |
| `src/seed.json` | демо-данные бюро |
| `src/config.json` | адрес проекта Supabase и **публичный** ключ |
| `build.py` | сборка `index.html` |
| `supabase/migrations/` | схема базы: профили, состояние пользователя, RLS, регистрация |
| `supabase/config.toml` | настройки Supabase CLI |
| `tests/` | проверки в браузере (Playwright) |
| `.github/workflows/` | CI: сборка и тесты; применение миграций к Supabase |

## Возможности

- Пространства «Бюро» и «Личное», лучи и диск.
- Доски из шаблонов (Стадия П, Улица, Заметки), архив.
- Колонки и карточки: ответственный, сроки, приоритет, метки, чек-лист, связи, обсуждение, точка на карте.
- 8 видов: доска, список, календарь, Гант, холст, созвездия, модель, карта (схема и спутник).
- Перетаскивание мышью и долгим нажатием на телефоне.
- Фильтры, поиск, выгрузка в JSON, панель «Спросить».
- Вход по нику и паролю, синхронизация между устройствами. Можно работать и без входа, тогда данные остаются только на устройстве.

## База и вход (Supabase)

Облачный проект **regime** (`aqkahreixgtmrsxjlyoq`, регион ap-south-1).

- **Регистрация** — RPC `public.register(p_nick, p_password)`.
  - Ник: 3–24 символа (латиница, цифры, `. _ -`), регистр не важен.
  - Пароль: 8–72 символа, хранится как хэш bcrypt.
  - Ник превращается в служебный адрес `<ник>@users.regime.app`. Почта не нужна, письма не отправляются.
- **Вход** — стандартный `POST /auth/v1/token?grant_type=password`. Токен обновляется автоматически.
- **Данные** — таблица `public.user_state`: один JSON на аккаунт. RLS даёт доступ только к своей строке. Сохранение идёт с паузой 0,8 с. Без сети правки ждут на устройстве и отправляются позже.
- **Ключи.** В приложении лежит только publishable-ключ. Ключи `service_role` и `sb_secret_…` в клиент класть нельзя, `build.py` от этого защищает.

Ограничения:
- Пароль без почты не восстановить.
- При одновременной правке одного аккаунта с двух устройств побеждает последнее сохранение.
- Общих досок для разных аккаунтов пока нет.

### Свой проект Supabase

```bash
supabase link --project-ref <ref>
supabase db push                         # применит supabase/migrations
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_... python3 build.py
```

Или впишите адрес и ключ в `src/config.json`.

### Миграции через GitHub Actions

Workflow `Supabase migrations` применяет новые файлы из `supabase/migrations` при пуше в `main`. Для этого нужны секреты репозитория (Settings → Secrets and variables → Actions):

- `SUPABASE_ACCESS_TOKEN` — персональный токен Supabase, лучше ограниченный этим проектом;
- `SUPABASE_DB_PASSWORD` — пароль базы (Supabase → Project Settings → Database).

Без секретов шаг пропускается с предупреждением.

## Разработка

```bash
python3 build.py        # src/ → index.html
npm ci && npx playwright install chromium
npm test                # офлайн-проверки: доски, режимы, песочница, карта
npm run test:live       # плюс регистрация и вход на настоящем Supabase (создаёт аккаунты qa_*)
```

Правьте `src/app.html`, затем пересоберите `index.html` и закоммитьте его. CI проверяет, что он актуален.

**ИИ.** Подключается функцией `window.REGIME_AI = async ({ question, today, sources }) => ({ ok: true, text })`. Без неё панель находит подходящие карточки сама, лучи не списываются.

**Клавиши:** `/` — поиск, `n` — новая карточка, `1`–`8` — виды, `Esc` — закрыть карточку.

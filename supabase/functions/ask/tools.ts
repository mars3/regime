// Инструменты для ИИ. Каждый: проверяет аргументы, возвращает JSON, при ошибке — { error: "..." }.
// Данные читаются с токеном пользователя через PostgREST, поэтому действуют те же правила RLS, что и в приложении:
// пользователь (и ИИ от его имени) видит только свои личные доски, общие доски бюро и профили участников.
// Скрытые карточки («скрыть от гостя и от ИИ») в ответы инструментов не попадают никогда.
import { calendarYear, PC_YEARS } from './calendar.ts';
import { readWebPage, webSearch, type WebEnv } from './web.ts';

export type Ctx = { sbUrl: string; apikey: string; jwt: string; path: string; today: string; web?: WebEnv; cache?: Promise<Workspace>; parts?: Map<string, Promise<Workspace>> };
type Card = { id: string; title: string; body?: string; columnId?: string; assigneeId?: string | null; start?: string | null; due?: string | null; done?: boolean; doneAt?: string | null; priority?: string; hidden?: boolean; labelIds?: string[]; checks?: { text: string; done: boolean }[]; notes?: { text: string; authorId?: string; at?: number }[] };
type Board = { id: string; title: string; blurb?: string; kind?: string; space?: string; archived?: boolean; columns?: { id: string; title: string }[]; labels?: { id: string; title?: string; name?: string }[]; cards?: Card[] };
type Person = { id: string; name: string; title?: string; nick?: string };
type FileRec = { id: string; name: string; kind?: string; size?: string; boardId?: string; cardId?: string | null };
type Workspace = { boards: Board[]; files: FileRec[]; people: Person[] };

/* ───────── определения для модели ───────── */
export const TOOLS = [
  {
    type: 'function', name: 'search_project',
    description: 'Полнотекстовый поиск по материалам проекта: названия и описания досок, карточки (текст, заметки, чек-листы), прикреплённые файлы. Подходит для вопросов «что решили по…», «где документ…», «кто делает…».',
    parameters: { type: 'object', properties: {
      query: { type: 'string', description: 'Что искать, 2–200 символов' },
      board_id: { type: 'string', description: 'Искать только на этой доске (необязательно)' },
      limit: { type: 'integer', minimum: 1, maximum: 20, description: 'Сколько результатов, по умолчанию 8' },
    }, required: ['query'] },
  },
  {
    type: 'function', name: 'query_database',
    description: 'Готовые безопасные запросы к данным бюро (сырого SQL нет). query: list_boards — все доски; board_summary — колонки, счётчики, просрочки доски (params.board_id); cards — карточки с фильтрами (params.board_id — необязательно: без него по всем доскам; column, assignee, status: open|done|overdue|due_soon, limit); card — одна карточка целиком (params.board_id, params.card_id); people — участники бюро.',
    parameters: { type: 'object', properties: {
      query: { type: 'string', enum: ['list_boards', 'board_summary', 'cards', 'card', 'people'] },
      params: { type: 'object', description: 'Параметры запроса', properties: {
        board_id: { type: 'string' }, card_id: { type: 'string' }, column: { type: 'string', description: 'id или название колонки' },
        assignee: { type: 'string', description: 'id, имя или ник участника' }, status: { type: 'string', enum: ['open', 'done', 'overdue', 'due_soon'] },
        include_archived: { type: 'boolean' }, limit: { type: 'integer', minimum: 1, maximum: 50 },
      } },
    }, required: ['query'] },
  },
  {
    type: 'function', name: 'get_page_content',
    description: 'Содержимое страницы приложения в виде данных. path: "/" — главная (доски), "/b/<board_id>" — доска, "/prod/<год>" — производственный календарь РК (2025–2027). Без path — страница, открытая у пользователя сейчас.',
    parameters: { type: 'object', properties: {
      path: { type: 'string', description: 'Путь страницы, например /b/b-stage или /prod/2026' },
      six_day_week: { type: 'boolean', description: 'Только для календаря: шестидневка вместо пятидневки' },
      hours_per_week: { type: 'number', minimum: 1, maximum: 60, description: 'Только для календаря: недельная норма часов, по умолчанию 40' },
    } },
  },
  {
    type: 'function', name: 'propose_cards',
    description: 'Предложить новые карточки на открытой доске (например, из надиктованного текста). Карточки НЕ создаются: пользователь увидит список и сам нажмёт «Добавить». Вызывай один раз со всеми карточками. Даты — только если они есть в тексте или однозначно из него следуют; иначе не указывай.',
    parameters: { type: 'object', properties: {
      cards: { type: 'array', minItems: 1, maxItems: 30, description: 'Карточки по порядку', items: { type: 'object', properties: {
        title: { type: 'string', description: 'Коротко, с глагола: «Запросить ТУ на сети», до 120 символов' },
        body: { type: 'string', description: 'Подробности из текста: кто, что, условия, договорённости. Можно пусто' },
        column: { type: 'string', description: 'Название колонки доски; по умолчанию первая' },
        assignee: { type: 'string', description: 'Имя или ник ответственного, только если назван в тексте' },
        start: { type: 'string', description: 'Дата начала YYYY-MM-DD' },
        due: { type: 'string', description: 'Срок YYYY-MM-DD' },
        priority: { type: 'string', enum: ['low', 'normal', 'high', 'critical'] },
        checklist: { type: 'array', maxItems: 20, items: { type: 'string' }, description: 'Подшаги задачи, если в тексте есть перечень' },
      }, required: ['title'] } },
    }, required: ['cards'] },
  },
  {
    type: 'function', name: 'search_site',
    description: 'Поиск по справке о приложении regime: что умеет каждая функция, правила баллов KPI, как работает общее бюро, календарь, профиль, сообщения, гостевой режим.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'Что искать, 2–200 символов' } }, required: ['query'] },
  },
];

/* ───────── загрузка данных (с токеном пользователя) ───────── */
async function rest(ctx: Ctx, path: string) {
  const r = await fetch(`${ctx.sbUrl}/rest/v1/${path}`, { headers: { apikey: ctx.apikey, Authorization: `Bearer ${ctx.jwt}` }, signal: AbortSignal.timeout(10e3) });
  if (!r.ok) throw new Error(`database ${r.status}`);
  return r.json();
}
// Данные читаются по нужде: вопрос про одну доску загружает только её (плюс личное состояние и профили),
// все общие доски — лишь для вопросов по всему бюро. В пределах одного запроса загруженное переиспользуется.
function workspace(ctx: Ctx, only?: string[]): Promise<Workspace> {
  if (ctx.cache || !only) return ctx.cache ??= load(ctx);
  const key = [...new Set(only)].sort().join('\n');
  ctx.parts ??= new Map();
  if (!ctx.parts.has(key)) ctx.parts.set(key, load(ctx, [...new Set(only)]));
  return ctx.parts.get(key)!;
}
async function load(ctx: Ctx, only?: string[]): Promise<Workspace> {
  const ids = only ? `&id=in.(${only.map((id) => encodeURIComponent(JSON.stringify(id))).join(',')})` : '';
  const [team, state, profiles] = await Promise.all([
    only?.length === 0 ? [] : rest(ctx, `team_boards?select=id,data${ids}`),
    rest(ctx, 'user_state?select=state'),
    rest(ctx, 'profiles?select=id,nick,name,title'),
  ]);
  const st = state?.[0]?.state || {};
  const teamIds = new Set<string>((team || []).map((r: { id: string }) => r.id));
  const boards: Board[] = [
    ...(team || []).map((r: { id: string; data: Board }) => ({ ...r.data, id: r.id, space: 'team' })),
    ...((st.boards || []) as Board[]).filter((b) => !teamIds.has(b.id) && b.space !== 'team'),
  ];
  const people = new Map<string, Person>();
  for (const p of (st.people || []) as Person[]) people.set(p.id, p);
  for (const p of profiles || []) people.set(`u-${p.id}`, { id: `u-${p.id}`, nick: p.nick, name: p.name || p.nick, title: p.title || 'участник' });
  return { boards, files: (st.files || []) as FileRec[], people: [...people.values()] };
}
const bidArg = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : str(v, 1, 120, 'board_id'));

/* ───────── помощники ───────── */
const str = (v: unknown, min: number, max: number, name: string) => {
  if (typeof v !== 'string') throw new Error(`${name}: нужна строка`);
  const s = v.trim(); if (s.length < min || s.length > max) throw new Error(`${name}: от ${min} до ${max} символов`);
  return s;
};
const optStr = (v: unknown, name: string) => (v === undefined || v === null || v === '' ? undefined : str(v, 1, 120, name));
const int = (v: unknown, def: number, max: number) => { const n = Number(v ?? def); return Number.isInteger(n) && n >= 1 ? Math.min(n, max) : def; };
const visible = (b: Board) => (b.cards || []).filter((c) => !c.hidden);
const clip = (s = '', n = 280) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const words = (q: string) => (q.toLowerCase().match(/[a-zа-яёәғқңөұүһі0-9]{2,}/g) || []).map((w) => (w.length > 5 ? w.slice(0, w.length - 2) : w));
const isLate = (c: Card, today: string) => !!(c.due && c.due < today && !c.done);
const addDays = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function board(ws: Workspace, id: unknown) {
  const bid = str(id, 1, 120, 'board_id');
  const b = ws.boards.find((x) => x.id === bid);
  if (!b) throw new Error(`доска ${bid} не найдена или нет доступа`);
  return b;
}
function cardBrief(ws: Workspace, b: Board, c: Card, today: string) {
  const who = ws.people.find((p) => p.id === c.assigneeId);
  return {
    board_id: b.id, card_id: c.id, title: c.title,
    column: b.columns?.find((x) => x.id === c.columnId)?.title ?? null,
    assignee: who ? who.name : null, due: c.due || null, done: !!c.done, overdue: isLate(c, today),
    priority: c.priority || 'normal', checklist: c.checks?.length ? `${c.checks.filter((k) => k.done).length}/${c.checks.length}` : null,
  };
}
function cardFull(ws: Workspace, b: Board, c: Card, today: string) {
  const name = (id?: string | null) => ws.people.find((p) => p.id === id)?.name ?? null;
  const labels = (c.labelIds || []).map((id) => b.labels?.find((l) => l.id === id)).map((l) => l?.title || l?.name).filter(Boolean);
  return {
    ...cardBrief(ws, b, c, today), board: b.title, body: c.body || '', start: c.start || null, done_at: c.doneAt || null, labels,
    checklist_items: (c.checks || []).map((k) => ({ text: k.text, done: !!k.done })),
    notes: (c.notes || []).map((n) => ({ author: name(n.authorId), text: n.text, at: n.at ? new Date(n.at).toISOString().slice(0, 10) : null })),
    files: ws.files.filter((f) => f.boardId === b.id && f.cardId === c.id).map((f) => ({ name: f.name, kind: f.kind, size: f.size })),
  };
}
function boardSummary(ws: Workspace, b: Board, today: string) {
  const cards = visible(b);
  return {
    board_id: b.id, title: b.title, description: b.blurb || '', space: b.space === 'team' ? 'бюро (общая)' : 'личная', archived: !!b.archived,
    columns: (b.columns || []).map((col) => ({ id: col.id, title: col.title, cards: cards.filter((c) => c.columnId === col.id).length })),
    cards_total: cards.length, done: cards.filter((c) => c.done).length, overdue: cards.filter((c) => isLate(c, today)).length,
    files: ws.files.filter((f) => f.boardId === b.id).length,
  };
}

/* ───────── реализации ───────── */
async function search_project(args: Record<string, unknown>, ctx: Ctx) {
  const q = str(args.query, 2, 200, 'query'), limit = int(args.limit, 8, 20), only = bidArg(args.board_id);
  const ws = await workspace(ctx, only ? [only] : undefined), ws_ = words(q);
  if (!ws_.length) throw new Error('query: нет слов для поиска');
  const score = (title: string, text: string) => ws_.reduce((a, w) => a + (title.toLowerCase().includes(w) ? 3 : 0) + (text.toLowerCase().includes(w) ? 1 : 0), 0);
  const hits: { score: number; hit: Record<string, unknown> }[] = [];
  for (const b of ws.boards) {
    if (only && b.id !== only) continue;
    const s = score(b.title, b.blurb || ''); if (s) hits.push({ score: s, hit: { type: 'board', board_id: b.id, title: b.title, snippet: clip(b.blurb) } });
    for (const c of visible(b)) {
      const text = [c.body, ...(c.notes || []).map((n) => n.text), ...(c.checks || []).map((k) => k.text)].join('\n');
      const sc = score(c.title, text); if (!sc) continue;
      const at = ws_.map((w) => text.toLowerCase().indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
      hits.push({ score: sc, hit: { type: 'card', ...cardBrief(ws, b, c, ctx.today), board: b.title, snippet: clip(text.slice(Math.max(0, at - 60)).trim()) } });
    }
  }
  for (const f of ws.files) {
    if (only && f.boardId !== only) continue;
    const s = score(f.name, ''); if (s) hits.push({ score: s, hit: { type: 'file', name: f.name, kind: f.kind, size: f.size, board_id: f.boardId, card_id: f.cardId || null } });
  }
  hits.sort((a, b) => b.score - a.score);
  return { query: q, total: hits.length, results: hits.slice(0, limit).map((h) => h.hit) };
}

async function query_database(args: Record<string, unknown>, ctx: Ctx) {
  const q = str(args.query, 1, 40, 'query'), p = (args.params && typeof args.params === 'object' ? args.params : {}) as Record<string, unknown>;
  const today = ctx.today, bid = bidArg(p.board_id);
  // list_boards и cards без board_id — по всему бюро; people — без досок; остальное — только нужная доска.
  const ws = await workspace(ctx, q === 'people' ? [] : q === 'list_boards' || !bid ? undefined : [bid]);
  switch (q) {
    case 'list_boards':
      return { boards: ws.boards.filter((b) => p.include_archived || !b.archived).map((b) => ({ board_id: b.id, title: b.title, space: b.space === 'team' ? 'бюро' : 'личная', archived: !!b.archived, cards: visible(b).length, overdue: visible(b).filter((c) => isLate(c, today)).length })) };
    case 'board_summary':
      return boardSummary(ws, board(ws, p.board_id), today);
    case 'cards': {
      // без board_id — по всем доступным неархивным доскам
      const bs = p.board_id === undefined || p.board_id === null || p.board_id === '' ? ws.boards.filter((b) => !b.archived) : [board(ws, p.board_id)];
      const col = optStr(p.column, 'column'), who = optStr(p.assignee, 'assignee')?.replace(/^@+/, ''), status = optStr(p.status, 'status');
      if (status && !['open', 'done', 'overdue', 'due_soon'].includes(status)) throw new Error('status: open, done, overdue или due_soon');
      const colOk = (b: Board) => new Set((b.columns || []).filter((x) => x.id === col || x.title.toLowerCase() === col!.toLowerCase()).map((x) => x.id));
      if (col && !bs.some((b) => colOk(b).size)) throw new Error(`колонка «${col}» не найдена; есть: ${[...new Set(bs.flatMap((b) => (b.columns || []).map((x) => x.title)))].join(', ')}`);
      const people = who ? ws.people.filter((x) => [x.id, x.name, x.nick].some((v) => v && v.toLowerCase() === who.toLowerCase())).map((x) => x.id) : null;
      if (who && !people!.length) throw new Error(`участник «${who}» не найден`);
      const soon = addDays(today, 7);
      const list = bs.flatMap((b) => { const cols = col ? colOk(b) : null; return visible(b).filter((c) => (!cols || cols.has(c.columnId || '')) && (!people || people.includes(c.assigneeId || ''))
        && (!status || (status === 'open' ? !c.done : status === 'done' ? !!c.done : status === 'overdue' ? isLate(c, today) : !c.done && !!c.due && c.due >= today && c.due <= soon))).map((c) => ({ b, c })); });
      const limit = int(p.limit, 25, 50);
      return { board: bs.length === 1 ? bs[0].title : `все доски (${bs.length})`, total: list.length, cards: list.slice(0, limit).map(({ b, c }) => ({ ...cardBrief(ws, b, c, today), ...(bs.length > 1 ? { board: b.title } : {}) })) };
    }
    case 'card': {
      const b = board(ws, p.board_id), cid = str(p.card_id, 1, 120, 'card_id');
      const c = visible(b).find((x) => x.id === cid);
      if (!c) throw new Error(`карточка ${cid} не найдена (или скрыта от ИИ)`);
      return cardFull(ws, b, c, today);
    }
    case 'people':
      return { people: ws.people.map((x) => ({ id: x.id, name: x.name, nick: x.nick || null, title: x.title || null })) };
    default:
      throw new Error(`неизвестный запрос ${q}; доступны: list_boards, board_summary, cards, card, people`);
  }
}

async function get_page_content(args: Record<string, unknown>, ctx: Ctx) {
  const path = (optStr(args.path, 'path') ?? ctx.path ?? '/').replace(/^#/, '').split('?')[0] || '/';
  if (path === '/' || path === '') { const ws = await workspace(ctx); return { page: 'Главная: доски', boards: ws.boards.filter((b) => !b.archived).map((b) => boardSummary(ws, b, ctx.today)) }; }
  const bm = path.match(/^\/b\/([^/]+)$/);
  if (bm) { const id = decodeURIComponent(bm[1]), ws = await workspace(ctx, [id]), b = board(ws, id); return { page: `Доска «${b.title}»`, ...boardSummary(ws, b, ctx.today), cards: visible(b).map((c) => cardBrief(ws, b, c, ctx.today)) }; }
  const pm = path.match(/^\/prod(?:\/(\d{4}))?\/?$/);
  if (pm) {
    const y = Number(pm[1] || ctx.today.slice(0, 4));
    if (!PC_YEARS.includes(y)) throw new Error(`календарь есть на ${PC_YEARS.join(', ')} годы`);
    const h = args.hours_per_week === undefined ? 40 : Number(args.hours_per_week);
    if (!(h >= 1 && h <= 60)) throw new Error('hours_per_week: от 1 до 60');
    return { page: `Производственный календарь РК ${y}`, ...calendarYear(y, !!args.six_day_week, h) };
  }
  throw new Error(`страница ${path} не найдена; есть "/", "/b/<id>", "/prod/<год>"`);
}

// Справка о приложении. Новый раздел — просто новая строка здесь.
const SITE_DOCS = [
  { title: 'Доски и карточки', path: '/', text: 'Доска — колонки и карточки. Виды: доска (канбан), список, календарь сроков, Гант, холст, созвездия (связи карточек). Карточка: текст, ответственный, срок, приоритет, метки, чек-лист, заметки, файлы, связи. Кнопка «Карточка» создаёт новую, карандаш — переименовать доску и описание.' },
  { title: 'Общее бюро и личные доски', path: '/', text: 'Пространство «Бюро» — общие доски. Открытую доску видят все, править могут её участники; присоединиться может любой (кнопка «Присоединиться»). Приватная доска видна в списке, но открыть её могут только участники; войти — по приглашению (кнопка с участниками в шапке доски → «Пригласить»). Правки сливаются по карточкам. «Личное» видно только вам. В архив доску бюро отправляет только её автор.' },
  { title: 'Баллы и рейтинг (KPI)', path: '/', text: 'Карточка закрыта в срок — 10/20/35/50 баллов по приоритету (низкий → критический), с опозданием — вдвое меньше; пункт чек-листа — 2 балла. Баллы получает ответственный, если его нет — тот, кто закрыл. Сняли отметку — баллы ушли.' },
  { title: 'Скрытые карточки и гостевой режим', path: '/', text: 'Карточку можно скрыть от гостя и от ИИ. Кнопка «Как гость» показывает доску глазами гостя: скрытые карточки не видны, править нельзя. ИИ скрытые карточки не получает.' },
  { title: 'Спросить и файлы', path: '/', text: 'Кнопки «Спросить» и «Файлы» в панели фильтров доски открывают окно: вопросы к ИИ о проекте и список файлов доски.' },
  { title: 'Советник', path: '/', text: 'Кнопка «Советник» на главной, рядом с производственным календарём, открывает ИИ-помощника по всему бюро: отвечает по всем доскам, календарю и нормам РК, ищет в интернете и даёт ссылки на источники. Разговор Советника отдельный от ИИ на доске. Предлагать карточки умеет только ИИ на доске (кнопка «Спросить»).' },
  { title: 'Производственный календарь РК', path: '/prod/2026', text: 'Календарь Казахстана на 2025–2027 годы по Закону «О праздниках» и ТК РК: праздники, переносы выходных, пятидневка и шестидневка, норма часов 40/36/24 или своя, калькулятор рабочих дней и часов за период, нормы по месяцам, кварталам, полугодиям, ручные правки дней, печать. Сокращённых предпраздничных дней в РК нет.' },
  { title: 'Сообщения', path: '/', text: 'Личные сообщения между пользователями: меню → «Сообщения». Значок на логотипе показывает непрочитанные.' },
  { title: 'Профиль и вход', path: '/', text: 'Вход по нику и паролю. Профиль (аватар справа вверху): имя и должность видят все участники, смена пароля с проверкой текущего, выход. Ник — это логин, он не меняется. Без входа данные хранятся только на этом устройстве.' },
  { title: 'Оформление и настройки', path: '/', text: 'Меню → «Настройки»: две темы — «Ночное стекло» (тёмная) и «Мягкая» (светлая).' },
];
/* ───────── предложение карточек (ничего не записывает) ───────── */
const validDate = (v: unknown, name: string, warn: string[]) => {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim(), m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  if (!m || !d || d.getUTCMonth() !== +m[2] - 1 || +m[1] < 2020 || +m[1] > 2035) { warn.push(`${name}: дата «${clip(s, 20)}» не распознана — не указана`); return null; }
  return s;
};
async function propose_cards(args: Record<string, unknown>, ctx: Ctx) {
  const bm = (ctx.path || '').match(/^\/b\/([^/?#]+)/);
  if (!bm) throw new Error('доска не открыта: предлагать карточки можно только на странице доски');
  const id = decodeURIComponent(bm[1]), ws = await workspace(ctx, [id]), b = board(ws, id);
  if (b.archived) throw new Error('доска в архиве');
  if (!Array.isArray(args.cards) || !args.cards.length) throw new Error('cards: нужен непустой список');
  if (args.cards.length > 30) throw new Error('cards: не больше 30 за раз');
  const cols = b.columns || [], warnings: string[] = [];
  const findPerson = (q: string) => {
    const t = q.toLowerCase().replace(/^@/, '');
    const exact = ws.people.filter((p) => [p.name, p.nick].some((v) => v && v.toLowerCase() === t));
    const part = exact.length ? exact : ws.people.filter((p) => [p.name, p.nick].some((v) => v && v.toLowerCase().split(/\s+/).some((w) => w.startsWith(t.slice(0, Math.max(3, t.length - 2))))));
    return part.length === 1 ? part[0] : null;
  };
  const cards = (args.cards as unknown[]).map((raw, i) => {
    const x = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const n = `карточка ${i + 1}`;
    const title = str(x.title, 1, 200, `${n}: title`);
    const body = typeof x.body === 'string' ? x.body.trim().slice(0, 2000) : '';
    let column_id: string | null = null, column: string | null = null;
    if (typeof x.column === 'string' && x.column.trim()) {
      const c = cols.find((k) => k.title.toLowerCase() === x.column!.toString().trim().toLowerCase() || k.id === x.column);
      if (c) { column_id = c.id; column = c.title; } else warnings.push(`${n}: колонки «${clip(String(x.column), 40)}» нет — будет первая`);
    }
    let assignee_id: string | null = null, assignee: string | null = null;
    if (typeof x.assignee === 'string' && x.assignee.trim()) {
      const p = findPerson(x.assignee.trim());
      if (p) { assignee_id = p.id; assignee = p.name; } else warnings.push(`${n}: участник «${clip(x.assignee, 40)}» не найден — без ответственного`);
    }
    let start = validDate(x.start, `${n}: начало`, warnings), due = validDate(x.due, `${n}: срок`, warnings);
    if (start && due && start > due) { warnings.push(`${n}: начало позже срока — начало убрано`); start = null; }
    const priority = ['low', 'normal', 'high', 'critical'].includes(String(x.priority)) ? String(x.priority) : 'normal';
    const checklist = Array.isArray(x.checklist) ? x.checklist.filter((t) => typeof t === 'string' && t.trim()).slice(0, 20).map((t) => (t as string).trim().slice(0, 200)) : [];
    return { title, body, column_id, column, assignee_id, assignee, start, due, priority, checklist };
  });
  return { board_id: b.id, board: b.title, count: cards.length, cards, warnings,
    note: 'Карточки ещё не созданы. Пользователь видит список и сам нажимает «Добавить».' };
}

async function search_site(args: Record<string, unknown>) {
  const q = str(args.query, 2, 200, 'query'), ws_ = words(q);
  const res = SITE_DOCS.map((d) => ({ d, s: ws_.reduce((a, w) => a + (d.title.toLowerCase().includes(w) ? 3 : 0) + (d.text.toLowerCase().includes(w) ? 1 : 0), 0) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 4).map((x) => x.d);
  return { query: q, results: res.length ? res : SITE_DOCS.map((d) => ({ title: d.title, path: d.path })) };
}

const HANDLERS: Record<string, (args: Record<string, unknown>, ctx: Ctx) => Promise<unknown>> = {
  search_project, query_database, get_page_content, search_site, propose_cards,
  web_search: (a, ctx) => webSearch(a, ctx.web || {}), read_web_page: (a, ctx) => readWebPage(a, ctx.web || {}),
};

/** Выполнить вызов модели. Никогда не бросает: ошибка возвращается как { error } — модель сможет на неё ответить. */
export async function runTool(name: string, rawArgs: string, ctx: Ctx): Promise<{ ok: boolean; output: unknown }> {
  const fn = HANDLERS[name];
  if (!fn) return { ok: false, output: { error: `неизвестный инструмент ${name}` } };
  let args: Record<string, unknown>;
  try { args = rawArgs ? JSON.parse(rawArgs) : {}; if (!args || typeof args !== 'object' || Array.isArray(args)) throw 0; }
  catch { return { ok: false, output: { error: 'аргументы должны быть JSON-объектом' } }; }
  try { return { ok: true, output: await fn(args, ctx) }; }
  catch (e) { return { ok: false, output: { error: e instanceof Error ? e.message : String(e) } }; }
}

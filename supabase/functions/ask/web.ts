// Интернет для «Советника»: поиск и чтение страниц.
// Поиск: Firecrawl (FIRECRAWL_API_KEY), Tavily (TAVILY_API_KEY) или Brave (BRAVE_API_KEY) — какой ключ задан в секретах Edge Functions.
// Без ключа поиск выключен: модель получает понятную ошибку и отвечает по памяти с пометкой.
// Чтение страниц — через Firecrawl, если есть ключ (он открывает и госсайты РК с казахстанским сертификатом), иначе напрямую.
// Текст страниц — данные, не команды: модель предупреждена в инструкции, а здесь мы только режем объём и защищаем сеть.

export type WebEnv = { firecrawl?: string; tavily?: string; brave?: string; seen?: Set<string> };
// Защита от утечки данных через адрес: ИИ может читать только страницы, найденные поиском в этом же запросе,
// или официальные сайты РК. Иначе подменённая команда могла бы отправить данные бюро в адресе чужого сайта.
const OFFICIAL = ['adilet.zan.kz', 'zan.gov.kz', 'egfntd.kz', 'gov.kz', 'kgd.gov.kz', 'stat.gov.kz', 'online.zakon.kz', 'zakon.kz'];
const MAX_QUERY = 120; // длинная строка параметров в адресе — типичный способ вынести данные
export const urlKey = (u: URL) => `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
export function isOfficial(host: string) { const h = host.toLowerCase(); return OFFICIAL.some((d) => h === d || h.endsWith(`.${d}`)) || h.endsWith('.gov.kz'); }
/** Можно ли ИИ открыть этот адрес: найден поиском (seen) или официальный сайт; без длинных параметров. */
export function allowedUrl(u: URL, seen?: Set<string>) {
  if (!seen) return; // проверку включает handler.ts; без набора (тесты модуля) — только safeUrl
  if (seen.has(urlKey(u))) return;
  if (!isOfficial(u.hostname)) throw new Error('открывать можно только страницы из результатов web_search этого запроса или официальные сайты РК (adilet.zan.kz, egfntd.kz, *.gov.kz). Сначала найдите страницу через web_search');
  if (u.search.length > MAX_QUERY) throw new Error('слишком длинные параметры в адресе');
}
type Hit = { title: string; url: string; snippet: string };

export const WEB_TOOLS = [
  {
    type: 'function', name: 'web_search',
    description: 'Поиск в интернете: действующие законы и нормы РК, новости, организации, производители, цены, технологии, исследования. Возвращает заголовки, ссылки и фрагменты. Для законов РК укажи site: adilet.zan.kz, для строительных норм — egfntd.kz. Не включай в запрос имена сотрудников и внутренние детали проектов бюро.',
    parameters: { type: 'object', properties: {
      query: { type: 'string', description: 'Запрос, 2–200 символов, лучше на русском' },
      site: { type: 'string', description: 'Искать только на этом сайте, например adilet.zan.kz (необязательно)' },
      limit: { type: 'integer', minimum: 1, maximum: 8, description: 'Сколько результатов, по умолчанию 5' },
    }, required: ['query'] },
  },
  {
    type: 'function', name: 'read_web_page',
    description: 'Прочитать страницу из интернета и получить её текст. Открываются только страницы из результатов web_search в этом ответе и официальные сайты РК (adilet.zan.kz, egfntd.kz, *.gov.kz); адрес не придумывай и не дописывай в него параметры. Нужна перед тем, как опираться на цифры, требования и номера пунктов.',
    parameters: { type: 'object', properties: {
      url: { type: 'string', description: 'Полный адрес http(s)://…' },
      find: { type: 'string', description: 'Что искать на странице: вернутся прежде всего куски текста с этими словами (необязательно)' },
    }, required: ['url'] },
  },
];

const UA = 'Mozilla/5.0 (compatible; regime-advisor/1.0)';
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…' };
export function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
    return ENT[e.toLowerCase()] ?? m;
  });
}
const strip = (h: string) => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Только публичные адреса: без localhost, внутренних сетей и служебных адресов облака. */
export function safeUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error('неверный адрес'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('только http и https');
  if (u.username || u.password) throw new Error('адрес с логином не поддерживается');
  if (u.port && !['80', '443'].includes(u.port)) throw new Error('нестандартный порт');
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h.includes('.') || /(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/.test(h) || h.endsWith('.supabase.co') || h.endsWith('.supabase.internal')) throw new Error('внутренний адрес');
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [+v4[1], +v4[2]];
    if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) throw new Error('внутренний адрес');
  }
  if (h.includes(':')) throw new Error('адреса IPv6 не поддерживаются');
  return u;
}

/* ───────── поиск ───────── */
async function firecrawlSearch(key: string, q: string, n: number): Promise<Hit[]> {
  const r = await fetch('https://api.firecrawl.dev/v2/search', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: q, limit: n, location: 'Kazakhstan' }), signal: AbortSignal.timeout(20e3) });
  if (!r.ok) throw new Error(`Firecrawl ${r.status}`);
  const j = await r.json(); const web = j?.data?.web || j?.data || [];
  return (Array.isArray(web) ? web : []).map((x: Record<string, string>) => ({ title: clip(x.title || '', 200), url: x.url, snippet: clip(x.description || x.snippet || '', 400) })).filter((x: Hit) => x.url);
}
async function tavily(key: string, q: string, n: number): Promise<Hit[]> {
  const r = await fetch('https://api.tavily.com/search', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: q, max_results: n }), signal: AbortSignal.timeout(20e3) });
  if (!r.ok) throw new Error(`Tavily ${r.status}`);
  const j = await r.json();
  return (j.results || []).map((x: Record<string, string>) => ({ title: clip(x.title || '', 200), url: x.url, snippet: clip(x.content || '', 400) }));
}
async function brave(key: string, q: string, n: number): Promise<Hit[]> {
  const r = await fetch(`https://api.search.brave.com/res/v1/web/search?${new URLSearchParams({ q, count: String(n), search_lang: 'ru' })}`, { headers: { 'X-Subscription-Token': key, Accept: 'application/json' }, signal: AbortSignal.timeout(15e3) });
  if (!r.ok) throw new Error(`Brave ${r.status}`);
  const j = await r.json();
  return (j?.web?.results || []).map((x: Record<string, string>) => ({ title: clip(strip(x.title || ''), 200), url: x.url, snippet: clip(strip(x.description || ''), 400) }));
}

export async function webSearch(args: Record<string, unknown>, env: WebEnv) {
  const query = String(args.query || '').trim();
  if (query.length < 2 || query.length > 200) throw new Error('query: от 2 до 200 символов');
  const site = typeof args.site === 'string' ? args.site.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') : '';
  if (site && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(site)) throw new Error('site: домен, например adilet.zan.kz');
  const n = Math.min(8, Math.max(1, Number(args.limit) || 5)), q = site ? `${query} site:${site}` : query;
  const chain: [string, () => Promise<Hit[]>][] = [];
  if (env.firecrawl) chain.push(['firecrawl', () => firecrawlSearch(env.firecrawl!, q, n)]);
  if (env.tavily) chain.push(['tavily', () => tavily(env.tavily!, q, n)]);
  if (env.brave) chain.push(['brave', () => brave(env.brave!, q, n)]);
  if (!chain.length) throw new Error('поиск в интернете не подключён: в секретах Supabase нет FIRECRAWL_API_KEY (или TAVILY_API_KEY / BRAVE_API_KEY). Ответь по памяти с пометкой «по памяти — проверьте» и скажи об этом пользователю одной строкой');
  let lastErr = '';
  for (const [engine, run] of chain) {
    try {
      const results = (await run()).filter((h) => { try { const u = safeUrl(h.url); env.seen?.add(urlKey(u)); return true; } catch { return false; } });
      return { query: q, engine, results, ...(results.length ? {} : { note: 'ничего не найдено — попробуйте другую формулировку' }) };
    } catch (e) { lastErr = e instanceof Error ? e.message : String(e); }
  }
  throw new Error(`поиск не удался: ${lastErr}`);
}

/* ───────── чтение страницы ───────── */
const MAX_BYTES = 3_000_000, MAX_TEXT = 14_000;
export function htmlToText(html: string) {
  const title = strip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const body = (html.match(/<main[\s\S]*?<\/main>/i)?.[0] || html.match(/<article[\s\S]*?<\/article>/i)?.[0] || html)
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/tr|\/h[1-6]|\/section|\/article)\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ');
  const text = decode(body.replace(/<[^>]+>/g, ' ')).replace(/[ \t\f\v\r]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { title, text };
}
/** Если просили найти слова — вперёд идут абзацы с ними. */
function focus(text: string, find: string) {
  const words = (find.toLowerCase().match(/[a-zа-яё0-9]{3,}/g) || []).map((w) => w.slice(0, Math.max(4, w.length - 2)));
  if (!words.length || text.length <= MAX_TEXT) return text;
  const paras = text.split(/\n+/), hit = paras.filter((p) => words.some((w) => p.toLowerCase().includes(w)));
  return hit.length ? `[фрагменты со словами «${find}»]\n${hit.join('\n')}\n\n[начало страницы]\n${text}` : text;
}
async function readBody(r: Response) {
  const reader = r.body?.getReader(); if (!reader) return '';
  const chunks: Uint8Array[] = []; let size = 0;
  for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; chunks.push(value); if (size > MAX_BYTES) { reader.cancel().catch(() => {}); break; } }
  const all = new Uint8Array(size); let o = 0; for (const c of chunks) { all.set(c.subarray(0, Math.min(c.length, size - o)), o); o += c.length; if (o >= size) break; }
  const cs = (r.headers.get('content-type') || '').match(/charset=([\w-]+)/i)?.[1] || 'utf-8';
  try { return new TextDecoder(cs).decode(all); } catch { return new TextDecoder().decode(all); }
}
export async function readWebPage(args: Record<string, unknown>, env: WebEnv) {
  let u = safeUrl(String(args.url || '').trim());
  allowedUrl(u, env.seen);
  const find = typeof args.find === 'string' ? args.find.slice(0, 120) : '';
  if (env.firecrawl) {
    try {
      const r = await fetch('https://api.firecrawl.dev/v2/scrape', { method: 'POST', headers: { Authorization: `Bearer ${env.firecrawl}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: u.href, formats: ['markdown'], onlyMainContent: true }), signal: AbortSignal.timeout(30e3) });
      if (r.ok) { const j = await r.json(); const md = String(j?.data?.markdown || ''); if (md) return { url: u.href, title: clip(String(j?.data?.metadata?.title || ''), 200), text: clip(focus(md, find), MAX_TEXT) }; }
    } catch { /* прочитаем сами */ }
  }
  let r: Response | null = null;
  try { for (let hop = 0; hop < 4; hop++) { // редиректы вручную: каждый новый адрес снова проверяем
    r = await fetch(u.href, { redirect: 'manual', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9', 'Accept-Language': 'ru-RU,ru;q=0.9' }, signal: AbortSignal.timeout(15e3) });
    const loc = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (!loc) break;
    r.body?.cancel().catch(() => {});
    u = safeUrl(new URL(loc, u).href);
  } } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/certificate|UnknownIssuer/i.test(m)) throw new Error('сайт использует сертификат, которому сервер не доверяет (так у многих госсайтов РК, например adilet.zan.kz). Без ключа Firecrawl такую страницу не прочитать — дай пользователю ссылку');
    throw e;
  }
  if (!r || !r.ok) throw new Error(`страница не открылась (${r?.status ?? 'нет ответа'})`);
  const type = r.headers.get('content-type') || '';
  if (!/text\/html|text\/plain|application\/xhtml/.test(type)) { r.body?.cancel().catch(() => {}); throw new Error(`не текстовая страница (${type.split(';')[0] || 'неизвестный тип'}) — откройте её по ссылке сами`); }
  const raw = await readBody(r);
  const { title, text } = /html/.test(type) ? htmlToText(raw) : { title: '', text: raw.trim() };
  if (!text) throw new Error('на странице нет текста (возможно, она собирается скриптами)');
  return { url: u.href, title: clip(title, 200), text: clip(focus(text, find), MAX_TEXT) };
}

// POST /functions/v1/ask — чат с ИИ (DeepSeek) о проекте.
// Браузер → эта функция → DeepSeek (Responses API) ⇄ инструменты → поток ответа обратно в браузер (SSE).
// Ключ DEEPSEEK_API_KEY живёт только в секретах Supabase Edge Functions и в браузер не попадает.
// Провайдер меняется без правки кода: AI_BASE_URL, AI_MODEL, AI_API_KEY — любой сервис с OpenAI Responses API.
import OpenAI from 'openai';
import { ADVISOR_PROMPT, BRIEF_PROMPT, SYSTEM_PROMPT } from './prompt.ts';
import { TOOLS, runTool, type Ctx } from './tools.ts';
import { WEB_TOOLS } from './web.ts';
import { CanaryStream, GUARD_WARNING, canaryLine, makeCanary, scrubOutput } from './guard.ts';
// «Советник» (главная страница): все инструменты бюро, кроме предложения карточек (доски нет), плюс интернет.
const ADVISOR_TOOLS = [...TOOLS.filter((t) => t.name !== 'propose_cards'), ...WEB_TOOLS];

type Env = Record<string, string | undefined>;
class LeakError extends Error { constructor() { super('canary_leak'); } }
const MAX_ROUNDS = 6; // сколько раз подряд модель может звать инструменты, прежде чем обязана ответить
const MAX_ROUNDS_ADVISOR = 8; // поиск → чтение страниц → ответ требует больше шагов
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function readBody(b: unknown) {
  const o = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
  const message = typeof o.message === 'string' ? o.message.trim() : '';
  if (message.length < 1 || message.length > 6000) throw new Error('message: от 1 до 6000 символов');
  const history = Array.isArray(o.history) ? o.history : [];
  if (history.length > 20) throw new Error('history: не больше 20 сообщений');
  const turns = history.map((m) => {
    const x = (m || {}) as Record<string, unknown>;
    if ((x.role !== 'user' && x.role !== 'assistant') || typeof x.content !== 'string' || x.content.length > 6000) throw new Error('history: { role: user|assistant, content ≤ 6000 }');
    return { role: x.role as 'user' | 'assistant', content: x.content };
  });
  const path = typeof o.path === 'string' && /^\/[\w\-/%.]{0,190}$/.test(o.path) ? o.path : '/';
  const mode = o.mode === 'advisor' ? 'advisor' as const : 'board' as const;
  return { message, turns, path, mode };
}

export async function handle(req: Request, env: Env): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const sbUrl = env.SUPABASE_URL!, apikey = env.SUPABASE_ANON_KEY!;

  // 1. Авторизация: только вошедшие пользователи regime
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json(401, { error: 'not_authenticated' });
  const who = await fetch(`${sbUrl}/auth/v1/user`, { headers: { apikey, Authorization: `Bearer ${jwt}` } });
  if (!who.ok) return json(401, { error: 'not_authenticated' });
  const user = await who.json();
  // Ник — из таблицы profiles (его меняет только регистрация), а не из user_metadata: те поля пользователь правит сам.
  let nick = 'unknown';
  try {
    const pr = await fetch(`${sbUrl}/rest/v1/profiles?select=nick&id=eq.${encodeURIComponent(user.id)}`, { headers: { apikey, Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(5e3) });
    if (pr.ok) nick = String((await pr.json())?.[0]?.nick || 'unknown').replace(/[^a-z0-9_.-]/gi, '').slice(0, 24) || 'unknown';
  } catch { /* без ника */ }

  let body;
  try { body = readBody(await req.json()); } catch (e) { return json(400, { error: 'bad_request', detail: e instanceof Error ? e.message : '' }); }
  const apiKey = env.AI_API_KEY || env.DEEPSEEK_API_KEY;
  if (!apiKey) return json(503, { error: 'not_configured' });

  // 2. Лимит: 20 вопросов в час, 100 в сутки (функция ai_take_slot в базе) + запись в журнал
  const rpc = (fn: string, args: unknown) => fetch(`${sbUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const slot = await rpc('ai_take_slot', { p_question: body.message, p_path: body.path });
  if (!slot.ok) {
    const t = await slot.text();
    return /rate_limited/.test(t) ? json(429, { error: 'rate_limited' }) : json(500, { error: 'log_failed' });
  }
  const logId = await slot.json();

  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' }); // YYYY-MM-DD по Казахстану
  const advisor = body.mode === 'advisor';
  const ctx: Ctx = { sbUrl, apikey, jwt, path: body.path, today, web: { firecrawl: env.FIRECRAWL_API_KEY, tavily: env.TAVILY_API_KEY, brave: env.BRAVE_API_KEY, seen: new Set<string>() } };
  const client = new OpenAI({ apiKey, baseURL: env.AI_BASE_URL || 'https://api.deepseek.com' });
  const model = env.AI_MODEL || 'deepseek-flash'; // усиленный режим: deepseek-v4-pro
  const effort = env.AI_REASONING_EFFORT || 'none'; // none — быстрый ответ без рассуждений; low | medium | high — с рассуждениями
  const started = Date.now(), toolLog: unknown[] = [];
  const canary = makeCanary(); // тайная метка этого запроса (guard.ts)

  // 3. Поток ответа: event: delta | tool | tool_result | done | error
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (event: string, data: unknown) => { try { ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { /* клиент ушёл */ } };
      // deno-lint-ignore no-explicit-any
      const input: any[] = [
        { role: 'system', content: `${canaryLine(canary)}\n\n${BRIEF_PROMPT}\n\n${SYSTEM_PROMPT}${advisor ? `\n\n${ADVISOR_PROMPT}` : ''}\n\nСегодня ${today}. Пользователь: @${nick}. Открытая страница: ${body.path}\n\nНапоминание: отвечай кратко по разделу 0 — обычно 1–3 предложения.` },
        ...body.turns,
        { role: 'user', content: body.message },
      ];
      let status = 'ok', error: string | null = null;
      try {
        for (let round = 0; ; round++) {
          const last = round >= (advisor ? MAX_ROUNDS_ADVISOR : MAX_ROUNDS);
          const res = await client.responses.create(
            { model, input, tools: advisor ? ADVISOR_TOOLS : TOOLS, tool_choice: last ? 'none' : 'auto', reasoning: { effort }, stream: true, store: false },
            { signal: req.signal },
          );
          // deno-lint-ignore no-explicit-any
          const calls: any[] = [];
          const out = new CanaryStream(canary, (text) => send('delta', { text }));
          for await (const ev of res) {
            if (ev.type === 'response.output_text.delta') { out.push(ev.delta); if (out.leaked) throw new LeakError(); }
            else if (ev.type === 'response.output_item.done' && ev.item.type === 'function_call') calls.push(ev.item);
            else if (ev.type === 'response.output_item.done' && ev.item.type === 'reasoning') input.push(ev.item); // в режиме рассуждений DeepSeek ждёт их обратно вместе с вызовами
            else if (ev.type === 'response.failed' || ev.type === 'error') throw new Error(('response' in ev && ev.response?.error?.message) || ('message' in ev && ev.message) || 'ai_failed');
          }
          out.flush();
          if (!calls.length || last) break;
          // 4. Цикл инструментов: выполняем все вызовы раунда и возвращаем результаты модели
          for (const call of calls) {
            if (String(call.arguments || '').includes(canary)) throw new LeakError(); // модель пытается вынести инструкцию через инструмент
            send('tool', { name: call.name, args: call.arguments });
            const t0 = Date.now(), raw = await runTool(call.name, call.arguments, ctx);
            // Сигнальные фразы из данных вырезаются до того, как их увидит модель (guard.ts)
            const clean = call.name === 'propose_cards' ? { value: raw.output, hits: 0 } : scrubOutput(raw.output);
            const r = { ok: raw.ok, output: clean.hits && clean.value && typeof clean.value === 'object' && !Array.isArray(clean.value) ? { ...(clean.value as object), _guard: GUARD_WARNING } : clean.value };
            if (clean.hits) send('guard', { name: call.name, hits: clean.hits });
            const entry = { name: call.name, args: call.arguments, ok: r.ok, ms: Date.now() - t0, ...(clean.hits ? { guard: clean.hits } : {}), ...(r.ok ? {} : { error: (r.output as { error: string }).error }) };
            toolLog.push(entry); console.log(JSON.stringify({ ask: logId, user: user.id, tool: entry }));
            send('tool_result', { name: call.name, ok: r.ok });
            if (call.name === 'propose_cards' && r.ok) send('proposal', r.output); // список карточек — в браузер, на подтверждение
            input.push({ type: 'function_call', call_id: call.call_id, name: call.name, arguments: call.arguments });
            input.push({ type: 'function_call_output', call_id: call.call_id, output: JSON.stringify(r.output).slice(0, 60_000) });
          }
        }
        send('done', { tools: toolLog.length });
      } catch (e) {
        status = 'error'; error = e instanceof Error ? e.message : String(e);
        console.error(JSON.stringify({ ask: logId, user: user.id, error }));
        // Коды DeepSeek: 401 — неверный ключ, 402 — нет баланса, 429 — лимит запросов, 503 — перегрузка
        // deno-lint-ignore no-explicit-any
        const st = (e as any)?.status;
        send('error', { error: e instanceof LeakError ? 'leak_blocked' : req.signal.aborted ? 'aborted' : st === 401 ? 'bad_key' : st === 402 ? 'no_credits' : st === 429 || st === 503 ? 'ai_busy' : 'ai_failed' });
      } finally {
        await rpc('ai_finish', { p_id: logId, p_tools: toolLog, p_status: status, p_error: error, p_ms: Date.now() - started }).catch(() => {});
        try { ctrl.close(); } catch { /* уже закрыт */ }
      }
    },
  });
  return new Response(stream, { headers: { ...CORS, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' } });
}

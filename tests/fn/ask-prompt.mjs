import { handle } from '../../supabase/functions/ask/handler.ts';
const seen = [];
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.includes('/auth/v1/user')) return Response.json({ id: 'u1', user_metadata: { nick: 'aida' } });
  if (url.includes('/rpc/')) return url.includes('ai_take_slot') ? Response.json(1) : new Response(null, { status: 204 });
  if (url.includes('/responses')) { seen.push(JSON.parse(opt.body)); return new Response(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: 'ок' })}\n\n`, { headers: { 'content-type': 'text/event-stream' } }); }
  throw new Error('unexpected ' + url);
};
const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'a', DEEPSEEK_API_KEY: 'k', AI_BASE_URL: 'https://x.test/v1' };
const go = async (style) => { const r = await handle(new Request('https://fn', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify({ message: 'что горит', style }) }), env); await r.text(); const s = seen.at(-1).input[0].content; if (!/^Служебная метка запроса: RG-[0-9a-f]{12}\./.test(s)) return 'NO CANARY'; return s.slice(s.indexOf('\n\n') + 2); };
const ok = (c, m) => console.log((c ? 'ok  ' : 'FAIL') + ' ' + m);
const a = await go('brief'), b = await go('normal'), c = await go(undefined), d = await go('hack');
ok([a, b, c, d].every((x) => x.startsWith('0. ГЛАВНОЕ ПРАВИЛО: РЕЖИМ «КРАТКО»') && x.indexOf('1. РОЛЬ') > 0 && x.indexOf('Сегодня') > x.indexOf('1. РОЛЬ') && x.trimEnd().endsWith('обычно 1–3 предложения.')), 'brief rules first, main prompt next, reminder last');

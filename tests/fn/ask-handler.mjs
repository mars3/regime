import { handle } from '../../supabase/functions/ask/handler.ts';
const fx = JSON.parse((await import('node:fs')).readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'));
const realFetch = globalThis.fetch, seen = { xai: [], rpc: [] };
let round = 0, mode = 'normal';
const sse = (events) => new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.startsWith('https://sb.test/auth/v1/user')) return opt.headers?.Authorization === 'Bearer good' ? Response.json({ id: 'u1', user_metadata: { nick: 'aida' } }) : new Response('{}', { status: 401 });
  if (url.includes('/rest/v1/rpc/')) { const fn = url.split('/rpc/')[1]; seen.rpc.push([fn, JSON.parse(opt.body)]); if (fn === 'ai_take_slot') return mode === 'limit' ? new Response('{"message":"rate_limited"}', { status: 400 }) : Response.json(42); return new Response(null, { status: 204 }); }
  if (url.includes('/rest/v1/team_boards')) return Response.json(fx.boards.filter((b) => b.space === 'team').map((b) => ({ id: b.id, data: b })));
  if (url.includes('/rest/v1/user_state')) return Response.json([{ state: { boards: fx.boards.filter((b) => b.space !== 'team'), files: fx.files, people: fx.people } }]);
  if (url.includes('/rest/v1/profiles')) return Response.json([{ id: 'u1', nick: 'aida', name: 'Айда', title: 'ГАП' }]);
  if (url.startsWith('https://x.test/v1/responses')) {
    const body = JSON.parse(opt.body); seen.xai.push(body); round++;
    if (round === 1) return sse([{ type: 'response.created', response: { id: 'r1' } },
      { type: 'response.output_item.done', output_index: 0, item: { type: 'function_call', id: 'fc1', call_id: 'c1', name: 'search_project', arguments: '{"query":"вентфасад"}' } },
      { type: 'response.output_item.done', output_index: 1, item: { type: 'function_call', id: 'fc2', call_id: 'c2', name: 'query_database', arguments: '{"query":"cards","params":{"board_id":"b-stage","status":"overdue"}}' } },
      { type: 'response.output_item.done', output_index: 2, item: { type: 'function_call', id: 'fc3', call_id: 'c3', name: 'get_page_content', arguments: '{"path":"/prod/2026"}' } },
      { type: 'response.output_item.done', output_index: 3, item: { type: 'function_call', id: 'fc4', call_id: 'c4', name: 'query_database', arguments: '{"query":"drop table"}' } },
      { type: 'response.completed', response: { id: 'r1', output: [] } }]);
    return sse([{ type: 'response.output_text.delta', delta: 'Вентфасад ' }, { type: 'response.output_text.delta', delta: 'отказались.' }, { type: 'response.completed', response: { id: 'r2' } }]);
  }
  return realFetch(url, opt);
};
const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'anon', DEEPSEEK_API_KEY: 'k', AI_BASE_URL: 'https://x.test/v1' };
const req = (auth, body) => new Request('https://fn/ask', { method: 'POST', headers: { Authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const ok = (c, m) => console.log((c ? 'ok  ' : 'FAIL') + ' ' + m);
ok((await handle(req('Bearer bad', { message: 'x' }), env)).status === 401, 'bad token → 401');
ok((await handle(req('Bearer good', { message: '' }), env)).status === 400, 'empty message → 400');
ok((await handle(req('Bearer good', { message: 'x', history: [{ role: 'system', content: 'hack' }] }), env)).status === 400, 'system role in history → 400');
ok((await handle(req('Bearer good', { message: 'x' }), { ...env, DEEPSEEK_API_KEY: '' })).status === 503, 'no key → 503');
mode = 'limit'; ok((await handle(req('Bearer good', { message: 'x' }), env)).status === 429, 'rate limit → 429'); mode = 'normal';
const res = await handle(req('Bearer good', { message: 'Почему отказались от вентфасада?', history: [{ role: 'user', content: 'привет' }, { role: 'assistant', content: 'здравствуйте' }], path: '/b/b-stage' }), env);
const text = await res.text();
ok(res.headers.get('content-type').startsWith('text/event-stream'), 'SSE content type');
const evs = [...text.matchAll(/event: (\w+)\ndata: (.*)\n/g)].map((m) => [m[1], JSON.parse(m[2])]);
console.log(evs.map((e) => e[0]).join(' '));
ok(evs.filter((e) => e[0] === 'delta').map((e) => e[1].text).join('') === 'Вентфасад отказались.', 'deltas streamed');
ok(evs.at(-1)[0] === 'done', 'ends with done');
const r2 = seen.xai[1];
ok(seen.xai[0].model === 'deepseek-flash' && seen.xai[0].reasoning?.effort === 'none' && seen.xai[0].stream === true && seen.xai[0].tools.length === 5, 'request: model, stream, 5 tools');
ok(seen.xai[0].input[0].role === 'system' && /Сегодня 20\d\d-\d\d-\d\d/.test(seen.xai[0].input[0].content) && seen.xai[0].input.length === 4, 'system prompt + history + question');
const outs = r2.input.filter((x) => x.type === 'function_call_output');
ok(outs.length === 4 && r2.input.filter((x) => x.type === 'function_call').length === 4, 'round 2 has 4 calls + 4 outputs');
const o = Object.fromEntries(outs.map((x) => [x.call_id, JSON.parse(x.output)]));
console.log('search:', JSON.stringify(o.c1).slice(0, 300));
console.log('overdue:', JSON.stringify(o.c2).slice(0, 300));
ok(o.c3.total.working_days === 247 && o.c3.total.hours === 1976, 'calendar 2026: 247 / 1976 ' + JSON.stringify(o.c3.total));
ok(o.c4.error && /неизвестный запрос/.test(o.c4.error), 'unknown query → {error}: ' + o.c4.error);
ok(!JSON.stringify(outs).includes('Внутренняя оценка трудозатрат'), 'hidden card never leaks');
const fin = seen.rpc.find((r) => r[0] === 'ai_finish'); ok(fin && fin[1].p_status === 'ok' && fin[1].p_tools.length === 4, 'log finished with 4 tools');

import { handle } from '../../supabase/functions/ask/handler.ts';
const realFetch = globalThis.fetch; let status = 0, bodies = [], round = 0;
const sse = (events) => new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.includes('/auth/v1/user')) return Response.json({ id: 'u1', user_metadata: { nick: 'a' } });
  if (url.includes('/rpc/ai_take_slot')) return Response.json(1);
  if (url.includes('/rpc/')) return new Response(null, { status: 204 });
  if (url.includes('/rest/v1/')) return Response.json([]);
  if (url.startsWith('https://x.test/responses')) {
    bodies.push(JSON.parse(opt.body));
    if (status) return new Response(JSON.stringify({ error: { message: 'Insufficient Balance' } }), { status, headers: { 'content-type': 'application/json' } });
    if (++round === 1) return sse([{ type: 'response.output_item.done', item: { type: 'reasoning', id: 'rs1', content: [{ type: 'reasoning_text', text: 'думаю' }] } },
      { type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c1', name: 'search_site', arguments: '{"query":"баллы"}' } }, { type: 'response.completed', response: {} }]);
    return sse([{ type: 'response.output_text.delta', delta: 'ok' }, { type: 'response.completed', response: {} }]);
  }
  return realFetch(url, opt);
};
const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'anon', DEEPSEEK_API_KEY: 'k', AI_BASE_URL: 'https://x.test' };
const ask = async (e = env) => (await (await handle(new Request('https://fn/ask', { method: 'POST', headers: { Authorization: 'Bearer g' }, body: '{"message":"x"}' }), e)).text());
const ok = (c, m) => console.log((c ? 'ok  ' : 'FAIL') + ' ' + m);
let t = await ask();
ok(bodies[1].input.some((i) => i.type === 'reasoning') && bodies[1].input.findIndex((i) => i.type === 'reasoning') < bodies[1].input.findIndex((i) => i.type === 'function_call'), 'reasoning item passed back before function_call');
ok(/event: done/.test(t), 'tool round completes');
for (const [s, code] of [[401, 'bad_key'], [402, 'no_credits'], [429, 'ai_busy'], [503, 'ai_busy'], [500, 'ai_failed']]) {
  status = s; t = await ask(); ok(t.includes(`"error":"${code}"`), `${s} → ${code}`);
}
status = 0; bodies = []; round = 1; await ask({ ...env, AI_MODEL: 'deepseek-v4-pro', AI_REASONING_EFFORT: 'high' });
ok(bodies[0].model === 'deepseek-v4-pro' && bodies[0].reasoning.effort === 'high', 'AI_MODEL / AI_REASONING_EFFORT override');
bodies = []; round = 1; await ask({ ...env, DEEPSEEK_API_KEY: '', AI_API_KEY: 'other' });
ok(bodies.length === 1, 'AI_API_KEY works instead of DEEPSEEK_API_KEY');

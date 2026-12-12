import { handle } from '../../supabase/functions/ask/handler.ts';
import { runTool } from '../../supabase/functions/ask/tools.ts';
const fx = JSON.parse((await import('node:fs')).readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'));
const realFetch = globalThis.fetch; let round = 0;
const sse = (events) => new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.startsWith('https://sb.test/auth/v1/user')) return Response.json({ id: 'u1', user_metadata: { nick: 'aida' } });
  if (url.includes('/rest/v1/rpc/')) return url.includes('ai_take_slot') ? Response.json(7) : new Response(null, { status: 204 });
  if (url.includes('/rest/v1/team_boards')) return Response.json(fx.boards.filter((b) => b.space === 'team').map((b) => ({ id: b.id, data: b })));
  if (url.includes('/rest/v1/user_state')) return Response.json([{ state: { boards: fx.boards.filter((b) => b.space !== 'team'), files: fx.files, people: fx.people } }]);
  if (url.includes('/rest/v1/profiles')) return Response.json([{ id: 'u1', nick: 'lubov', name: 'Любовь', title: 'ГИП' }]);
  if (url.startsWith('https://x.test/v1/responses')) {
    round++;
    if (round === 1) return sse([{ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c1', name: 'propose_cards', arguments: JSON.stringify({ cards: [
      { title: 'Запросить ТУ на воду и газ', assignee: 'Любовь', due: '2026-12-18', checklist: ['вода', 'газ'], priority: 'high' },
      { title: 'Согласовать фасады', column: 'Несуществующая', due: '2026-13-40', start: '2026-12-20' },
      { title: 'Экспертиза', start: '2026-12-30', due: '2026-12-20', assignee: 'Пётр Неизвестный' }] }) } },
      { type: 'response.completed', response: {} }]);
    return sse([{ type: 'response.output_text.delta', delta: 'Предлагаю 3 карточки.' }, { type: 'response.completed', response: {} }]);
  }
  return realFetch(url, opt);
};
const ok = (c, m) => console.log((c ? 'ok  ' : 'FAIL') + ' ' + m);
const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'anon', DEEPSEEK_API_KEY: 'k', AI_BASE_URL: 'https://x.test/v1' };
const res = await handle(new Request('https://fn/ask', { method: 'POST', headers: { Authorization: 'Bearer good', 'content-type': 'application/json' }, body: JSON.stringify({ message: 'x'.repeat(5000), path: '/b/b-stage' }) }), env);
ok(res.status === 200, 'long dictated message (5000 chars) accepted');
const evs = [...(await res.text()).matchAll(/event: (\w+)\ndata: (.*)\n/g)].map((m) => [m[1], JSON.parse(m[2])]);
const pr = evs.find((e) => e[0] === 'proposal')?.[1];
ok(!!pr, 'proposal event sent'); console.log(evs.map((e) => e[0]).join(' '));
ok(pr.board_id === 'b-stage' && pr.cards.length === 3, 'board and count');
const [a, b, c] = pr.cards;
ok(a.assignee_id === 'u-u1' && a.due === '2026-12-18' && a.priority === 'high' && a.checklist.length === 2, 'assignee resolved, date, priority, checklist');
ok(b.column_id === null && b.due === null && b.start === '2026-12-20', 'bad column → default; invalid date dropped');
ok(c.start === null && c.due === '2026-12-20' && c.assignee_id === null, 'start>due → start removed; unknown person → none');
ok(pr.warnings.length === 4, 'warnings: ' + pr.warnings.join(' | '));
const ctx = { sbUrl: 'https://sb.test', apikey: 'a', jwt: 'j', path: '/', today: '2026-12-11' };
const r1 = await runTool('propose_cards', '{"cards":[{"title":"x"}]}', ctx);
ok(!r1.ok && /доска не открыта/.test(r1.output.error), 'not on a board → error');
const r2 = await runTool('propose_cards', JSON.stringify({ cards: Array.from({ length: 31 }, () => ({ title: 'x' })) }), { ...ctx, path: '/b/b-stage' });
ok(!r2.ok, 'more than 30 → error');
const r3 = await runTool('propose_cards', '{"cards":[{"title":""}]}', { ...ctx, path: '/b/b-stage' });
ok(!r3.ok, 'empty title → error');

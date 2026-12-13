// Защита от HTML-вставок через id: доска бюро с «грязными» id (кавычки, теги) не попадает на экран.
const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const board = (id, cardId, extra = {}) => ({ id, version: 1, owner_id: 'zzzz', data: { id, title: 'Доска ' + id.slice(0, 6), space: 'team', columns: [{ id: 'c-1', title: 'Идеи' }], labels: [], cards: [{ id: cardId, title: 'Карточка', columnId: 'c-1', ...extra }] } });
fake.db.team.set('b-good', board('b-good', 'k-good'));
fake.db.team.set('b-evil1', board('b-evil1', 'k"><b data-pwn=1>x</b><i x="'));
fake.db.team.set('b-evil2', board('b-evil2', 'k-ok', { labelIds: ['l"><b data-pwn=2>'] }));
fake.db.team.set('b"><b data-pwn=3>', board('b"><b data-pwn=3>', 'k-ok'));
(async () => {
  const br = await chromium.launch(); const errs = [];
  const ctx = await br.newContext({ viewport: { width: 1300, height: 900 } }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await fake.install(p, 'aaaa', 'aida');
  await p.goto(process.env.APP_URL); await wait(p, 400);
  await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await wait(p, 1200);
  await p.evaluate(async () => { A.setSpace('team'); for (let i = 0; i < 50 && team.busy; i++) await new Promise((r) => setTimeout(r, 50)); await teamSync(); for (let i = 0; i < 30 && (team.busy || team.again); i++) await new Promise((r) => setTimeout(r, 100)); go('#/'); render(); });
  await wait(p);
  ok(await p.evaluate(() => !!boardById('b-good')), 'clean board loaded');
  ok(await p.evaluate(() => !boardById('b-evil1') && !boardById('b-evil2') && !S.boards.some((b) => /[<">]/.test(b.id))), 'boards with unsafe ids skipped');
  ok(await p.locator('[data-pwn]').count() === 0, 'no injected markup on the home page');
  await p.evaluate(() => go('#/b/b-good')); await wait(p);
  ok(await p.locator('[data-pwn]').count() === 0, 'no injected markup on the board');
  // личное состояние с «грязной» доской тоже чистится при загрузке
  ok(await p.evaluate(() => { const st = cleanIds({ boards: [{ id: 'b-x', cards: [{ id: 'k" onclick="x' }] }, { id: 'b-y', cards: [] }], people: [{ id: 'u-1' }, { id: '<img>' }] }); return st.boards.length === 1 && st.boards[0].id === 'b-y' && st.people.length === 1; }), 'personal state: unsafe items dropped');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await br.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
})();

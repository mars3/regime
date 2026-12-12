const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const sse = (evs) => evs.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
(async () => {
  const br = await chromium.launch(); const errs = [];
  for (const [w, h, touch] of [[1300, 860, false], [390, 844, true]]) {
    const p = await (await br.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await fake.install(p, 'aaaa', 'aida');
    let sent = null;
    await p.route('**/functions/v1/ask', async (r) => {
      const body = JSON.parse(r.request().postData()); sent = body; const bid = body.path.split('/')[2];
      const me = await p.evaluate(() => S.meId);
      return r.fulfill({ status: 200, contentType: 'text/event-stream', body: sse([
        ['tool', { name: 'propose_cards', args: '{}' }], ['tool_result', { name: 'propose_cards', ok: true }],
        ['proposal', { board_id: bid, board: 'x', count: 3, warnings: ['карточка 3: участник «Пётр» не найден — без ответственного'], cards: [
          { title: 'Запросить ТУ на водоснабжение и газ', body: 'Любовь звонит в водоканал', column_id: null, column: null, assignee_id: me, assignee: 'Айда', start: null, due: '2026-12-18', priority: 'high', checklist: ['вода', 'газ'] },
          { title: 'Согласовать фасады с ГАП', body: '', column_id: null, column: null, assignee_id: null, assignee: null, start: '2026-12-14', due: '2026-12-25', priority: 'normal', checklist: [] },
          { title: 'Подготовить проект к экспертизе', body: '', column_id: null, column: null, assignee_id: null, assignee: null, start: null, due: null, priority: 'low', checklist: [] }] }],
        ['delta', { text: 'Предлагаю 3 карточки. Проверьте и нажмите «Добавить».' }], ['done', {}]]) });
    });
    await p.goto(process.env.APP_URL); await p.waitForTimeout(500);
    await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await p.waitForTimeout(1200);
    await p.evaluate(() => { if (S.space !== 'team') { A.setSpace('team'); render(); } go('#/'); });
    await p.fill('#nb-title', 'ПДП ' + w); await p.click('.newboard button[type=submit]'); await p.waitForTimeout(800);
    const n0 = await p.evaluate(() => ctx.b.cards.length);
    await p.click('[data-act=open-side][data-id=ask]'); await p.waitForTimeout(500);
    ok(await p.locator('#ai-q').evaluate((e) => e.tagName) === 'TEXTAREA', `${w}: question field is a textarea`);
    await p.click('[data-act=ai-split]'); await p.waitForTimeout(150);
    await p.keyboard.type('до пятницы Айда запрашивает ТУ на воду и газ срочно согласовать фасады в январе экспертиза');
    ok((await p.inputValue('#ai-q')).startsWith('Разбей на задачи: до пятницы'), `${w}: split button prefixes text`);
    await p.click('.ai-form button[type=submit]'); await p.waitForTimeout(800);
    ok(sent && sent.message.startsWith('Разбей на задачи'), `${w}: text sent to AI`);
    ok(await p.locator('.prop-item').count() === 3, `${w}: 3 proposed cards shown`);
    ok(await p.evaluate((n) => ctx.b.cards.length === n, n0), `${w}: nothing created before confirm`);
    ok((await p.textContent('.prop-warn')).includes('Пётр'), `${w}: warnings shown`);
    await p.locator('.prop-item').nth(2).click(); await p.waitForTimeout(200);
    ok((await p.textContent('[data-act=prop-add]')).includes('Добавить 2'), `${w}: unchecking updates count`);
    if (w === 390) await p.screenshot({ path: 'prop-390.png' });
    await p.click('[data-act=prop-add]'); await p.waitForTimeout(600);
    const cards = await p.evaluate((n) => ctx.b.cards.slice(n).map((c) => ({ t: c.title, due: c.due, start: c.start, pr: c.priority, who: c.assigneeId === S.meId, ch: c.checks.length, body: c.body })), n0);
    ok(cards.length === 2, `${w}: 2 cards added`);
    ok(cards[0].due === '2026-12-18' && cards[0].pr === 'high' && cards[0].who && cards[0].ch === 2 && cards[0].body, `${w}: card 1 fields`);
    ok(cards[1].start === '2026-12-14' && cards[1].due === '2026-12-25', `${w}: card 2 dates`);
    ok(await p.locator('.prop.done .src li').count() === 2, `${w}: added list with links`);
    await p.click('.prop.done .src button'); await p.waitForTimeout(500);
    ok(await p.locator('.sheet:not(.out) #cf-title').inputValue() === 'Запросить ТУ на водоснабжение и газ', `${w}: link opens the new card`);
    if (w === 1300) await p.screenshot({ path: 'prop-1300.png' });
  }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await br.close();
})();

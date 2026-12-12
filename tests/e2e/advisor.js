// «Советник» на главной: кнопка рядом с календарём, свой разговор, режим advisor, ссылки на источники, закрытие.
const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const sse = (evs) => evs.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const wait = (p, ms = 400) => p.waitForTimeout(ms);
(async () => {
  const br = await chromium.launch(); const errs = [];
  for (const [w, h, touch] of [[1300, 860, false], [390, 844, true]]) {
    const tag = touch ? 'phone' : 'desktop';
    const p = await (await br.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await fake.install(p, 'aaaa', 'aida');
    const sent = [];
    await p.route('**/functions/v1/ask', async (r) => {
      const body = JSON.parse(r.request().postData()); sent.push(body);
      return r.fulfill({ status: 200, contentType: 'text/event-stream', body: sse(body.mode === 'advisor' ? [
        ['tool', { name: 'web_search', args: '{}' }], ['tool_result', { name: 'web_search', ok: true }],
        ['tool', { name: 'read_web_page', args: '{}' }], ['tool_result', { name: 'read_web_page', ok: true }],
        ['delta', { text: 'Высота ограждения — не менее 1,2 м (источник: https://adilet.zan.kz/rus/docs/V1500012345).\n' }],
        ['delta', { text: 'См. также [СП РК](https://egfntd.kz/doc?id=1&x=2) и javascript:alert(1).' }], ['done', { tools: 2 }]]
        : [['delta', { text: 'На доске всё в порядке.' }], ['done', {}]]) });
    });
    await p.goto(process.env.APP_URL); await wait(p);

    // гость: кнопка есть, ответа нет — просьба войти
    await p.evaluate(() => { CLICK.guest(); });
    await wait(p);
    await p.click('.adv-btn'); await wait(p);
    await p.click('#side .ai-q button'); await wait(p, 600);
    ok(/только после входа/.test(await p.locator('#side .err').textContent()) && !sent.length, `${tag}: guest asked to sign in, nothing sent`);
    await p.keyboard.press('Escape'); await wait(p);
    await p.evaluate(() => { ui.adv = aiFresh(); CLICK.login(); }); await wait(p);
    await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await wait(p, 1200);
    await p.evaluate(() => { if (S.space !== 'team') { A.setSpace('team'); } go('#/'); }); await wait(p);

    // 1. Кнопка рядом с календарём
    const links = await p.locator('.home-links > *').allTextContents();
    ok(links.length === 2 && /Производственный календарь/.test(links[0]) && /Советник/.test(links[1]), `${tag}: button next to the calendar: ${links.map((x) => x.trim()).join(' | ')}`);
    const [cb, ab] = [await p.locator('.home-links a').boundingBox(), await p.locator('.adv-btn').boundingBox()];
    ok(ab.height >= 36 && (Math.abs(cb.y - ab.y) < 4 || ab.y > cb.y), `${tag}: button sized and placed (${Math.round(ab.width)}×${Math.round(ab.height)})`);

    // 2. Открытие и вопрос
    await p.click('.adv-btn'); await wait(p, 500);
    ok(await p.locator('#side.open').isVisible() && /Советник/.test(await p.locator('#side .adv-title').textContent()), `${tag}: advisor panel opens`);
    ok(await p.locator('.adv-btn[aria-expanded="true"]').count() === 1, `${tag}: button reports expanded`);
    const box = await p.locator('#side').boundingBox();
    ok(box.x >= 0 && box.x + box.width <= w + 1 && box.y + box.height <= h + 1, `${tag}: panel fits the screen`);
    await p.fill('#ai-q', 'Какая высота ограждения?'); await p.click('#side [type=submit]'); await wait(p, 700);
    const last = sent[sent.length - 1];
    ok(last && last.mode === 'advisor' && last.path === '/' && last.message === 'Какая высота ограждения?', `${tag}: sent in advisor mode: ${JSON.stringify(last)}`);
    ok((await p.locator('#side .tool-chip').allTextContents()).join('|').includes('Ищу в интернете'), `${tag}: web search shown as a step`);
    const a = p.locator('#side .msg-text a');
    ok(await a.count() === 2, `${tag}: two source links`);
    ok(await a.first().getAttribute('href') === 'https://adilet.zan.kz/rus/docs/V1500012345' && await a.first().getAttribute('target') === '_blank' && /noopener/.test(await a.first().getAttribute('rel')), `${tag}: link opens in new tab, trailing ")." excluded`);
    ok(await a.nth(1).textContent() === 'СП РК' && await a.nth(1).getAttribute('href') === 'https://egfntd.kz/doc?id=1&x=2', `${tag}: markdown link with query string`);
    ok(await p.locator('#side .msg-text a[href^="javascript"]').count() === 0, `${tag}: javascript: never linked`);

    // 3. Разговор Советника живёт отдельно от ИИ доски
    await p.click('.home-links a'); await wait(p, 500);
    ok(await p.locator('#side').count() === 0 && /prod/.test(await p.evaluate(() => curHash)), `${tag}: calendar link still works, panel gone`);
    await p.evaluate(() => go('#/')); await wait(p);
    await p.click('.adv-btn'); await wait(p);
    ok(await p.locator('#side .msg.me').count() === 1, `${tag}: conversation kept after navigating`);
    await p.keyboard.press('Escape'); await wait(p);
    ok(await p.locator('#side.open').count() === 0, `${tag}: Escape closes`);
    if (!touch) ok(await p.evaluate(() => document.activeElement?.classList.contains('adv-btn')), `${tag}: focus returns to the button`);
    const bid = await p.evaluate(() => { const id = A.addBoard('Проба'); save(); return id; });
    {
      await p.evaluate((id) => go(`#/b/${id}`), bid); await wait(p, 600);
      await p.click('[data-act=open-side][data-id=ask]'); await wait(p);
      ok(await p.locator('#side .msg').count() === 0, `${tag}: board AI has its own empty chat`);
      await p.fill('#ai-q', 'Что просрочено?'); await p.click('#side [type=submit]'); await wait(p, 600);
      const lb = sent[sent.length - 1];
      ok(lb.path === `/b/${bid}` && !('mode' in lb), `${tag}: board AI unchanged (no advisor mode)`);
      await p.evaluate(() => go('#/')); await wait(p);
      ok(await p.locator('#side.open').count() === 0, `${tag}: board panel does not reopen as advisor on home`);
    }
    // 4. Новый разговор и клик мимо панели
    await p.click('.adv-btn'); await wait(p);
    await p.click('#side [data-act=ai-new]'); await wait(p);
    ok(await p.locator('#side .msg').count() === 0 && await p.locator('#side .ai-q button').count() === 3, `${tag}: new conversation shows quick questions`);
    await p.mouse.click(5, h - 5); await wait(p);
    ok(await p.locator('#side.open').count() === 0, `${tag}: click outside closes`);
    if (touch) { await p.click('.adv-btn'); await wait(p, 600); await p.screenshot({ path: 'advisor-phone.png' }); }
    else { await p.click('.adv-btn'); await wait(p, 600); await p.screenshot({ path: 'advisor-desktop.png' }); }
  }
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await br.close();
})();

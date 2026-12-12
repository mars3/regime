const { chromium } = require('playwright'); const fs = require('fs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const fake = require('./fake-supabase.js')();
(async () => {
  const br = await chromium.launch();
  for (const [w, theme] of [[1300, 'soft'], [390, 'soft'], [1300, 'dark']]) {
    const p = await (await br.newContext({ viewport: { width: w, height: 760 }, bypassCSP: true })).newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await fake.install(p, 'aaaa', 'aida'); if (theme === 'soft') await p.addInitScript(() => localStorage.setItem('regime-theme', 'soft'));
    await p.goto(process.env.APP_URL); await p.waitForTimeout(500);
    await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await p.waitForTimeout(1200);
    await p.evaluate(() => { if (S.space !== 'team') { A.setSpace('team'); render(); } go('#/'); });
    await p.fill('#nb-title', 'ПДП игорной зоны'); await p.click('.newboard button[type=submit]'); await p.waitForTimeout(700);
    const r = await p.evaluate(() => { const b = ctx.b, t = new Date(), d = (n) => { const x = new Date(t); x.setDate(x.getDate() + n); return iso(x); };
      [['Топографическая съёмка участка с привязкой к сетям', -2, 'high'], ['Фасады — согласование с ГАП', 1, 'critical'], ['Сети ВК', 2, 'normal'], ['КЖ фундаменты', 10, 'normal'], ['Экспертиза', null, 'low'], ['Чужая', 1, 'high']]
        .forEach(([title, due, pr], i) => { const id = A.addCard(b, b.columns[0].id); const c = b.cards.find((k) => k.id === id); Object.assign(c, { title, due: due === null ? null : d(due), priority: pr, assigneeId: i === 5 ? null : S.meId }); });
      const id = A.addCard(b, b.columns[0].id); Object.assign(b.cards.find((k) => k.id === id), { title: 'Готовая', done: true, doneAt: iso(), assigneeId: S.meId });
      save(); go('#/'); render();
      return [...document.querySelectorAll('.ms-stat')].map((e) => e.textContent.trim().replace(/\s+/g, ' ')).join(' | ') + ' || ' + document.querySelector('.ms-foot').textContent; });
    console.log(w, theme, r);
    await p.waitForTimeout(600); await p.screenshot({ path: `sum-${w}-${theme}.png` });
    await p.addScriptTag({ content: AXE });
    const v = await p.evaluate(async () => (await axe.run(document.querySelector('.my-sum'), { runOnly: ['wcag2a', 'wcag2aa', 'best-practice'] })).violations.map((x) => x.id + ': ' + x.nodes.map((n) => n.failureSummary.split('\n')[1]).join(';').slice(0, 160)));
    console.log(v.length ? 'FAIL axe' : '  axe ok', v.length ? v : '', '| errors', errs.length);
  }
  await br.close();
})();

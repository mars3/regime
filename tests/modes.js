const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const html = fs.readFileSync((process.env.APP_HTML || require('path').join(__dirname, '..', 'index.html')), 'utf8');
  const b = await chromium.launch();
  for (const [name, opts] of [['desktop', { viewport: { width: 1200, height: 900 } }], ['iphone', devices['iPhone 13']]]) {
    for (const sb of ['allow-scripts', 'allow-scripts allow-same-origin']) {
    const p = await (await b.newContext(opts)).newPage();
    const errs = [];
    p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
    p.on('pageerror', e => errs.push('PE ' + e.stack.slice(0, 400)));
    await p.setContent(`<iframe id=f sandbox="${sb}" style="width:100vw;height:100vh;border:0"></iframe>`);
    await p.$eval('#f', (f, h) => { f.srcdoc = h; }, html);
    await p.waitForTimeout(600);
    await p.frames()[1].click('[data-act=guest]'); await p.waitForTimeout(200);
    const f = p.frames()[1];
    f.on && 0;
    const c = async (sel) => { if (sel.startsWith('[data-act=view]') && await f.locator('.view-now').isVisible().catch(() => false)) { try { await f.click('.view-now', { timeout: 3000 }); } catch (e) { errs.push('CLICK .view-now ' + e.message.split('\n')[0]); } sel = '.menu ' + sel; } try { await f.click(sel, { timeout: 3000 }); await p.waitForTimeout(120); } catch (e) { errs.push('CLICK ' + sel + ' ' + e.message.split('\n')[0]); } };
    await c('[data-act=space][data-id=personal]'); await c('[data-act=space][data-id=team]');
    await c('a.tile >> nth=0');
    for (const v of ['list','calendar','gantt','canvas','stars','volume','site','kanban']) await c(`[data-act=view][data-id=${v}]`);
    await c('[data-act=f-guest]'); for (const v of ['list','stars','kanban']) await c(`[data-act=view][data-id=${v}]`); await c('[data-act=f-guest]');
    await c('[data-act=f-late]'); await c('[data-act=view][data-id=calendar]'); await c('[data-act=f-late]');
    await c('[data-act=space][data-id=personal]'); await c('a.tile >> nth=0');
    for (const v of ['volume','site','stars','kanban']) await c(`[data-act=view][data-id=${v}]`);
    await c('[data-act=toggle-side]'); await c('[data-act=side-tab][data-id=files]');
    console.log(name, sb, errs.length ? errs : 'OK');
    }
  }
  await b.close();
})();

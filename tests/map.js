const { chromium, devices } = require('playwright');
const URL = require('url').pathToFileURL((process.env.APP_HTML || require('path').join(__dirname, '..', 'index.html'))).href;
const D = require('path').join(__dirname, 'shots') + '/'; require('fs').mkdirSync(D, { recursive: true });
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctxA = await b.newContext({ viewport: { width: 1300, height: 900 } }); await ctxA.route(/cartocdn|arcgis/, r => r.fulfill({ path: require('path').join(__dirname, 'fixtures', 'tile.png'), contentType: 'image/png' })); await ctxA.addInitScript(() => localStorage.setItem('regime-guest', '1')); const p = await ctxA.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  let tileOk = 0, tileBad = 0;
  p.on('requestfinished', r => /cartocdn|arcgis/.test(r.url()) && tileOk++);
  p.on('requestfailed', r => /cartocdn|arcgis/.test(r.url()) && tileBad++);
  for (const id of ['b-stage', 'b-street']) {
    await p.goto(URL + `#/b/${id}?v=site`); await p.waitForTimeout(1500);
    console.log(id, 'markers', await p.locator('.mk').count(), 'tiles', await p.locator('.map-tile').count(), 'fail shown', await p.locator('.map-fail:not([hidden])').count());
    await p.screenshot({ path: D + `map-${id}.png` });
  }
  console.log('tile requests ok/bad', tileOk, tileBad);
  // pan
  const box = await p.locator('#map').boundingBox();
  const before = await p.evaluate(() => [ui.map.lat, ui.map.lng]);
  await p.mouse.move(box.x + 300, box.y + 300); await p.mouse.down(); await p.mouse.move(box.x + 400, box.y + 350, { steps: 6 }); await p.mouse.up();
  const after = await p.evaluate(() => [ui.map.lat, ui.map.lng, ui.map.z]);
  console.log('pan changed', before[1] !== after[1]);
  await p.click('[data-act=map-zoom][data-id="1"]'); console.log('zoom', await p.evaluate(() => ui.map.z));
  await p.mouse.move(box.x + 300, box.y + 300); await p.mouse.wheel(0, 200); await p.waitForTimeout(200); console.log('wheel zoom', await p.evaluate(() => ui.map.z));
  // notes board (personal)
  await p.goto(URL + '#/b/b-mind?v=site'); await p.waitForTimeout(800);
  console.log('notes: map present', await p.locator('#map').count(), 'loose', await p.locator('[data-act=place-card]').count());
  await p.click('[data-act=place-card] >> nth=0');
  console.log('placing banner', await p.locator('.banner').count());
  const mb = await p.locator('#map').boundingBox();
  await p.mouse.click(mb.x + mb.width / 2 + 40, mb.y + mb.height / 2);
  await p.waitForTimeout(200);
  console.log('after place markers', await p.locator('.mk').count(), 'sheet open', await p.locator('.sheet').count());
  await p.locator('.mk').first().click(); await p.waitForTimeout(400);
  console.log('marker opens card', await p.locator('.sheet').count());
  await p.screenshot({ path: D + 'map-sheet.png' });
  await p.click('[data-act=unplace]'); console.log('unplaced, markers', await p.locator('.mk').count());
  // plan tab
  await p.goto(URL + '#/b/b-stage?v=site'); await p.waitForTimeout(300);
  await p.click('[data-act=map-base][data-id=plan]'); console.log('plan svg', await p.locator('.figure svg').count());
  await p.click('[data-act=map-base][data-id=sat]'); await p.waitForTimeout(1200); await p.screenshot({ path: D + 'map-sat.png' });
  // mobile
  const mc = await b.newContext({ ...devices['iPhone 13'] }); await mc.route(/cartocdn|arcgis/, r => r.fulfill({ path: require('path').join(__dirname, 'fixtures', 'tile.png'), contentType: 'image/png' })); await mc.addInitScript(() => localStorage.setItem('regime-guest', '1')); const m = await mc.newPage(); m.on('pageerror', e => errs.push('m ' + e.message));
  await m.goto(URL + '#/b/b-stage?v=kanban'); await m.waitForTimeout(300);
  await m.tap('.view-now'); await m.tap('.menu [data-act=view][data-id=site]'); await m.waitForTimeout(1500);
  console.log('mobile map', await m.locator('#map').count(), 'markers', await m.locator('.mk').count());
  await m.screenshot({ path: D + 'map-mobile.png' });
  const dkc = await b.newContext({ viewport: { width: 1300, height: 900 }, colorScheme: 'dark' }); await dkc.addInitScript(() => localStorage.setItem('regime-guest', '1')); const dk = await dkc.newPage();
  await dk.goto(URL + '#/b/b-stage?v=site'); await dk.waitForTimeout(1500); await dk.screenshot({ path: D + 'map-dark.png' });
  console.log('ERRORS', errs); await b.close();
})();

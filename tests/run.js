// Запуск проверок: node tests/run.js        — офлайн-тесты (без сети)
//                  node tests/run.js --live — плюс вход/регистрация на настоящем Supabase (создаёт тестовые аккаунты qa_*)
const { spawnSync } = require('child_process');
const path = require('path');
const live = process.argv.includes('--live');
const suites = ['board.js', 'sandbox.js', 'modes.js', 'map.js', 'menu.js', 'motion.js', ...(live ? ['auth.live.js', 'sandbox-auth.live.js'] : [])];
// Тесты идут на сборке с примером бюро (tests/fixtures/demo.json), сам index.html начинается пустым
const demo = path.join(__dirname, 'demo.html');
const bld = spawnSync('python3', [path.join(__dirname, '..', 'build.py'), '--seed', path.join(__dirname, 'fixtures', 'demo.json'), '--out', demo], { encoding: 'utf8' });
if (bld.status !== 0) { console.log(bld.stdout, bld.stderr); process.exit(1); }
process.env.APP_HTML = demo;
let failed = 0;
for (const s of suites) {
  const r = spawnSync(process.execPath, [path.join(__dirname, s)], { encoding: 'utf8', timeout: 240000 });
  // строки о недоступных тайлах карты (сеть) не считаем ошибками приложения
  const out = ((r.stdout || '') + (r.stderr || '')).split('\n').filter((l) => !/net::|ERR_|Failed to load resource/.test(l)).join('\n');
  // Сбой: ненулевой код, шаг FAIL или ошибки страницы в итоговых списках ERRORS / []
  const errs = [...out.matchAll(/(?:ERRORS|allow-scripts[^\n]*?|^)\s*\[([^\]]*)\]/gm)].map((m) => m[1].trim()).filter(Boolean);
  const bad = r.status !== 0 || /\bFAIL\b/.test(out) || errs.length;
  console.log(`${bad ? '✗' : '✓'} ${s}`);
  if (bad) { failed++; console.log(out); }
}
process.exit(failed ? 1 : 0);

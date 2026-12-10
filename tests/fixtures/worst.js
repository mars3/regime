// Худшие реалистичные данные для regime (на основе tests/fixtures/demo.json): та же форма, что у SEED, подаётся через localStorage (как настоящие данные).
// Состояния: demo (как есть), worst, empty, one, huge (1000 карточек). Используется tests/worst.html и tests/break.js.
(function (root) {
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

  const PEOPLE = [
    { id: 'aleks', name: 'Александра Вишневская-Ковальчик', title: 'Главный инженер проекта, BIM-координатор по конструктивным решениям', initials: 'АВ' },
    { id: 'jo', name: 'Ю', title: '', initials: 'Ю' },
    { id: 'kz', name: 'Нұрсұлтан Әбілқасымұлы Жақсыбекбаев', title: 'Сәулетші', initials: 'НЖ' },
    { id: 'chris', name: 'Christopher Alexander Montgomery III', title: 'Consultant', initials: 'CM' },
  ];

  function worst(seed) {
    const s = clone(seed);
    s.people.push(...clone(PEOPLE));
    s.disk = { team: '9 999,9 ГБ из 10 ТБ · заполнено на 99,9%', personal: '0 Б из 3 ГБ' };
    const b = s.boards.find((x) => x.id === 'b-stage') || s.boards[0];
    b.title = 'Жилой комплекс «Керуен» — стадия П, секции А, Б и В, корректировка после повторной экспертизы №2';
    b.blurb = 'Реконструкция квартала у буферной зоны мавзолея, Туркестан. Три секции, двор к арыку, подземный паркинг исключён решением заказчика от 14.11; границы участка — по актуальной топосъёмке ТОО «ГеоПроектИзыскания-Туркестан», не по эскизу.';
    const L = b.labels;
    L.push({ id: 'l-long', name: 'Конструктивные-решения-по-фундаментам-ПК' }, // 40 символов — предел формы
      ...['ОВиК', 'ВК', 'ЭОМ', 'СС', 'ПОС', 'ООС', 'ПБ', 'ГП', 'АС'].map((n, i) => ({ id: 'l-x' + i, name: n })));
    const col = b.columns[0];
    col.title = 'Согласование с заказчиком и экспертизой, ждём замечаний'; // ≈ предел 60
    const cards = b.cards.filter((c) => c.columnId === col.id);
    if (cards[0]) Object.assign(cards[0], { // 200 символов — предел формы
      title: 'Откорректировать планировочные решения секции Б по замечаниям государственной экспертизы: инсоляция двора, эвакуационные выходы из подвала, ширина пожарного проезда вдоль арыка и отметка входной группы',
      assigneeId: 'aleks', labelIds: L.map((l) => l.id), priority: 'critical', due: day(-41) });
    if (cards[1]) Object.assign(cards[1], { title: 'Проверка_IFC_Секция_Б_v12_final_исправленный_согласованный.ifc', assigneeId: 'kz', labelIds: ['l-long'], done: false });
    if (cards[2]) Object.assign(cards[2], { title: 'Ок', assigneeId: 'jo', due: null, start: null, labelIds: [] });
    const c0 = cards[0] || b.cards[0];
    c0.checks = Array.from({ length: 24 }, (_, i) => ({ id: 'wk' + i, text: i === 0 ? 'Сверить отметку ±0,000 входной группы с генпланом, вертикальной планировкой и решением по пандусу для маломобильных групп населения с учётом уклона к арыку не более 5%' : `Пункт ${i + 1}`, done: i < 1 }));
    c0.notes = [{ id: 'wn1', authorId: 'aleks', at: Date.now() - 864e5 * 12, text: 'Замечания экспертизы (выдержка):\n' + 'п. 4.2.1 — ширина пожарного проезда принята 3,5 м, требуется не менее 4,2 м при высоте здания более 13 м; '.repeat(8) + 'ссылка: https://example.com/expertiza/keruen/stage-p/remarks/2026-11-14/section-b?tab=fire&filter=unresolved' },
      { id: 'wn2', authorId: 'jo', at: Date.now() - 6e4, text: 'ок' }];
    c0.body = '<b>Не жирный</b> &amp; «кавычки» — экранирование должно показать это как текст.';
    s.boards.push({ id: 'b-long', space: 'team', kind: 'board', title: 'Реконструкция здания бывшего хлопкоочистительного завода под многофункциональный общественный центр, Шымкент', blurb: '', archived: false, updated: day(0), labels: [], columns: [{ id: 'cl1', title: 'Нужно сделать' }], cards: [] },
      { id: 'b-kz', space: 'team', kind: 'board', title: 'Қазақстан Республикасы Мәдениет министрлігінің ғимаратын қайта жаңарту', blurb: 'Ғимарат 1958 жылы салынған.', archived: false, updated: day(-400), labels: [], columns: [{ id: 'ck1', title: 'Жоспар' }], cards: [{ id: 'kz1', columnId: 'ck1', title: 'Жобалау тапсырмасы', body: '', assigneeId: 'kz', start: day(-3), due: day(2), done: false, priority: 'normal', labelIds: [], checks: [], notes: [], links: [] }] },
      { id: 'b-x', space: 'team', kind: 'board', title: 'Ю', blurb: '', archived: false, updated: day(0), labels: [], columns: [{ id: 'cx1', title: 'Х' }], cards: [] });
    s.files.push({ id: 'wf1', name: 'Чертежи АР — Секция Б, ревизия 12 (согласовано с экспертизой) [финал, не трогать].pdf', kind: 'pdf', size: '1 284,5 МБ', boardId: b.id, cardId: c0.id },
      { id: 'wf2', name: 'IMG_20261114_183022_HDR_фасад_северный_edited_edited.HEIC', kind: 'img', size: '0 Б', boardId: b.id });
    return s;
  }
  function empty(seed) { const s = clone(seed); s.boards = []; s.files = []; return s; }
  function one(seed) {
    const s = clone(seed); const b = s.boards.find((x) => x.id === 'b-stage') || s.boards[0];
    const c = b.cards[0]; c.checks = c.checks.slice(0, 1); c.notes = c.notes.slice(0, 1); c.labelIds = c.labelIds.slice(0, 1); c.links = [];
    b.cards = [c]; b.columns = b.columns.filter((x) => x.id === c.columnId);
    s.boards = [b]; s.people = s.people.filter((p) => p.id === s.meId || p.id === c.assigneeId); s.files = s.files.filter((f) => f.boardId === b.id).slice(0, 1);
    return s;
  }
  function huge(seed) {
    const s = clone(seed); const b = s.boards.find((x) => x.id === 'b-stage') || s.boards[0];
    const base = b.cards; const cols = b.columns.map((c) => c.id); const ppl = s.people.map((p) => p.id);
    b.cards = Array.from({ length: 1000 }, (_, i) => ({ ...clone(base[i % base.length]), id: 'h' + i, title: `${base[i % base.length].title} · ${i + 1}`, columnId: cols[i % cols.length],
      assigneeId: ppl[i % ppl.length], done: i % 3 === 0, start: day((i % 90) - 60), due: day((i % 90) - 50), links: [] }));
    return s;
  }
  const KINDS = { worst, empty, one, huge };
  const api = { KINDS: ['demo', 'worst', 'empty', 'one', 'huge'], build: (seed, kind) => ({ ...(KINDS[kind] ? KINDS[kind](seed) : clone(seed)), demoDropped: true }) };
  if (typeof module !== 'undefined') module.exports = api; else root.regimeFixture = api;
})(this);

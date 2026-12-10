// Производственный календарь РК — та же логика, что на странице #/prod/<год> в приложении.
// Закон РК «О праздниках в Республике Казахстан» (ст. 2, 3, 5), Трудовой кодекс РК (ст. 84, 85).
export const PC_YEARS = [2025, 2026, 2027];
const KURBAN: Record<number, string> = { 2025: '2025-06-06', 2026: '2026-05-27', 2027: '2027-05-16' }; // 2027 — ориентировочно
const DECREE: Record<number, [string, string][]> = { 2025: [], 2026: [], 2027: [] }; // переносы приказом (ст. 85 ТК)
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const iso = (d: Date) => ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
const pDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

export function holidays(y: number) {
  const H: [number, number, string][] = [[1, 1, 'Новый год'], [1, 2, 'Новый год'], [3, 8, 'Международный женский день'], [3, 21, 'Наурыз мейрамы'], [3, 22, 'Наурыз мейрамы'], [3, 23, 'Наурыз мейрамы'],
    [5, 1, 'Праздник единства народа Казахстана'], [5, 7, 'День защитника Отечества'], [5, 9, 'День Победы'], [7, 6, 'День Столицы'], [10, 25, 'День Республики Казахстан'], [12, 16, 'День Независимости']];
  if (y <= 2025) H.push([8, 30, 'День Конституции']); // с 1 июля 2026 — 15 марта (Закон № 306-VIII)
  if (y >= 2027) H.push([3, 15, 'День Конституции']);
  return H.map(([m, d, name]) => ({ date: ymd(y, m, d), name })).sort((a, b) => a.date.localeCompare(b.date));
}

/** Год по закону: праздники, переносы и норма по месяцам для пяти- или шестидневки. */
export function calendarYear(y: number, six = false, hoursPerWeek = 40) {
  const off = (dow: number) => dow === 0 || (!six && dow === 6);
  const day = new Map<string, { t: string; dow: number }>();
  for (let d = new Date(y, 0, 1); d.getFullYear() === y; d.setDate(d.getDate() + 1)) day.set(iso(d), { t: off(d.getDay()) ? 'weekend' : 'work', dow: d.getDay() });
  const hol = holidays(y);
  for (const h of hol) day.get(h.date)!.t = 'holiday';
  const rest = [{ date: ymd(y, 1, 7), name: 'Православное Рождество' }, ...(KURBAN[y] ? [{ date: KURBAN[y], name: 'Курбан айт (первый день)' }] : [])];
  for (const r of rest) { const x = day.get(r.date); if (x && x.t !== 'holiday') x.t = 'rest'; }
  const transfers: { holiday: string; name: string; day_off: string }[] = [];
  for (const h of hol) {
    if (!off(day.get(h.date)!.dow)) continue;
    const d = pDate(h.date);
    do d.setDate(d.getDate() + 1); while (day.get(iso(d)) && day.get(iso(d))!.t !== 'work');
    const x = day.get(iso(d)); if (!x) continue;
    x.t = 'moved'; transfers.push({ holiday: h.date, name: h.name, day_off: iso(d) });
  }
  if (!six) for (const [a, b] of DECREE[y] || []) { day.get(a)!.t = 'work'; day.get(b)!.t = 'moved'; transfers.push({ holiday: a, name: 'перенос приказом', day_off: b }); }
  const perDay = (dow: number) => six ? (hoursPerWeek === 40 ? (dow === 6 ? 5 : 7) : hoursPerWeek / 6) : hoursPerWeek / 5;
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, calendar_days: 0, working_days: 0, days_off: 0, hours: 0 }));
  for (const [s, x] of day) {
    const m = months[Number(s.slice(5, 7)) - 1]; m.calendar_days++;
    if (x.t === 'work') { m.working_days++; m.hours += perDay(x.dow); } else m.days_off++;
  }
  months.forEach((m) => { m.hours = Math.round(m.hours * 10) / 10; });
  const sum = (k: 'working_days' | 'days_off' | 'hours') => Math.round(months.reduce((a, m) => a + m[k], 0) * 10) / 10;
  return {
    year: y, week: six ? 'шестидневка' : 'пятидневка', hours_per_week: hoursPerWeek,
    total: { calendar_days: day.size, working_days: sum('working_days'), days_off: sum('days_off'), hours: sum('hours') },
    months, holidays: hol, religious_days_off: rest, transfers,
    notes: [
      'Праздник на выходном переносит отдых на следующий рабочий день (ст. 5 Закона «О праздниках»).',
      '7 января и первый день Курбан айта — выходные без переноса (ТК РК, ст. 84 п. 5).',
      ...(y === 2027 ? ['Дата Курбан айта на 2027 год ориентировочная. Проект приказа Минтруда о переносах на 2027 год не принят и не учтён.'] : []),
    ],
  };
}

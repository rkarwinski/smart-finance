const MONTHS = {
  JAN: 1, FEV: 2, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAI: 5, MAY: 5, JUN: 6, JUL: 7,
  AGO: 8, AUG: 8, SET: 9, SEP: 9, OUT: 10, OCT: 10, NOV: 11, DEZ: 12, DEC: 12,
};
const MON =
  '(JAN(?:EIRO|UARY)?|FEV(?:EREIRO)?|FEB(?:RUARY)?|MAR(?:CO|CH)?|ABR(?:IL)?|APR(?:IL)?|MAIO?|MAY|JUN(?:HO|E)?|JUL(?:HO|Y)?|AGO(?:STO)?|AUG(?:UST)?|SET(?:EMBRO)?|SEPT?(?:EMBER)?|OUT(?:UBRO)?|OCT(?:OBER)?|NOV(?:EMBRO|EMBER)?|DEZ(?:EMBRO)?|DEC(?:EMBER)?)';

const PATTERNS = [
  [/(\d{4})-(\d{2})-(\d{2})(?!\d)/, (m) => [m[3], m[2], m[1]]],
  [/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d,]|[/.-]\d)/, (m) => [m[1], m[2], m[3]]],
  [/(\d{1,2})\/(\d{1,2})(?![\d/]|[.,]\d)/, (m) => [m[1], m[2], null]],
  [
    new RegExp(`(\\d{1,2})[\\s/-]?(?:DE )?${MON}\\b\\.?(?:[\\s/-](?:DE )?(20\\d{2}|\\d{2}(?=\\s|$)))?`),
    (m) => [m[1], MONTHS[m[2].slice(0, 3)], m[3]],
  ],
  [new RegExp(`${MON}\\b\\.? (\\d{1,2}),? (20\\d{2})`), (m) => [m[2], MONTHS[m[1].slice(0, 3)], m[3]]],
];

function build([d, m, y]) {
  d = +d; m = +m;
  y = y == null ? null : +y < 100 ? 2000 + +y : +y;
  if (d < 1 || d > new Date(y || 2024, m, 0).getDate() || m < 1 || m > 12) return null;
  if (y && (y < 2000 || y > 2099)) return null;
  return { d, m, y };
}

/** Tira acentos e põe em maiúsculas SEM mudar o comprimento (os índices valem no original). */
const fold = (s) => [...s].map((c) => {
  const f = c.normalize('NFD')[0].toUpperCase();
  return f.length === c.length ? f : c;
}).join('');

/** Data no INÍCIO do texto → { d, m, y|null, length } */
export function dateAtStart(text) {
  const t = fold(text);
  for (const [re, pick] of PATTERNS) {
    const m = t.match(new RegExp(`^\\s*${re.source}`));
    const date = m && build(pick(m));
    if (date) return { ...date, length: m[0].length };
  }
  return null;
}

/** Todas as datas COM ano em qualquer posição do texto. */
export function fullDates(text) {
  const t = fold(text);
  const out = [];
  for (const [re, pick] of PATTERNS) {
    for (const m of t.matchAll(new RegExp(`(?<![\\d./-])${re.source}`, 'g'))) {
      const date = build(pick(m));
      if (date?.y) out.push({ ...date, index: m.index });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

const pad = (n) => String(n).padStart(2, '0');
export const toIso = ({ d, m, y }) => `${y}-${pad(m)}-${pad(d)}`;
const days = (iso) => Date.parse(iso + 'T00:00:00Z') / 864e5;
export const diffDays = (a, b) => days(a) - days(b);

/** "05/12" sem ano: usa o ano mais recente que não caia depois da data de referência. */
export function resolveYear(date, refIso) {
  if (date.y) return toIso(date);
  const y = +refIso.slice(0, 4);
  const iso = toIso({ ...date, y });
  return diffDays(iso, refIso) > 7 ? toIso({ ...date, y: y - 1 }) : iso;
}

export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return toIso({ d: Math.min(d, last), m: first.getUTCMonth() + 1, y: first.getUTCFullYear() });
}

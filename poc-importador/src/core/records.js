import { findAmounts } from './amounts.js';
import { dateAtStart } from './dates.js';
import { letterCount, normalize } from './text.js';

// Corta as linhas em lançamentos "data + descrição + valores". Trata duas colunas lado a
// lado (comum em fatura), data só no cabeçalho do dia, e descrição que continua embaixo.
export function toRecords(lines) {
  const records = [];
  let headerDate = null;
  let last = null;

  for (const line of lines) {
    // célula que começa com data depois de um valor = outra coluna de lançamentos
    const chunks = [];
    let cur = [];
    for (const cell of line.cells) {
      if (cur.some((c) => findAmounts(c.text).length) && dateAtStart(cell.text)) {
        chunks.push(cur);
        cur = [];
      }
      cur.push(cell);
    }
    chunks.push(cur);

    for (const cells of chunks) {
      let date = null;
      let desc = [];
      let descX = null;
      const amounts = [];
      cells.forEach((cell, i) => {
        let { text } = cell;
        if (!amounts.length && !desc.length) {
          for (let k = 0; k < 2; k++) { // data da compra e, às vezes, data-valor
            const d = dateAtStart(text);
            if (!d || (i > 1 && !date)) break;
            date ??= d;
            text = text.slice(d.length).replace(/^\s*[-–|]?\s*/, '');
          }
        }
        const found = findAmounts(text);
        const before = found.length ? text.slice(0, found[0].index) : text;
        if (!amounts.length && before.trim()) {
          descX ??= cell.x0;
          desc.push(before.trim());
        }
        for (const a of found) amounts.push({ ...a, x0: cell.x0, x1: cell.x1, conf: cell.conf });
      });
      desc = desc.join(' ').replace(/\s*(R\$|€|EUR|BRL)\s*$/, '').trim();

      if (date && !amounts.length && letterCount(desc) < 3) {
        headerDate = date; // "05 DEZ 2026" sozinho: vale para as linhas seguintes
        last = null;
      } else if (amounts.length) {
        last = { date: date || headerDate, ownDate: !!date, desc, amounts, detail: '', line, descX };
        if (date && /^TOTAL DE (ENTRADAS|SAIDAS)/.test(normalize(desc))) headerDate = date;
        records.push(last);
      } else {
        const near = last && line.page === last.line.page && line.y - last.line.y < 2 * line.h;
        const aligned = near && last.descX != null && Math.abs(cells[0].x0 - last.descX) < 1.5 * line.h;
        if (!date && aligned && !last.detail && letterCount(desc) >= 3) last.detail = desc;
        records.push({ date, ownDate: !!date, desc, amounts, detail: '', line, heading: true });
      }
    }
  }
  // Descrição em duas linhas com data/valor centralizados: o texto está nas linhas vizinhas.
  records.forEach((r, i) => {
    if (r.heading || !r.ownDate || r.desc) return;
    for (const n of [records[i - 1], records[i + 1]]) {
      const near = n?.heading && !n.used && !n.date && n.line.page === r.line.page
        && Math.abs(n.line.y - r.line.y) < 1.5 * r.line.h && n.line.cells.length === 1;
      if (!near) continue;
      n.used = true;
      r.borrowed = true;
      if (!r.desc) r.desc = n.desc;
      else r.detail = n.desc;
    }
  });
  return records;
}

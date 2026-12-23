// PDF e OCR entregam palavras soltas com posição. Aqui elas voltam a ser linhas com
// células (colunas), num formato único para os dois:
//   linha = { text, cells: [{ text, x0, x1 }], page, y, h, conf }
// item = { text, x0, x1, y (centro), h, conf? }
export function itemsToLines(items, page = 1) {
  const rows = [];
  for (const it of items.filter((i) => i.text.trim()).sort((a, b) => a.y - b.y)) {
    const row = rows.findLast((r) => Math.abs(r.y - it.y) < 0.5 * Math.min(r.h, it.h));
    if (row) {
      row.items.push(it);
      row.y += (it.y - row.y) / row.items.length;
    } else rows.push({ y: it.y, h: it.h, items: [it] });
  }
  return rows.map(({ y, h, items: its }) => {
    its.sort((a, b) => a.x0 - b.x0);
    const cells = [];
    let prev;
    for (const it of its) {
      const gap = prev ? it.x0 - prev.x1 : 0;
      const cell = cells.at(-1);
      if (!cell || gap > 1.1 * h) cells.push({ text: it.text.trim(), x0: it.x0, x1: it.x1, conf: it.conf ?? 100 });
      else {
        cell.text += (gap > 0.12 * h ? ' ' : '') + it.text;
        cell.x1 = Math.max(cell.x1, it.x1);
        cell.conf = Math.min(cell.conf, it.conf ?? 100);
      }
      prev = it;
    }
    for (const c of cells) c.text = c.text.replace(/\s+/g, ' ').trim();
    return { text: cells.map((c) => c.text).join('  '), cells, page, y, h };
  });
}

/** Atalho para testes: 2+ espaços separam colunas. */
export function textToLines(text) {
  return text.split('\n').map((raw, i) => {
    const cells = [...raw.matchAll(/\S+(?: \S+)*/g)].map((m) => ({
      text: m[0], x0: m.index, x1: m.index + m[0].length, conf: 100,
    }));
    return { text: cells.map((c) => c.text).join('  '), cells, page: 1, y: i * 1.2, h: 1 };
  }).filter((l) => l.cells.length);
}

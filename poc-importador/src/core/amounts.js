// Encontra valores monetários num texto. Aceita 1.234,56 / 1,234.56 / R$ 10,00 /
// €10.00 / 10,00- / (10,00) / 10,00 D. Exige sempre 2 casas decimais: é o que separa
// dinheiro de códigos, CNPJ, quantidades etc.
const AMOUNT =
  /(?<![\d.,/])(?<![\d.,/]\s?[-−–])([-−–+(]\s?)?(?:(R\$|€|EUR|BRL)\s?)?([-−–+]\s?)?(\d{1,3}(?:[.,]\d{3})+|\d+)[.,](\d{2})(?![\d/])(?![.,]\d)(?!\s?%)(?:\s?(€|EUR|BRL))?(\s?[-−–)](?![\w\d]))?(?:\s?(CR|DR|D|C)(?![\w\p{L}]))?/gu;

export function findAmounts(text) {
  const out = [];
  for (const m of text.matchAll(AMOUNT)) {
    const [raw, pre, , pre2, int, dec, , post, dc] = m;
    const value = Number(int.replace(/[.,]/g, '') + '.' + dec);
    const marks = `${pre || ''}${pre2 || ''}${post || ''}`;
    let sign = 0; // 0 = o documento não diz
    if (/[-−–(]/.test(marks)) sign = -1;
    else if (marks.includes('+')) sign = 1;
    let letter = null;
    if (dc) letter = dc.startsWith('D') ? 'D' : 'C';
    out.push({ value, sign, letter, index: m.index, end: m.index + raw.length });
  }
  return out;
}

/** Valor com sinal; sem indicação de sinal, assume positivo (saldos). */
export const signed = (a) => (a.sign < 0 || a.letter === 'D' ? -a.value : a.value);

export function detectCurrency(text) {
  const brl = (text.match(/R\$|\bBRL\b|\bCNPJ\b|\bCPF\b|\bPIX\b/gi) || []).length;
  const eur = (text.match(/€|\bEUR\b|\bEUROS?\b|\bIBAN\b/gi) || []).length;
  if (!brl && !eur) return null;
  return brl >= eur ? 'BRL' : 'EUR';
}

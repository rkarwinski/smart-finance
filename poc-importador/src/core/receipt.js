import { findAmounts } from './amounts.js';
import { fullDates, toIso } from './dates.js';
import { letterCount, normalize, round2, same, sum } from './text.js';

// O OCR troca O/0 e I/1 com frequência em papel térmico
const fixOcr = (s) => normalize(s).replace(/(?<=[A-Z])0|0(?=[A-Z])/g, 'O').replace(/(?<=[A-Z])1(?=[A-Z])/g, 'I');

const TOTALS = [
  /VALOR A PAGAR|TOTAL A PAGAR|AMOUNT DUE|TOTAL DUE|BALANCE DUE|TO PAY/,
  /VALOR TOTAL|^TOTAL (R\$|EUR|€)|GRAND TOTAL/,
  /\bTOTAL\b/,
];
const NOT_TOTAL = /SUB ?-?TOTAL|TOTAL (DE )?(ITENS|ITEMS|TRIB|IMPOST|VAT|TAX|DESC|SAV)|\b(QTD|QTDE)\b|TRIBUTOS|\bVAT\b|\bTAX\b/;
const DISCOUNT = /DESCONTO|DISCOUNT|SAVINGS|\bDESC\b/;
const PAYMENT = /DINHEIRO|CARTAO|CREDITO|DEBITO|\bPIX\b|\bCASH\b|\bCARD\b|\bVISA\b|MASTERCARD|TROCO|CHANGE|FORMA (DE )?PAG|VALOR PAGO/;
const HEADER = /CNPJ|\bCPF\b|DANFE|NFC-?E|CUPOM|DOCUMENTO|AUXILIAR|RECEIPT|^RUA|^AV\b|AVENIDA|STREET|ENDERECO|VAT (NO|REG)|\bTEL\b|WWW|INSC|ESTADUAL|CODIGO|DESCRICAO|\bQTD/;
const COMPANY = /\b(LTDA|LTD|LIMITED|EIRELI|S\/?A|GMBH|SRL|SUPERMERCADOS?|SUPERMARKET|MERCADO|FARMACIA|PHARMACY|RESTAURANTE?)\b/;
const QTY_ONLY = /^[\d\s.,X*@/()€$R]*(UN|KG|PC|PCT|CX|LT?|EA|G|ML)?[\d\s.,X*@/()€$R]*(KG|UN|EACH|EA)?[\d\s.,X*€$R]*$/;

export function parseReceipt(lines, today) {
  const rows = lines.map((l) => ({ l, raw: l.text, t: fixOcr(l.text), amounts: findAmounts(l.text) }));
  const warnings = [];

  let totalAt = -1;
  let total = null;
  for (const re of TOTALS) {
    totalAt = rows.findIndex((r, i) =>
      re.test(r.t) && !NOT_TOTAL.test(r.t) && (r.amounts.length || rows[i + 1]?.amounts.length));
    if (totalAt >= 0) {
      const row = rows[totalAt].amounts.length ? rows[totalAt] : rows[totalAt + 1];
      total = { value: row.amounts.at(-1).value, conf: row.l.cells.at(-1).conf };
      break;
    }
  }
  if (!total) {
    const all = rows.flatMap((r) => (PAYMENT.test(r.t) ? [] : r.amounts.map((a) => a.value)));
    if (!all.length) return { transactions: [], check: null };
    total = { value: Math.max(...all), conf: 0 };
    warnings.push('linha TOTAL não encontrada: usei o maior valor');
  }

  const items = [];
  let discount = 0;
  let pending = '';
  // itens ficam antes do primeiro total/subtotal/pagamento; descontos podem vir logo depois
  const firstEnd = rows.findIndex((r) => /TOTAL|\bQTD\b.*ITENS/.test(r.t) && r.amounts.length);
  const end = firstEnd >= 0 ? firstEnd : rows.length;
  rows.forEach((r, i) => {
    if (DISCOUNT.test(r.t) && r.amounts.length && (totalAt < 0 || i < totalAt)) {
      discount = round2(discount + r.amounts.at(-1).value);
      return;
    }
    if (i >= end || PAYMENT.test(r.t)) return;
    if (!r.amounts.length) {
      if (letterCount(r.raw) >= 3) pending = HEADER.test(r.t) ? '' : r.raw; // sujeira do OCR não conta
      return;
    }
    let name = r.raw.slice(0, r.amounts[0].index);
    if (QTY_ONLY.test(fixOcr(name)) || letterCount(name) < 3) name = pending;
    pending = '';
    name = name.replace(/^\s*(\d{1,3}\s+)?(\d{6,14}\s+)?/, '').replace(/\s+/g, ' ')
      .replace(/\s+\d+([.,]\d+)?\s*(UN|KG|PC|X)?\s*(X|\*)?\s*(R\$|€)?\s*$/i, '').trim();
    const last = r.amounts.at(-1);
    if (letterCount(name) >= 2) items.push({ name, amount: last.sign < 0 ? -last.value : last.value });
  });

  const heads = rows.slice(0, 8).filter((r) => letterCount(r.raw) >= 4 && !HEADER.test(r.t) && !r.amounts.length);
  const head = heads.find((r) => COMPANY.test(r.t)) || heads.find((r) => Math.min(...r.l.cells.map((c) => c.conf)) >= 60) || heads[0];
  const place = head ? head.raw.replace(/\s+/g, ' ').replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, '') : 'Recibo';
  if (!head) warnings.push('nome da loja não identificado');

  const dated = rows.map((r) => ({ d: fullDates(r.raw)[0], time: /\d{1,2}:\d{2}/.test(r.raw) })).filter((x) => x.d);
  const best = dated.find((x) => x.time) || dated[0];
  if (!best) warnings.push('data não encontrada: usei a de hoje');

  const itemsSum = sum(items.map((i) => i.amount));
  const check = items.length
    ? {
        label: 'soma dos itens = total do recibo',
        expected: total.value,
        // alguns cupons já imprimem o item com desconto
        found: same(itemsSum, total.value) ? itemsSum : round2(itemsSum - discount),
      }
    : null;

  return {
    transactions: [{
      kind: 'expense', date: best ? toIso(best.d) : today, desc: place, detail: '',
      amount: total.value, conf: total.conf || 100, warnings, skip: null, items,
      notes: items.map((i) => `${i.name} ${i.amount.toFixed(2)}`),
    }],
    check,
  };
}

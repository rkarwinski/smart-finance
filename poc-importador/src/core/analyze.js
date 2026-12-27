import { detectCurrency } from './amounts.js';
import { parseCard } from './card.js';
import { categorize } from './categorize.js';
import { dateAtStart, diffDays, fullDates, toIso } from './dates.js';
import { parseReceipt } from './receipt.js';
import { parseStatement } from './statement.js';
import { normalize, same } from './text.js';

export const DOC_TYPES = { card: 'Fatura de cartão', statement: 'Extrato bancário', receipt: 'Recibo' };

const HINTS = {
  card: [/FATURA/, /VENCIMENTO|DUE DATE/, /LIMITE (TOTAL|DE CREDITO|DISPONIVEL)|CREDIT LIMIT/, /PAGAMENTO MINIMO|MINIMUM PAYMENT/, /CREDIT CARD|CARTAO DE CREDITO/, /(TOTAL|VALOR) (DA|DESTA) FATURA|AMOUNT DUE/],
  statement: [/EXTRATO/, /SALDO (ANTERIOR|INICIAL|FINAL|DO DIA|ATUAL)|(OPENING|CLOSING) BALANCE/, /AGENCIA/, /CONTA CORRENTE|CURRENT ACCOUNT/, /ACCOUNT STATEMENT|BANK STATEMENT/, /\bIBAN\b/, /MONEY (IN|OUT)|TOTAL DE (ENTRADAS|SAIDAS)/],
  receipt: [/CUPOM|NFC-?E|DANFE/, /\bTROCO\b|\bCHANGE\b/, /SUB ?TOTAL/, /\bQTD|\bITENS\b|\bITEMS\b/, /RECEIPT|RECIBO/, /VALOR A PAGAR|FORMA (DE )?PAGAMENTO/, /\bVAT\b|TRIBUTOS/, /\bCASH\b|DINHEIRO/],
};

export function detectType(lines) {
  const text = normalize(lines.map((l) => l.text).join('\n'));
  const dated = lines.filter((l) => dateAtStart(l.text)).length;
  const scores = Object.entries(HINTS).map(([type, res]) => {
    const hits = res.filter((re) => re.test(text)).length;
    return [type, hits + (type === 'receipt' ? (dated <= 1 ? 1 : -1) : dated >= 3 ? 1 : 0)];
  });
  return scores.sort((a, b) => b[1] - a[1])[0][0];
}

/** Data de referência para completar "05/12" sem ano: vencimento, ou a mais recente do documento. */
function referenceDate(lines, today) {
  const due = lines.find((l) => /VENCIMENTO|\bVENCE\b|DUE DATE/.test(normalize(l.text)) && fullDates(l.text).length);
  if (due) return toIso(fullDates(due.text)[0]);
  const isos = lines.flatMap((l) => fullDates(l.text).map(toIso))
    .filter((iso) => diffDays(iso, today) < 60); // ignora validade de contrato etc.
  return isos.sort().at(-1) || today;
}

const LOW_CONF = 75;
const localToday = () => {
  const n = new Date();
  return toIso({ d: n.getDate(), m: n.getMonth() + 1, y: n.getFullYear() });
};

/** linhas (de PDF ou OCR) → { type, currency, transactions, check } */
export function analyze(lines, { type, currency, learned = {}, today = localToday() } = {}) {
  type ||= detectType(lines);
  const all = lines.map((l) => l.text).join('\n');
  const detected = detectCurrency(all);
  const result =
    type === 'receipt' ? parseReceipt(lines, today)
      : (type === 'card' ? parseCard : parseStatement)(lines, referenceDate(lines, today));

  const transactions = result.transactions.map((t, id) => {
    const place = t.desc;
    let { category, source } = categorize(t.kind, `${t.desc}`, learned);
    if (source === 'none' && t.detail) ({ category, source } = categorize(t.kind, t.detail, learned));
    if (source === 'none' && type === 'receipt' && (t.linked || t.items?.length >= 3)) category = 'supermarket';
    const warnings = [...t.warnings];
    if (t.conf < LOW_CONF) warnings.push('valor lido com baixa confiança: confira');
    return {
      id, kind: t.kind, date: t.date, title: t.desc, place, category, categorySource: source,
      amount: t.amount, note: [t.detail, ...(t.notes || [])].filter(Boolean).join('; '),
      warnings, skipReason: t.skip, selected: !t.skip, duplicate: false,
      cardAmount: t.cardAmount ?? null, linked: !!t.linked,
    };
  });
  const check = result.check && { ...result.check, ok: same(result.check.expected, result.check.found) };
  return { type, currency: currency || detected || 'EUR', currencyDetected: !!detected, transactions, check };
}

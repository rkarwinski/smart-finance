import { signed } from './amounts.js';
import { normalize, round2, same, sum } from './text.js';
import { resolveYear } from './dates.js';
import { toRecords } from './records.js';

const OPENING = /SALDO (ANTERIOR|INICIAL)|OPENING BALANCE|BALANCE (BROUGHT|B\/)|PREVIOUS BALANCE|STARTING BALANCE/;
const CLOSING = /SALDO (FINAL|ATUAL|EM CONTA|DISPONIVEL)|CLOSING BALANCE|BALANCE CARRIED|ENDING BALANCE/;
const SUMMARY = /^(SUB)?TOTAL|SALDO|BALANCE|^LIMITE/;
const CREDIT_WORDS = /RECEBID|DEPOSITO|SALARIO|SALARY|PAYROLL|ESTORNO|REFUND|RENDIMENTO|INTEREST|\bFROM\b|CREDITO/;
export const CARD_PAYMENT = /PAG\w*\.? (DE |DA )?(FATURA|CARTAO)|FATURA (DE )?CARTAO|CREDIT CARD PAYMENT|PAGAMENTO CARTAO/;
const INVESTMENT = /APLICACAO|RESGATE|POUPANCA|\bCDB\b|SAVINGS|RDB|TESOURO DIRETO/;

const DEBIT_HEAD = /^(DEBITOS?|SAIDAS?|DEBIT|MONEY OUT|PAID OUT|WITHDRAWALS?)\b/;
const CREDIT_HEAD = /^(CREDITOS?|ENTRADAS?|CREDIT|MONEY IN|PAID IN|DEPOSITS?)\b/;

export function parseStatement(lines, ref) {
  let opening = null;
  let closing = null;
  let section = 0;
  let columns = null;
  const txs = [];

  for (const r of toRecords(lines)) {
    const text = normalize(r.desc);
    const heads = r.line.cells.map((c) => ({ t: normalize(c.text), x: (c.x0 + c.x1) / 2, x1: c.x1 }));
    const debit = heads.find((h) => DEBIT_HEAD.test(h.t));
    const credit = heads.find((h) => CREDIT_HEAD.test(h.t));
    if (r.heading) {
      if (debit && credit) columns = { debit, credit };
      continue;
    }
    const lastAmount = r.amounts.at(-1);
    if (OPENING.test(text)) { opening ??= signed(lastAmount); continue; }
    if (CLOSING.test(text)) { closing = signed(lastAmount); continue; }
    if (/^TOTAL DE ENTRADAS/.test(text)) { section = 1; continue; }
    if (/^TOTAL DE SAIDAS/.test(text)) { section = -1; continue; }
    if (SUMMARY.test(text) || !r.date) continue;

    const [amount, balance] = r.amounts.length > 1 ? r.amounts.slice(-2) : [lastAmount, null];
    txs.push({ r, value: amount.value, amount, balance: balance && signed(balance), section, columns });
  }

  // O saldo é a melhor prova do sinal: saldo[i] = saldo[i-1] ± valor.
  // Extratos podem vir do mais antigo para o mais novo ou ao contrário.
  const delta = (order) => txs.map((t, i) => {
    const j = i + order;
    const prev = j in txs ? txs[j].balance : order < 0 ? opening : null;
    if (t.balance == null || prev == null) return 0;
    const d = round2(t.balance - prev);
    return same(Math.abs(d), t.value) ? Math.sign(d) : 0;
  });
  const asc = delta(-1);
  const desc = delta(1);
  const score = (xs) => xs.filter(Boolean).length;
  const byBalance = score(asc) >= score(desc) ? asc : desc;

  const transactions = txs.map((t, i) => {
    const text = normalize(`${t.r.desc} ${t.r.detail}`);
    const warnings = [];
    let sign = byBalance[i] || t.amount.sign || { D: -1, C: 1 }[t.amount.letter] || 0;
    if (!sign && t.columns) {
      const { debit, credit } = t.columns;
      sign = Math.abs(t.amount.x1 - debit.x1) < Math.abs(t.amount.x1 - credit.x1) ? -1 : 1;
    }
    sign ||= t.section;
    if (!sign) {
      sign = CREDIT_WORDS.test(text) ? 1 : -1;
      warnings.push('entrada ou saída? o documento não deixa claro');
    }
    if (!t.r.desc) warnings.push('descrição não lida');
    let skip = null;
    if (CARD_PAYMENT.test(text)) skip = 'pagamento de fatura (as compras vêm na fatura do cartão)';
    else if (INVESTMENT.test(text) && !/RENDIMENTO/.test(text)) skip = 'movimentação de investimento/poupança';
    return {
      kind: sign > 0 ? 'income' : 'expense',
      date: resolveYear(t.r.date, ref), desc: t.r.desc || 'Sem descrição', detail: t.r.detail,
      amount: t.value, conf: t.amount.conf, warnings, skip,
    };
  });

  let check = null;
  if (opening != null && closing != null) {
    const moved = sum(transactions.map((t) => (t.kind === 'income' ? t.amount : -t.amount)));
    check = { label: 'saldo inicial + movimentos = saldo final', expected: closing, found: round2(opening + moved) };
  }
  return { transactions, check };
}

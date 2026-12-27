import { signed } from './amounts.js';
import { addMonths, diffDays, resolveYear } from './dates.js';
import { normalize, sum } from './text.js';
import { toRecords } from './records.js';

const TOTAL = /TOTAL (DA|DESTA|DE SUA) FATURA|TOTAL A PAGAR|VALOR (TOTAL )?(DA|DESTA) FATURA|TOTAL AMOUNT DUE|NEW BALANCE|STATEMENT BALANCE|AMOUNT DUE/;
const PAYMENT = /^(PAGAMENTO|PAGTO|PGTO)\b|PAYMENT (RECEIVED|THANK)|^PAYMENT\b/;
// Só títulos (a célula inteira): "...será lançada na próxima fatura com juros" é texto corrido.
const FUTURE = /^((COMPRAS|DESPESAS|LANCAMENTOS)( PARCELAD[AO]S)?\W*)?((PARA )?(AS )?PROXIMAS? FATURAS?|FATURAS? FUTURAS?|PARCELAS FUTURAS|FUTUR[OA]S|FUTURE INSTALL?MENTS?)\W*$/;
const CURRENT = /LANCAMENTOS|MOVIMENTACOES|DETALHES D|TRANSACOES|DESPESAS|COMPRAS NACIONAIS|COMPRAS INTERNACIONAIS|TRANSACTIONS/;
const INSTALLMENT = /(?:PARC(?:ELA)?\.?\s*)?\(?\b(\d{1,2})\s*(?:\/|DE)\s*(\d{1,2})\b\)?/i;

export function parseCard(lines, ref) {
  let total = null;
  let future = false;
  const transactions = [];
  const records = toRecords(lines);

  records.forEach((r, i) => {
    const text = normalize(r.desc);
    const isFuture = r.line.cells.some((c) => FUTURE.test(normalize(c.text)));
    if (r.heading) {
      if (isFuture) future = true;
      else if (CURRENT.test(text)) future = false;
      // rótulo numa linha e valor na de baixo
      else if (TOTAL.test(text) && total == null) {
        const next = records.slice(i + 1, i + 3).find((n) => n.amounts.length && !n.ownDate);
        if (next) total = signed(next.amounts[0]);
      }
      return;
    }
    const amount = r.amounts.at(-1);
    if (!r.ownDate) {
      if (TOTAL.test(text)) total ??= signed(r.amounts[0]);
      if (isFuture) future = true;
      return;
    }
    if (future || TOTAL.test(text) || /^(SUB)?TOTAL|SALDO ANTERIOR/.test(text)) return;

    if ((!text || r.borrowed) && r.date.y && !transactions.length) return; // cabeçalho "vencimento | limite", ainda não é compra

    let desc = r.desc;
    let date = resolveYear(r.date, ref);
    const notes = [];
    const inst = desc.match(INSTALLMENT);
    if (inst && +inst[1] >= 1 && +inst[1] <= +inst[2] && +inst[2] > 1) {
      desc = desc.replace(inst[0], '').replace(/\s*[-–]?\s*$/, '').trim();
      notes.push(`Parcela ${+inst[1]}/${+inst[2]}`);
      // Alguns bancos repetem a data da compra original em todas as parcelas: leva para o mês da cobrança.
      if (+inst[1] > 1 && diffDays(ref, date) > 45) {
        notes.push(`compra em ${date}`);
        date = addMonths(date, +inst[1] - 1);
      }
    }
    const credit = amount.sign < 0 || amount.letter === 'C';
    const payment = PAYMENT.test(text);
    transactions.push({
      kind: 'expense', date, desc: desc || 'Sem descrição', detail: r.detail, notes,
      // estorno entra como despesa negativa, para abater do total da categoria
      amount: credit ? -amount.value : amount.value,
      conf: amount.conf,
      warnings: [
        ...(credit && !payment ? ['estorno/crédito: abate das despesas'] : []),
        ...(desc ? [] : ['descrição não lida']),
      ],
      skip: payment ? 'pagamento da fatura anterior' : null,
    });
  });

  transactions.sort((a, b) => a.date.localeCompare(b.date)); // desfaz o zigue-zague das colunas

  const check = total == null ? null : {
    label: 'soma das compras = total da fatura',
    expected: total,
    found: sum(transactions.filter((t) => !t.skip).map((t) => t.amount)),
  };
  return { transactions, check };
}

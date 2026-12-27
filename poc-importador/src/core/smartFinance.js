import { round2, same } from './text.js';

/** Converte para o formato de POST /api/expenses e POST /api/incomes. */
export function toPayload(tx, currency, eurRate) {
  const amount_eur = currency === 'BRL' && eurRate > 0 ? round2(tx.amount / eurRate) : null;
  const base = { amount: tx.amount, currency, amount_eur, category: tx.category, date: tx.date };
  return tx.kind === 'income'
    ? { endpoint: '/api/incomes', body: { ...base, note: [tx.title, tx.note].filter(Boolean).join('; ') } }
    : { endpoint: '/api/expenses', body: { ...base, title: tx.title.slice(0, 255), place: tx.place.slice(0, 255), note: tx.note || null } };
}

// Recibo pago só em parte no cartão: o extrato mostra o valor do cartão, não o total.
const cardNote = (note) => Number(String(note || '').match(/Pago no cartão: (\d+\.\d{2})/)?.[1]);

/**
 * Marca o que já existe no sistema (mesma data, valor e moeda). Cada registro existente
 * "consome" só uma transação: duas passagens de ônibus iguais no dia não viram duplicata.
 */
export function markDuplicates(transactions, currency, existing) {
  const pool = {
    expense: existing.expenses.filter((e) => e.currency === currency),
    income: existing.incomes.filter((e) => e.currency === currency),
  };
  let previous = false;
  return transactions.map((t) => {
    if (!t.linked) { // linha ligada (devolução) segue o destino do recibo dela
      const matches = (e) => {
        const amount = Number(e.amount);
        return same(amount, t.amount) || same(cardNote(e.note), t.amount) || (t.cardAmount && same(amount, t.cardAmount));
      };
      const i = pool[t.kind].findIndex((e) => String(e.date).slice(0, 10) === t.date && matches(e));
      if (i >= 0) pool[t.kind].splice(i, 1);
      previous = i >= 0;
    }
    return previous ? { ...t, duplicate: true, selected: false } : { ...t, duplicate: false };
  });
}

import { round2, same } from './text.js';

/** Converte para o formato de POST /api/expenses e POST /api/incomes. */
export function toPayload(tx, currency, eurRate) {
  const amount_eur = currency === 'BRL' && eurRate > 0 ? round2(tx.amount / eurRate) : null;
  const base = { amount: tx.amount, currency, amount_eur, category: tx.category, date: tx.date };
  return tx.kind === 'income'
    ? { endpoint: '/api/incomes', body: { ...base, note: [tx.title, tx.note].filter(Boolean).join('; ') } }
    : { endpoint: '/api/expenses', body: { ...base, title: tx.title.slice(0, 255), place: tx.place.slice(0, 255), note: tx.note || null } };
}

/**
 * Marca o que já existe no sistema (mesma data, valor e moeda). Cada registro existente
 * "consome" só uma transação: duas passagens de ônibus iguais no dia não viram duplicata.
 */
export function markDuplicates(transactions, currency, existing) {
  const pool = {
    expense: existing.expenses.filter((e) => e.currency === currency),
    income: existing.incomes.filter((e) => e.currency === currency),
  };
  return transactions.map((t) => {
    const i = pool[t.kind].findIndex((e) => String(e.date).slice(0, 10) === t.date && same(Number(e.amount), t.amount));
    if (i < 0) return { ...t, duplicate: false };
    pool[t.kind].splice(i, 1);
    return { ...t, duplicate: true, selected: false };
  });
}

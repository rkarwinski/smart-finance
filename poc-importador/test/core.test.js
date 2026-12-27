import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findAmounts, signed } from '../src/core/amounts.js';
import { analyze } from '../src/core/analyze.js';
import { learn } from '../src/core/categorize.js';
import { addMonths, dateAtStart, resolveYear, toIso } from '../src/core/dates.js';
import { textToLines } from '../src/core/lines.js';
import { markDuplicates, toPayload } from '../src/core/smartFinance.js';

const today = '2026-12-20';
const read = (text, opts) => analyze(textToLines(text), { today, ...opts });
const brief = (r) => r.transactions.map((t) => [t.date, t.kind === 'income' ? t.amount : -t.amount, t.title]);

test('valores: formatos BR, EU e sinais', () => {
  const v = (s) => findAmounts(s).map(signed);
  assert.deepEqual(v('R$ 1.234,56'), [1234.56]);
  assert.deepEqual(v('€1,234.56'), [1234.56]);
  assert.deepEqual(v('- R$ 10,00'), [-10]);
  assert.deepEqual(v('10,00-  5,00 D  7,00 C  (3.50)'), [-10, -5, 7, -3.5]);
  assert.deepEqual(v('1500,00'), [1500]);
});

test('valores: não confunde CNPJ, data, quantidade ou percentual', () => {
  for (const s of ['12.345.678/0001-90', '05.12.2026', '1,234 KG', 'taxa 12,50%', '7891234567890', '05/12', 'IBAN 1234 5678']) {
    assert.deepEqual(findAmounts(s), [], s);
  }
});

test('datas: formatos e ano implícito', () => {
  const d = (s) => { const x = dateAtStart(s); return x && resolveYear(x, '2026-01-10'); };
  assert.equal(d('05/12 LOJA'), '2025-12-05');
  assert.equal(d('05/01 LOJA'), '2026-01-05');
  assert.equal(d('05 DEZ 2025'), '2025-12-05');
  assert.equal(d('5 de março de 2025'), '2025-03-05');
  assert.equal(d('Dec 5, 2025'), '2025-12-05');
  assert.equal(d('2025-12-05'), '2025-12-05');
  assert.equal(d('31/02/2025 X'), null);
  assert.equal(d('10 MARKET'), null);
  assert.equal(addMonths('2025-12-31', 2), '2026-02-28');
  assert.equal(toIso({ d: 1, m: 2, y: 2026 }), '2026-02-01');
});

test('fatura: colunas lado a lado, parcelas, estorno, pagamento e próximas faturas', () => {
  const r = read(`
Fatura do cartão de crédito
Total da fatura  Vencimento  Limite total
R$ 390,00  10/01/2026  R$ 8.000,00
Lançamentos
12/12  PAGAMENTO EFETUADO  -500,00
15/12  SUPERMERCADO BOM  200,00      18/12  UBER *TRIP 123  40,00
20/09  LOJA MOVEL 04/10  100,00      02/01  FARMACIA SOL  60,00
22/12  ESTORNO LOJA X  -10,00
Compras parceladas - próximas faturas
20/09  LOJA MOVEL 05/10  100,00`);
  assert.equal(r.type, 'card');
  assert.equal(r.currency, 'BRL');
  assert.deepEqual(r.check, { label: 'soma das compras = total da fatura', expected: 390, found: 390, ok: true });
  assert.deepEqual(brief(r).slice(1), [
    ['2025-12-15', -200, 'SUPERMERCADO BOM'], ['2025-12-18', -40, 'UBER *TRIP 123'],
    ['2025-12-20', -100, 'LOJA MOVEL'], ['2025-12-22', 10, 'ESTORNO LOJA X'], ['2026-01-02', -60, 'FARMACIA SOL'],
  ]);
  assert.equal(r.transactions[0].selected, false);
  assert.match(r.transactions[3].note, /Parcela 4\/10; compra em 2025-09-20/);
  assert.deepEqual(r.transactions.slice(1, 5).map((t) => t.category), ['supermarket', 'transport', 'other', 'other']);
});

const EN = (rows) => `
Account statement  IBAN XX00 1234
Date  Description  Amount  Balance
Opening balance  €1,000.00
${rows.join('\n')}
Closing balance  €2,450.00`;
const ROWS = ['1 Dec 2026  LIDL  €50.00  €950.00', '2 Dec 2026  Payroll ACME  €2,000.00  €2,950.00', '3 Dec 2026  Rent  €500.00  €2,450.00'];

test('extrato: sinal deduzido pelo saldo, em qualquer ordem', () => {
  const expected = [['2026-12-01', -50, 'LIDL'], ['2026-12-02', 2000, 'Payroll ACME'], ['2026-12-03', -500, 'Rent']];
  const asc = read(EN(ROWS));
  assert.deepEqual(brief(asc), expected);
  assert.ok(asc.check.ok);
  assert.deepEqual(asc.transactions.map((t) => t.category), ['supermarket', 'salary', 'rent']);
  const desc = read(EN([...ROWS].reverse()));
  assert.deepEqual(brief(desc).slice(0, 2), expected.slice(1).reverse());
});

test('extrato: dia no cabeçalho e total de entradas/saídas', () => {
  const r = read(`
Extrato da conta  Agência 0001
Saldo inicial  R$ 100,00
05 DEZ 2026  Total de entradas  + 300,00
Transferência recebida pelo Pix  FULANO  300,00
Total de saídas  - 80,00
Compra no débito  PADARIA SOL  30,00
Pagamento de fatura  50,00
Saldo final do período  R$ 320,00`);
  assert.deepEqual(brief(r).map((x) => x[1]), [300, -30, -50]);
  assert.ok(brief(r).every((x) => x[0] === '2026-12-05'));
  assert.ok(r.check.ok);
  assert.equal(r.transactions[2].selected, false);
});

test('extrato: colunas débito/crédito sem saldo por linha', () => {
  const r = read(`
Bank statement
Date        Description      Debit     Credit
01/12/2026  Shop             10.00
02/12/2026  Something                  20.00`);
  assert.deepEqual(brief(r).map((x) => x[1]), [-10, 20]);
});

test('extrato: descrição em duas linhas em volta da data não some', () => {
  const lines = textToLines(`
Bank statement
Opening balance  100.00
            Rent November
01/12/2026                  60.00  40.00
            To: Landlord
02/12/2026  Lidl            10.00  30.00
Closing balance  30.00`);
  lines.forEach((l, i) => { l.y = [0, 2, 4, 4.7, 5.4, 7.5, 9][i]; });
  const r = analyze(lines, { today });
  assert.deepEqual(brief(r), [['2026-12-01', -60, 'Rent November'], ['2026-12-02', -10, 'Lidl']]);
  assert.equal(r.transactions[0].note, 'To: Landlord');
  assert.ok(r.check.ok);
});

test('extrato: que não fecha é denunciado', () => {
  assert.equal(read(EN(ROWS.slice(0, 2))).check.ok, false);
});

test('recibo: NFC-e com item em duas linhas e desconto', () => {
  const r = read(`
SUPERMERCADO EXEMPLO LTDA
CNPJ 12.345.678/0001-90
RUA DAS FLORES 100
001 7891234567890 ARROZ 5KG
2 UN X 25,90  51,80
002 7891234567891 BANANA PRATA
1,234 KG X 6,00  7,40
003 7891234567892 CAFE 500G
1 UN X 18,00  18,00
QTD. TOTAL DE ITENS  3
VALOR TOTAL R$  77,20
DESCONTO R$  7,20
VALOR A PAGAR R$  70,00
CARTAO DE CREDITO  70,00
15/12/2026 18:32:10`);
  assert.equal(r.type, 'receipt');
  assert.deepEqual(brief(r), [['2026-12-15', -70, 'SUPERMERCADO EXEMPLO LTDA']]);
  assert.ok(r.check.ok);
  assert.equal(r.transactions[0].category, 'supermarket');
  assert.match(r.transactions[0].note, /BANANA PRATA 7\.40/);
});

test('categoria corrigida pelo usuário vale na próxima vez', () => {
  const learned = learn({}, { kind: 'expense', place: 'ZYX LOJA 001', category: 'gifts' });
  const r = read('Fatura\nVencimento 10/12/2026\n01/12  ZYX LOJA 777  10,00', { learned });
  assert.equal(r.transactions[0].category, 'gifts');
});

test('duplicados: cada registro existente cobre uma só transação', () => {
  const tx = { kind: 'expense', date: '2026-12-01', amount: 2.5, selected: true };
  const existing = { expenses: [{ date: '2026-12-01', amount: '2.50', currency: 'EUR' }], incomes: [] };
  assert.deepEqual(markDuplicates([tx, tx], 'EUR', existing).map((t) => t.duplicate), [true, false]);
  assert.equal(markDuplicates([tx], 'BRL', existing)[0].duplicate, false);
});

test('payload segue as regras do ExpenseController/IncomeController', () => {
  const t = { kind: 'expense', date: '2026-12-01', amount: 62, title: 'A', place: 'A', category: 'other', note: '' };
  assert.deepEqual(toPayload(t, 'BRL', 6.2), {
    endpoint: '/api/expenses',
    body: { amount: 62, currency: 'BRL', amount_eur: 10, category: 'other', date: '2026-12-01', title: 'A', place: 'A', note: null },
  });
  assert.equal(toPayload({ ...t, kind: 'income' }, 'EUR').endpoint, '/api/incomes');
});

const SPLIT = `
EXAMPLE STORE LIMITED
26 Dec 2026
RICE CAKE  1.75 A
Price change  -0.06
Discount Coupon  -0.18
PENNE  0.99 A
CHEESE  1.49 x  3  4.47 A
Total  6.97
Deposit Refund  2.50
Deposit Refund  0.80
Credit Card  3.67`;

test('recibo: price change, cupom e parte paga com devolução de garrafas', () => {
  const r = read(SPLIT);
  assert.ok(r.check.ok);
  assert.deepEqual(brief(r).map((x) => x[1]), [-6.97, 3.3]);
  assert.equal(r.transactions[0].cardAmount, 3.67);
  assert.match(r.transactions[0].note, /^Pago no cartão: 3\.67; RICE CAKE 1\.75/);
  assert.deepEqual(r.transactions.map((t) => t.category), ['supermarket', 'supermarket']);
});

test('recibo: zero cortado lido como 9 é corrigido só quando há uma única explicação', () => {
  const r = read(SPLIT.replace('0.99', '9.99'));
  assert.ok(r.check.ok);
  assert.match(r.transactions[0].warnings.join(), /PENNE: li 9\.99, corrigi para 0\.99/);
  const ambiguous = read(SPLIT.replace('0.99', '9.99').replace('Total', 'OTHER  9.10\nTotal').replace('6.97', '16.07'));
  assert.equal(ambiguous.check.ok, false);
});

test('duplicados: recibo dividido casa com o valor do cartão no extrato, nos dois sentidos', () => {
  const receipt = read(SPLIT).transactions;
  const bank = { kind: 'expense', date: '2026-12-26', amount: 3.67, selected: true };
  const has = (e) => ({ expenses: [{ date: '2026-12-26', currency: 'EUR', ...e }], incomes: [] });
  assert.deepEqual(markDuplicates(receipt, 'EUR', has({ amount: '3.67' })).map((t) => t.duplicate), [true, true]);
  assert.equal(markDuplicates([bank], 'EUR', has({ amount: '6.97', note: receipt[0].note }))[0].duplicate, true);
});

test('fatura: texto sobre "próxima fatura" não esconde as compras', () => {
  const r = read(`
Essa é sua fatura de novembro
Total a pagar  Vence em  Limite total
R$ 150,00  04/12/2026  R$ 9.000,00
Pagando o valor mínimo, a diferença será
lançada na próxima fatura com o acréscimo de juros
no valor de R$ 6,76.
Vencimento: 04/12/2026
Movimentações na fatura
04/11  Pagamento da fatura de novembro/2026  R$ 80,00
Cartão Visa
Data  Movimentações  Valor em R$
19/10  LOJA A  Parcela 2 de 2  R$ 100,00
30/10  XYZ*SPOTIFY  R$ 50,00
Total  R$ 150,00
Próximo fechamento  29/12/2026
Lançamentos futuros  Você fica em atraso se não
Compras parceladas  R$ 0,00`);
  assert.ok(r.check.ok);
  assert.deepEqual(brief(r).filter((_, i) => r.transactions[i].selected),
    [['2026-10-30', -50, 'XYZ*SPOTIFY'], ['2026-11-19', -100, 'LOJA A']]);
});

import { normalize } from './text.js';

// Mesmas categorias de ExpenseForm.vue / IncomeForm.vue
export const EXPENSE_CATEGORIES = [
  'rent', 'supermarket', 'clothes', 'shoes', 'entertainment', 'transport', 'courses/education',
  'health', 'utilities', 'other', 'bills', 'cards', 'lunch', 'gifts',
];
export const INCOME_CATEGORIES = ['salary', 'investments', 'others'];

const RULES = [
  ['lunch', /\b(IFOOD|UBER ?EATS|WOLT|GLOVO|DELIVEROO|RESTAURANTE?|LANCHONETE|PIZZ\w*|BURGER|MC ?DONALDS?|KFC|SUBWAY|STARBUCKS|PADARIA|BAKERY|CAFE|CAFETERIA|KEBAB|SUSHI|CHURRASC\w*)\b/],
  ['supermarket', /\b(SUPERM\w*|MERCADO(?! ?(LIVRE|PAGO))|MERCEARIA|HORTIFRUTI|ATACAD\w*|CARREFOUR|PAO DE ACUCAR|ASSAI|ZAFFARI|LIDL|ALDI|TESCO|SPAR|MERCADONA|CONTINENTE|GROCER\w*|ACOUGUE|BUTCHER)\b/],
  ['transport', /\b(UBER|BOLT|CABIFY|TAXI|99 ?(APP|POP|TAXI)?|POSTO|SHELL|IPIRANGA|PETROBRAS|FUEL|GASOLINA|COMBUST\w*|ESTACIONAMENTO|PARKING|PEDAGIO|SEM PARAR|METRO|ONIBUS|BUS|RYANAIR|EASYJET|LATAM|GOL LINHAS|AZUL LINHAS)\b/],
  ['health', /\b(FARMACIA|DROGA\w*|PHARMACY|HOSPITAL|CLINICA?|DENTIST\w*|LABORATORIO|UNIMED|DOCTOR|MEDIC\w*|GYM|ACADEMIA|SMART ?FIT)\b/],
  ['entertainment', /\b(NETFLIX|SPOTIFY|DISNEY|HBO|MAX\.COM|PRIME VIDEO|YOUTUBE|STEAM|STEAMGAMES|PLAYSTATION|XBOX|NINTENDO|CINEMA|CINEMARK|INGRESSO|TICKETMASTER)\b/],
  ['courses/education', /\b(UDEMY|ALURA|COURSERA|ESCOLA|FACULDADE|UNIVERSI\w*|CURSO|LIVRARIA|BOOKSHOP|DUOLINGO)\b/],
  ['shoes', /\b(CALCADOS|SAPATARIA|SHOES?|FOOTWEAR|CENTAURO|JD SPORTS)\b/],
  ['clothes', /\b(ZARA|H&M|RENNER|RIACHUELO|C&A|PRIMARK|BERSHKA|PULL ?& ?BEAR|UNIQLO|SHEIN|DECATHLON|VESTUARIO)\b/],
  ['rent', /\b(ALUGUEL|RENT|IMOBILIARIA|LANDLORD|CONDOMINIO)\b/],
  ['utilities', /\b(ENERGIA|ELETRIC\w*|ELECTRIC\w*|WATER|SANEAMENTO|SABESP|ENEL|CPFL|CEEE|GAS|INTERNET|TELECOM|VODAFONE|VIVO|CLARO|TIM|EPIC|MELITA)\b/],
  ['bills', /\b(BOLETO|SEGURO|INSURANCE|CONTABIL\w*|IOF|IPTU|IPVA|IMPOSTO|TAXA|TARIFA|ANUIDADE|JUROS|MULTA|FEE|FEES|TAX|DARF)\b/],
  ['gifts', /\b(PRESENTE|GIFT|FLORICULTURA|FLORIST)\b/],
];

const INCOME_RULES = [
  ['salary', /\b(SALARIO|SALARY|FOLHA|PAYROLL|WAGES?|PROVENTOS|REMUNERACAO)\b/],
  ['investments', /\b(RENDIMENTO\w*|DIVIDEND\w*|JUROS|INTEREST|JCP)\b/],
];

/** Chave estável do estabelecimento: "UBER *TRIP 8842" e "Uber Trip 9931" → "UBER TRIP" */
export const merchantKey = (text) =>
  normalize(text).replace(/\b\w*\d\w*\b/g, ' ').replace(/[^A-Z& ]/g, ' ').replace(/\s+/g, ' ').trim()
    .split(' ').slice(0, 3).join(' ');

/**
 * @param learned {Record<string,string>} correções do usuário, têm prioridade.
 * @returns {{category: string, source: 'learned'|'rule'|'none'}}
 */
export function categorize(kind, text, learned = {}) {
  const known = learned[`${kind}:${merchantKey(text)}`];
  if (known) return { category: known, source: 'learned' };
  const t = normalize(text);
  for (const [category, re] of kind === 'income' ? INCOME_RULES : RULES) {
    if (re.test(t)) return { category, source: 'rule' };
  }
  return { category: kind === 'income' ? 'others' : 'other', source: 'none' };
}

/** Guarda a escolha do usuário para a próxima importação. */
export function learn(learned, tx) {
  const key = merchantKey(tx.place || tx.title);
  return key ? { ...learned, [`${tx.kind}:${key}`]: tx.category } : learned;
}

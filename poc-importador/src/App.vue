<script setup>
import { computed, reactive, ref } from 'vue';
import { analyze, DOC_TYPES } from './core/analyze.js';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, categorize, learn } from './core/categorize.js';
import { markDuplicates, toPayload } from './core/smartFinance.js';
import { extract } from './extract/index.js';

// Modo de teste (artifact): mesma leitura, mas sem nenhuma ligação com o Smart Finance.
const SANDBOX = import.meta.env.MODE === 'artifact';
const EXAMPLES = ['fatura-cartao.pdf', 'extrato-banco.pdf', 'recibo-mercado-foto.jpg', 'recibo-foto-ruim.jpg'];
const LEARNED = 'importador:categorias';
const learned = ref(readLearned());
const docs = ref([]);
const currentId = ref(null);
const doc = computed(() => docs.value.find((d) => d.id === currentId.value));
const eurRate = ref(null);
const dragging = ref(false);
const pwd = reactive({ open: false, wrong: false, value: '', file: '', resolve: null });
let nextId = 1;
let queue = Promise.resolve();

const money = (n, cur) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: cur }).format(n);

function readLearned() {
  try { return JSON.parse(localStorage.getItem(LEARNED)) || {}; } catch { return {}; }
}

async function openExample(name) {
  const blob = await (await fetch(new URL(`samples/${name}`, document.baseURI))).blob();
  addFiles([new File([blob], name, { type: name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg' })]);
  currentId.value = docs.value.at(-1).id;
}

function addFiles(files) {
  for (const file of files) {
    const d = reactive({ id: nextId++, name: file.name, status: 'Na fila…', state: 'loading', result: null, message: '' });
    docs.value.push(d);
    currentId.value ??= d.id;
    queue = queue.then(() => process(d, file));
  }
}

async function process(d, file) {
  const start = performance.now();
  try {
    const out = await extract(file, { onStatus: (s) => (d.status = s), askPassword: (wrong) => askPassword(file.name, wrong) });
    Object.assign(d, { lines: out.lines, method: out.method, previews: out.previews });
    await run(d, {});
    d.seconds = ((performance.now() - start) / 1000).toFixed(1);
    d.state = 'ready';
  } catch (e) {
    d.state = 'error';
    d.status = e.message;
  }
}

async function run(d, options) {
  const result = analyze(d.lines, { ...options, learned: learned.value });
  const existing = await fetchExisting();
  d.apiOnline = !!existing;
  if (existing) result.transactions = markDuplicates(result.transactions, result.currency, existing);
  d.result = result;
}

async function fetchExisting() {
  if (SANDBOX) return null;
  try {
    const [expenses, incomes] = await Promise.all(['/api/expenses', '/api/incomes'].map(async (u) => {
      const r = await fetch(u, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }));
    return { expenses, incomes };
  } catch {
    return null; // API desligada: o importador continua funcionando
  }
}

function askPassword(file, wrong) {
  Object.assign(pwd, { open: true, wrong, value: '', file });
  return new Promise((resolve) => (pwd.resolve = resolve));
}
function closePassword(value) {
  pwd.open = false;
  pwd.value = '';
  pwd.resolve(value);
}

const selected = computed(() => doc.value?.result?.transactions.filter((t) => t.selected) || []);
const totals = computed(() => {
  const of = (k) => selected.value.filter((t) => t.kind === k).reduce((s, t) => s + t.amount, 0);
  return { expense: of('expense'), income: of('income') };
});
const invalid = computed(() => selected.value.some((t) => !t.title.trim() || !t.place.trim() || !t.date || !Number.isFinite(t.amount)));
const needsRate = computed(() => doc.value?.result?.currency === 'BRL' && !(eurRate.value > 0));

function changeKind(t) {
  Object.assign(t, { category: categorize(t.kind, t.title, learned.value).category });
}
function remember(t) {
  learned.value = learn(learned.value, t);
  try { localStorage.setItem(LEARNED, JSON.stringify(learned.value)); } catch { /* vale só nesta sessão */ }
}

const payloads = () => selected.value.map((t) => ({ t, ...toPayload(t, doc.value.result.currency, eurRate.value) }));

const asJson = () => JSON.stringify(payloads().map(({ endpoint, body }) => ({ endpoint, ...body })), null, 2);

async function copyJson() {
  doc.value.failed = false;
  try {
    await navigator.clipboard.writeText(asJson());
    doc.value.message = 'JSON copiado.';
  } catch {
    Object.assign(doc.value, { failed: true, message: 'O navegador não permitiu copiar.' });
  }
}

function download() {
  const url = URL.createObjectURL(new Blob([asJson()], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'importacao.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function send() {
  if (SANDBOX) return;
  const d = doc.value;
  d.sending = true;
  d.message = '';
  let ok = 0;
  let error = '';
  for (const { t, endpoint, body } of payloads()) {
    try {
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `erro ${r.status}`);
      Object.assign(t, { sent: true, selected: false }); // reenviar não duplica o que já foi
      ok++;
    } catch (e) {
      error = e.message;
      break;
    }
  }
  d.message = error ? `${ok} enviadas. Parou em um erro: ${error}` : `${ok} lançamentos gravados no Smart Finance.`;
  d.failed = !!error;
  d.sending = false;
}
</script>

<template>
  <header>
    <h1>Importador de documentos</h1>
    <p>Fatura, extrato ou recibo, em PDF ou foto. A leitura acontece neste navegador e nenhum documento sai do aparelho.</p>
  </header>

  <p v-if="SANDBOX" class="banner ok">Modo de teste: esta página não tem ligação com o Smart Finance e não grava lançamentos.</p>

  <label class="drop" :class="{ dragging }" @dragover.prevent="dragging = true" @dragleave="dragging = false"
    @drop.prevent="dragging = false; addFiles($event.dataTransfer.files)">
    <input type="file" multiple accept="application/pdf,image/*" @change="addFiles($event.target.files); $event.target.value = ''" />
    <strong>Escolher arquivos</strong><span>ou arraste para cá</span>
  </label>

  <p v-if="SANDBOX" class="examples">Exemplos fictícios:
    <button v-for="e in EXAMPLES" :key="e" @click="openExample(e)">{{ e }}</button>
  </p>

  <nav v-if="docs.length" aria-label="Documentos">
    <button v-for="d in docs" :key="d.id" :class="{ active: d.id === currentId }" @click="currentId = d.id">
      <b>{{ d.name }}</b>
      <small :class="d.state">{{ d.state === 'ready' ? `${d.result.transactions.length} lançamentos` : d.status }}</small>
    </button>
  </nav>

  <main v-if="doc?.state === 'ready'">
    <section class="review">
      <div class="controls">
        <label>Tipo
          <select :value="doc.result.type" data-test="type" @change="run(doc, { type: $event.target.value, currency: doc.result.currency })">
            <option v-for="(label, v) in DOC_TYPES" :key="v" :value="v">{{ label }}</option>
          </select>
        </label>
        <label>Moeda
          <select :value="doc.result.currency" @change="run(doc, { type: doc.result.type, currency: $event.target.value })">
            <option>EUR</option><option>BRL</option>
          </select>
        </label>
        <label v-if="doc.result.currency === 'BRL'">Reais por 1 euro
          <input v-model.number="eurRate" type="number" step="0.0001" min="0" placeholder="ex.: 6,20" />
        </label>
        <span class="meta">{{ doc.method === 'ocr' ? 'Lido por OCR' : 'Texto do PDF' }} em {{ doc.seconds }} s</span>
      </div>

      <p v-if="!doc.result.currencyDetected" class="banner warn">Moeda não identificada no documento. Confira o campo acima.</p>
      <p v-if="doc.result.check?.ok" class="banner ok" data-test="check">
        Conferido: {{ doc.result.check.label }} ({{ money(doc.result.check.expected, doc.result.currency) }}).
      </p>
      <p v-else-if="doc.result.check" class="banner bad" data-test="check">
        Não fechou: {{ doc.result.check.label }}. O documento diz {{ money(doc.result.check.expected, doc.result.currency) }}
        e a leitura deu {{ money(doc.result.check.found, doc.result.currency) }}. Revise as linhas antes de enviar.
      </p>
      <p v-else class="banner warn" data-test="check">O documento não traz um total para comparar. Revise as linhas.</p>

      <p v-if="!doc.result.transactions.length" class="empty">Nenhum lançamento encontrado. Tente outro tipo de documento acima ou uma foto mais nítida.</p>
      <div v-else class="table">
        <table>
          <thead><tr><th><span class="sr">Importar</span></th><th>Data</th><th>Descrição</th><th>Tipo</th><th>Categoria</th><th class="num">Valor</th></tr></thead>
          <tbody>
            <tr v-for="t in doc.result.transactions" :key="t.id" :class="{ off: !t.selected }">
              <td><input v-model="t.selected" type="checkbox" :disabled="t.sent" :aria-label="`Importar ${t.title}`" /></td>
              <td><input v-model="t.date" type="date" aria-label="Data" /></td>
              <td class="desc">
                <input v-model="t.title" aria-label="Descrição" @change="t.place = t.title" />
                <small v-if="t.sent" class="tag ok">gravado</small>
                <small v-else-if="t.duplicate" class="tag">já existe no sistema</small>
                <small v-if="t.skipReason" class="tag">{{ t.skipReason }}</small>
                <small v-for="w in t.warnings" :key="w" class="tag warn">{{ w }}</small>
                <small v-if="t.note" class="note" :title="t.note">{{ t.note }}</small>
              </td>
              <td>
                <select v-model="t.kind" aria-label="Tipo" @change="changeKind(t)">
                  <option value="expense">Despesa</option><option value="income">Receita</option>
                </select>
              </td>
              <td>
                <select v-model="t.category" aria-label="Categoria" @change="remember(t)">
                  <option v-for="c in t.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES" :key="c">{{ c }}</option>
                </select>
              </td>
              <td class="num"><input v-model.number="t.amount" type="number" step="0.01" aria-label="Valor" /></td>
            </tr>
          </tbody>
        </table>
      </div>

      <footer v-if="doc.result.transactions.length">
        <div>
          <b>{{ selected.length }} selecionados</b>
          <span>Despesas {{ money(totals.expense, doc.result.currency) }}</span>
          <span v-if="totals.income">Receitas {{ money(totals.income, doc.result.currency) }}</span>
        </div>
        <button v-if="SANDBOX" class="primary" :disabled="!selected.length || invalid" @click="copyJson">Copiar JSON</button>
        <button v-else :disabled="!selected.length || invalid" @click="download">Baixar JSON</button>
        <button v-if="!SANDBOX" class="primary" :disabled="!selected.length || invalid || needsRate || doc.sending || !doc.apiOnline" @click="send">
          {{ doc.sending ? 'Enviando…' : 'Gravar no Smart Finance' }}
        </button>
        <p v-if="!SANDBOX && !doc.apiOnline" class="hint">Smart Finance não está respondendo. Inicie-o e importe o arquivo de novo para gravar e conferir duplicados.</p>
        <p v-else-if="needsRate" class="hint">Informe a cotação do euro para converter os valores em reais.</p>
        <p v-if="doc.message" class="hint" :class="{ bad: doc.failed }" role="status">{{ doc.message }}</p>
      </footer>
    </section>

    <aside>
      <img v-for="(p, i) in doc.previews" :key="p" :src="p" :alt="`Página ${i + 1} do documento`" />
      <details><summary>Texto lido</summary><pre>{{ doc.lines.map((l) => l.text).join('\n') }}</pre></details>
    </aside>
  </main>
  <p v-else-if="doc" class="empty" :class="doc.state">{{ doc.status }}</p>

  <div v-if="pwd.open" class="modal">
    <form role="dialog" aria-label="Senha do PDF" @submit.prevent="closePassword(pwd.value)">
      <h2>PDF protegido por senha</h2>
      <p>{{ pwd.file }}</p>
      <p v-if="pwd.wrong" class="bad">Senha incorreta. Tente de novo.</p>
      <input v-model="pwd.value" type="password" autocomplete="off" aria-label="Senha" autofocus />
      <div><button type="button" @click="closePassword(null)">Cancelar</button><button class="primary">Abrir</button></div>
    </form>
  </div>
</template>

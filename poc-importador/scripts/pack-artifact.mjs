// Ajusta dist-artifact/: só o necessário, idiomas em JS e exemplos fictícios.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const out = 'dist-artifact';
for (const l of ['por', 'eng']) {
  const gz = `${out}/ocr/lang/${l}.traineddata.gz`;
  writeFileSync(`${out}/ocr/lang/${l}.js`, `export default '${gunzipSync(readFileSync(gz)).toString('base64')}';\n`);
  rmSync(gz);
}
// Tesseract.js 7 inicializa idiomas em memória com l.data em vez de l.code.
const worker = `${out}/ocr/worker.min.js`;
const bug = 'return"string"==typeof t?t:t.data})).join("+")';
const code = readFileSync(worker, 'utf8');
if (code.split(bug).length !== 2) throw new Error('worker do Tesseract.js mudou: reveja esta correção');
writeFileSync(worker, code.replace(bug, bug.replace('t.data', 't.code')));
rmSync(`${out}/pdf/cmaps`, { recursive: true }); // só para fontes asiáticas
mkdirSync(`${out}/samples`, { recursive: true });
for (const f of ['fatura-cartao.pdf', 'extrato-banco.pdf', 'recibo-mercado-foto.jpg', 'recibo-foto-ruim.jpg']) cpSync(`samples/${f}`, `${out}/samples/${f}`);
console.log(readdirSync(out, { recursive: true }).length, 'arquivos');

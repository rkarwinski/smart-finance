// Copia motor de OCR, idiomas e arquivos do pdf.js para public/: nada é baixado em uso.
import { cpSync, mkdirSync } from 'node:fs';
const nm = 'node_modules';
mkdirSync('public/ocr/lang', { recursive: true });
mkdirSync('public/pdf', { recursive: true });
cpSync(`${nm}/tesseract.js/dist/worker.min.js`, 'public/ocr/worker.min.js');
for (const v of ['', '-simd', '-relaxedsimd']) {
  cpSync(`${nm}/tesseract.js-core/tesseract-core${v}-lstm.wasm.js`, `public/ocr/tesseract-core${v}-lstm.wasm.js`);
}
for (const l of ['por', 'eng']) {
  cpSync(`${nm}/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `public/ocr/lang/${l}.traineddata.gz`);
}
for (const d of ['cmaps', 'standard_fonts', 'wasm']) cpSync(`${nm}/pdfjs-dist/${d}`, `public/pdf/${d}`, { recursive: true });

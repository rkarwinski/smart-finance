import { createWorker, PSM } from 'tesseract.js';
import { itemsToLines } from '../core/lines.js';
import { prepare } from './preprocess.js';

const base = new URL('ocr/', document.baseURI).href;
let worker;
let onProgress = () => {};

// No artifact só tipos de arquivo web são servidos, então os idiomas vão como módulos JS.
async function languages() {
  if (import.meta.env.MODE !== 'artifact') return ['por', 'eng'];
  return Promise.all(['por', 'eng'].map(async (code) => {
    const { default: b64 } = await import(/* @vite-ignore */ `${base}lang/${code}.js`);
    return { code, data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) };
  }));
}

const start = async () => {
  const langs = await languages();
  return new Promise((resolve, reject) => {
    createWorker(langs, 1, {
      workerPath: `${base}worker.min.js`,
      corePath: base,
      langPath: `${base}lang`,
      workerBlobURL: false,
      logger: (m) => m.status === 'recognizing text' && onProgress(m.progress),
      errorHandler: (e) => reject(new Error(`O OCR não carregou (${e}).`)), // sem isto a tela esperaria para sempre
    }).then(resolve, reject);
  });
};

const getWorker = () => (worker ??= start().then(async (w) => {
  await w.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK, // mantém descrição e preço na mesma linha
    preserve_interword_spaces: '1',
    user_defined_dpi: '300',
  });
  return w;
}).catch((e) => { worker = undefined; throw e; }));

export async function ocr(source, page, progress) {
  const w = await getWorker();
  onProgress = progress;
  const { data } = await w.recognize(prepare(source), {}, { blocks: true, text: false });
  const words = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
    .filter((x) => /[\p{L}\d]/u.test(x.text));
  // Foto ilegível gera "palavras" ao acaso. Melhor recusar do que inventar um gasto.
  const good = words.filter((x) => x.confidence >= 60);
  if (good.length < 5 || good.length < words.length * 0.4) {
    throw new Error('Não consegui ler esta foto com segurança. Tire outra mais de perto, com boa luz e o papel reto.');
  }
  // Descarta sujeira, mas nunca um valor: ele fica e a conferência da soma decide.
  const keep = (x) => x.confidence >= (x.text.length > 2 ? 15 : 50) || /\d[.,]\d{2}/.test(x.text);
  return itemsToLines(words.filter(keep).map(({ text, bbox, confidence }) => ({
    text, x0: bbox.x0, x1: bbox.x1, y: (bbox.y0 + bbox.y1) / 2, h: bbox.y1 - bbox.y0, conf: confidence,
  })), page);
}

import { createWorker, PSM } from 'tesseract.js';
import { itemsToLines } from '../core/lines.js';
import { prepare } from './preprocess.js';

let worker;
let onProgress = () => {};

const getWorker = () => (worker ??= createWorker(['por', 'eng'], 1, {
  workerPath: '/ocr/worker.min.js',
  corePath: '/ocr',
  langPath: '/ocr/lang',
  workerBlobURL: false,
  logger: (m) => m.status === 'recognizing text' && onProgress(m.progress),
}).then(async (w) => {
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
  return itemsToLines(words.filter((x) => x.confidence >= 30).map(({ text, bbox, confidence }) => ({
    text, x0: bbox.x0, x1: bbox.x1, y: (bbox.y0 + bbox.y1) / 2, h: bbox.y1 - bbox.y0, conf: confidence,
  })), page);
}

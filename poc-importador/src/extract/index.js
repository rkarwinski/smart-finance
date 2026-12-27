import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { itemsToLines } from '../core/lines.js';
import { ocr } from './ocr.js';

const base = new URL('pdf/', document.baseURI).href;
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Arquivo → { lines, method: 'texto'|'ocr', previews: [url] }
 * askPassword(errada: boolean) → Promise<string|null>
 */
export async function extract(file, { onStatus, askPassword }) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  return isPdf ? fromPdf(file, onStatus, askPassword) : fromImage(file, onStatus);
}

async function fromImage(file, onStatus) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file); // já aplica a rotação EXIF da câmera
  } catch {
    throw new Error('Formato de imagem não suportado por este navegador. Use JPG ou PNG.');
  }
  onStatus('Preparando OCR…');
  const lines = await ocr(bitmap, 1, (p) => onStatus(`Lendo foto… ${Math.round(p * 100)}%`));
  return { lines, method: 'ocr', previews: [URL.createObjectURL(file)] };
}

async function fromPdf(file, onStatus, askPassword) {
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: `${base}cmaps/`, standardFontDataUrl: `${base}standard_fonts/`, wasmUrl: `${base}wasm/`,
  });
  task.onPassword = async (reply, reason) => {
    const password = await askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    if (password == null) task.destroy();
    else reply(password);
  };
  let pdf;
  try {
    pdf = await task.promise;
  } catch (e) {
    throw new Error(task.destroyed ? 'PDF protegido: senha não informada.' : `Não consegui abrir o PDF (${e.message}).`);
  }
  try {
    const lines = [];
    const previews = [];
    let method = 'texto';
    for (let n = 1; n <= pdf.numPages; n++) {
      onStatus(`Lendo página ${n} de ${pdf.numPages}…`);
      const page = await pdf.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      const chars = items.reduce((s, i) => s + (i.str?.trim().length || 0), 0);
      const canvas = await render(page, chars < 40 ? 2000 / view.width : 1.5);
      if (chars < 40) { // sem texto = PDF escaneado
        method = 'ocr';
        lines.push(...await ocr(canvas, n, (p) => onStatus(`OCR da página ${n}… ${Math.round(p * 100)}%`)));
      } else {
        lines.push(...itemsToLines(items.filter((i) => i.str?.trim()).map((i) => {
          const [, , c, d, x, y] = pdfjs.Util.transform(view.transform, i.transform);
          const h = Math.hypot(c, d) || i.height;
          return { text: i.str, x0: x, x1: x + i.width, y: y - h / 3, h };
        }), n));
      }
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.8));
      previews.push(URL.createObjectURL(blob));
    }
    return { lines, method, previews };
  } finally {
    task.destroy();
  }
}

async function render(page, scale) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

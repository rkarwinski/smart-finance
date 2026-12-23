// Limpeza de foto antes do OCR: tira sombra, apaga textura de fundo e endireita o papel.
const TARGET_WIDTH = 1700;
const MAX_PIXELS = 8e6;

function toCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}

/** Divide cada pixel pelo brilho local do papel: sombra some e o papel fica branco. */
function flatten(gray, w, h) {
  const B = 32;
  const bw = Math.ceil(w / B);
  const bh = Math.ceil(h / B);
  const bg = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const hist = new Uint16Array(256);
    let n = 0;
    for (let y = by * B; y < Math.min(h, (by + 1) * B); y += 2) {
      for (let x = bx * B; x < Math.min(w, (bx + 1) * B); x += 2) { hist[gray[y * w + x]]++; n++; }
    }
    let acc = 0;
    let v = 255;
    while (v > 1 && (acc += hist[v]) < n * 0.2) v--; // percentil 80: papel, não tinta
    bg[by * bw + bx] = v;
  }
  const at = (x, y) => bg[Math.min(bh - 1, Math.max(0, y)) * bw + Math.min(bw - 1, Math.max(0, x))];
  const smooth = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    let s = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += at(x + i, y + j);
    smooth[y * bw + x] = s / 9;
  }
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1, Math.max(0, y / B - 0.5));
    const y0 = fy | 0; const y1 = Math.min(bh - 1, y0 + 1); const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, x / B - 0.5));
      const x0 = fx | 0; const x1 = Math.min(bw - 1, x0 + 1); const tx = fx - x0;
      const b = (smooth[y0 * bw + x0] * (1 - tx) + smooth[y0 * bw + x1] * tx) * (1 - ty)
        + (smooth[y1 * bw + x0] * (1 - tx) + smooth[y1 * bw + x1] * tx) * ty;
      out[y * w + x] = ((gray[y * w + x] / b - 0.45) / 0.4) * 255; // contraste: textura leve vira branco
    }
  }
  return out;
}

/** Ângulo (graus) em que as linhas de texto ficam mais "listradas" na horizontal. */
function skewAngle(img, w, h) {
  const step = Math.max(1, Math.round(w / 600));
  const pts = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (img[y * w + x] < 110) pts.push(x / step, y / step);
  const score = (deg) => {
    const t = Math.tan((deg * Math.PI) / 180);
    const rows = new Float64Array(Math.ceil(h / step + (w / step) * Math.abs(t)) + 4);
    const off = t > 0 ? (w / step) * t : 0;
    for (let i = 0; i < pts.length; i += 2) rows[(pts[i + 1] - pts[i] * t + off + 1) | 0]++;
    let s = 0;
    for (let i = 1; i < rows.length; i++) s += (rows[i] - rows[i - 1]) ** 2;
    return s;
  };
  let best = 0;
  let top = score(0) * 1.02;
  const scan = (from, to, inc) => { for (let a = from; a <= to; a += inc) { const s = score(a); if (s > top) { top = s; best = a; } } };
  scan(-15, 15, 0.5);
  scan(best - 0.4, best + 0.4, 0.1);
  return best;
}

export function prepare(source) {
  const { width: sw, height: sh } = source;
  const scale = Math.min(TARGET_WIDTH / sw, Math.sqrt(MAX_PIXELS / (sw * sh)));
  const a = toCanvas(sw * scale, sh * scale);
  const { width: w, height: h } = a;
  const ctx = a.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = `blur(${Math.max(0.6, scale * 0.8)}px)`; // reduz ruído do sensor/ampliação
  ctx.drawImage(source, 0, 0, w, h);
  ctx.filter = 'none';

  const data = ctx.getImageData(0, 0, w, h);
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * data.data[i * 4] + 0.587 * data.data[i * 4 + 1] + 0.114 * data.data[i * 4 + 2];
  }
  const flat = flatten(gray, w, h);
  const angle = skewAngle(flat, w, h);
  for (let i = 0; i < flat.length; i++) data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = flat[i];
  ctx.putImageData(data, 0, 0);
  if (Math.abs(angle) < 0.15) return a;

  const b = toCanvas(w, h);
  const out = b.getContext('2d');
  out.fillStyle = '#fff';
  out.fillRect(0, 0, w, h);
  out.translate(w / 2, h / 2);
  out.rotate((-angle * Math.PI) / 180);
  out.drawImage(a, -w / 2, -h / 2);
  return b;
}

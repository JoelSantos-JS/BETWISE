// Leitor de print grátis: roda dentro do navegador de quem usa (Tesseract, licença Apache 2.0).
// A imagem não sai do aparelho e não precisa de chave. Os arquivos ficam em public/ocr.
import type { PSM, Worker } from 'tesseract.js';
import { agree, columnCut, readSlip, type SlipReading, type SlipWord } from './slip-text';

/** Largura boa para o leitor: print pequeno é ampliado até aqui. */
const TARGET_WIDTH = 1400;
/** Teto para não travar celular com print comprido. */
const MAX_PIXELS = 6_000_000;
/** Reforço de contraste para letra cinza clara. */
const GAIN = 1.5;

let ready: Promise<Worker> | null = null;
function reader(): Promise<Worker> {
  ready ??= (async () => {
    // Conforme o empacotador, o pacote chega com as funções soltas ou dentro de "default".
    const mod = await import('tesseract.js');
    const { createWorker } = 'createWorker' in mod ? mod : (mod as { default: typeof mod }).default;
    return createWorker('por', 1, {
      workerPath: '/ocr/worker.min.js',
      corePath: '/ocr/tesseract-core-simd-lstm.wasm.js',
      langPath: `${window.location.origin}/ocr`,
      gzip: true,
    });
  })();
  // Falhou o download: a próxima tentativa começa do zero.
  ready.catch(() => { ready = null; });
  return ready;
}

/**
 * Muda o tamanho de uma linha de pixels por vez (Catmull-Rom). O redimensionamento do próprio canvas borra as letras
 * e muda de navegador para navegador; este deixa a borda nítida, e o leitor acerta bem mais.
 */
function resample(src: Float32Array, sw: number, sh: number, dw: number): Float32Array {
  const out = new Float32Array(dw * sh), ratio = sw / dw, spread = Math.max(1, ratio), reach = 2 * spread;
  const kernel = (x: number) => { const a = Math.abs(x); return a < 1 ? 1.5 * a ** 3 - 2.5 * a * a + 1 : a < 2 ? -0.5 * a ** 3 + 2.5 * a * a - 4 * a + 2 : 0; };
  for (let x = 0; x < dw; x++) {
    const center = (x + 0.5) * ratio - 0.5, from = Math.ceil(center - reach), to = Math.floor(center + reach);
    const at: number[] = [], weight: number[] = [];
    let total = 0;
    for (let i = from; i <= to; i++) { const w = kernel((i - center) / spread); if (w) { at.push(Math.min(sw - 1, Math.max(0, i))); weight.push(w); total += w; } }
    for (let y = 0; y < sh; y++) {
      let v = 0;
      for (let k = 0; k < at.length; k++) v += src[y * sw + at[k]] * weight[k];
      // Grava deitado (linha vira coluna): a segunda passada cuida da altura.
      out[x * sh + y] = v / total;
    }
  }
  return out;
}

/**
 * Letra escura em fundo branco em qualquer parte do print: cada quadradinho acha a cor de fundo dele (a que mais aparece)
 * e o que sobra é a diferença para ela. Assim bilhete claro e escuro na mesma imagem, botão colorido e tema escuro ficam iguais.
 */
function flatten(grey: Float32Array, w: number, h: number): Float32Array {
  const size = Math.max(16, Math.round(w / 24)), out = new Float32Array(w * h), count = new Uint32Array(32);
  for (let ty = 0; ty < h; ty += size) for (let tx = 0; tx < w; tx += size) {
    const x1 = Math.min(w, tx + size), y1 = Math.min(h, ty + size);
    count.fill(0);
    for (let y = ty; y < y1; y++) for (let x = tx; x < x1; x++) count[Math.min(31, grey[y * w + x] >> 3)]++;
    let top = 0;
    for (let b = 1; b < 32; b++) if (count[b] > count[top]) top = b;
    let sum = 0, n = 0;
    for (let y = ty; y < y1; y++) for (let x = tx; x < x1; x++) { const v = grey[y * w + x]; if (Math.abs((v >> 3) - top) <= 1) { sum += v; n++; } }
    const ground = n ? sum / n : top * 8 + 4;
    for (let y = ty; y < y1; y++) for (let x = tx; x < x1; x++) out[y * w + x] = 255 - Math.min(255, Math.abs(grey[y * w + x] - ground) * GAIN);
  }
  return out;
}

/** Cinza, no tamanho certo e com letra escura em fundo branco. */
function prepare(img: ImageBitmap, x0: number, x1: number): HTMLCanvasElement {
  const sw = x1 - x0, sh = img.height;
  const scale = Math.min(3, Math.max(1, TARGET_WIDTH / sw), Math.sqrt(MAX_PIXELS / (sw * sh)));
  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Este navegador não deixou abrir a imagem.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, sw, sh);
  ctx.drawImage(img, x0, 0, sw, sh, 0, 0, sw, sh);
  const px = ctx.getImageData(0, 0, sw, sh).data, grey = new Float32Array(sw * sh);
  for (let i = 0; i < grey.length; i++) grey[i] = px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114;
  const flat = flatten(grey, sw, sh);
  const dw = Math.max(1, Math.round(sw * scale)), dh = Math.max(1, Math.round(sh * scale));
  const big = scale === 1 ? flat : resample(resample(flat, sw, sh, dw), sh, dw, dh);
  canvas.width = dw;
  canvas.height = dh;
  const data = ctx.createImageData(dw, dh);
  for (let i = 0; i < big.length; i++) {
    data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = big[i];
    data.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

type Pass = 'block' | 'loose';
async function wordsOf(worker: Worker, canvas: HTMLCanvasElement, pass: Pass): Promise<SlipWord[]> {
  // "block" lê linha por linha; "loose" procura texto solto e acha o que a outra pula (e vice-versa).
  await worker.setParameters({ tessedit_pageseg_mode: (pass === 'block' ? '6' : '11') as PSM });
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
  return (data.blocks ?? []).flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(l => l.words)
    .map(w => ({ text: w.text, conf: w.confidence, ...w.bbox }));
}

/** Lê o print no próprio aparelho. Não lança chute: o que não deu para confirmar vem em `missing`. */
export async function readSlipImage(file: Blob, houses: string[]): Promise<SlipReading> {
  const img = await createImageBitmap(file);
  try {
    const worker = await reader();
    const canvas = prepare(img, 0, img.width);
    const loose = await wordsOf(worker, canvas, 'loose');
    let words: SlipWord[];
    const cut = columnCut(loose, canvas.width);
    if (cut) {
      const at = Math.round(cut * img.width / canvas.width);
      const left = prepare(img, 0, at), right = prepare(img, at, img.width);
      const one = await wordsOf(worker, left, 'block'), two = await wordsOf(worker, right, 'block');
      // A coluna da direita vai para o lado da outra, na mesma escala.
      const k = (left.width / at) / (right.width / (img.width - at)), shift = left.width + 200;
      words = [...one, ...two.map(w => ({ ...w, x0: w.x0 * k + shift, x1: w.x1 * k + shift, y0: w.y0 * k, y1: w.y1 * k }))];
    } else words = await wordsOf(worker, canvas, 'block');
    return agree(readSlip(words, houses), readSlip(loose, houses));
  } finally {
    img.close();
  }
}

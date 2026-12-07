// Runs Tesseract inside the browser from files in /vendor. The picture is never uploaded.
const base = new URL('../vendor/tesseract/', import.meta.url).href;
let workerPromise = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('The screenshot reader could not be loaded.'));
    document.head.append(s);
  });
}

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      if (!window.Tesseract) await loadScript(`${base}tesseract.min.js`);
      return window.Tesseract.createWorker('eng', 1, {
        workerPath: `${base}worker.min.js`,
        corePath: `${base}core`,
        langPath: `${base}lang`,
      });
    })();
    workerPromise.catch(() => { workerPromise = null; });
  }
  return workerPromise;
}

const box = (o) => ({ text: o.text.trim(), confidence: o.confidence, x0: o.bbox.x0, y0: o.bbox.y0, x1: o.bbox.x1, y1: o.bbox.y1 });

/** ocr(canvas, psm) -> { words, lines } */
export async function ocr(canvas, psm = '3') {
  const worker = await getWorker();
  await worker.setParameters({ tessedit_pageseg_mode: psm });
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });
  const lines = [];
  const words = [];
  const rawLines = data.lines?.length
    ? data.lines
    : (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  for (const line of rawLines) {
    const lineWords = (line.words || []).filter((w) => w.text.trim()).map(box);
    if (!lineWords.length) continue;
    words.push(...lineWords);
    const confidence = lineWords.reduce((t, w) => t + w.confidence, 0) / lineWords.length;
    lines.push({ ...box(line), text: lineWords.map((w) => w.text).join(' '), confidence, words: lineWords });
  }
  return { words, lines };
}

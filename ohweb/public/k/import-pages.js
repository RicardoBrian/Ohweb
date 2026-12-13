// 자료 가져오기 — PDF(pdf.js)·이미지를 브라우저에서 쪽 그림으로 바꿔 장으로 넣는다. 서버·비밀 없음.
// 그림을 어디에 저장할지는 window.kImageStore = { save(blob, filename) → Promise<https 주소> } 가 정한다(없으면 가져오기 단추를 숨긴다).
import { checkFiles, blocksFromPages, LIMITS } from './import-plan.js?v=1231';
export { checkFiles, blocksFromPages, LIMITS };

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build';
let pdfMod = null;
async function pdfjs() {
  if (pdfMod) return pdfMod;
  const lib = await import(`${PDFJS}/pdf.min.mjs`);
  const code = await (await fetch(`${PDFJS}/pdf.worker.min.mjs`)).text(); // 다른 출처 워커는 못 띄우므로 blob 로
  lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  return (pdfMod = lib);
}
const toBlob = (canvas, q = 0.82) => new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('그림 변환 실패')), 'image/jpeg', q));
const MAXW = 1600;
async function drawn(src, w, h) {
  const k = Math.min(1, MAXW / w), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height);
  return toBlob(c);
}
/** 파일 하나 → [{ blob, name }] (PDF 는 쪽마다) */
async function pagesOf(file, onPage) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    const lib = await pdfjs(), pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, out = [];
    if (pdf.numPages > LIMITS.pages) throw new Error(`${file.name}: ${pdf.numPages}쪽 — 한 번에 ${LIMITS.pages}쪽까지 가져옵니다.`);
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n), vp1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(2, MAXW / vp1.width) });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp, background: '#fff' }).promise;
      out.push({ blob: await toBlob(c), name: `${file.name.replace(/\.pdf$/i, '')}-${String(n).padStart(2, '0')}.jpg` }); onPage?.(out.length);
    }
    return out;
  }
  const bmp = await createImageBitmap(file);
  return [{ blob: await drawn(bmp, bmp.width, bmp.height), name: file.name.replace(/\.\w+$/, '') + '.jpg' }];
}

/** files → { blocks }  (하나라도 실패하면 throw — 문서는 건드리지 않는다). onProgress({ done, total, text }) */
export async function importPages(files, { onProgress, signal } = {}) {
  const store = window.kImageStore;
  if (!store?.save) throw new Error('그림을 저장할 곳이 정해지지 않았습니다.');
  const { ok, errors } = checkFiles([...files]);
  if (errors.length) throw new Error(errors.join('\n'));
  if (!ok.length) throw new Error('가져올 파일이 없습니다.');
  const pages = []; let n = 0;
  for (const f of ok) {
    onProgress?.({ done: n, total: 0, text: `${f.name} 읽는 중` });
    const ps = await pagesOf(f, k => onProgress?.({ done: n + k, total: 0, text: `${f.name} ${k}쪽 변환` }));
    pages.push(...ps.map(p => ({ ...p, file: f.name }))); n = pages.length;
    if (pages.length > LIMITS.pages) throw new Error(`한 번에 ${LIMITS.pages}쪽까지 가져옵니다.`);
  }
  const done = [];
  for (let i = 0; i < pages.length; i++) {
    if (signal?.aborted) throw new Error('취소했습니다.');
    onProgress?.({ done: i, total: pages.length, text: `그림 저장 ${i + 1}/${pages.length}` });
    done.push({ url: await store.save(pages[i].blob, pages[i].name), alt: pages[i].name });
  }
  onProgress?.({ done: pages.length, total: pages.length, text: '끝' });
  return { blocks: blocksFromPages(done), pages: pages.length };
}
export const canImport = () => !!window.kImageStore?.save;

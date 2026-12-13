// 자료 가져오기(PDF·이미지) — 순수 규칙. 한 쪽/한 장 = 장 하나(슬라이드 나눔으로 갈림), 장마다 그림 블록 + 빈 학습지 설명 자리.
// 브라우저에서 변환하는 부분은 import-pages.js. 여기는 파일 검사와 블록 만들기만(노드 테스트 가능).
export const LIMITS = { fileMB: 30, pages: 60, totalMB: 80 };
const rid = () => Math.random().toString(36).slice(2, 12);

/** 올린 파일 점검 → { ok: [file], errors: [글] }. PPTX 는 안내만(PDF 로 내보내 올리기). */
export function checkFiles(files) {
  const ok = [], errors = []; let total = 0;
  for (const f of files) {
    const name = f.name || '', type = f.type || '', mb = (f.size || 0) / 1048576;
    if (/\.pptx?$/i.test(name) || /presentationml|powerpoint/.test(type)) { errors.push(`${name}: PPTX 는 아직 못 읽습니다. 파워포인트에서 [PDF로 내보내기]를 한 뒤 그 PDF 를 올려 주세요.`); continue; }
    if (!(/\.pdf$/i.test(name) || type === 'application/pdf' || /^image\/(png|jpe?g|webp|gif)$/.test(type))) { errors.push(`${name}: PDF·이미지(png·jpg·webp)만 올릴 수 있습니다.`); continue; }
    if (mb > LIMITS.fileMB) { errors.push(`${name}: ${LIMITS.fileMB}MB 이하 파일만 올릴 수 있습니다(${mb.toFixed(1)}MB).`); continue; }
    total += mb; ok.push(f);
  }
  if (total > LIMITS.totalMB) return { ok: [], errors: [...errors, `한 번에 ${LIMITS.totalMB}MB 이하만 가져옵니다(${total.toFixed(0)}MB). 나눠서 올려 주세요.`] };
  return { ok, errors };
}

/** 쪽 목록 [{ url, alt }] → 블록들. 첫 장은 구분선 없이, 이어지는 장은 앞에 슬라이드 나눔. 설명 자리는 학습지에서만 보이는 빈 글(aud study). */
export function blocksFromPages(pages) {
  return pages.flatMap((p, i) => [
    ...(i ? [{ id: rid(), type: 'slide', data: {} }] : []),
    { id: rid(), type: 'image', data: { url: p.url, caption: '' } },
    { id: rid(), type: 'paragraph', data: { text: '&nbsp;' }, tunes: { aud: 'study' } } // 빈 글은 편집기가 저장 때 버리므로 &nbsp; 로 자리를 지킨다,
  ]);
}

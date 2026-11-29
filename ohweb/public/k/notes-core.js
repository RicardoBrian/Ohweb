// 설명글(연수·공지·안내) 공통 — 편집기(lesson.html?note=)와 목록(notes.html)이 같이 쓴다. PLATFORM-DESIGN §3.1, §8.20
import { esc } from './k.js?v=1150';

// 주소: 앞뒤 빈칸 빼고, 띄어쓰기는 -, 주소를 깨는 글자(/ ? # % \)가 있으면 빈 값(= 쓸 수 없음)
export function noteSlug(v) {
  const s = String(v || '').trim().normalize('NFC').replace(/\s+/g, '-');
  return !s || s.length > 80 || /[/?#%\\]/.test(s) ? '' : s;
}
export const noteUrl = n => `https://kakainfo.com/n/${encodeURIComponent(n.slug || '')}`;
export const noteChip = n => `${n.status === 'public' ? '<span class="k-chip k-chip--done">공개</span>' : '<span class="k-chip k-chip--warn">초안</span>'}${n.locked ? ' <span class="k-chip">비밀번호</span>' : ''}`;
export const noteLabel = n => esc(n.title || n.slug || '(제목 없음)');

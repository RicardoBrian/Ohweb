// 세특(과목별 세부능력 및 특기사항) — 화면·DB 없는 순수 함수. PLATFORM-DESIGN §5.5.
// 관리자 k/setuk.html 과 맥 워커 tools/ai-grading/setuk-job.mjs 가 같이 쓴다.

export const MAX_BYTES = 1500;

// NEIS 방식 바이트: 한글 3, 영문·숫자·공백·기호(ASCII) 1, 줄바꿈 2, 그 밖(한자·키릴 등)은 3.
export function neisBytes(s) {
  let n = 0;
  for (const ch of String(s ?? '').replace(/\r\n/g, '\n')) n += ch === '\n' ? 2 : ch.codePointAt(0) < 128 ? 1 : 3;
  return n;
}

// 문서 ID: 학기_과목_학생 (과목 이름에서 / 등 빼기)
export const subjKey = s => String(s || '과목없음').replace(/[^0-9A-Za-z가-힣]/g, '');
export const setukId = (term, subject, sid) => `${term}_${subjKey(subject)}_${sid}`;
export const jobId = (term, subject, classKey) => `${term}_${subjKey(subject)}_${String(classKey).replace(/[^0-9A-Za-z가-힣_]/g, '')}`;

// 기재 요령상 쓰면 안 되는 말(기본값). 선생님이 화면에서 학교 목록으로 바꿀 수 있다(appSettings/setuk.banned).
export const DEFAULT_BANNED = [
  '학원', '과외', '사교육', '인강', '수상', '대회', '공모전', '자격증', '인증시험', '토익', '토플', '텝스', '논문', '특허', '출판', '어학연수', '해외',
  '부모', '아버지', '어머니', '아빠', '엄마', '대학교', '서울대', '카이스트', 'KAIST', '구글', '네이버', '카카오', '유튜브', 'ChatGPT', '챗GPT', '챗지피티',
];

// 금지어가 든 곳 → [낱말]
export const bannedHits = (text, list = DEFAULT_BANNED) => [...new Set(list.filter(w => w && String(text || '').toLowerCase().includes(String(w).toLowerCase())))];

// 문장 나누기(마침표·물음표·느낌표 뒤 또는 줄바꿈)
export const splitSentences = s => String(s || '').split(/(?<=[.!?。])\s+|\n+/).map(x => x.trim()).filter(Boolean);
const norm = s => s.replace(/[\s\p{P}\p{S}]/gu, '');
const grams = s => { const g = new Set(); for (let i = 0; i + 3 <= s.length; i++) g.add(s.slice(i, i + 3)); return g; };
// 비슷한 정도(글자 세 개씩 묶은 조각이 얼마나 겹치나, 0~1)
export function similarity(a, b) {
  const A = grams(norm(a)), B = grams(norm(b));
  if (!A.size || !B.size) return 0;
  let n = 0; for (const x of A) if (B.has(x)) n++;
  return n / (A.size + B.size - n);
}
// 다른 학생과 겹치는 문장: texts = {학생ID: 글} → {학생ID: [{sentence, with:[학생ID]}]}
// 짧은 문장(15자 미만)은 보지 않는다. 같은 문장이거나 비슷한 정도 0.6 이상이면 겹침.
export function overlaps(texts, min = 0.6) {
  const sents = Object.entries(texts).flatMap(([sid, t]) => splitSentences(t).filter(s => norm(s).length >= 15).map(s => ({ sid, s, n: norm(s), g: grams(norm(s)) })));
  const out = {};
  for (let i = 0; i < sents.length; i++) for (let j = i + 1; j < sents.length; j++) {
    const a = sents[i], b = sents[j];
    if (a.sid === b.sid) continue;
    let same = a.n === b.n;
    if (!same) { let n = 0; for (const x of a.g) if (b.g.has(x)) n++; same = n / (a.g.size + b.g.size - n) >= min; }
    if (!same) continue;
    for (const [x, y] of [[a, b], [b, a]]) {
      const list = (out[x.sid] ||= []);
      const hit = list.find(h => h.sentence === x.s);
      if (hit) { if (!hit.with.includes(y.sid)) hit.with.push(y.sid); } else list.push({ sentence: x.s, with: [y.sid] });
    }
  }
  return out;
}

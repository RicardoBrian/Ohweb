// kaká 채점 화면 공통(화면·DB 없음) — PLATFORM-DESIGN §4.5·§8.31. k/grade.html 과 테스트가 같이 쓴다.
// 결과는 지금처럼 시험 점수 확인(score_results)·시험(exam_results)에 저장한다 — 여기는 계산만.
import * as SC from '../score-core.js';

// 평가 요소의 수행 수준 중 지금 점수·사유에 맞는 것(같은 점수에 설명이 둘이면 설명까지 맞는 것 먼저). 없으면 -1.
export function chosenLevel(c, it) {
  const L = c?.levels || [];
  if (it?.score == null) return -1;
  const k = L.findIndex(l => Number(l.score) === Number(it.score) && l.desc === it.reason);
  return k >= 0 ? k : L.findIndex(l => Number(l.score) === Number(it.score));
}
// 결과 문서 → 화면 값 {score, status, items[], deductions, memo} (요소 순서·이름·배점은 평가 기준으로 맞춘다)
export function valueOf(r, crits) {
  const v = SC.pickResult(r || {});
  if (!(crits || []).length) { delete v.items; return v; }
  return { ...v, items: crits.map((c, i) => ({ label: c.label, max: c.max ?? null, score: v.items?.[i]?.score ?? null, reason: v.items?.[i]?.reason || '' })) };
}
// 요소 점수를 고친 뒤의 값: 총점 = 요소 합(요소가 다 비면 null), 미제출이면 기본점수(SC.applyBase)
export function withTotal(v, baseScore) {
  let out = { ...v };
  if (out.items?.length) out.score = out.items.every(i => i.score == null) ? null : SC.sumItems(out.items);
  out = SC.applyBase(out, baseScore);
  return out;
}
export const sameValue = (a, b, crits) => JSON.stringify(valueOf(a, crits)) === JSON.stringify(valueOf(b, crits));
// 점수 칸 검사: 0~배점
export const badScore = (v, max) => v != null && (!Number.isFinite(Number(v)) || Number(v) < 0 || (max != null && Number(v) > Number(max)));

// 학생 한 명 채점 진행: 'done'(모든 요소 점수, 또는 미제출·결시 등 상태) | 'part' | 'none'
export function progressOf(v) {
  if (!v) return 'none';
  if (v.status && v.status !== 'normal') return 'done';
  if (!v.items?.length) return v.score != null ? 'done' : 'none';
  const n = v.items.filter(i => i.score != null).length;
  return n === v.items.length ? 'done' : n ? 'part' : 'none';
}

// ── 시험에서 온 평가 ──
// 선생님이 점수를 매겨야 하는 답(객관식은 공개할 때 맞음/틀림으로 채운다) — admin.html 문항별 채점과 같은 판정
export const examNeeds = r => r.type !== 'mc' && r.feedback === 'manual';
export const examDone = (r, prog) => !!r.teacherGradedAt || !examNeeds(r) || prog?.needsManual === false;
// 공개할 때 점수: 객관식인데 선생님이 손대지 않았으면 맞음/틀림
export const examFinalScore = r => (r.type === 'mc' && r.feedback === 'manual' && !r.teacherGradedAt) ? (r.check === 'correct' ? (Number(r.maxScore) || 0) : 0) : (Number(r.score) || 0);
// 자동 채점 피드백(사유 칸에 보이지 않게)
export const examAutoFb = fb => typeof fb === 'string' && (fb === 'manual' || fb === 'correct' || fb.startsWith('wrong') || fb.startsWith('cases:'));
// 번역이 필요한 답(외국어로 본 학생의 단답·서술) — admin.html ansNeedsKo 와 같음
export const examNeedsKo = r => (r.type === 'sa' || r.type === 'essay') && String(r.value ?? '').trim() !== ''
  && ((r.lang && r.lang !== 'ko') || /[Ѐ-ӿ一-鿿]/.test(String(r.value)));
// 학생 한 명의 시험 상태: 'none'(안 냄) | 'todo'(채점할 답 남음) | 'ready'(공개만 남음) | 'published'
export function examStateOf(prog, rows) {
  if (!prog) return 'none';
  if (prog.needsManual === false) return 'published';
  return rows.every(r => examDone(r, prog)) ? 'ready' : 'todo';
}
// 학생 답 목록 → 요소별 칸(slotOf 는 exam-score-sync examCriteria 의 것). 칸마다 답 하나.
export function examCells(rows, slotOf, n) {
  const cells = Array.from({ length: n }, () => null);
  for (const r of rows) { const i = slotOf(r); if (i != null && i < n) cells[i] = r; }
  return cells;
}

// 반 진행 요약: {total, done, part, published}
export function classSummary(list) {
  return list.reduce((m, x) => { m.total++; if (x.state === 'done') m.done++; else if (x.state === 'part') m.part++; if (x.published) m.published++; return m; }, { total: 0, done: 0, part: 0, published: 0 });
}

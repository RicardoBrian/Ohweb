// 시험 결과(exam_progress)의 순수 계산: 시각 표시·소요·정렬·요약·CSV. admin-assign.js/admin-live.js(시험 관리)와 k/exam-result.js(과목 화면)가 같이 쓴다.
// startTime 은 Firestore Timestamp, submitTime 은 서버가 ISO 문자열로 쓴다(보관 답안 반영은 Timestamp) — 둘 다 받는다.
export function tsMs(v) {
  if (!v) return NaN;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v === 'string') return Date.parse(v);
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return NaN;
}
export function fmtTs(v) {
  const ms = tsMs(v);
  if (Number.isNaN(ms)) return '';
  const d = new Date(ms), p2 = n => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}
export function elapsedOf(p) {
  if (typeof p.elapsedSec === 'number') return p.elapsedSec;
  const a = tsMs(p.startTime), b = tsMs(p.submitTime);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.max(0, Math.round((b - a) / 1000));
}
export function fmtElapsed(sec) {
  if (sec == null) return '';
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s2 = sec % 60;
  return h ? `${h}시간 ${m}분` : `${m}분 ${s2}초`;
}
// 학년 → 반 → 번호 순
export const sortProgs = progs => progs.sort((a, b) => String(a.grade).localeCompare(String(b.grade)) || String(a.class).localeCompare(String(b.class), 'ko', { numeric: true }) || parseInt(a.num || 0) - parseInt(b.num || 0));
// 요약: 제출 수, 채점 전(제출했는데 선생님 채점 남음), 점수가 확정된 학생의 평균·최고·최저
export function summarize(progs) {
  const sub = progs.filter(p => p.status === 'submitted');
  const graded = sub.filter(p => !p.needsManual && typeof p.totalScore === 'number');
  const sc = graded.map(p => p.totalScore);
  return { total: progs.length, submitted: sub.length, pending: sub.filter(p => p.needsManual).length, graded: graded.length,
    avg: sc.length ? sc.reduce((x, y) => x + y, 0) / sc.length : null, max: sc.length ? Math.max(...sc) : null, min: sc.length ? Math.min(...sc) : null };
}
export const CSV_HEAD = ['학년', '반', '번호', '이름', '유형', '점수', '만점', '시작', '제출', '소요', '시간초과', '이탈횟수', '붙여넣기차단횟수', '입장횟수', '상태'];
export const csvRow = p => [p.grade, p.class, p.num, p.name, p.form || '', p.totalScore ?? '', p.totalPoints ?? '', fmtTs(p.startTime), fmtTs(p.submitTime), fmtElapsed(elapsedOf(p)), p.late ? 'O' : '', p.alertCount || 0, p.pasteBlockCount || 0, p.enterCount || 0, p.status];
// 0점이 빈칸이 되지 않게 ?? 사용. =,+,-,@로 시작하는 값은 엑셀이 수식으로 실행하므로(진행 기록의 이름은 학생 쪽에서 쓴다) 앞에 '를 붙인다.
export function csvText(progs) {
  const cell = c => { let v = String(c ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  return '﻿' + [CSV_HEAD, ...progs.map(csvRow)].map(r => r.map(cell).join(',')).join('\n');
}

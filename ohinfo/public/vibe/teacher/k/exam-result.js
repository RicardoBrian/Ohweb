// 과목 [평가] › 시험 › 결과(PLATFORM-DESIGN §8.54 조각 4): 한 시험의 학생별 결과를 과목 화면 안에서 읽는다 — 요약·반별 보기·표·CSV.
// (학생 한 명 채점은 줄의 [채점]) PDF 저장(k/exam-pdf.js)도 여기서. 실시간 현황은 [현황], 보관 답안 반영만 아직 admin.html. 읽기만 하므로 쓰기는 없다.
import { esc, chip, db, collection, getDocs, doc, getDoc, query, where, toast } from './k.js?v=1203';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import { exportResultsPdf } from './exam-pdf.js?v=1229';
import { fmtTs, elapsedOf, fmtElapsed, sortProgs, summarize, csvText } from './exam-result-core.js?v=1218';

const q = encodeURIComponent;
export async function loadResult(course, examId) {
  const [ex, snap] = await Promise.all([getDoc(doc(db, 'exams', examId)), getDocs(query(collection(db, 'exam_progress'), where('examId', '==', examId)))]);
  const progs = sortProgs(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  return { examId, title: ex.exists() ? ex.data().title || examId : examId, progs, cls: '' };
}
const classesOf = progs => [...new Set(progs.map(p => String(p.class ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
const num = v => v == null ? '-' : Number.isInteger(v) ? v : v.toFixed(1);
function stateOf(p) {
  if (p.status === 'submitted') return p.needsManual ? chip('warn', '채점 전') : chip('done', '제출');
  if (p.pendingAnswers) return chip('warn', '답안 보관됨');
  if (p.enterError && !p.startTime) return chip('warn', '입장 오류');
  return chip('live', '푸는 중');
}
export function resultView(st, course) {
  const shown = st.cls ? st.progs.filter(p => String(p.class) === st.cls) : st.progs;
  const sm = summarize(shown), cl = classesOf(st.progs);
  const stat = (n, label) => `<div class="er-stat"><b>${n}</b><span>${label}</span></div>`;
  const rows = shown.map(p => `<tr><td>${p.status === 'submitted' ? `<input type="checkbox" data-er-pick="${esc(p.id)}" aria-label="${esc(p.name || '')} 선택">` : ''}</td><td>${esc(p.class || '-')}반 ${esc(p.num || '-')}번</td><td><b>${esc(p.name || '-')}</b></td><td>${p.form ? esc(p.form) + '형' : ''}</td>
    <td class="num">${p.status === 'submitted' && p.needsManual ? '<span class="k-muted">채점 전</span>' : `${esc(p.totalScore ?? '-')}${p.totalPoints ? '/' + esc(p.totalPoints) : ''}`}</td>
    <td class="k-muted t-small">${esc(fmtTs(p.submitTime))}</td><td class="num t-small">${esc(fmtElapsed(elapsedOf(p)))}${p.late ? ' ' + chip('warn', '시간 초과') : ''}</td>
    <td class="num t-small${(p.alertCount || 0) > 3 ? ' er-warn' : ''}">${esc(p.alertCount || 0)}</td><td>${stateOf(p)}</td><td>${p.status === 'submitted' ? `<button type="button" class="k-btn k-btn--sm k-btn--ghost" data-er-stu="${esc(p.id)}">채점</button>` : ''}</td></tr>`).join('');
  return `<div class="as-head"><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-er-back>← 시험 목록</button></div>
    <h2 class="t-heading" style="margin:0 0 var(--space-3)">${esc(st.title)} — 결과</h2>
    ${cl.length > 1 ? `<div class="er-cls" role="group" aria-label="반">${[['', '전체'], ...cl.map(c => [c, c + '반'])].map(([k, n]) => `<button type="button" class="k-chip er-chip" data-er-cls="${esc(k)}" aria-pressed="${k === st.cls}">${esc(n)}</button>`).join('')}</div>` : ''}
    <div class="er-stats">${stat(`${sm.submitted}/${sm.total}`, '제출')}${stat(sm.pending, '채점 전')}${stat(num(sm.avg), '평균')}${stat(sm.max == null ? '-' : `${num(sm.max)} / ${num(sm.min)}`, '최고 / 최저')}</div>
    ${shown.length ? `<table class="k-table er-table"><thead><tr><th><input type="checkbox" onchange="document.querySelectorAll('[data-er-pick]').forEach(c=>{c.checked=this.checked})" aria-label="모두 선택" title="PDF로 저장할 학생 모두 고르기"></th><th>반·번호</th><th>이름</th><th>유형</th><th>점수</th><th>제출</th><th>소요</th><th title="화면 이탈 횟수(경고용)">이탈</th><th>상태</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="k-muted">아직 결과가 없어요. 학생이 시험에 들어오면 여기에 나타납니다.</p>'}
    <div class="row" style="margin-top:var(--space-4)"><button type="button" class="k-btn k-btn--sm" data-er-csv${shown.length ? '' : ' disabled'}>엑셀(CSV)로 내려받기</button>
      <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-er-grade>문항별 채점</button>
      <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-er-pdf title="표에서 고른 학생(안 고르면 제출한 모두)을 학생별 한 장씩, 문항·답·정답·점수가 담긴 PDF로 저장해요">${icon('download', 14)} PDF로 저장</button></div>`;
}
export const RESULT_CSS = `.er-cls { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-bottom: var(--space-3); }
  .er-chip { cursor: pointer; border: 1px solid var(--line-strong); background: none; }
  .er-chip[aria-pressed="true"] { background: var(--accent-soft); border-color: var(--accent-soft); color: var(--accent-ink); }
  .er-stats { display: flex; flex-wrap: wrap; gap: var(--space-5); margin: 0 0 var(--space-4); }
  .er-stat { display: grid; gap: 2px; } .er-stat b { font: 600 22px/28px var(--font-sans); } .er-stat span { color: var(--ink-3); font: 500 13px/18px var(--font-sans); }
  .row a.k-btn { text-decoration: none; }
  .er-table { max-width: 860px; } .er-warn { color: var(--danger); }`;
export function onResultClick(b, { st, render, back, openGrade }) {
  const d = b.dataset;
  if (d.erStu) { openGrade(st.examId, '', d.erStu); return true; }
  if ('erPdf' in d) {
    const picked = [...document.querySelectorAll('[data-er-pick]:checked')].map(c => c.dataset.erPick);
    const shown = st.cls ? st.progs.filter(p => String(p.class) === st.cls) : st.progs;
    const list = (picked.length ? shown.filter(p => picked.includes(p.id)) : shown.filter(p => p.status === 'submitted'));
    if (!list.length) { toast('내보낼 제출 결과가 없어요.'); return true; }
    b.disabled = true;
    exportResultsPdf(db, list).then(() => toast(`${list.length}명 — 인쇄 창에서 PDF로 저장을 고르세요.`)).catch(e => toast('PDF를 만들지 못했어요: ' + e.message)).finally(() => { b.disabled = false; });
    return true;
  }
  if ('erGrade' in d) { openGrade(st.examId); return true; }
  if ('erBack' in d) { back(); return true; }
  if (d.erCls !== undefined) { st.cls = d.erCls; render(); return true; }
  if ('erCsv' in d) {
    const shown = st.cls ? st.progs.filter(p => String(p.class) === st.cls) : st.progs;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csvText(shown)], { type: 'text/csv;charset=utf-8;' }));
    a.download = `exam_results_exam_${st.examId}.csv`; a.click();
    toast('CSV를 내려받았어요.');
    return true;
  }
  return false;
}

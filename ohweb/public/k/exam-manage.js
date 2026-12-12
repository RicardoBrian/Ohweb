// 과목 [평가] › 시험 관리(PLATFORM-DESIGN §8.54): 시험 목록·배정 상태·과목 지정·시험 끝내기를 과목 화면 안에서.
// 문제 편집·배정 만들기·결과·문항별 채점 같은 무거운 화면은 admin.html(?course=) 로 가고, 그 화면의 [시험 관리] 탭이 다시 여기로 돌아온다.
import { esc, chip, db, collection, getDocs, doc, updateDoc, query, where, toast } from './k.js?v=1203';
import { deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';

const ms = v => v?.toMillis ? v.toMillis() : v instanceof Date ? v.getTime() : v?.seconds ? v.seconds * 1000 : (v ? Date.parse(v) || 0 : 0);
// 배정이 열려 있는지 — admin-legacy.js asOpen 과 같은 규칙(시험 시간 안이거나 예전 status 'ON')
export const lockOf = a => { const s = ms(a.lockStart), e = ms(a.lockEnd); return s && e && e > Date.now() ? { s, e } : null; };
export const asOpen = a => a.status === 'ON' || (() => { const l = lockOf(a); return !!l && l.s <= Date.now(); })();
const hm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const lockLabel = a => { const l = lockOf(a); if (!l) return ''; const d = new Date(l.s); return `${d.getMonth() + 1}/${d.getDate()} ${hm(l.s)}~${hm(l.e)}`; };
const q = encodeURIComponent;
const byNew = (a, b) => ms(b.createdAt) - ms(a.createdAt);

// 읽기: 모든 시험 + 배정 + 채점 대기(제출했는데 선생님이 아직 안 매긴 학생 수). → {mine, rest}
export async function loadExamManage(course) {
  const [exSnap, asSnap, pend] = await Promise.all([
    getDocs(collection(db, 'exams')),
    getDocs(collection(db, 'exam_assignments')),
    getDocs(query(collection(db, 'exam_progress'), where('needsManual', '==', true))).catch(() => null),
  ]);
  const pending = {};
  (pend?.docs || []).forEach(d => { const x = d.data(); if (x.status === 'submitted' && x.examId) pending[x.examId] = (pending[x.examId] || 0) + 1; });
  const as = asSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.examId);
  const all = exSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNew)
    .map(e => ({ ...e, pending: pending[e.id] || 0, assigns: as.filter(a => a.examId === e.id).sort((x, y) => String(x.class).localeCompare(String(y.class), 'ko', { numeric: true })) }));
  return { mine: all.filter(e => e.courseId === course.id), rest: all.filter(e => !e.courseId) };
}

const asRow = a => {
  const open = asOpen(a), when = lockLabel(a);
  return `<li><span>${esc(a.grade ? a.grade + '학년 ' : '')}${esc(a.class)}반</span>
    <span>${open ? chip('live', '열림') : '<span class="k-muted t-small">닫힘</span>'}${when ? ` <span class="t-small k-muted">${esc(when)}</span>` : ''}</span>
    <span class="t-small k-muted">${a.code ? '코드 ' + esc(a.code) : ''}</span>
    <span class="em-end">${open ? `<button type="button" class="k-ibtn" data-em-end="${esc(a.id)}" data-tip="지금 시험 끝내기" aria-label="지금 시험 끝내기">${icon('lock')}</button>` : ''}</span></li>`;
};
const link = (courseId, ic, tip, hash) => `<a class="k-ibtn" href="../admin.html?course=${q(courseId)}#${hash}" data-tip="${esc(tip)}" aria-label="${esc(tip)}">${icon(ic)}</a>`;
function examItem(e, courseId, fold) {
  const open = e.assigns.filter(asOpen).length;
  const forms = (Array.isArray(e.forms) ? e.forms : []).filter(f => 'ABCD'.includes(f));
  const meta = [e.desc, forms.length ? `${forms.join('·')}형` : '', e.assigns.length ? `배정 ${e.assigns.length}개` : '배정 없음'].filter(Boolean).map(esc).join(' · ');
  const id = q(e.id);
  return `<section class="as-item em-x" data-exam="${esc(e.id)}"><h3>${esc(e.title)} ${open ? chip('live', `시험 중 ${open}`) : ''}${e.pending ? chip('warn', `채점 대기 ${e.pending}`) : ''}
      <span class="em-act">${link(courseId, 'list', '문제 편집(시험 관리)', `open=${id}&tab=questions`)}${link(courseId, 'users', '배정 만들기·고치기(시험 관리)', `open=${id}&tab=assign`)}${link(courseId, 'table', '결과 보기(시험 관리)', `open=${id}&tab=results`)}${link(courseId, 'pencil', '문항별 채점', `grade=${id}`)}
      ${fold ? `<button type="button" class="k-btn k-btn--sm" data-em-set="${esc(e.id)}">이 과목에 지정</button>` : `<button type="button" class="k-ibtn" data-em-unset="${esc(e.id)}" data-tip="이 과목에서 빼기(미지정으로)" aria-label="이 과목에서 빼기">${icon('x')}</button>`}</span></h3>
    <p class="k-muted t-small as-sub">${meta}</p>
    ${e.assigns.length ? `<ul class="em-as">${e.assigns.map(asRow).join('')}</ul>` : ''}</section>`;
}

export const EXAM_CSS = `.em-act { display: inline-flex; align-items: center; gap: 2px; margin-left: var(--space-2); }
  .em-act .k-btn { margin-left: var(--space-2); }
  .em-as { list-style: none; margin: 0; padding: 0; max-width: 640px; }
  .em-as li { display: grid; grid-template-columns: 96px minmax(0, 1fr) 110px 32px; align-items: center; gap: var(--space-2); padding: 6px 0; border-bottom: 1px solid var(--line); }
  .em-as li:first-child { border-top: 1px solid var(--line); }
  .em-end { text-align: right; }
  .em-fold > summary { cursor: pointer; font: 500 14px/24px var(--font-sans); color: var(--ink-2); }
  .em-fold .as-item { margin-top: var(--space-4); }`;

export function examManageView(data, course) {
  const head = `<div class="as-head"><a class="k-btn k-btn--sm" href="../admin.html?course=${q(course.id)}#exam">${icon('plus', 14)} 새 시험</a></div>`;
  const mine = data.mine.length ? data.mine.map(e => examItem(e, course.id, false)).join('')
    : `<div class="k-callout" style="max-width:560px"><span class="k-callout__label">이 과목에 지정된 시험이 없습니다</span><span>[새 시험]으로 만들거나, 아래 미지정 시험에서 이 과목에 지정하세요.</span></div>`;
  const rest = data.rest.length ? `<details class="em-fold" id="em-rest" style="margin-top:var(--space-6)"><summary>과목 미지정 시험 ${data.rest.length}개</summary>${data.rest.map(e => examItem(e, course.id, true)).join('')}</details>` : '';
  return head + mine + rest;
}

// 단추(과목 지정·빼기·끝내기). 처리했으면 true. state = loadExamManage 결과(그 자리에서 고친다).
export async function onExamClick(b, { course, state, render }) {
  const d = b.dataset;
  const find = id => [...state.mine, ...state.rest].find(e => e.id === id);
  if (d.emSet || d.emUnset) {
    const e = find(d.emSet || d.emUnset); if (!e) return true;
    const set = !!d.emSet;
    await updateDoc(doc(db, 'exams', e.id), { courseId: set ? course.id : deleteField() });
    if (set) { e.courseId = course.id; state.rest = state.rest.filter(x => x !== e); state.mine = [...state.mine, e].sort(byNew); }
    else { delete e.courseId; state.mine = state.mine.filter(x => x !== e); state.rest = [...state.rest, e].sort(byNew); }
    render(); toast(set ? '이 과목에 지정했습니다.' : '이 과목에서 뺐습니다(미지정).');
    return true;
  }
  if (d.emEnd) {
    if (!confirm('지금 시험을 끝낼까요?\n학생들이 다른 화면으로 갈 수 있게 되고, 새로 입장할 수 없습니다.\n(풀던 학생의 제출은 받습니다.)')) return true;
    const data = { lockEnd: new Date(), status: 'OFF' };
    await updateDoc(doc(db, 'exam_assignments', d.emEnd), data);
    [...state.mine, ...state.rest].forEach(e => e.assigns.forEach(a => { if (a.id === d.emEnd) Object.assign(a, data); }));
    render(); toast('시험을 끝냈습니다. 학생 화면은 1분 안에 풀립니다.');
    return true;
  }
  return false;
}

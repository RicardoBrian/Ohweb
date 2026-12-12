// 과목 [평가] › 시험 관리(PLATFORM-DESIGN §8.54): 시험 목록·배정 상태·과목 지정·시험 끝내기를 과목 화면 안에서.
// 문제 편집·배정 만들기·결과·문항별 채점 같은 무거운 화면은 admin.html(?course=) 로 가고, 그 화면의 [시험 관리] 탭이 다시 여기로 돌아온다.
import { esc, chip, db, collection, getDocs, doc, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp, toast, dialog } from './k.js?v=1203';
import { deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { ms, lockOf } from './exam-assign-core.js?v=1216';
import { assignDialog, lockDialog, deleteAssign } from './exam-assign.js?v=1216';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';

export { lockOf };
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
    <span class="t-small k-muted">${[a.code ? '코드 ' + esc(a.code) : '', a.duration > 0 ? Number(a.duration) + '분' : ''].filter(Boolean).join(' · ')}</span>
    <span class="em-end">${open ? `<button type="button" class="k-ibtn" data-em-end="${esc(a.id)}" data-tip="지금 시험 끝내기" aria-label="지금 시험 끝내기">${icon('lock')}</button>` : `<button type="button" class="k-ibtn" data-em-lock="${esc(a.id)}" data-tip="시험 시간 정하기·고치기" aria-label="시험 시간 정하기·고치기">${icon('timer')}</button>`}<button type="button" class="k-ibtn" data-em-asdel="${esc(a.id)}" data-tip="이 배정 지우기" aria-label="이 배정 지우기">${icon('trash')}</button></span></li>`;
};
const link = (courseId, ic, tip, hash) => `<a class="k-ibtn" href="../admin.html?course=${q(courseId)}#${hash}" data-tip="${esc(tip)}" aria-label="${esc(tip)}">${icon(ic)}</a>`;
function examItem(e, courseId, fold) {
  const open = e.assigns.filter(asOpen).length;
  const forms = (Array.isArray(e.forms) ? e.forms : []).filter(f => 'ABCD'.includes(f));
  const meta = [e.desc, forms.length ? `${forms.join('·')}형` : '', e.assigns.length ? `배정 ${e.assigns.length}개` : '배정 없음'].filter(Boolean).map(esc).join(' · ');
  const id = q(e.id);
  return `<section class="as-item em-x" data-exam="${esc(e.id)}"><h3>${esc(e.title)} ${open ? chip('live', `시험 중 ${open}`) : ''}${e.pending ? chip('warn', `채점 대기 ${e.pending}`) : ''}
      <span class="em-act">${link(courseId, 'list', '문제 편집(시험 관리)', `open=${id}&tab=questions`)}<button type="button" class="k-ibtn" data-em-assign="${esc(e.id)}" data-tip="반에 배정하기" aria-label="반에 배정하기">${icon('users')}</button>${link(courseId, 'table', '결과 보기(시험 관리)', `open=${id}&tab=results`)}${link(courseId, 'pencil', '문항별 채점', `grade=${id}`)}
      <button type="button" class="k-ibtn" data-em-edit="${esc(e.id)}" data-tip="이름·설명·시험지 유형 고치기" aria-label="이름·설명·시험지 유형 고치기">${icon('gear')}</button>
      ${fold ? `<button type="button" class="k-btn k-btn--sm" data-em-set="${esc(e.id)}">이 과목에 지정</button>` : `<button type="button" class="k-ibtn" data-em-unset="${esc(e.id)}" data-tip="이 과목에서 빼기(미지정으로)" aria-label="이 과목에서 빼기">${icon('x')}</button>`}<button type="button" class="k-ibtn" data-em-del="${esc(e.id)}" data-tip="시험 지우기" aria-label="시험 지우기">${icon('trash')}</button></span></h3>
    <p class="k-muted t-small as-sub">${meta}</p>
    ${e.assigns.length ? `<ul class="em-as">${e.assigns.map(asRow).join('')}</ul>` : ''}</section>`;
}

export const EXAM_CSS = `.em-act { display: inline-flex; align-items: center; gap: 2px; margin-left: var(--space-2); }
  .em-act .k-btn { margin-left: var(--space-2); }
  .em-as { list-style: none; margin: 0; padding: 0; max-width: 640px; }
  .em-as li { display: grid; grid-template-columns: 96px minmax(0, 1fr) 110px 76px; align-items: center; gap: var(--space-2); padding: 6px 0; border-bottom: 1px solid var(--line); }
  .em-as li:first-child { border-top: 1px solid var(--line); }
  .em-end { text-align: right; }
  .chk-row { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; font: 500 14px/20px var(--font-sans); }
  .em-fold > summary { cursor: pointer; font: 500 14px/24px var(--font-sans); color: var(--ink-2); }
  .em-fold .as-item { margin-top: var(--space-4); }`;

export function examManageView(data, course) {
  const head = `<div class="as-head"><button type="button" class="k-btn k-btn--sm" data-em-new>${icon('plus', 14)} 새 시험</button></div>`;
  const mine = data.mine.length ? data.mine.map(e => examItem(e, course.id, false)).join('')
    : `<div class="k-callout" style="max-width:560px"><span class="k-callout__label">이 과목에 지정된 시험이 없습니다</span><span>[새 시험]으로 만들거나, 아래 미지정 시험에서 이 과목에 지정하세요.</span></div>`;
  const rest = data.rest.length ? `<details class="em-fold" id="em-rest" style="margin-top:var(--space-6)"><summary>과목 미지정 시험 ${data.rest.length}개</summary>${data.rest.map(e => examItem(e, course.id, true)).join('')}</details>` : '';
  return head + mine + rest;
}

// 시험 이름·설명·시험지 유형 대화상자(admin-exam.js saveExam 과 같은 필드: title·desc·forms[]·shuffleForms). 닫으면 null.
async function examDialog(e) {
  const cur = (Array.isArray(e?.forms) ? e.forms : []).filter(f => 'ABCD'.includes(f)).join('');
  const v = await dialog({ title: e ? '시험 고치기' : '새 시험', ok: e ? '저장' : '시험 만들기',
    fields: [{ key: 'title', label: '시험 제목', value: e?.title || '', placeholder: '1학기 기말고사' }, { key: 'desc', label: '설명(선택)', value: e?.desc || '' }],
    extra: `<label class="k-field"><span class="k-label">시험지 유형</span><select class="k-input" name="forms">${[['', '유형 없음(모두 같은 시험지)'], ['AB', 'A·B형'], ['ABC', 'A·B·C형'], ['ABCD', 'A·B·C·D형']].map(([k, n]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="chk-row"><input type="checkbox" name="shuffle"${e?.shuffleForms ? ' checked' : ''}> 유형별로 문항·보기 순서 섞기 <span class="k-hint">A형은 문제 순서 그대로, B형부터 섞습니다.</span></label>` });
  if (!v) return null;
  if (!v.title.trim()) { toast('시험 제목을 쓰세요.'); return null; }
  return { title: v.title.trim(), desc: (v.desc || '').trim(), forms: (v.forms || '').split('').filter(Boolean), shuffleForms: v.shuffle === 'on' };
}

// 단추(과목 지정·빼기·끝내기). 처리했으면 true. state = loadExamManage 결과(그 자리에서 고친다).
export async function onExamClick(b, { course, state, render }) {
  const d = b.dataset;
  const find = id => [...state.mine, ...state.rest].find(e => e.id === id);
  if ('emNew' in d) {
    const data = await examDialog(null); if (!data) return true;
    await addDoc(collection(db, 'exams'), { ...data, courseId: course.id, createdAt: serverTimestamp() });
    Object.assign(state, await loadExamManage(course)); render(); toast('시험을 만들었습니다. 문제·배정은 아이콘으로 이어서 넣으세요.');
    return true;
  }
  if (d.emEdit) {
    const e = find(d.emEdit); if (!e) return true;
    const data = await examDialog(e); if (!data) return true;
    await updateDoc(doc(db, 'exams', e.id), data);
    Object.assign(e, data); render(); toast('저장했습니다.');
    return true;
  }
  if (d.emDel) {
    const e = find(d.emDel); if (!e) return true;
    const v = await dialog({ title: '시험 지우기', danger: true, ok: '지우기', body: `「${esc(e.title)}」을(를) 지웁니다.${e.assigns.length ? ` 배정 ${e.assigns.length}개가 있습니다 — 학생이 낸 답·점수 기록은 남지만 시험 목록에서는 사라집니다.` : ''} 되돌릴 수 없습니다.` });
    if (!v) return true;
    await deleteDoc(doc(db, 'exams', e.id));
    state.mine = state.mine.filter(x => x !== e); state.rest = state.rest.filter(x => x !== e); render(); toast('시험을 지웠습니다.');
    return true;
  }
  if (d.emAssign) {
    const e = find(d.emAssign); if (!e) return true;
    if (await assignDialog(e, course)) { Object.assign(state, await loadExamManage(course)); render(); }
    return true;
  }
  if (d.emLock || d.emAsdel) {
    const a = [...state.mine, ...state.rest].flatMap(e => e.assigns).find(x => x.id === (d.emLock || d.emAsdel)); if (!a) return true;
    if (d.emLock) { const r = await lockDialog(a); if (r) { if (r.clear) { delete a.lockStart; delete a.lockEnd; a.status = 'OFF'; } else Object.assign(a, r); render(); } }
    else if (await deleteAssign(a)) { toast('배정을 지웠습니다.'); Object.assign(state, await loadExamManage(course)); render(); }
    return true;
  }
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

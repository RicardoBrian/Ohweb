// 과목 [평가] › 시험 관리(PLATFORM-DESIGN §8.54): 시험 목록·배정 상태·과목 지정·시험 끝내기를 과목 화면 안에서.
// 문제 편집·배정 만들기·결과·문항별 채점 같은 무거운 화면은 admin.html(?course=) 로 가고, 그 화면의 [시험 관리] 탭이 다시 여기로 돌아온다.
import { esc, chip, db, collection, getDocs, doc, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp, toast, dialog } from './k.js?v=1203';
import { deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { ms, lockOf } from './exam-assign-core.js?v=1216';
import { assignDialog, lockDialog, deleteAssign, toggleReveal, openNow, formDialog } from './exam-assign.js?v=1226';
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

// 상용 학습 서비스(클래스룸·캔버스·폼)처럼: 상태 글자(진행 중·시작 전·종료), 자주 쓰는 일은 글자 단추, 드문 일은 ⋯ 메뉴.
const DOTS = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
const more = (items, tip = '더보기') => `<details class="em-more"><summary class="k-ibtn" data-tip="${esc(tip)}" aria-label="${esc(tip)}">${DOTS}</summary><div class="em-menu">${items.join('')}</div></details>`;
const mi = (attr, text, danger = false) => `<button type="button" class="em-mi${danger ? ' is-danger' : ''}" ${attr}>${esc(text)}</button>`;
const stateOf = a => asOpen(a) ? 'live' : ms(a.lockEnd) && ms(a.lockEnd) <= Date.now() ? 'done' : lockOf(a) ? 'wait' : 'none';
const asRow = (a, e) => {
  const st = stateOf(a), when = lockLabel(a) || (st === 'done' ? (() => { const d = new Date(ms(a.lockStart)); return `${d.getMonth() + 1}/${d.getDate()} ${hm(ms(a.lockStart))}~${hm(ms(a.lockEnd))}`; })() : '');
  const note = [a.code ? '코드 ' + esc(a.code) : '', a.duration > 0 ? Number(a.duration) + '분' : '제한 없음'].filter(Boolean).join(' · ');
  const id = esc(a.id);
  return `<li><span>${esc(a.grade ? a.grade + '학년 ' : '')}${esc(a.class)}반</span>
    <span>${st === 'live' ? chip('live', '진행 중') : st === 'wait' ? chip('', '시작 전') : st === 'done' ? '<span class="t-small k-muted">종료</span>' : '<span class="t-small k-muted">시간 미정</span>'}${when ? ` <span class="t-small k-muted">${esc(when)}</span>` : ''}</span>
    <span class="t-small k-muted">${note}${a.revealAnswers ? ' · 정답 공개' : ''}</span>
    <span class="em-end">${st === 'live' || st === 'wait' ? `<button type="button" class="k-btn k-btn--sm k-btn--ghost" data-em-live="${id}">현황</button>` : ''}${st === 'live' ? `<button type="button" class="k-btn k-btn--sm k-btn--ghost" data-em-end="${id}">시험 종료</button>` : `<button type="button" class="k-btn k-btn--sm k-btn--ghost" data-em-lock="${id}">${st === 'none' ? '시간 설정' : '시간 변경'}</button>`}${more([st !== 'live' ? mi(`data-em-open="${id}"`, '지금 바로 열기') : '', (Array.isArray(e.forms) && e.forms.length) ? mi(`data-em-form="${id}"`, '시험지 유형 정하기') : '', mi(`data-em-reveal="${id}"`, a.revealAnswers ? '정답 공개 끄기' : '정답 공개하기'), mi(`data-em-asdel="${id}"`, '이 반에서 시험 빼기', true)].filter(Boolean))}</span></li>`;
};
const link = (courseId, text, hash, extra = '') => `<a class="k-btn k-btn--sm k-btn--ghost" href="../admin.html?course=${q(courseId)}#${hash}">${text}${extra}</a>`;
function examItem(e, courseId, fold) {
  const liveN = e.assigns.filter(asOpen).length;
  const forms = (Array.isArray(e.forms) ? e.forms : []).filter(f => 'ABCD'.includes(f));
  const meta = [e.desc, forms.length ? `${forms.join('·')}형` : '', e.assigns.length ? `${e.assigns.length}개 반에 출제` : '아직 출제 전'].filter(Boolean).map(esc).join(' · ');
  const id = q(e.id), eid = esc(e.id);
  return `<section class="as-item em-x" data-exam="${eid}"><h3>${esc(e.title)} ${liveN ? chip('live', `진행 중 ${liveN}`) : ''}${e.pending ? chip('warn', `채점 대기 ${e.pending}`) : ''}</h3>
    <p class="k-muted t-small as-sub">${meta}</p>
    <div class="em-act">${fold ? `<button type="button" class="k-btn k-btn--sm" data-em-set="${eid}">이 과목에 추가</button>` : ''}<button type="button" class="k-btn k-btn--sm k-btn--ghost" data-em-ques="${eid}">문제</button><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-em-assign="${eid}">반에 내기</button><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-em-result="${eid}">결과</button><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-em-grade="${eid}">채점${e.pending ? ` <span class="k-muted">${e.pending}</span>` : ''}</button>
      ${more([mi(`data-em-edit="${eid}"`, '이름·설명·유형 수정'), fold ? '' : mi(`data-em-unset="${eid}"`, '이 과목에서 빼기'), mi(`data-em-del="${eid}"`, '시험 삭제', true)])}</div>
    ${e.assigns.length ? `<ul class="em-as">${e.assigns.map(a => asRow(a, e)).join('')}</ul>` : ''}</section>`;
}

export const EXAM_CSS = `.em-act { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); margin: 0 0 var(--space-3); }
  .em-act a.k-btn { text-decoration: none; }
  .em-as { list-style: none; margin: 0; padding: 0; max-width: 680px; }
  .em-as li { display: grid; grid-template-columns: 92px minmax(0, 1fr) 120px auto; align-items: center; gap: var(--space-2); padding: 6px 0; border-bottom: 1px solid var(--line); }
  .em-as li:first-child { border-top: 1px solid var(--line); }
  .em-end { display: inline-flex; align-items: center; gap: 2px; justify-content: flex-end; }
  .em-more { position: relative; display: inline-block; }
  .em-more > summary { list-style: none; cursor: pointer; }
  .em-more > summary::-webkit-details-marker { display: none; }
  .em-menu { position: absolute; right: 0; top: 100%; z-index: 20; min-width: 168px; padding: 4px; background: var(--surface, #fff); border: 1px solid var(--line-strong); border-radius: var(--radius-sm); box-shadow: 0 4px 16px rgba(0,0,0,.12); }
  .em-mi { display: block; width: 100%; text-align: left; padding: 7px 10px; border: 0; border-radius: 4px; background: none; color: var(--ink); font: 500 14px/20px var(--font-sans); cursor: pointer; }
  .em-mi:hover, .em-mi:focus-visible { background: var(--surface-2); }
  .em-mi.is-danger { color: var(--danger); }
  .em-fs { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: 4px 0; border-bottom: 1px solid var(--line); }
  .chk-row { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; font: 500 14px/20px var(--font-sans); }
  .em-fold > summary { cursor: pointer; font: 500 14px/24px var(--font-sans); color: var(--ink-2); }
  .em-fold .as-item { margin-top: var(--space-4); }`;
// ⋯ 메뉴: 바깥을 누르거나 메뉴 안 항목을 누르면 닫는다
if (typeof document !== 'undefined') document.addEventListener('click', e => { document.querySelectorAll('.em-more[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('.em-mi')) d.open = false; }); });

export function examManageView(data, course) {
  const head = `<div class="as-head"><button type="button" class="k-btn k-btn--primary" data-em-new>${icon('plus', 16)} 시험 만들기</button></div>`;
  const mine = data.mine.length ? data.mine.map(e => examItem(e, course.id, false)).join('')
    : `<div class="k-callout" style="max-width:560px"><span class="k-callout__label">아직 시험이 없어요</span><span>[시험 만들기]로 첫 시험을 만들거나, 아래 '다른 시험'에서 이 과목에 추가하세요.</span></div>`;
  const rest = data.rest.length ? `<details class="em-fold" id="em-rest" style="margin-top:var(--space-6)"><summary>다른 시험 ${data.rest.length}개 — 이 과목에 추가할 수 있어요</summary>${data.rest.map(e => examItem(e, course.id, true)).join('')}</details>` : '';
  return head + mine + rest;
}

// 시험 이름·설명·시험지 유형 대화상자(admin-exam.js saveExam 과 같은 필드: title·desc·forms[]·shuffleForms). 닫으면 null.
async function examDialog(e) {
  const cur = (Array.isArray(e?.forms) ? e.forms : []).filter(f => 'ABCD'.includes(f)).join('');
  const v = await dialog({ title: e ? '시험 수정' : '시험 만들기', ok: e ? '저장' : '만들기',
    fields: [{ key: 'title', label: '시험 제목', value: e?.title || '', placeholder: '1학기 기말고사' }, { key: 'desc', label: '설명(선택)', value: e?.desc || '' }],
    extra: `<label class="k-field"><span class="k-label">시험지 유형</span><select class="k-input" name="forms">${[['', '유형 없음(모두 같은 시험지)'], ['AB', 'A·B형'], ['ABC', 'A·B·C형'], ['ABCD', 'A·B·C·D형']].map(([k, n]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="chk-row"><input type="checkbox" name="shuffle"${e?.shuffleForms ? ' checked' : ''}> 유형별로 문항·보기 순서 섞기 <span class="k-hint">A형은 문제 순서 그대로, B형부터 섞습니다.</span></label>` });
  if (!v) return null;
  if (!v.title.trim()) { toast('시험 제목을 쓰세요.'); return null; }
  return { title: v.title.trim(), desc: (v.desc || '').trim(), forms: (v.forms || '').split('').filter(Boolean), shuffleForms: v.shuffle === 'on' };
}

// 단추(과목 지정·빼기·끝내기). 처리했으면 true. state = loadExamManage 결과(그 자리에서 고친다).
export async function onExamClick(b, { course, state, render, openResult, openGrade, openQues, openLive }) {
  const d = b.dataset;
  if (d.emQues) { openQues(d.emQues); return true; }
  if (d.emLive) { openLive(d.emLive); return true; }
  if (d.emGrade) { openGrade(d.emGrade); return true; }
  if (d.emResult) { openResult(d.emResult); return true; }
  const find = id => [...state.mine, ...state.rest].find(e => e.id === id);
  if ('emNew' in d) {
    const data = await examDialog(null); if (!data) return true;
    await addDoc(collection(db, 'exams'), { ...data, courseId: course.id, createdAt: serverTimestamp() });
    Object.assign(state, await loadExamManage(course)); render(); toast('시험을 만들었어요. 이어서 [문제]를 넣고 [반에 내기]를 하세요.');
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
    const v = await dialog({ title: '시험 삭제', danger: true, ok: '삭제', body: `「${esc(e.title)}」을(를) 지웁니다.${e.assigns.length ? ` 배정 ${e.assigns.length}개가 있습니다 — 학생이 낸 답·점수 기록은 남지만 시험 목록에서는 사라집니다.` : ''} 되돌릴 수 없습니다.` });
    if (!v) return true;
    await deleteDoc(doc(db, 'exams', e.id));
    state.mine = state.mine.filter(x => x !== e); state.rest = state.rest.filter(x => x !== e); render(); toast('시험을 삭제했어요.');
    return true;
  }
  if (d.emAssign) {
    const e = find(d.emAssign); if (!e) return true;
    if (await assignDialog(e, course)) { Object.assign(state, await loadExamManage(course)); render(); }
    return true;
  }
  if (d.emReveal || d.emOpen || d.emForm) {
    const id = d.emReveal || d.emOpen || d.emForm, hit = [...state.mine, ...state.rest].flatMap(e => e.assigns.map(a => [e, a])).find(([, a]) => a.id === id); if (!hit) return true;
    const [e, a] = hit;
    try {
      if (d.emReveal) await toggleReveal(a); else if (d.emOpen) await openNow(a);
      else { const r = await formDialog(a, e); if (r) Object.assign(a, r); }
    } catch (err) { toast('저장하지 못했어요: ' + (err.code || err.message)); }
    render(); return true;
  }
  if (d.emLock || d.emAsdel) {
    const a = [...state.mine, ...state.rest].flatMap(e => e.assigns).find(x => x.id === (d.emLock || d.emAsdel)); if (!a) return true;
    if (d.emLock) { const r = await lockDialog(a); if (r) { if (r.clear) { delete a.lockStart; delete a.lockEnd; a.status = 'OFF'; } else Object.assign(a, r); render(); } }
    else if (await deleteAssign(a)) { toast('이 반에서 시험을 뺐어요.'); Object.assign(state, await loadExamManage(course)); render(); }
    return true;
  }
  if (d.emSet || d.emUnset) {
    const e = find(d.emSet || d.emUnset); if (!e) return true;
    const set = !!d.emSet;
    await updateDoc(doc(db, 'exams', e.id), { courseId: set ? course.id : deleteField() });
    if (set) { e.courseId = course.id; state.rest = state.rest.filter(x => x !== e); state.mine = [...state.mine, e].sort(byNew); }
    else { delete e.courseId; state.mine = state.mine.filter(x => x !== e); state.rest = [...state.rest, e].sort(byNew); }
    render(); toast(set ? '이 과목에 추가했어요.' : '이 과목에서 뺐어요.');
    return true;
  }
  if (d.emEnd) {
    if (!confirm('지금 시험을 종료할까요?\n학생들이 다른 화면으로 갈 수 있게 되고, 새로 입장할 수 없어요.\n(풀던 학생의 제출은 받습니다.)')) return true;
    const data = { lockEnd: new Date(), status: 'OFF' };
    await updateDoc(doc(db, 'exam_assignments', d.emEnd), data);
    [...state.mine, ...state.rest].forEach(e => e.assigns.forEach(a => { if (a.id === d.emEnd) Object.assign(a, data); }));
    render(); toast('시험을 종료했어요. 학생 화면은 1분 안에 풀려요.');
    return true;
  }
  return false;
}

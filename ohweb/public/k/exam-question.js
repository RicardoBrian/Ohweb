// 과목 [평가] › 시험 › 문제(PLATFORM-DESIGN §8.54 조각 7): 문제 목록·추가·고치기·지우기·순서 바꾸기를 과목 화면 안에서.
// 저장은 admin.html 문제 관리와 같은 k/exam-question-core.js(정답은 exam_answers 에 따로, 제목·선택지는 중·러·영 자동 번역).
// CSV 받기·올리기(k/exam-qcsv-ui.js)도 여기서. 그림 파일 올리기만 아직 admin.html(올리기 창구 비밀값이 그쪽에 있음).
import { esc, chip, db, collection, getDocs, doc, getDoc, query, where, writeBatch, toast } from './k.js?v=1203';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import { attachAnswersFrom } from './exam-grade-core.js?v=1225';
import { saveQuestionDoc, deleteQuestionDoc, addQuestionTranslations, sortQuestions, nextOrder, examFormsOf } from './exam-question-core.js?v=1221';
import { downloadCsv, pickCsv, csvPreview, applyCsv } from './exam-qcsv-ui.js?v=1228';
import { deleteField, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const q = encodeURIComponent;
const TYPE = { mc: '객관식', sa: '단답형', essay: '서술형', code: '코딩' };

export async function loadQuestions(course, examId) {
  const [eSnap, qSnap] = await Promise.all([getDoc(doc(db, 'exams', examId)), getDocs(query(collection(db, 'exam_questions'), where('examId', '==', examId)))]);
  const exam = eSnap.exists() ? { id: examId, ...eSnap.data() } : { id: examId };
  const questions = sortQuestions(await attachAnswersFrom(db, qSnap.docs.map(d => ({ id: d.id, ...d.data() }))));
  return { examId, exam, questions, edit: null };
}

const typeSel = cur => Object.entries(TYPE).map(([k, n]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${n}</option>`).join('');
const field = (label, inner, hint = '') => `<label class="k-field"><span class="k-label">${label}</span>${inner}${hint ? `<span class="k-hint">${hint}</span>` : ''}</label>`;
const ta = (k, v, rows = 2, ph = '', mono = false) => `<textarea class="k-input${mono ? ' eq-mono' : ''}" rows="${rows}" data-eq="${k}" placeholder="${esc(ph)}">${esc(v ?? '')}</textarea>`;
const num = (k, v, ph = '', min = 0) => `<input class="k-input" style="width:110px" type="number" min="${min}" data-eq="${k}" value="${esc(v ?? '')}" placeholder="${esc(ph)}">`;

const mcAnswerOptions = (opts, cur) => opts.length ? opts.map((o, i) => `<option value="${i}"${String(i) === String(cur) ? ' selected' : ''}>${i + 1}번 · ${esc(o.slice(0, 30))}</option>`).join('') : '<option value="0">선택지를 먼저 입력하세요</option>';
const tcHtml = tcs => tcs.length ? tcs.map((t, i) => `<div class="eq-tc"><div><span class="k-muted t-small">입력</span><pre>${esc(t.input || '(없음)')}</pre></div><div><span class="k-muted t-small">예상 출력</span><pre>${esc(t.expected || '')}</pre></div><button type="button" class="k-ibtn" title="지우기" aria-label="지우기" data-eq-tcdel="${i}">${icon('x', 14)}</button></div>`).join('') : '<p class="k-muted t-small" style="margin:0">테스트케이스가 아직 없어요.</p>';

function formView(st) {
  const e = st.edit, x = e.q || {}, type = e.type, forms = examFormsOf(st.exam);
  const opts = Array.isArray(x.options) ? x.options : [];
  return `<section class="eq-form" data-type="${type}">
    <h3 class="t-h3" style="margin:0 0 var(--space-3)">${e.q ? '문제 고치기' : '문제 추가'}</h3>
    <div class="eq-row">${field('유형', `<select class="k-input" data-eq="type">${typeSel(type)}</select>`)}${field('배점', num('points', x.points ?? 10, '10', 1))}
      ${forms.length ? field('받는 시험지', `<select class="k-input" data-eq="form"><option value="">모든 유형</option>${forms.map(f => `<option value="${f}"${x.form === f ? ' selected' : ''}>${f}형</option>`).join('')}</select>`) : ''}</div>
    ${field('문제', ta('title', x.title, 2, '문제 제목'))}
    ${field('내용(선택)', ta('content', x.content, 3, '문제 본문, 보기 등'))}
    ${field('그림(선택)', `<input class="k-input" data-eq="imageUrl" value="${esc(x.imageUrl || '')}" placeholder="그림 주소·드라이브 링크">`, '그림 파일을 올리려면 <a href="../admin.html?course=' + q(st.courseId) + '&legacy=1#open=' + q(st.examId) + '&tab=questions">시험 관리 화면</a>에서 올린 뒤 주소가 들어가요.')}
    <div class="eq-t eq-mc">${field('선택지(한 줄에 하나)', ta('options', opts.join('\n'), 5, '1번 선택지\n2번 선택지\n3번 선택지'))}${field('정답', `<select class="k-input" data-eq="answerMc">${mcAnswerOptions(opts, x.answer || 0)}</select>`)}</div>
    <div class="eq-t eq-sa">${field('정답', ta('answerSa', x.type === 'sa' ? x.answer : '', 2, '정답 텍스트'), '대소문자는 구분하지 않아요.')}</div>
    <div class="eq-t eq-essay"><p class="k-muted t-small" style="margin:0 0 var(--space-2)">서술형은 자동 채점하지 않아요. 채점 기준을 써 두면 시험 뒤 [채점]에서 AI 제안을 바로 받을 수 있어요.</p>
      <div class="eq-row">${field('최소 글자수(선택)', num('minLen', x.minLen || '', '제한 없음'))}${field('최대 글자수(선택)', num('maxLen', x.maxLen || '', '제한 없음', 1))}</div></div>
    <div class="eq-t eq-sa eq-essay">${field('채점 기준(AI·선생님 채점용, 학생에게 안 보여요)', ta('rubric', x.rubric, 3, '예) 해결 방안 2가지를 사례에 맞게 쓰면 6점, 1가지면 3점, 관계없으면 0점'))}
      ${field('빈 답·의미 없는 답 점수', num('minScore', x.minScore ?? '', '0'), '"1."만 쓴 답, "모름" 등은 AI 없이 이 점수로 제안해요.')}</div>
    <div class="eq-t eq-code"><div class="eq-row">${field('입력 형식 설명', `<input class="k-input" data-eq="inDesc" value="${esc(x.inDesc || '')}" placeholder="예: 정수 n 입력">`)}${field('출력 형식 설명', `<input class="k-input" data-eq="outDesc" value="${esc(x.outDesc || '')}" placeholder="예: 결과 출력">`)}</div>
      <div class="eq-row">${field('예시 입력', ta('inEx', x.inEx, 3, '', true))}${field('예시 출력', ta('outEx', x.outEx, 3, '', true))}</div>
      ${field('기본 코드', ta('boilerplate', x.boilerplate, 4, '', true))}
      <div class="k-field"><span class="k-label">테스트케이스</span><div id="eqTcList">${tcHtml(e.tcs)}</div>
        <div class="eq-row" style="margin-top:var(--space-2)">${field('입력', ta('tcIn', '', 2, '입력값(없으면 빈칸)', true))}${field('예상 출력', ta('tcOut', '', 2, '', true))}</div>
        <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eq-tcadd>${icon('plus', 14)} 추가</button></div></div>
    <div class="eq-act"><button type="button" class="k-btn k-btn--primary" data-eq-save>저장</button><button type="button" class="k-btn k-btn--ghost" data-eq-cancel>취소</button></div>
  </section>`;
}

export function questionView(st, course) {
  const qs = st.questions;
  const total = qs.reduce((n, x) => n + (Number(x.points) || 0), 0);
  const rows = qs.map((x, i) => `<li class="eq-item${st.edit?.q?.id === x.id ? ' on' : ''}">
    <span class="eq-n">${i + 1}</span>
    <div class="eq-main"><div class="eq-t1">${chip('', TYPE[x.type] || x.type)}${x.form ? ` ${chip('', x.form + '형')}` : ''} ${esc(x.title || '(제목 없음)')}</div><div class="k-muted t-small">${Number(x.points) || 0}점${x.type === 'mc' && x.options ? ` · 선택지 ${x.options.length}개` : ''}${x.imageUrl ? ' · 그림' : ''}</div></div>
    <span class="eq-btns"><button type="button" class="k-ibtn" title="위로" aria-label="위로" data-eq-up="${esc(x.id)}"${i === 0 ? ' disabled' : ''}>${icon('up', 14)}</button><button type="button" class="k-ibtn" title="아래로" aria-label="아래로" data-eq-down="${esc(x.id)}"${i === qs.length - 1 ? ' disabled' : ''}>${icon('down', 14)}</button>
    <button type="button" class="k-ibtn" title="고치기" aria-label="고치기" data-eq-edit="${esc(x.id)}">${icon('pencil', 14)}</button><button type="button" class="k-ibtn" title="지우기" aria-label="지우기" data-eq-del="${esc(x.id)}">${icon('trash', 14)}</button></span></li>`).join('');
  st.courseId = course.id;
  return `<button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eq-back>← 시험 목록</button>
    <h2 class="t-h2" style="margin:var(--space-3) 0 var(--space-1)">${esc(st.exam.title || st.examId)} — 문제</h2>
    <p class="k-muted t-small" style="margin:0 0 var(--space-3)">${qs.length}문항 · ${total}점. 순서는 ↑↓로 바꿔요. 학생에게 보이는 순서와 채점 순서가 같아요.</p>
    <div class="eq-bar"><button type="button" class="k-btn k-btn--sm k-btn--primary" data-eq-new>${icon('plus', 14)} 문제 추가</button>
      <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eq-csvget title="엑셀에서 고쳐 다시 올릴 수 있어요. 정답이 들어 있어요.">${icon('download', 14)} CSV 받기</button>
      <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eq-csvput title="올린 CSV가 곧 이 시험의 문항 목록이 돼요">${icon('upload', 14)} CSV 올리기</button>
      <a class="k-btn k-btn--sm k-btn--ghost" href="../admin.html?course=${q(course.id)}&legacy=1#open=${q(st.examId)}&tab=questions">그림 파일 올리기</a></div>
    ${st.csvFail ? `<section class="eq-csv"><b class="eg-err">${st.csvFail.length}건을 저장하지 못했어요</b> <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eq-csvcancel>닫기</button><div class="k-muted t-small">${st.csvFail.map(esc).join('<br>')}</div></section>` : ''}
    ${csvPreview(st)}
    ${st.edit ? formView(st) : ''}
    ${qs.length ? `<ol class="eq-list">${rows}</ol>` : '<p class="k-muted">아직 문제가 없어요. [문제 추가]로 시작하세요.</p>'}`;
}

export const QUESTION_CSS = `.eq-csv { max-width: 760px; margin: 0 0 var(--space-3); padding: 12px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .eq-bar { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0 0 var(--space-3); }
  .eq-list { list-style: none; margin: 0; padding: 0; max-width: 760px; }
  .eq-item { display: flex; align-items: center; gap: var(--space-3); padding: 10px 0; border-bottom: 1px solid var(--line); }
  .eq-item.on { background: var(--surface-2, transparent); }
  .eq-n { width: 24px; text-align: right; font-weight: 600; color: var(--muted); } .eq-main { flex: 1; min-width: 0; }
  .eq-t1 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .eq-btns { display: flex; gap: 2px; }
  .eq-form { max-width: 760px; padding: var(--space-3) 0 var(--space-4); margin: 0 0 var(--space-4); border-bottom: 1px solid var(--line); }
  .eq-form .k-field { display: grid; gap: 4px; margin: 0 0 var(--space-3); } .eq-form textarea, .eq-form input:not([type=number]), .eq-form select { width: 100%; }
  .eq-row { display: flex; flex-wrap: wrap; gap: var(--space-3); } .eq-row > .k-field { flex: 1; min-width: 180px; }
  .eq-mono { font-family: var(--font-mono, monospace); }
  .eq-t { display: none; } .eq-form[data-type=mc] .eq-mc, .eq-form[data-type=sa] .eq-sa, .eq-form[data-type=essay] .eq-essay, .eq-form[data-type=code] .eq-code { display: block; }
  .eq-tc { display: grid; grid-template-columns: 1fr 1fr auto; gap: var(--space-2); align-items: start; padding: 6px 0; border-bottom: 1px solid var(--line); } .eq-tc pre { margin: 2px 0 0; white-space: pre-wrap; font-size: 13px; }
  .eq-act { display: flex; gap: var(--space-2); }`;

const val = k => document.querySelector(`.eq-form [data-eq="${k}"]`)?.value ?? '';

function collect(st) {
  const type = val('type'), title = val('title').trim();
  if (!title) { toast('문제 제목을 입력해 주세요.'); return null; }
  const data = { examId: st.examId, type, title, content: val('content').trim(), imageUrl: val('imageUrl').trim(), points: parseInt(val('points'), 10) || 10, form: examFormsOf(st.exam).includes(val('form')) ? val('form') : '' };
  const editing = !!st.edit.q;
  if (type === 'mc') {
    data.options = val('options').split('\n').map(s => s.trim()).filter(Boolean);
    if (data.options.length < 2) { toast('선택지를 두 개 이상 입력해 주세요.'); return null; }
    data.answer = String(parseInt(val('answerMc'), 10) || 0);
  } else if (type === 'sa') data.answer = val('answerSa').trim();
  if (type === 'sa' || type === 'essay') {
    data.rubric = val('rubric').trim();
    const ms = val('minScore').trim(); data.minScore = ms === '' ? null : Math.max(0, parseInt(ms, 10) || 0);
  }
  if (type === 'essay') {
    const a = parseInt(val('minLen'), 10), b = parseInt(val('maxLen'), 10);
    if (a > 0) data.minLen = a; else if (editing) data.minLen = deleteField();
    if (b > 0) data.maxLen = b; else if (editing) data.maxLen = deleteField();
  } else if (type === 'code') {
    Object.assign(data, { inDesc: val('inDesc').trim(), outDesc: val('outDesc').trim(), inEx: val('inEx').trim(), outEx: val('outEx').trim(), boilerplate: val('boilerplate'), testCases: st.edit.tcs.slice() });
  }
  return data;
}

async function reload(st) { const fresh = await loadQuestions({ id: st.courseId }, st.examId); st.questions = fresh.questions; st.exam = fresh.exam; }

export async function onQuestionClick(b, { st, render, back }) {
  const d = b.dataset;
  if ('eqBack' in d) { back(); return true; }
  if ('eqCsvget' in d) { downloadCsv(st); return true; }
  if ('eqCsvput' in d) { pickCsv(st, { render }); return true; }
  if ('eqCsvcancel' in d) { st.csv = null; st.csvFail = null; render(); return true; }
  if ('eqCsvapply' in d) { b.disabled = true; applyCsv(st, { render, reload }).finally(() => { b.disabled = false; }); return true; }
  if ('eqNew' in d) { st.edit = { q: null, type: 'mc', tcs: [] }; render(); document.querySelector('.eq-form [data-eq="title"]')?.focus(); return true; }
  if (d.eqEdit) { const x = st.questions.find(y => y.id === d.eqEdit); if (x) { st.edit = { q: x, type: x.type, tcs: (x.testCases || []).slice() }; render(); document.querySelector('.eq-form')?.scrollIntoView({ block: 'start' }); } return true; }
  if ('eqCancel' in d) { st.edit = null; render(); return true; }
  if ('eqTcadd' in d) {
    const input = val('tcIn'), expected = val('tcOut');
    if (!input.trim() && !expected.trim()) { toast('입력이나 예상 출력을 적어 주세요.'); return true; }
    st.edit.tcs.push({ input, expected });
    document.getElementById('eqTcList').innerHTML = tcHtml(st.edit.tcs);
    document.querySelector('.eq-form [data-eq="tcIn"]').value = ''; document.querySelector('.eq-form [data-eq="tcOut"]').value = ''; return true;
  }
  if (d.eqTcdel) { st.edit.tcs.splice(Number(d.eqTcdel), 1); document.getElementById('eqTcList').innerHTML = tcHtml(st.edit.tcs); return true; }
  if ('eqSave' in d) {
    const data = collect(st); if (!data) return true;
    b.disabled = true;
    try {
      if (!st.edit.q) data.order = nextOrder(st.questions);
      await addQuestionTranslations(data);
      await saveQuestionDoc(db, st.edit.q?.id || null, data, { createdAt: serverTimestamp() });
      await reload(st); st.edit = null; render(); toast('문제를 저장했어요.');
    } catch (e) { b.disabled = false; toast('저장하지 못했어요: ' + (e.code || e.message)); }
    return true;
  }
  if (d.eqDel) {
    const x = st.questions.find(y => y.id === d.eqDel); if (!x) return true;
    if (!confirm(`'${(x.title || '').slice(0, 30)}' 문제를 지울까요?\n이미 제출된 답은 그대로 남아요.`)) return true;
    try { await deleteQuestionDoc(db, x.id); if (st.edit?.q?.id === x.id) st.edit = null; await reload(st); render(); toast('문제를 지웠어요.'); } catch (e) { toast('지우지 못했어요: ' + (e.code || e.message)); }
    return true;
  }
  if (d.eqUp || d.eqDown) {
    const id = d.eqUp || d.eqDown, i = st.questions.findIndex(y => y.id === id), j = d.eqUp ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= st.questions.length) return true;
    const arr = st.questions.slice(); [arr[i], arr[j]] = [arr[j], arr[i]];
    try {
      const wb = writeBatch(db);
      arr.forEach((x, k) => { if ((Number(x.order) || 0) !== k + 1) wb.update(doc(db, 'exam_questions', x.id), { order: k + 1 }); });
      await wb.commit(); arr.forEach((x, k) => { x.order = k + 1; }); st.questions = arr; render();
    } catch (e) { toast('순서를 바꾸지 못했어요: ' + (e.code || e.message)); }
    return true;
  }
  return false;
}

// 유형·선택지를 바꾸면 폼 일부만 바꾼다(다시 그리면 쓰던 글이 사라지므로)
export function onQuestionChange(el, { st }) {
  const k = el.dataset?.eq; if (!k || !st.edit) return false;
  if (k === 'type') { st.edit.type = el.value; el.closest('.eq-form').dataset.type = el.value; return true; }
  if (k === 'options') {
    const sel = document.querySelector('.eq-form [data-eq="answerMc"]'), cur = sel.value;
    sel.innerHTML = mcAnswerOptions(el.value.split('\n').map(s => s.trim()).filter(Boolean), cur); return true;
  }
  return false;
}

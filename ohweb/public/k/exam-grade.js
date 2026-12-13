// 과목 [평가] › 시험 › 채점(PLATFORM-DESIGN §8.54 조각 5): 문항별 채점을 과목 화면 안에서 — 문항 고르기 · 학생 답에 점수·사유 · AI 제안 [적용] · 반별 [공개].
// 저장·공개 계산은 admin.html 문항별 채점과 같은 k/exam-grade-core.js(exam_results 임시 저장 → 반 공개로 needsManual 해제). 점수는 [공개]해야 학생에게 보인다.
// 보는 방식 3가지(조각 13): 문항별 · 학생별(한 학생의 모든 답을 한 화면에서) · AI 제안 검토(시험 전체에서 아직 적용 안 한 제안). 셋 다 같은 카드·같은 저장(setScore).
import { esc, chip, db, collection, getDocs, doc, getDoc, query, where, toast } from './k.js?v=1203';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import { examWarn } from '../exam-score-sync.js?v=20261127a';
import { qgAuto, qgNeeds, progOf, isDone, classKey, byClassNum, withStudentId, saveScoreDoc, publishTargets, publishStudents, attachAnswersFrom, needsKo, ensureAnswerKo, aiCanGrade, aiBusy, saveRubric, saveMinScore, saveExamRubric, requestAiJob } from './exam-grade-core.js?v=1225';

const q = encodeURIComponent;
// 결과 표의 [채점]에서 학생 한 명을 골라 들어올 때: 그 학생의 진행 기록 id (loadGrade 가 학생별 보기로 시작)
export const pendingStudent = { id: '' };
const TYPE = { mc: '객관식', sa: '단답형', essay: '서술형', code: '코딩' };
export async function loadGrade(course, examId, asId = '') {
  const [pSnap, rSnap, qSnap, eSnap, wSnap] = await Promise.all([
    getDocs(query(collection(db, 'exam_progress'), where('examId', '==', examId))),
    getDocs(query(collection(db, 'exam_results'), where('examId', '==', examId))),
    getDocs(query(collection(db, 'exam_questions'), where('examId', '==', examId))),
    getDoc(doc(db, 'exams', examId)),
    getDoc(doc(db, 'appSettings', 'aiGradingWorker')).catch(() => null),
  ]);
  const progs = pSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.status === 'submitted' && (!asId || p.asId === asId)).map(withStudentId);
  const results = rSnap.docs.map(d => ({ docId: d.id, ...d.data() })).filter(r => !asId || r.asId === asId);
  const questions = await attachAnswersFrom(db, qSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0)));
  const first = questions.find(x => results.some(r => r.questionId === x.id && !isDone(r, progs))) || questions[0];
  const stu = pendingStudent.id && progs.find(p => p.id === pendingStudent.id) ? pendingStudent.id : ''; pendingStudent.id = '';
  return { ...(stu ? { mode: 's', stuId: stu } : {}), examId, asId, title: eSnap.exists() ? eSnap.data().title || examId : examId, exam: eSnap.exists() ? eSnap.data() : {}, worker: wSnap?.exists() ? wSnap.data() : null, progs, results, questions, qId: first?.id || '', onlyTodo: false, aiOpen: false, redo: false };
}
const done = (st, r) => isDone(r, st.progs);
const tsOf = v => v?.toDate ? v.toDate() : (v ? new Date(v) : null);
function workerLine(st) {
  const t = tsOf(st.worker?.lastSeen);
  if (!t) return '<span class="k-muted">맥 채점기가 아직 한 번도 연결되지 않았어요</span>';
  const min = Math.round((Date.now() - t.getTime()) / 60000);
  return min <= 2 ? chip('done', '맥 채점기 연결됨') : `<span class="k-muted">맥 채점기 ${min < 60 ? min + '분' : Math.round(min / 60) + '시간'} 전 마지막 연결 — 맥이 꺼져 있으면 켜질 때 처리돼요</span>`;
}
function jobLine(st) {
  const j = st.exam.aiJob; if (!j) return '';
  const p = j.progress ? ` ${j.progress.done}/${j.progress.total}` : '';
  if (j.status === 'queued') return '요청했어요 — 맥 채점기를 기다리는 중';
  if (j.status === 'running') return `AI 채점 중${p}`;
  if (j.status === 'error') return `<span class="eg-err">AI 채점 실패: ${esc(j.message || '')}</span>`;
  if (j.status === 'done') { const t = tsOf(j.finishedAt); return `AI 채점 끝 (${esc(j.message || '')}${t ? ' · ' + t.toLocaleString('ko-KR') : ''})`; }
  return '';
}
function aiExamBar(st) {
  const gradable = st.questions.filter(aiCanGrade); if (!gradable.length) return '';
  const noRubric = gradable.filter(x => !String(x.rubric || '').trim()).length;
  return `<div class="eg-aibar"><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eg-airun="all"${aiBusy(st.exam) ? ' disabled' : ''}>${icon('ai', 14)} 시험 전체 AI 채점</button>
    <label class="t-small" title="기준을 고쳤을 때: 이미 점수를 매긴 답도 새 기준으로 다시 제안해요. 점수는 [적용]해야 바뀝니다."><input type="checkbox" data-eg-redo${st.redo ? ' checked' : ''}> 다시 채점(이미 매긴 답 포함)</label>
    <span class="t-small">${jobLine(st) || `단답·서술 ${gradable.length}문항${noRubric ? ` · 기준 없는 문항 ${noRubric}개` : ''}`}</span><span class="eg-w t-small">${workerLine(st)}</span></div>`;
}
function aiPanel(st, qq) {
  if (!aiCanGrade(qq)) return '';
  return `<details id="egAiPanel" class="eg-aip"${st.aiOpen ? ' open' : ''}><summary>${icon('ai', 14)} 이 문항 AI 채점 기준${String(qq.rubric || '').trim() ? ' <span class="k-muted t-small">· 작성됨</span>' : ''}</summary>
    <label class="k-field"><span class="k-label">이 문항 채점 기준</span><textarea class="k-input" rows="4" data-eg-rubric="${esc(qq.id)}" placeholder="점수 구간별로 써 주세요. 예: 사례를 들고 해결 방안 2가지 5점, 1가지 3점 …">${esc(qq.rubric || '')}</textarea><span class="k-hint">비우면 정답과 공통 기준으로만 판단하고, 애매한 답은 '확인 필요'로 표시해요.</span></label>
    <label class="k-field"><span class="k-label">빈 답·의미 없는 답 점수</span><input class="k-input" style="width:90px" type="number" min="0" max="${Number(qq.points) || 0}" value="${esc(qq.minScore ?? '')}" placeholder="0" data-eg-min="${esc(qq.id)}"><span class="k-hint">"1."만 쓴 답, "모름" 등은 AI 없이 이 점수로 제안해요(확인 필요 없이 [모두 적용]에 들어가요).</span></label>
    <label class="k-field"><span class="k-label">시험 공통 기준</span><textarea class="k-input" rows="2" data-eg-examrubric placeholder="모든 문항에. 예: 맞춤법은 감점하지 않는다">${esc(st.exam.aiRubric || '')}</textarea></label>
    <p class="k-muted t-small" style="margin:0 0 var(--space-2)">학생 이름·학번은 보내지 않아요. 이미 직접 매긴 답은 점수 감각을 맞추는 예시로 같이 보내요.</p>
    <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eg-airun="one"${aiBusy(st.exam) ? ' disabled' : ''}>이 문항만 AI 채점</button></details>`;
}
const rowsOf = (st, qq) => st.results.filter(r => r.questionId === qq.id && progOf(st.progs, r)).sort(byClassNum);
function card(st, qq, r, head = '') {
  const max = Number(qq.points) || 0, p = progOf(st.progs, r), dn = done(st, r), published = p?.needsManual === false;
  const val = qq.type === 'mc' ? (r.value === '' || r.value == null ? '(미답)' : `${parseInt(r.value) + 1}번. ${qq.options?.[parseInt(r.value)] ?? ''}`) : String(r.value ?? '');
  const cur = r.teacherGradedAt || published || !qgNeeds(r) ? (r.type === 'mc' && r.feedback === 'manual' && !r.teacherGradedAt ? (r.check === 'correct' ? max : 0) : (r.score ?? 0)) : '';
  const reason = qgAuto(r.feedback) || r.feedback === 'manual' ? '' : (r.feedback || '');
  const warn = p && examWarn(p);
  const quick = max <= 10 ? Array.from({ length: max + 1 }, (_, s) => `<button type="button" class="k-btn k-btn--sm ${String(cur) === String(s) ? '' : 'k-btn--ghost'} eg-s" data-eg-score="${esc(r.docId)}" data-v="${s}" aria-pressed="${String(cur) === String(s)}">${s}</button>`).join('') : '';
  const aiSame = dn && Number(r.score) === Number(r.aiScore);
  const ai = r.aiScore == null && !r.aiFlag ? '' : `<div class="eg-ai${r.aiFlag ? ' is-flag' : ''}"><span><b>AI 제안 ${esc(r.aiScore ?? '-')}점</b>${r.aiReason ? ' · ' + esc(r.aiReason) : ''}${r.aiFlag ? ` ${chip('warn', '확인 필요' + (r.aiFlagReason ? ': ' + r.aiFlagReason : ''))}` : ''}</span>
      ${r.aiScore != null && !aiSame ? `<button type="button" class="k-btn k-btn--sm ${dn ? 'k-btn--ghost' : ''}" data-eg-ai="${esc(r.docId)}">적용</button>` : aiSame ? '<span class="k-muted t-small">적용함</span>' : ''}</div>`;
  return `<div class="eg-card" id="eg_${esc(r.docId)}">${head}
    <div class="eg-who"><b>${esc(r.class || '-')}반 ${esc(r.num || '')}번 ${esc(r.name || '')}</b>${p?.form ? ` · ${esc(p.form)}형` : ''}${warn ? ` ${chip('warn', warn.split(' — ')[0].replace(/^⚠\s*/, ''))}` : ''}
      <span>${published ? chip('done', '공개됨') : dn ? '<span class="k-muted t-small">채점함</span>' : chip('warn', '채점 전')}</span></div>
    <div class="eg-ans">${val.trim() ? esc(val) : '<span class="k-muted">(빈 답)</span>'}</div>
    ${r.valueKo ? `<div class="eg-ko">${esc(r.valueKo)}</div>` : ''}
    ${(qq.type === 'essay' || qq.type === 'sa') ? `<div class="k-muted t-small">${val.replace(/\s/g, '').length}자 (공백 빼고)</div>` : ''}
    ${r.feedback && qgAuto(r.feedback) ? `<div class="k-muted t-small">자동 판정: ${esc(r.feedback)}</div>` : ''}${ai}
    <div class="eg-in"><span class="eg-quick">${quick}</span><input class="k-input eg-score" type="number" min="0" max="${max}" value="${esc(cur)}" data-eg-input="${esc(r.docId)}" aria-label="점수(0~${max})"> <span class="k-muted t-small">/ ${max}</span>
      <input class="k-input eg-reason" value="${esc(reason)}" placeholder="사유(학생에게 보임, 비워도 돼요)" data-eg-reason="${esc(r.docId)}" aria-label="사유"></div></div>`;
}
const aiPendingOf = st => st.results.filter(r => r.aiScore != null && progOf(st.progs, r) && !done(st, r) && st.questions.some(x => x.id === r.questionId));
const qHead = (st, qq) => `<div class="eg-qh">${qq.form ? esc(qq.form) + '형 ' : ''}Q${st.questions.indexOf(qq) + 1} · ${esc(qq.title || '')} <span class="k-muted t-small">${esc(TYPE[qq.type] || qq.type)} ${Number(qq.points) || 0}점</span></div>`;
const stuLabel = (st, p) => { const rs = st.results.filter(r => progOf(st.progs, r) === p), todo = rs.filter(r => !done(st, r)).length; return `${p.class || '-'}반 ${p.num || ''}번 ${p.name || ''}${p.needsManual === false ? ' · 공개됨' : todo ? ` · 채점 전 ${todo}` : ' · 채점함'}`; };
function studentBody(st) {
  const list = [...st.progs].sort(byClassNum), p = list.find(x => x.id === st.stuId) || list[0];
  const i = list.indexOf(p), rs = st.results.filter(r => progOf(st.progs, r) === p).sort((a, b) => (a.qIdx || 0) - (b.qIdx || 0));
  const ord = r => st.questions.findIndex(x => x.id === r.questionId);
  const rows = rs.map(r => ({ r, qq: st.questions.find(x => x.id === r.questionId) })).filter(x => x.qq).sort((a, b) => ord(a.r) - ord(b.r));
  const total = rows.reduce((n, { r }) => n + (done(st, r) ? Number(r.score) || 0 : 0), 0), pts = rows.reduce((n, { qq }) => n + (Number(qq.points) || 0), 0);
  return `<div class="eg-bar"><span class="eg-nav"><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eg-stu-go="${i - 1}"${i > 0 ? '' : ' disabled'} aria-label="이전 학생">${icon('up', 14)}</button>
      <select class="k-input" data-eg-stu aria-label="학생">${list.map(x => `<option value="${esc(x.id)}"${x === p ? ' selected' : ''}>${esc(stuLabel(st, x))}</option>`).join('')}</select>
      <button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eg-stu-go="${i + 1}"${i < list.length - 1 ? '' : ' disabled'} aria-label="다음 학생">${icon('down', 14)}</button></span>
      <span class="t-small">${p.form ? esc(p.form) + '형 · ' : ''}지금 점수 <b>${total}</b> / ${pts}${p.needsManual === false ? ' · ' + chip('done', '공개됨') : ''}</span></div>
    ${rows.length ? rows.map(({ r, qq }) => card(st, qq, r, qHead(st, qq))).join('') : '<p class="k-muted">이 학생의 답 기록이 없어요.</p>'}`;
}
function aiReviewBody(st) {
  const pend = aiPendingOf(st), flagged = pend.filter(r => r.aiFlag).length;
  if (!pend.length) return `<p class="k-muted">검토할 AI 제안이 없어요.${aiBusy(st.exam) ? ' AI 채점이 끝나면 여기에 모여요.' : ''}</p>`;
  const order = (a, b) => (b.aiFlag ? 1 : 0) - (a.aiFlag ? 1 : 0) || byClassNum(a, b) || (parseInt(a.num) || 0) - (parseInt(b.num) || 0);
  const groups = st.questions.map(qq => ({ qq, rs: pend.filter(r => r.questionId === qq.id).sort(order) })).filter(g => g.rs.length);
  return `<div class="eg-bar"><span class="t-small">검토할 제안 <b>${pend.length}</b>개${flagged ? ` · 확인 필요 ${flagged}개` : ''}</span>
      <button type="button" class="k-btn k-btn--sm" data-eg-aiexam${pend.length > flagged ? '' : ' disabled'}>확인 필요 빼고 모두 적용(${pend.length - flagged}개)</button></div>
    ${groups.map(({ qq, rs }) => `<section class="eg-grp"><div class="eg-qh">${qq.form ? esc(qq.form) + '형 ' : ''}Q${st.questions.indexOf(qq) + 1} · ${esc(qq.title || '')}${qq.answer ? ` <span class="k-muted t-small">정답·기준: ${esc(qq.answer)}${qq.rubric ? ' / ' + esc(qq.rubric) : ''}</span>` : ''}</div>${rs.map(r => card(st, qq, r)).join('')}</section>`).join('')}`;
}
export function gradeView(st, course) {
  const head = `<div class="as-head"><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-eg-back>← 시험 목록</button></div><h2 class="t-heading" style="margin:0 0 var(--space-3)">${esc(st.title)} — 채점</h2>`;
  if (!st.progs.length) return head + '<p class="k-muted">제출한 학생이 아직 없어요.</p>';
  const classes = [...new Map([...st.progs].sort(byClassNum).map(p => [classKey(p), []])).keys()];
  const pub = classes.map(k => {
    const items = st.progs.filter(p => classKey(p) === k), n = items.filter(p => p.needsManual === false).length, ready = publishTargets(st.progs, st.results, k).length;
    return `<div class="eg-pub"><b>${esc(k)}</b><span class="k-muted t-small">공개 ${n} · 공개 가능 ${ready}${items.length - n - ready ? ` · 채점 중 ${items.length - n - ready}` : ''} / ${items.length}명</span>
      <button type="button" class="k-btn k-btn--sm ${ready ? '' : 'k-btn--ghost'}" data-eg-pub="${esc(k)}"${ready ? '' : ' disabled'}>공개하기</button></div>`;
  }).join('');
  const chips = st.questions.map((x, i) => { const rs = rowsOf(st, x), dn = rs.filter(r => done(st, r)).length, ai = rs.filter(r => !done(st, r) && r.aiScore != null).length;
    return `<button type="button" class="k-chip er-chip" data-eg-q="${esc(x.id)}" aria-pressed="${x.id === st.qId}">${x.form ? esc(x.form) + '형 ' : ''}Q${i + 1} ${esc(TYPE[x.type] || x.type)} ${Number(x.points) || 0}점 <span class="k-muted">${dn}/${rs.length}</span>${ai ? ` <span title="AI 제안">${icon('ai', 12)}${ai}</span>` : ''}</button>`; }).join('');
  const qq = st.questions.find(x => x.id === st.qId), mode = st.mode || 'q', nAi = aiPendingOf(st).length;
  const modes = `<div class="er-cls eg-modes" role="group" aria-label="보는 방식">${[['q', '문항별'], ['s', '학생별'], ['ai', 'AI 제안 검토' + (nAi ? ` ${nAi}` : '')]].map(([k, n]) => `<button type="button" class="k-chip er-chip" data-eg-mode="${k}" aria-pressed="${k === mode}">${esc(n)}</button>`).join('')}</div>`;
  let body = '<p class="k-muted">문항을 고르세요.</p>';
  if (mode === 's') body = studentBody(st);
  else if (mode === 'ai') body = aiReviewBody(st);
  else if (qq) {
    let rs = rowsOf(st, qq); const total = rs.length, todo = rs.filter(r => !done(st, r)).length;
    if (st.onlyTodo) rs = rs.filter(r => !done(st, r));
    const key = qq.type === 'mc' ? (Array.isArray(qq.options) && qq.answer !== undefined ? `${parseInt(qq.answer) + 1}번. ${qq.options[parseInt(qq.answer)] ?? ''}` : '') : (qq.answer || '');
    const sugg = rowsOf(st, qq).filter(r => !done(st, r) && r.aiScore != null), safe = sugg.filter(r => !r.aiFlag);
    body = `<div class="eg-q"><b>${esc(qq.title || '')}</b>${qq.content ? `<details><summary class="k-muted t-small">문항 내용 보기</summary><div class="eg-ans" style="margin-top:6px">${esc(qq.content)}</div></details>` : ''}${key ? `<div class="t-small" style="margin-top:6px"><b>정답·기준:</b> ${esc(key)}</div>` : ''}</div>
      ${aiPanel(st, qq)}
      ${sugg.length ? `<div class="eg-bar"><button type="button" class="k-btn k-btn--sm"${safe.length ? '' : ' disabled'} data-eg-aiall>AI 제안 모두 적용(${safe.length}명)</button><span class="k-muted t-small">'확인 필요' ${sugg.length - safe.length}명은 빼고 적용해요. [공개] 전까지 학생에게 안 보여요.</span></div>` : ''}
      <div class="eg-bar"><span><b>${total - todo}</b> / ${total}명 채점${todo ? ` · 남은 ${todo}명` : ' · 다 했어요'}</span><label class="t-small"><input type="checkbox" data-eg-todo${st.onlyTodo ? ' checked' : ''}> 채점 전만 보기</label></div>
      ${rs.length ? rs.map(r => card(st, qq, r)).join('') : '<p class="k-muted">보일 답이 없어요.</p>'}`;
  }
  return `${head}<p class="k-muted t-small" style="max-width:640px">점수·사유는 바로 저장되지만 학생에게는 [공개하기]를 누른 반만 보여요. 공개하면 '시험 점수 확인'에 이 시험 평가가 만들어집니다.</p>
    <div class="eg-pubs">${pub}</div>${aiExamBar(st)}${modes}${mode === 'q' ? `<div class="er-cls">${chips}</div>` : ''}${body}`;
}
export const GRADE_CSS = `.eg-pubs { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0 0 var(--space-4); }
  .eg-pub { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); padding: 8px 0; border-bottom: 1px solid var(--line); }
  .eg-pubs { flex-direction: column; gap: 0; }
  .eg-q { padding: 10px 0 var(--space-3); border-top: 1px solid var(--line); }
  .eg-bar, .eg-q { max-width: 760px; }
  .eg-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); margin: 0 0 var(--space-2); }
  .eg-card { padding: 14px 2px; border-bottom: 1px solid var(--line); max-width: 760px; }
  .eg-who { display: flex; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; font: 500 14px/20px var(--font-sans); margin-bottom: 6px; }
  .eg-ans { white-space: pre-wrap; word-break: break-word; padding: 10px 12px; border-radius: var(--radius-sm); background: var(--surface-2); font: 400 15px/1.55 var(--font-sans); }
  .eg-ko { white-space: pre-wrap; margin-top: 6px; padding: 6px 12px; border-left: 3px solid var(--line-strong); font: 400 14px/1.5 var(--font-sans); }
  .eg-ai { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-2); margin-top: 8px; padding: 8px 10px; border-left: 2px solid var(--line-strong); font: 400 14px/1.5 var(--font-sans); }
  .eg-ai.is-flag { background: var(--surface-2); }
  .eg-aibar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); padding: 10px 0; margin: 0 0 var(--space-3); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); max-width: 760px; }
  .eg-w { margin-left: auto; } .eg-err { color: var(--danger); }
  .eg-aip { max-width: 760px; padding: 10px 0; margin: 0 0 var(--space-3); border-bottom: 1px solid var(--line); }
  .eg-aip > summary { cursor: pointer; font: 600 14px/24px var(--font-sans); }
  .eg-aip .k-field { margin-top: var(--space-3); display: grid; gap: 4px; } .eg-aip textarea { width: 100%; }
  .eg-qh { font: 600 14px/20px var(--font-sans); margin: 0 0 6px; } .eg-grp { margin-bottom: var(--space-4); } .eg-nav { display: inline-flex; align-items: center; gap: var(--space-1); } .eg-nav select { max-width: 280px; }
  .eg-in { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-top: 8px; }
  .eg-quick { display: inline-flex; flex-wrap: wrap; gap: 4px; } .eg-s { min-width: 34px; }
  .eg-score { width: 76px; } .eg-reason { flex: 1; min-width: 200px; }`;

const scoreOf = (st, docId) => { const r = st.results.find(x => x.docId === docId); return { r, qq: st.questions.find(x => x.id === r?.questionId) }; };
async function save(st, docId, data, render) {
  const r = st.results.find(x => x.docId === docId);
  return r ? saveScoreDoc(db, { r, data, progs: st.progs, results: st.results, examId: st.examId, notify: toast }) : false;
}
async function setScore(st, docId, v, { fromAi = false, render }) {
  const { r, qq } = scoreOf(st, docId); if (!r) return;
  const max = Number(qq?.points) || Number(r.maxScore) || 0;
  const score = Math.max(0, Math.min(max, parseInt(v, 10) || 0));
  const reasonInp = document.querySelector(`#eg_${CSS.escape(docId)} .eg-reason`);
  const reason = fromAi ? (r.aiReason || '') : reasonInp ? reasonInp.value.trim() : undefined;
  const data = { score, aiApplied: !!fromAi };
  if (reason !== undefined) data.feedback = reason || (qgAuto(r.feedback) ? r.feedback : '');
  if (!(await save(st, docId, data, render))) return;
  const list = (st.mode || 'q') === 'q' ? rowsOf(st, qq) : [], i = list.findIndex(x => x.docId === docId);
  const next = list.slice(i + 1).find(x => !done(st, x));
  render(); if (next) document.getElementById('eg_' + next.docId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
// 클릭: 처리했으면 true(비동기 처리도 true 로 먼저 알림)
export function onGradeClick(b, { st, render, back, course }) {
  const d = b.dataset;
  if ('egBack' in d) { back(); return true; }
  if (d.egAirun) { (async () => {
    const qq = st.questions.find(x => x.id === st.qId);
    const ids = d.egAirun === 'all' ? st.questions.filter(aiCanGrade).map(x => x.id) : [qq?.id].filter(Boolean);
    if (!ids.length) return;
    const noRubric = st.questions.filter(x => ids.includes(x.id) && !String(x.rubric || '').trim());
    if (noRubric.length && !confirm(`채점 기준이 없는 문항이 ${noRubric.length}개 있어요. 정답만 보고 채점할까요?`)) return;
    try { st.exam.aiJob = await requestAiJob(db, { examId: st.examId, sel: st.asId || 'exam:' + st.examId, questionIds: ids, redo: st.redo }); render(); toast('AI 채점을 요청했어요.'); }
    catch (e) { toast('요청하지 못했어요: ' + e.message); }
  })(); return true; }
  if (d.egMode) { st.mode = d.egMode; render(); scrollTo(0, 0); return true; }
  if (d.egStuGo !== undefined) { const list = [...st.progs].sort(byClassNum), p = list[parseInt(d.egStuGo, 10)]; if (p) { st.stuId = p.id; render(); scrollTo(0, 0); } return true; }
  if ('egAiexam' in d) { (async () => {
    const list = aiPendingOf(st).filter(r => !r.aiFlag); if (!list.length) return;
    const over = list.filter(r => r.teacherGradedAt).length;
    if (!confirm(`AI 제안 ${list.length}개를 그대로 점수로 저장할까요?${over ? `\n이미 매긴 점수를 새 제안으로 바꾸는 답 ${over}개 포함.` : ''}\n('확인 필요' 답은 빼요. 적용해도 [공개] 전까지 학생에게 안 보여요.)`)) return;
    let n = 0; for (const r of list) if (await save(st, r.docId, { score: r.aiScore, feedback: r.aiReason || '', aiApplied: true }, render)) n++;
    toast(`${n}명 적용했어요.`); render();
  })(); return true; }
  if (d.egQ) { st.qId = d.egQ; render(); scrollTo(0, 0); return true; }
  if (d.egScore) { setScore(st, d.egScore, d.v, { render }); return true; }
  if (d.egAi) { setScore(st, d.egAi, scoreOf(st, d.egAi).r?.aiScore, { fromAi: true, render }); return true; }
  if ('egAiall' in d) { (async () => {
    const qq = st.questions.find(x => x.id === st.qId);
    const list = rowsOf(st, qq).filter(r => !done(st, r) && r.aiScore != null && !r.aiFlag);
    if (!list.length || !confirm(`AI 제안 ${list.length}개를 그대로 점수로 저장할까요?\n('확인 필요' 답은 빼요. 적용해도 [공개] 전까지 학생에게 안 보여요.)`)) return;
    let n = 0; for (const r of list) if (await save(st, r.docId, { score: r.aiScore, feedback: r.aiReason || '', aiApplied: true }, render)) n++;
    toast(`${n}명 적용했어요.`); render();
  })(); return true; }
  if (d.egPub) { (async () => {
    const targets = publishTargets(st.progs, st.results, d.egPub); if (!targets.length) return;
    const warns = targets.filter(p => examWarn(p));
    if (!confirm(`${d.egPub} 학생 ${targets.length}명의 점수를 공개할까요?\n'시험 점수 확인'에 문항별 점수·사유가 올라가고 그 반이 공개돼요.`
      + (warns.length ? `\n\n※ 이탈 2회 이상·제출 시간 초과 ${warns.length}명: ${warns.map(p => `${p.num || ''}번 ${p.name || ''}`).join(', ')}\n점수는 그대로 올리고 점수 확인의 비고에 표시해요.` : ''))) return;
    try {
      const sr = await publishStudents(db, { targets, results: st.results, examId: st.examId });
      toast(`${d.egPub} ${targets.length}명 공개 — 시험 점수 확인 "${sr.title}"${sr.created ? '(새로 만듦)' : ''}${sr.skipped.length ? ` · 직접 고친 ${sr.skipped.length}명은 그대로 둠` : ''}`);
    } catch (e) { toast('공개하지 못했어요: ' + e.message); }
    render();
  })(); return true; }
  return false;
}
// 입력 칸 change: 점수 숫자 · 사유
export function onGradeChange(el, { st, render }) {
  const d = el.dataset;
  if (d.egInput) { setScore(st, d.egInput, el.value, { render }); return true; }
  if (d.egReason) { const r = st.results.find(x => x.docId === d.egReason); if (r && done(st, r)) save(st, d.egReason, { feedback: el.value.trim() || (qgAuto(r.feedback) ? r.feedback : '') }, render); return true; }
  if ('egStu' in d) { st.stuId = el.value; render(); return true; }
  if ('egTodo' in d) { st.onlyTodo = el.checked; render(); return true; }
  if ('egRedo' in d) { st.redo = el.checked; return true; }
  const fail = e => toast('저장하지 못했어요: ' + e.message);
  if (d.egRubric) { saveRubric(db, d.egRubric, el.value).then(() => { const x = st.questions.find(y => y.id === d.egRubric); if (x) x.rubric = el.value.trim(); toast('채점 기준을 저장했어요.'); }).catch(fail); return true; }
  if (d.egMin) { saveMinScore(db, d.egMin, el.value).then(n => { const x = st.questions.find(y => y.id === d.egMin); if (x) x.minScore = n ?? undefined; toast('빈 답 점수를 저장했어요.'); }).catch(fail); return true; }
  if ('egExamrubric' in d) { saveExamRubric(db, st.examId, el.value).then(() => { st.exam.aiRubric = el.value.trim(); toast('공통 기준을 저장했어요.'); }).catch(fail); return true; }
  return false;
}

// AI 채점이 도는 동안 4초마다 확인하고, 끝나면 답을 다시 읽는다. 화면을 떠났으면(isCurrent 거짓) 멈춘다.
let _timer = null;
export function watchAiJob(st, { render, isCurrent, course }) {
  clearTimeout(_timer);
  if (!aiBusy(st.exam)) return;
  _timer = setTimeout(async () => {
    if (!isCurrent()) return;
    try {
      const [e, w] = await Promise.all([getDoc(doc(db, 'exams', st.examId)), getDoc(doc(db, 'appSettings', 'aiGradingWorker')).catch(() => null)]);
      const before = JSON.stringify(st.exam.aiJob || {});
      st.exam = e.exists() ? e.data() : {}; st.worker = w?.exists() ? w.data() : st.worker;
      const status = st.exam.aiJob?.status;
      if (status === 'done' || status === 'error') {
        const fresh = await loadGrade(course, st.examId, st.asId);
        if (!isCurrent()) return;
        Object.assign(st, { progs: fresh.progs, results: fresh.results, questions: fresh.questions, exam: fresh.exam, worker: fresh.worker });
        translateMissing(st, { render, isCurrent });
        render(); toast(status === 'done' ? `AI 채점 끝 — ${st.exam.aiJob.message || ''}` : 'AI 채점에 실패했어요.');
        return;
      }
      if (JSON.stringify(st.exam.aiJob || {}) !== before) render();
    } catch (err) { /* 다음 번에 다시 */ }
    watchAiJob(st, { render, isCurrent, course });
  }, 4000);
}

// 외국어 답 번역을 아직 안 한 게 있으면 만들고 다시 그린다(처음 열 때·AI 채점 뒤)
export async function translateMissing(st, { render, isCurrent }) {
  if (!st.results.some(r => needsKo(r) && !r.valueKo)) return;
  let failed = '';
  await ensureAnswerKo(db, st.results, { onError: m => { failed = m; } });
  if (failed) toast('학생 답 번역을 하지 못했어요: ' + failed);
  if (isCurrent()) render();
}

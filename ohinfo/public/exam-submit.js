// 학생 시험 — 답 저장·실시간 기록·임시저장·제출·초기화. exam.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { escHtml } from './escape.js';
import { doc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { ST } from './exam-state.js?v=202612120003';
import { SESSION, UI, cmInstances, setLang, showLoading } from './exam-core.js?v=202612120003';
import { examApi, getOptions, getQTitle, localizeFeedback, runPythonRemote } from './exam-run.js?v=202612120003';

// ── 답 저장 ──
window.selectMC = (idx, optIdx) => {
ST.answers[idx] = { value: optIdx, lang: ST.currentLang };
document.querySelectorAll(`[name="mc_${idx}"]`).forEach(r => r.closest('.mc-opt')?.classList.remove('selected'));
const chosen = document.querySelector(`[name="mc_${idx}"][value="${optIdx}"]`);
if (chosen) { chosen.checked = true; chosen.closest('.mc-opt')?.classList.add('selected'); }
updateProgress();
};

window.saveSA = (idx, val) => { ST.answers[idx] = { value: val, lang: ST.currentLang }; updateProgress(); };
window.updateEssayCounter = (idx) => {
const el = document.getElementById(`essay_${idx}`);
const counter = document.getElementById(`essayCounter_${idx}`);
if (!el || !counter) return;
const len = el.value.length;
const numEl = counter.querySelector('.essay-counter-num');
if (numEl) numEl.textContent = len;
const min = parseInt(counter.dataset.min) || 0;
counter.classList.toggle('under-min', min > 0 && len < min);
};
window.saveCode = (idx, val) => { ST.codeAnswers[idx] = { code: val, lang: 'python' }; updateProgress(); };

export function updateProgress() {
let filled = 0;
ST.questions.forEach((q, i) => {
  if (q.type === 'mc' && ST.answers[i]?.value !== undefined) filled++;
  else if ((q.type === 'sa' || q.type === 'essay') && ST.answers[i]?.value?.trim()) filled++;
  else if (q.type === 'code' && ST.codeAnswers[i]?.code?.trim()) filled++;
});
const pct = ST.questions.length ? (filled / ST.questions.length * 100) : 0;
document.getElementById('progressFill').style.width = pct + '%';
_liveFilled = filled;
scheduleDraftSave();
scheduleLiveSync();
}

// ── 실시간 진행 기록 (선생님 실시간 현황판용) ──
// 시험 중 30초마다, 그리고 답이 바뀌면 10초 뒤에 exam_progress에
// 답한 문항 수·마지막 접속 시각을 남긴다. 현재 답(liveAnswers)은 바뀐
// 경우에만 같이 쓴다(문항당 5,000자까지). 제출 뒤에는 쓰지 않는다.
let _liveFilled = 0, _liveTimer = null, _liveDebounce = null, _liveLastJson = '';
function liveAnswerText(q, i) {
if (q.type === 'code') {
  const cm = cmInstances[i];
  return cm ? cm.getValue() : (ST.codeAnswers[i]?.code || '');
}
const v = ST.answers[i]?.value;
if (v === undefined || v === null) return '';
if (q.type === 'mc') {
  const opt = getOptions(q)[v];
  return `${Number(v) + 1}번${opt != null ? ' — ' + String(opt) : ''}`;
}
return String(v);
}
async function pushLive() {
if (ST.submitted || !ST.currentAssignment || !ST.questions.length) return;
const live = {};
ST.questions.forEach((q, i) => { live[q.id || ('q' + i)] = liveAnswerText(q, i).slice(0, 5000); });
const json = JSON.stringify(live);
const data = { answeredCount: _liveFilled, lastSeenAt: serverTimestamp() };
if (json !== _liveLastJson) data.liveAnswers = live;
try {
  await setDoc(doc(db, 'exam_progress', `${ST.currentAssignment.asId}_${SESSION.id}`), data, { merge: true });
  if (data.liveAnswers) _liveLastJson = json;
} catch (e) {}
}
function scheduleLiveSync() {
if (ST.submitted || !ST.currentAssignment || _liveDebounce) return;
_liveDebounce = setTimeout(() => { _liveDebounce = null; pushLive(); }, 10000);
}
export function startLiveSync() {
stopLiveSync();
_liveLastJson = '';
pushLive();
_liveTimer = setInterval(pushLive, 30000);
}
function stopLiveSync() {
clearInterval(_liveTimer); _liveTimer = null;
clearTimeout(_liveDebounce); _liveDebounce = null;
}

// ── 답안 임시저장 (이 기기 localStorage) ──
// 답안은 제출 전까지 메모리에만 있어서, 제출이 실패한 채 탭을 닫거나
// 새로고침하면 전부 사라졌다. 입력할 때마다 기기에 저장해 두고, 다시
// 입장하면 복원한다. 문제 구성이 바뀌었으면(문제 id 목록 불일치) 복원하지
// 않는다 — 번호가 밀려 엉뚱한 문제에 답이 들어가는 걸 막기 위해.
function draftKey() {
return ST.currentAssignment && SESSION.id ? `exam_draft_${ST.currentAssignment.asId}_${SESSION.id}` : null;
}
function draftQIds() { return ST.questions.map(q => q.id).join(','); }
let _draftT = null;
function scheduleDraftSave() {
clearTimeout(_draftT);
_draftT = setTimeout(() => {
  const k = draftKey();
  if (!k || ST.submitted) return;
  try { localStorage.setItem(k, JSON.stringify({ qIds: draftQIds(), answers: ST.answers, codeAnswers: ST.codeAnswers, savedAt: Date.now() })); } catch {}
}, 400);
}
export function loadDraft() {
const k = draftKey();
if (!k) return;
try {
  const d = JSON.parse(localStorage.getItem(k) || 'null');
  if (!d || d.qIds !== draftQIds()) return;
  if (d.answers) ST.answers = d.answers;
  if (d.codeAnswers) ST.codeAnswers = d.codeAnswers;
} catch {}
}
function clearDraft() {
clearTimeout(_draftT);
const k = draftKey();
if (k) try { localStorage.removeItem(k); } catch {}
}

// ── 코드 실행 (서버에서 돌린다 — 위 runPythonRemote 설명 참고) ──
window.runCode = async (idx) => {
if (ST.codeRunning) return;
const cm = cmInstances[idx];
const resultEl = document.getElementById(`runResult_${idx}`);
const btn = document.getElementById(`runBtn_${idx}`);
const code = cm ? cm.getValue() : (document.getElementById(`code_${idx}`)?.value || '');
const stdinVal = document.getElementById(`stdin_${idx}`)?.value || '';
ST.codeRunning = true;
btn.innerText = UI[ST.currentLang].running;
btn.disabled = true;
resultEl.style.display = 'block';
resultEl.className = 'run-result';
resultEl.innerText = UI[ST.currentLang].running;
try {
  const { stdout, stderr, timedOut } = await runPythonRemote(code, stdinVal);
  if (stderr) {
    resultEl.className = 'run-result error';
    resultEl.innerText = timedOut ? (stdout || '') + '\n' + UI[ST.currentLang].runErr + 'timeout' : stderr;
  } else {
    resultEl.className = 'run-result ok';
    resultEl.innerText = stdout || UI[ST.currentLang].noOutput;
  }
  saveCode(idx, code);
} catch(e) {
  resultEl.className = 'run-result error';
  // 실행 서버가 붐빔(학생 코드 잘못 아님) — 서버가 이미 두 번 다시 돌려 봤다
  resultEl.innerText = e.busy ? UI[ST.currentLang].runBusy : UI[ST.currentLang].runErr + e.message;
}
ST.codeRunning = false;
btn.innerText = UI[ST.currentLang].run + ' ▶';
btn.disabled = false;
};

// ── 제출 ──
window.submitExam = async (isAuto = false) => {
if (ST.submitted) return;
if (!isAuto) {
  const unanswered = ST.questions.filter((q, i) => {
    if (q.type === 'mc') return ST.answers[i]?.value === undefined;
    if (q.type === 'sa') return !ST.answers[i]?.value?.trim();
    if (q.type === 'essay') {
      const val = ST.answers[i]?.value?.trim() || '';
      return !val || (q.minLen > 0 && val.length < q.minLen);
    }
    if (q.type === 'code') return !ST.codeAnswers[i]?.code?.trim();
    return false;
  });
  if (unanswered.length > 0) {
    const msg = { ko: `${unanswered.length}문항이 미답입니다. 제출하시겠습니까?`, zh: `${unanswered.length}题未作答，确定提交？`, ru: `${unanswered.length} вопросов без ответа. Отправить?`, en: `${unanswered.length} question(s) unanswered. Submit anyway?` };
    ST._dialogOpen = true;
    const okGo = confirm(msg[ST.currentLang] || msg.ko);
    setTimeout(() => { ST._dialogOpen = false; }, 300);
    if (!okGo) return;
  }
}
ST.submitted = true;
closeKeyboard();
clearInterval(ST.timerInterval);
document.getElementById('timerBadge').classList.add('hidden');
showLoading(true);

let payload = [];
try {
  // 채점은 서버(/api/exam)에서 한다 — 정답은 exam_answers(관리자 전용)에만
  // 있고, 여기서는 답안만 모아서 보낸다. 답안마다 문항 ID(qId)를 붙여서,
  // 푸는 사이 선생님이 문항 순서를 바꿔도 답이 맞는 문항에 채점되게 한다.
  payload = ST.questions.map((q, i) => {
    if (q.type === 'code') {
      const cm = cmInstances[i];
      return { qId: q.id, qIdx: i, value: cm ? cm.getValue() : (ST.codeAnswers[i]?.code || '') };
    }
    return { qId: q.id, qIdx: i, value: ST.answers[i]?.value ?? '' };
  });

  let graded;
  try {
    graded = await examApi('submit', { asId: ST.currentAssignment.asId, answers: payload });
  } catch (e) {
    // 이미 제출된 시험(다른 기기에서 냈거나 선생님이 보관 답안을 반영함) —
    // 재시도할 일이 아니므로 임시저장을 지우고 결과 화면으로 보낸다.
    if (e.status !== 409) throw e;
    showLoading(false);
    stopLiveSync();
    clearDraft();
    alert(e.message);
    await showMyResult(ST.currentAssignment.asId);
    return;
  }

  const totalScore = graded.totalScore || 0;
  const totalPoints = graded.totalPoints || 0;
  const resultItems = (graded.items || []).map(r => ({
    qIdx: r.qIdx || 0,
    type: r.type,
    title: r.title || getQTitle(ST.questions[r.qIdx] || {}),
    value: r.value || '',
    score: r.score || 0,
    maxScore: r.maxScore || 0,
    feedback: localizeFeedback(r.feedback, ST.questions[r.qIdx]),
  }));
  // exam_results와 exam_progress(점수·제출상태)는 서버가 이미 기록했다.
  clearDraft();
  stopLiveSync();

  showLoading(false);
  // 서술형·단답형은 선생님이 직접 채점하므로, 하나라도 있으면 아직 최종
  // 점수가 아니다 — 학생이 "틀렸다"고 오해하지 않게 점수 화면을 안 띄운다.
  const needsManual = typeof graded.needsManual === 'boolean' ? graded.needsManual : ST.questions.some(q => q.type === 'essay' || q.type === 'sa');
  if (needsManual) showPendingResult();
  else showResult(totalScore, totalPoints, resultItems, graded.answersHidden);
} catch(e) {
  showLoading(false);
  ST.submitted = false;
  scheduleDraftSave();
  // 채점 서버가 실패해도 답안은 선생님이 볼 수 있게 서버에 보관한다 —
  // admin 결과 화면에서 "보관 답안 반영"으로 제출 처리할 수 있다.
  // (exam_progress는 제출 전 상태에선 학생이 쓸 수 있고, 점수 필드는 안 건드린다.)
  let kept = false;
  if (payload.length && ST.currentAssignment) {
    try {
      await setDoc(doc(db, 'exam_progress', `${ST.currentAssignment.asId}_${SESSION.id}`), {
        pendingAnswers: payload, pendingAt: serverTimestamp(), submitError: String(e.message || '').slice(0, 500),
      }, { merge: true });
      kept = true;
    } catch (e2) { console.error('pendingAnswers 저장 실패:', e2); }
  }
  ST._dialogOpen = true;
  alert(UI[ST.currentLang].submitErr + e.message + '\n\n' + (kept ? UI[ST.currentLang].pendingKept : UI[ST.currentLang].draftKept));
  setTimeout(() => { ST._dialogOpen = false; }, 300);
}
};

// 서술형이 포함된 시험 제출 직후 — 아직 최종 점수가 아니므로 정오답/점수
// 화면 대신 제출 확인만 보여준다. 최종 점수는 선생님이 admin.html에서
// 채점을 마친 뒤에 확인할 수 있다.
export function showPendingResult() {
['step0','step2'].forEach(id => document.getElementById(id)?.classList.add('hidden'));
document.getElementById('step3').classList.remove('hidden');
document.getElementById('timerBadge').classList.add('hidden');
const t = UI[ST.currentLang];
document.getElementById('resultScore').innerText = '';
document.getElementById('resultTotal').innerText = '';
document.getElementById('resultEmoji').innerHTML = '<svg width="46" height="46"><use href="#ic-check"/></svg>';
document.getElementById('resultDetails').innerHTML = `<div style="text-align:center;padding:20px 10px;color:var(--sub);font-size:0.95rem;line-height:1.7;white-space:pre-line;">${t.pendingResultMsg}</div>`;
window.scrollTo({ top: 0, behavior: 'smooth' });
}

// 점수가 시험 점수 확인으로 넘어간 시험 — 점수 대신 안내·링크와 내가 쓴 답만
export function showLinkedResult(items) {
showPendingResult();
const t = UI[ST.currentLang];
const ans = items.filter(it => String(it.value || '').trim()).map(it => `<div style="text-align:left;margin-top:10px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;">
    <div style="font-size:0.8rem;color:var(--sub);margin-bottom:4px;">${escHtml(it.title || `Q${(it.qIdx||0)+1}`)}</div>
    <div style="white-space:pre-wrap;word-break:break-word;font-size:0.92rem;">${escHtml(it.value)}</div></div>`).join('');
document.getElementById('resultDetails').innerHTML = `<div style="text-align:center;padding:16px 10px;color:var(--sub);font-size:0.95rem;line-height:1.7;white-space:pre-line;">${escHtml(t.scoreLinkedMsg)}</div>
  <div style="text-align:center;"><a class="btn accent" href="score.html" style="display:inline-block;text-decoration:none;">${escHtml(t.scoreLinkedBtn)}</a></div>
  ${ans ? `<div style="margin-top:18px;font-weight:800;font-size:0.9rem;">${escHtml(t.myAnswers)}</div>${ans}` : ''}`;
}

export function showResult(score, total, items, answersHidden = false) {
['step0','step2'].forEach(id => document.getElementById(id)?.classList.add('hidden'));
document.getElementById('step3').classList.remove('hidden');
document.getElementById('timerBadge').classList.add('hidden');
const pct = total > 0 ? Math.round(score / total * 100) : 0;
const t = UI[ST.currentLang];
document.getElementById('resultScore').innerText = score;
const rtEl = document.getElementById('resultTotal');
rtEl.innerText = `/ ${total}${t.pts2} (${pct}${t.pct})`;
rtEl.dataset.score = score; rtEl.dataset.total = total;
document.getElementById('resultEmoji').innerHTML = pct >= 90 ? '<svg width="46" height="46"><use href="#ic-trophy"/></svg>' : pct >= 70 ? '<svg width="46" height="46"><use href="#ic-star"/></svg>' : pct >= 50 ? '<svg width="46" height="46"><use href="#ic-book"/></svg>' : '<svg width="46" height="46"><use href="#ic-flag"/></svg>';
document.getElementById('resultDetails').innerHTML = items.map(r => {
  const cls = r.score === r.maxScore ? 'ok' : r.score > 0 ? 'partial' : 'fail';
  // 정답 공개가 켜져 있으면 객관식은 내 답과 정답을 같이 보여준다.
  const circ = v => { const n = parseInt(v, 10); return Number.isNaN(n) ? String(v ?? '') : String.fromCharCode(9312 + n); };
  const mcLine = (r.type === 'mc' && r.correct != null)
    ? `<div class="r-fb">${escHtml(t.myAnswer)}: ${escHtml(r.value === '' ? '-' : circ(r.value))} · ${escHtml(t.correctIs)}: ${escHtml(circ(r.correct))}</div>` : '';
  return `<div class="r-item">
    <div class="r-q">Q${r.qIdx+1}. ${escHtml(r.title)}<div class="r-fb">${escHtml(r.feedback)}</div>${mcLine}</div>
    <div class="r-score ${cls}">${r.score}/${r.maxScore}${t.pts2}</div>
  </div>`;
}).join('') + (answersHidden ? `<div class="r-fb" style="text-align:center;margin-top:14px;">${escHtml(t.answersLater)}</div>` : '');
window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── 초기화 ──
export function init() {
setLang(ST.currentLang);
}
// ── 러시아어 가상키보드 ──
// 러시아어로 시험을 볼 때 단답형·서술형 칸을 누르면 화면 아래에 러시아어 자판이 뜬다
// (ohdlet 과 같은 자판). 글자를 하나씩 넣고 input 이벤트를 보내므로 답 저장·글자 수
// 세기가 직접 타이핑과 똑같이 돈다(붙여넣기가 아니라 막히지 않는다). 폰(768px 미만)은
// 기기 자판을 쓰므로 띄우지 않는다.
const RU_ROWS = [
['й','ц','у','к','е','н','г','ш','щ','з','х','ъ'],
['ф','ы','в','а','п','р','о','л','д','ж','э'],
['shift','я','ч','с','м','и','т','ь','б','ю','⌫'],
['space','enter'],
];
let kbShift = false;
let kbTarget = null;
export function buildKeyboard() {
const md = 'onmousedown="event.preventDefault()"';
document.getElementById('kbRows').innerHTML = RU_ROWS.map(row => `<div class="kb-row">${row.map(k => {
  if (k === 'shift') return `<button class="kb-key wide" id="kb-shift" ${md} onclick="kbToggleShift()">⇧ Shift</button>`;
  if (k === '⌫') return `<button class="kb-key wide" ${md} onclick="kbBackspace()">⌫</button>`;
  if (k === 'space') return `<button class="kb-key space" ${md} onclick="kbInsert(' ')">Space</button>`;
  if (k === 'enter') return `<button class="kb-key wide" ${md} onclick="kbInsert('\\n')">↵</button>`;
  return `<button class="kb-key" ${md} onclick="kbInsert('${k}')">${k}</button>`;
}).join('')}</div>`).join('');
}
export function kbToggleShift() {
kbShift = !kbShift;
document.getElementById('kb-shift')?.classList.toggle('shift-active', kbShift);
document.querySelectorAll('#kbRows .kb-key:not(.wide):not(.space)').forEach(btn => {
  const ch = btn.innerText;
  if (ch.length === 1) btn.innerText = kbShift ? ch.toUpperCase() : ch.toLowerCase();
});
}
function kbEdit(fn) {
if (!kbTarget || !document.body.contains(kbTarget)) { closeKeyboard(); return; }
fn(kbTarget);
kbTarget.dispatchEvent(new Event('input', { bubbles: true }));
}
export function kbInsert(ch) {
kbEdit(el => {
  const val = kbShift && ch.length === 1 ? ch.toUpperCase() : ch;
  const start = el.selectionStart, end = el.selectionEnd;
  if (el.maxLength > 0 && el.value.length - (end - start) + val.length > el.maxLength) return;
  el.value = el.value.slice(0, start) + val + el.value.slice(end);
  el.selectionStart = el.selectionEnd = start + val.length;
});
if (kbShift && ch.length === 1) kbToggleShift();
}
export function kbBackspace() {
kbEdit(el => {
  const start = el.selectionStart, end = el.selectionEnd;
  if (start === end && start > 0) {
    el.value = el.value.slice(0, start - 1) + el.value.slice(start);
    el.selectionStart = el.selectionEnd = start - 1;
  } else if (start !== end) {
    el.value = el.value.slice(0, start) + el.value.slice(end);
    el.selectionStart = el.selectionEnd = start;
  }
});
}
export function openKeyboard(el) {
if (window.innerWidth < 768) return;
kbTarget = el;
document.getElementById('ruKeyboard').classList.add('show');
document.body.classList.add('kb-open');
}
export function closeKeyboard() {
document.getElementById('ruKeyboard').classList.remove('show');
document.body.classList.remove('kb-open');
kbTarget = null;
}

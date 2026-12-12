// 학생 시험 — 시험 서버·목록·이탈 감지·타이머·입장·문제 그리기. exam.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db, auth } from './firebase-config.js';
import { escHtml } from './escape.js';
import { doc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { authReady } from './session.js';
import { ST } from './exam-state.js?v=202612120003';
import { SESSION, UI, cmInstances, driveFileId, examImgSrc, examTitleOf, showLoading, updateExamHead } from './exam-core.js?v=202612120003';
import { init, loadDraft, showLinkedResult, showPendingResult, showResult, startLiveSync, updateProgress } from './exam-submit.js?v=202612120003';

// ── 시험 서버(/api/exam) ──
// 배정·문항·결과는 Firestore에서 직접 읽지 않고 서버를 거친다 — 서버가
// 열림(ON)·응시 대상·입장 코드를 확인하고, 시험이 닫히기 전에는 정답을
// 가린다(functions/api/exam.js 설명 참고). 본인 확인용으로 로그인 토큰을 보낸다.
// 실패하면 Error를 던지고, 서버가 준 HTTP 상태는 err.status에 붙인다.
// err.transient: 네트워크·서버 쪽 일시 오류(학생이 다시 시도하면 될 수 있는 것).
// 읽기성 요청(list/start/result)은 일시 오류면 한 번 조용히 다시 시도한다 — 한
// 교실이 동시에 입장할 때 학교 와이파이가 순간 끊기는 일이 잦다. start는 다시
// 불러도 시작 시각이 바뀌지 않으니 안전하다. submit은 다시 보내지 않는다.
export async function examApi(action, extra = {}, retried = false) {
await authReady();
const user = auth.currentUser;
if (!user) throw new Error(UI[ST.currentLang].sessionExpired);
let res, data;
try {
  res = await fetch('/api/exam', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, idToken: await user.getIdToken(), studentDocId: SESSION.id, lang: ST.currentLang, ...extra }),
  });
  data = await res.json().catch(() => ({}));
} catch (netErr) {
  // fetch 자체 실패("Failed to fetch") 또는 토큰 갱신 실패 — 연결 문제다.
  console.error('exam api network:', action, netErr);
  if (!retried && action !== 'submit') { await new Promise(r => setTimeout(r, 1500)); return examApi(action, extra, true); }
  const err = new Error(UI[ST.currentLang].netErr);
  err.transient = true; err.detail = String(netErr?.message || netErr);
  throw err;
}
if (!res.ok || data.error) {
  if (data.detail) console.error('exam api:', action, data.detail);
  // 서버가 200 + error로 준 건 내부 오류(설정·Firestore 실패)다. 4xx는 입장
  // 거부·이미 제출 같은 정상 응답이라 다시 시도할 일이 아니다.
  const transient = res.status >= 500 || (res.ok && !!data.error);
  if (transient && !retried && action !== 'submit') { await new Promise(r => setTimeout(r, 1500)); return examApi(action, extra, true); }
  const err = new Error((data.error || (transient ? UI[ST.currentLang].netErr : `HTTP ${res.status}`)) + (data.detail ? `\n[${data.detail}]` : ''));
  err.status = res.status; err.transient = transient; err.detail = data.detail || `HTTP ${res.status}`;
  throw err;
}
return data;
}

// ── 내 시험 목록 로드 (step0) ──
window.loadMyExams = loadMyExams;
export async function loadMyExams() {
const area = document.getElementById('examListArea');
area.innerHTML = `<div style="color:var(--sub);font-size:0.85rem;">${UI[ST.currentLang].loading}</div>`;
try {
  const { exams } = await examApi('list');
  if (!exams.length) {
    area.innerHTML = `<div style="color:var(--sub);font-size:0.85rem;text-align:center;padding:12px;">${UI[ST.currentLang].noExams}</div>`;
    return;
  }
  const t = UI[ST.currentLang];
  area.innerHTML = exams.map(a => {
    const prog = a.progress;
    const isDone = prog?.status === 'submitted';
    // 선생님이 직접 채점할 문항이 남아 있으면 점수를 아직 보여주지 않는다.
    const pendingGrade = isDone && prog.needsManual === true;
    // asId는 서버가 문서 ID 형식([A-Za-z0-9_-])만 쓰지만, onclick 문자열 안에
    // 들어가므로 JSON으로 감싸고 속성값으로 이스케이프한다.
    const idArg = escHtml(JSON.stringify(a.asId));
    const gradeStr = ST.currentLang === 'ko' ? `${SESSION.grade}학년 ${SESSION.cls}반 ${t.target}` : ST.currentLang === 'zh' ? `${SESSION.grade}${t.gradeUnit}${SESSION.cls}${t.classUnit} ${t.target}` : ST.currentLang === 'ru' ? `${SESSION.grade} ${t.gradeUnit} ${SESSION.cls} ${t.classUnit} ${t.target}` : `Grade ${SESSION.grade} Class ${SESSION.cls} ${t.target}`;
    return `<div style="border:1px solid var(--border);border-radius:12px;padding:14px 16px;margin-bottom:10px;">
      <div style="font-weight:700;font-size:0.97rem;margin-bottom:2px;">${escHtml(examTitleOf(a))}</div>
      <div style="font-size:0.78rem;color:var(--sub);margin-bottom:10px;">${escHtml(gradeStr)}</div>
      ${isDone
        ? `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
             <span style="color:#22c55e;font-weight:800;font-size:0.9rem;display:inline-flex;align-items:center;gap:4px;"><svg width="13" height="13"><use href="#ic-check"/></svg>${t.submitted}</span>
             <span style="color:var(--sub);font-size:0.85rem;">${pendingGrade ? (t.gradingPending || '채점 중') : prog.scoreLinked ? `<a href="score.html" style="color:var(--accent);font-weight:700;">${escHtml(t.scoreLinkedShort)}</a>` : `${prog.totalScore??'?'} / ${prog.totalPoints??'?'}${t.pts}`}</span>
             <button class="btn ghost sm" onclick="showMyResult(${idArg})" style="margin-left:auto;">${t.viewResult}</button>
           </div>`
        : !a.needsCode
          ? `<button class="btn accent sm" onclick="enterExamWithCode(${idArg},'')" style="white-space:nowrap;">${t.enterBtn}</button>
             <div id="err_${escHtml(a.asId)}" style="color:#ef4444;font-size:0.8rem;margin-top:6px;min-height:16px;"></div>`
          : `<div style="display:flex;gap:8px;align-items:center;">
             <input class="inp" id="code_${escHtml(a.asId)}" placeholder="${t.codeLabel}"
               style="flex:1;text-transform:uppercase;letter-spacing:0.1em;font-weight:700;font-size:0.9rem;"
               oninput="this.value=this.value.toUpperCase()"
               onkeydown="if(event.key==='Enter')enterExamWithCode(${idArg},this.value)">
             <button class="btn accent sm" onclick="enterExamWithCode(${idArg},document.getElementById('code_'+${idArg}).value)" style="white-space:nowrap;">${t.enterBtn}</button>
           </div>
           <div id="err_${escHtml(a.asId)}" style="color:#ef4444;font-size:0.8rem;margin-top:6px;min-height:16px;"></div>`
      }
    </div>`;
  }).join('');
} catch(e) {
  area.innerHTML = `<div style="color:#ef4444;font-size:0.82rem;white-space:pre-wrap;">${escHtml(e.message)}</div>
    <button class="btn sm" style="margin-top:10px;" onclick="loadMyExams()">${UI[ST.currentLang].retry}</button>`;
}
}

window.showMyResult = async (asId) => {
showLoading(true);
try {
  const r = await examApi('result', { asId });
  showLoading(false);
  if (r.pending) { showPendingResult(); return; }
  if (r.scoreLinked) { showLinkedResult(r.items || []); return; }
  const resultItems = (r.items || []).map(it => ({
    qIdx: it.qIdx||0, type: it.type, title: it.title||`Q${(it.qIdx||0)+1}`,
    value: it.value||'', score: it.score||0, maxScore: it.maxScore||0,
    feedback: localizeFeedback(it.feedback, { type: it.type }), correct: it.correct,
  }));
  showResult(r.totalScore||0, r.totalPoints||0, resultItems, r.answersHidden);
} catch(e) { showLoading(false); alert(UI[ST.currentLang].errPrefix+e.message); }
};

// ── 탭 이탈 감지 (탭 전환/최소화 + 창이 안 가려져도 포커스만 빠져나가는 경우까지) ──
// blur와 visibilitychange가 같은 이탈에 대해 동시에 발생할 수 있으므로
// isAway 플래그로 한 번의 이탈은 한 번만 카운트한다.
// 이탈은 1회부터 그대로 카운트해서 학생 화면에 보여준다 — 학생이 숫자를 보고
// 스스로 조심하게 하려는 목적. "1회 정도는 오차범위로 봐준다"는 채점 시
// 선생님이 직접 판단할 몫이라 코드에서 임의로 깎지 않는다.
let isAway = false;
function handleLeave() {
if (isAway || ST.submitted || ST._dialogOpen || ST.questions.length === 0) return;
isAway = true;
ST.alertCount++;
document.getElementById('alertCount').innerText = ST.alertCount;
updateAlertCount();
showAlertBanner();
}
function handleReturn() { isAway = false; }

document.addEventListener('visibilitychange', () => {
if (document.hidden) handleLeave(); else handleReturn();
});
window.addEventListener('blur', handleLeave);
window.addEventListener('focus', handleReturn);

function showBanner(html) {
const b = document.getElementById('alertBanner');
b.innerHTML = html;
b.classList.add('show');
setTimeout(() => b.classList.remove('show'), 3000);
}

function showAlertBanner() {
const msgs = { ko: `화면 이탈 감지! (${ST.alertCount}회)`, zh: `检测到切换屏幕！(${ST.alertCount}次)`, ru: `Обнаружен выход! (${ST.alertCount} раз)`, en: `Tab switch detected! (${ST.alertCount}×)` };
showBanner('<svg width="14" height="14" style="vertical-align:-2px;margin-right:4px;"><use href="#ic-alert"/></svg>' + (msgs[ST.currentLang] || msgs.ko));
}

async function updateAlertCount() {
if (!ST.currentAssignment) return;
try {
  const ref = doc(db, 'exam_progress', `${ST.currentAssignment.asId}_${SESSION.id}`);
  await setDoc(ref, { alertCount: ST.alertCount }, { merge: true });
} catch(e) {}
}

// ── 붙여넣기/드래그드롭 차단 ──
// 시험 답 칸(단답형·서술형)은 길이와 상관없이 붙여넣기·끌어다 놓기를 막는다 —
// 직접 타이핑만. (예전엔 100자 이상만 막았다.) 코딩 에디터(CodeMirror 6)는
// initCodeEditors()에서 편집기 상자에 paste·drop 을 먼저 잡아 blockCodePaste로 막는다.
window.guardBulkInput = (event, idx) => {
event.preventDefault();
ST.pasteBlockCount++;
const el = document.getElementById('pasteBlockCountEl');
if (el) el.innerText = ST.pasteBlockCount;
document.getElementById('pasteBlockInfo')?.classList.remove('hidden');
updatePasteBlockCount();
const msgs = {
  ko: '답은 붙여넣을 수 없습니다. 직접 입력하세요.',
  zh: '答案不能粘贴，请直接输入。',
  ru: 'Ответ нельзя вставлять. Набирайте вручную.',
  en: "You can't paste answers. Please type them.",
};
showBanner('<svg width="14" height="14" style="vertical-align:-2px;margin-right:4px;"><use href="#ic-alert"/></svg>' + (msgs[ST.currentLang] || msgs.ko));
};

// 코드 칸 붙여넣기 차단 — 횟수는 기존 붙여넣기 차단 횟수에 같이 센다.
window.blockCodePaste = () => {
ST.pasteBlockCount++;
const el = document.getElementById('pasteBlockCountEl');
if (el) el.innerText = ST.pasteBlockCount;
document.getElementById('pasteBlockInfo')?.classList.remove('hidden');
updatePasteBlockCount();
const msgs = { ko: '코드는 붙여넣을 수 없습니다. 직접 입력하세요.', zh: '代码不能粘贴，请直接输入。', ru: 'Код нельзя вставлять. Набирайте вручную.', en: "You can't paste code. Please type it." };
showBanner('<svg width="14" height="14" style="vertical-align:-2px;margin-right:4px;"><use href="#ic-alert"/></svg>' + (msgs[ST.currentLang] || msgs.ko));
};

// 시험 중(문항이 떠 있고 아직 제출 전)에는 복사·잘라내기를 막는다 — 문제나 코드를
// 밖(AI 등)으로 가져가지 못하게. 제출 뒤나 시험 밖 화면은 그대로.
['copy', 'cut'].forEach(ev => document.addEventListener(ev, e => {
if (ST.submitted || !ST.questions.length) return;
if (!e.target?.closest?.('#questionsWrap')) return;
e.preventDefault();
}, true));
document.addEventListener('contextmenu', e => {
if (ST.submitted || !ST.questions.length) return;
if (e.target?.closest?.('#questionsWrap')) e.preventDefault();
});

async function updatePasteBlockCount() {
if (!ST.currentAssignment) return;
try {
  const ref = doc(db, 'exam_progress', `${ST.currentAssignment.asId}_${SESSION.id}`);
  await setDoc(ref, { pasteBlockCount: ST.pasteBlockCount }, { merge: true });
} catch(e) {}
}

// ── 타이머 ──
function startTimer(seconds) {
ST.remainSec = seconds;
renderTimer();
ST.timerInterval = setInterval(() => {
  ST.remainSec--;
  renderTimer();
  if (ST.remainSec <= 0) {
    clearInterval(ST.timerInterval);
    submitExam(true);
  }
}, 1000);
}

function renderTimer() {
const el = document.getElementById('timerBadge');
el.classList.remove('hidden');
const m = Math.floor(ST.remainSec / 60);
const s = ST.remainSec % 60;
el.innerText = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
if (ST.remainSec <= 60) { el.classList.remove('warning'); el.classList.add('danger'); }
else if (ST.remainSec <= 300) { el.classList.remove('danger'); el.classList.add('warning'); }
}

// ── 시험 입장 ──
// 열림(ON)·응시 대상·입장 코드·이미 제출 여부는 서버가 확인하고, 통과하면
// 시작 시각을 기록한 뒤 문항(정답 제외)을 돌려준다. 시작 시각은 "처음"
// 입장했을 때만 기록되므로 새로고침해도 제한시간이 리셋되지 않는다.
window.enterExamWithCode = async (asId, code) => {
const errEl = document.getElementById('err_' + asId);
const showErr = msg => { if (errEl) errEl.innerText = msg; else alert(msg); };
if (errEl) errEl.innerText = '';
showLoading(true);
try {
  const r = await examApi('start', { asId, code: String(code || '').trim().toUpperCase() });
  ST.questions = (r.questions || []).map((q, i) => ({ ...q, idx: i }));
  ST.currentAssignment = { asId: r.asId, duration: r.duration, form: r.form || '' };
  ST.currentExam = { title: r.title, titles: r.titles || {} };
  // 새로고침/재접속 등으로 이미 진행 중이던 시험에 재입장하는 경우, 이탈
  // 횟수를 0으로 되돌리면 안 된다 — 서버가 기존 기록의 값을 돌려준다.
  ST.alertCount = r.alertCount || 0;
  ST.pasteBlockCount = r.pasteBlockCount || 0;
  // 남은 시간은 서버 시각 기준으로 계산한다 — 서버 시각과 이 기기 시각의
  // 차이를 재서, 기기 시계가 틀려도 시간이 늘거나 줄지 않게.
  ST._clockSkewMs = r.serverNow ? r.serverNow - Date.now() : 0;
  ST._startedAtMs = Date.parse(r.startTime) || (Date.now() + ST._clockSkewMs);
  ST.answers = {}; ST.codeAnswers = {};
  loadDraft();
  showLoading(false);
  startExamUI();
} catch (e) {
  showLoading(false);
  showErr(e.message);
  // 입장 거부(코드 틀림·닫힌 시험 등)가 아닌 일시 오류는 선생님이 볼 수 있게
  // 진행 기록에 남긴다 — admin 결과 화면에 "입장 오류"로 뜬다. 예전엔 입장
  // 오류가 학생 화면에만 떴다 사라져서 무엇이 문제였는지 알 길이 없었다.
  if (e.transient) logEnterError(asId, e);
}
};
async function logEnterError(asId, e) {
try {
  await setDoc(doc(db, 'exam_progress', `${asId}_${SESSION.id}`), {
    asId, studentId: SESSION.id, name: SESSION.name, grade: SESSION.grade, class: SESSION.cls, num: SESSION.num,
    enterError: `${e.message}${e.detail ? ' — ' + e.detail : ''}`.slice(0, 500), enterErrorAt: serverTimestamp(),
    enterErrorUA: navigator.userAgent.slice(0, 200),
  }, { merge: true });
} catch (e2) { console.error('입장 오류 기록 실패:', e2); }
}

function startExamUI() {
document.getElementById('step0').classList.add('hidden');
document.getElementById('step3').classList.add('hidden');
document.getElementById('step2').classList.remove('hidden');
updateExamHead();
const alertCountEl = document.getElementById('alertCount');
if (alertCountEl) alertCountEl.innerText = ST.alertCount;
const pasteBlockCountEl = document.getElementById('pasteBlockCountEl');
if (pasteBlockCountEl) pasteBlockCountEl.innerText = ST.pasteBlockCount;
document.getElementById('pasteBlockInfo')?.classList.toggle('hidden', ST.pasteBlockCount <= 0);
renderQuestions();
if (ST.currentAssignment.duration > 0) {
  const elapsedSec = Math.floor((Date.now() + ST._clockSkewMs - ST._startedAtMs) / 1000);
  const leftSec = ST.currentAssignment.duration * 60 - Math.max(0, elapsedSec);
  if (leftSec > 0) startTimer(leftSec);
  else setTimeout(() => submitExam(true), 300); // 이미 시간이 끝난 시험에 재입장 → 저장된 답으로 바로 제출
}
updateProgress();  startLiveSync();
}

// ── 코드 실행 (서버 위임) ──
// 원래는 Pyodide(브라우저 안에서 CPython 전체를 웹어셈블리로 돌리는 방식)를
// 썼는데, 자체 호스팅까지 해봐도 "실행" 누르는 순간(=웹어셈블리 인스턴스화
// 시점) 컴퓨터에서 탭이 통째로 죽는 사례가 반복됐다 — 특정 기기가 그 정도
// 무게의 웹어셈블리를 못 버틴다는 뜻이라 브라우저 쪽에서는 근본적으로 고칠
// 수 없었다. 그래서 실행 자체를 서버(/api/run-python, Piston API 위임)로
// 옮겼다. 학생 브라우저는 코드 텍스트 하나를 보내고 결과만 받으면 되니
// 기기 성능·브라우저 종류와 완전히 무관해진다.
export async function runPythonRemote(code, stdin) {
const res = await fetch('/api/run-python', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ code, stdin }),
});
const rawText = await res.text();
let data;
try { data = JSON.parse(rawText); }
catch { throw new Error(`HTTP ${res.status} (JSON 아닌 응답: ${rawText.slice(0, 200) || '(빈 응답)'})`); }
if (!res.ok || data.error) throw Object.assign(new Error((data.error || `HTTP ${res.status}`) + (data.detail ? ` — ${data.detail}` : '')), { busy: !!data.busy });
return data; // { stdout, stderr, exitCode, signal, timedOut }
}

// ── 문제 렌더링 ──
export function renderQuestions() {
const wrap = document.getElementById('questionsWrap');
// 시험 중 언어를 바꾸면 여기서 화면을 통째로 다시 그린다. 예전엔 옛 CodeMirror가
// cmInstances에 남아 있어서 새 칸에 에디터가 안 붙었고(일반 입력칸이 됨), 거기서
// 고친 코드는 저장되지 않은 채 제출 때는 사라진 옛 에디터의 값이 나갔다.
// 지금 값을 챙겨두고 에디터 기록을 비운 뒤 다시 붙인다. stdin 입력도 같이 살린다.
const stdins = {};
ST.questions.forEach((q, i) => {
  if (q.type !== 'code') return;
  if (cmInstances[i]) ST.codeAnswers[i] = { code: cmInstances[i].getValue(), lang: 'python' };
  const si = document.getElementById(`stdin_${i}`);
  if (si) stdins[i] = si.value;
});
Object.keys(cmInstances).forEach(k => delete cmInstances[k]);
wrap.innerHTML = ST.questions.map((q, i) => renderQuestion(q, i)).join('');
Object.entries(stdins).forEach(([i, v]) => { const si = document.getElementById(`stdin_${i}`); if (si) si.value = v; });
requestAnimationFrame(() => initCodeEditors());
// 기존 답 복원
ST.questions.forEach((q, i) => {
  if (q.type === 'mc') {
    const saved = ST.answers[i]?.value;
    if (saved !== undefined) {
      document.querySelectorAll(`[name="mc_${i}"]`).forEach(r => {
        if (r.value == saved) { r.checked = true; r.closest('.mc-opt')?.classList.add('selected'); }
      });
    }
  } else if (q.type === 'sa') {
    const saved = ST.answers[i]?.value || '';
    const el = document.getElementById(`sa_${i}`);
    if (el) el.value = saved;
  } else if (q.type === 'essay') {
    const saved = ST.answers[i]?.value || '';
    const el = document.getElementById(`essay_${i}`);
    if (el) el.value = saved;
    updateEssayCounter(i);
  } else if (q.type === 'code') {
    const saved = ST.codeAnswers[i]?.code || getDefaultCode(q, ST.currentLang);
    const el = document.getElementById(`code_${i}`);
    if (el) el.value = saved;
  }
});
updateProgress();
}

export function getQTitle(q) {
if (ST.currentLang === 'zh' && q.titleZh) return q.titleZh;
if (ST.currentLang === 'ru' && q.titleRu) return q.titleRu;
if (ST.currentLang === 'en' && q.titleEn) return q.titleEn;
return q.title || '';
}
// 채점이 서버로 넘어가면서 피드백은 언어 중립적인 코드로 돌아온다
// (correct / wrong:정답 / manual / cases:3/5) — 서버는 UI 번역표를 모르기
// 때문이다. 화면에 뿌리기 직전에 현재 언어로 바꾼다. 이 변경 전에 저장된
// 결과는 이미 번역된 문장이라 코드에 안 걸리고 그대로 통과한다.
export function localizeFeedback(code, q) {
const t = UI[ST.currentLang];
const s = String(code || '');
if (!s) return '';
if (s === 'correct') return t.correct;
if (s === 'manual') return t.manualGrade;
if (s === 'wrong') return t.wrongHidden; // 시험이 닫히기 전 — 서버가 정답을 가렸다
if (s.startsWith('cases:')) return `${s.slice(6)} ${t.testPass}`;
if (s.startsWith('wrong:')) {
  const correct = s.slice(6);
  if (q && q.type === 'mc') {
    const n = parseInt(correct, 10);
    return `${t.wrong}${Number.isNaN(n) ? correct : String.fromCharCode(9312 + n)})`;
  }
  return `${t.wrong}${correct})`;
}
return s;
}
function getQContent(q) {
if (ST.currentLang === 'zh' && q.contentZh) return q.contentZh;
if (ST.currentLang === 'ru' && q.contentRu) return q.contentRu;
if (ST.currentLang === 'en' && q.contentEn) return q.contentEn;
return q.content || '';
}
export function getOptions(q) {
if (ST.currentLang === 'zh' && q.optionsZh?.length) return q.optionsZh;
if (ST.currentLang === 'ru' && q.optionsRu?.length) return q.optionsRu;
if (ST.currentLang === 'en' && q.optionsEn?.length) return q.optionsEn;
return q.options || [];
}

function getDefaultCode(q, lang) {
if (lang === 'zh' || lang === 'ru') {
  // Python only for zh/ru
  return q.boilerplate || '';
}
return q.boilerplate || '';
}

const typeLabels = { mc: { ko:'객관식', zh:'选择题', ru:'Тест', en:'MCQ' }, sa: { ko:'단답형', zh:'简答题', ru:'Ответ', en:'Short' }, essay: { ko:'서술형', zh:'论述题', ru:'Эссе', en:'Essay' }, code: { ko:'코딩', zh:'编程', ru:'Код', en:'Code' } };

// 코드 편집기: CodeMirror 6 묶음(같은 사이트 /kaka/vendor/cm-python.js — 바깥 CDN 안 씀).
// 불러오지 못하면 일반 입력칸(textarea) 그대로 — runCode/submitExam 은 textarea 값으로 폴백한다.
let cmMod = null, cmLoading = null;
async function initCodeEditors() {
if (!cmMod) {
  try { cmMod = await (cmLoading ||= import('/kaka/vendor/cm-python.js')); }
  catch (e) {
    cmLoading = null; console.error('CodeMirror script not ready yet — using plain textareas for now', e);
    if (!initCodeEditors._retries) initCodeEditors._retries = 0;
    if (initCodeEditors._retries < 10) { initCodeEditors._retries++; setTimeout(initCodeEditors, 1000); }
    return;
  }
}
ST.questions.forEach((q, i) => {
  if (q.type !== 'code') return;
  const ta = document.getElementById(`code_${i}`);
  if (!ta || cmInstances[i] || !ta.isConnected) return;
  try {
    const box = document.createElement('div');
    box.className = 'cm6'; box.id = `cm_${i}`;
    ta.after(box); ta.hidden = true;
    // 붙여넣기·끌어다 놓기는 길이와 상관없이 전부 막는다(직접 타이핑만). 편집기보다 먼저(캡처 단계) 잡는다.
    ['paste', 'drop'].forEach(ev => box.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); blockCodePaste(); }, true));
    const cm = cmMod.pyEditor(box, {
      doc: ST.codeAnswers[i]?.code || ta.value,
      onChange: v => { ta.value = v; saveCode(i, v); },
    });
    cmInstances[i] = cm;
  } catch (e) {
    console.error('CodeMirror init failed for question', i, e);
  }
});
}

function renderQuestion(q, i) {
const num = `Q${i+1}`;
const typeLabel = typeLabels[q.type]?.[ST.currentLang] || q.type;
const title = getQTitle(q);
const content = getQContent(q);
const pts = q.points || 0;
let body = '';

if (q.type === 'mc') {
  const opts = getOptions(q);
  body = `<div class="mc-options">` + opts.map((opt, oi) =>
    `<label class="mc-opt ${ST.answers[i]?.value == oi ? 'selected' : ''}" onclick="selectMC(${i},${oi})">
      <input type="radio" name="mc_${i}" value="${oi}">
      <div class="mc-bullet">${String.fromCharCode(9312+oi)}</div>
      <span>${escHtml(opt)}</span>
    </label>`
  ).join('') + `</div>`;
} else if (q.type === 'sa') {
  body = `<textarea class="inp sa-input" id="sa_${i}" rows="3" placeholder="${ST.currentLang==='zh'?'请输入答案...':ST.currentLang==='ru'?'Введите ответ...':ST.currentLang==='en'?'Enter your answer...':'답을 입력하세요...'}" oninput="saveSA(${i},this.value)" onpaste="guardBulkInput(event,${i})" ondrop="guardBulkInput(event,${i})"></textarea>`;
} else if (q.type === 'essay') {
  // 서술형은 정답을 미리 정해둘 수 없어 자동채점을 안 한다(제출 시 항상
  // "채점 대기중"으로 처리) — 선생님이 admin.html에서 직접 점수를 매긴다.
  // 최소/최대 글자수는 선생님이 문제별로 지정할 수 있다(admin.html) —
  // 최대는 maxlength로 아예 못 넘게 막고, 최소는 실시간 카운터로 미달
  // 표시만 하고(입력 자체를 막을 수 없으니) 제출 시 미답으로 취급한다.
  const minLen = q.minLen || 0;
  const maxLen = q.maxLen || 0;
  const charUnit = ST.currentLang==='zh' ? '字' : ST.currentLang==='ru' ? ' симв.' : ST.currentLang==='en' ? ' chars' : '자';
  const limitHint = [
    minLen ? (ST.currentLang==='zh'?`最少${minLen}字`:ST.currentLang==='ru'?`мин. ${minLen}`:ST.currentLang==='en'?`min ${minLen}`:`최소 ${minLen}자`) : '',
    maxLen ? (ST.currentLang==='zh'?`最多${maxLen}字`:ST.currentLang==='ru'?`макс. ${maxLen}`:ST.currentLang==='en'?`max ${maxLen}`:`최대 ${maxLen}자`) : '',
  ].filter(Boolean).join(' · ');
  body = `
    <textarea class="inp sa-input" id="essay_${i}" rows="8" ${maxLen?`maxlength="${Number(maxLen)||0}"`:''} placeholder="${ST.currentLang==='zh'?'请输入答案...':ST.currentLang==='ru'?'Введите ответ...':ST.currentLang==='en'?'Enter your answer...':'답을 입력하세요...'}" oninput="saveSA(${i},this.value);updateEssayCounter(${i})" onpaste="guardBulkInput(event,${i})" ondrop="guardBulkInput(event,${i})"></textarea>
    <div class="essay-counter" id="essayCounter_${i}" data-min="${Number(minLen)||0}"><span class="essay-counter-num">0</span>${charUnit}${limitHint?` · ${limitHint}`:''}</div>
  `;
} else if (q.type === 'code') {
  // 네 칸을 항상 보여준다 — 비어 있으면 '없음'(예: 입력이 없는 문제). 예전엔 예시가
  // 없으면 형식 설명까지 통째로 빠졌고, 있어도 한 상자에 섞여 구분이 안 됐다.
  const L = {
    ko: ['입력 형식', '출력 형식', '예시 입력', '예시 출력', '없음'],
    zh: ['输入格式', '输出格式', '输入样例', '输出样例', '无'],
    ru: ['Формат ввода', 'Формат вывода', 'Пример ввода', 'Пример вывода', 'Нет'],
    en: ['Input format', 'Output format', 'Sample input', 'Sample output', 'None'],
  }[ST.currentLang] || [];
  const [lIn, lOut, lInEx, lOutEx, lNone] = L.length ? L : ['입력 형식', '출력 형식', '예시 입력', '예시 출력', '없음'];
  const sec = (label, val, mono) => {
    const has = String(val ?? '').trim() !== '';
    const inner = mono
      ? `<pre class="${has ? '' : 'cq-none'}">${has ? escHtml(val) : lNone}</pre>`
      : `<div class="cq-sec-b${has ? '' : ' cq-none'}">${has ? escHtml(val) : lNone}</div>`;
    return `<div class="cq-sec"><div class="cq-sec-h">${label}</div>${inner}</div>`;
  };
  const tcHtml = `<div class="cq-spec">
    ${sec(lIn, q.inDesc)}
    ${sec(lOut, q.outDesc)}
    <div class="cq-ex">${sec(lInEx, q.inEx, true)}${sec(lOutEx, q.outEx, true)}</div>
  </div>`;
  body = `
    ${tcHtml}
    <div class="code-meta">
      <span style="font-size:0.82rem;font-weight:700;color:var(--sub);">Python</span>
    </div>
    <textarea class="code-editor" id="code_${i}" spellcheck="false" oninput="saveCode(${i},this.value)" onpaste="event.preventDefault();blockCodePaste()" ondrop="event.preventDefault();blockCodePaste()">${escHtml(getDefaultCode(q, ST.currentLang))}</textarea>
    <div class="stdin-box">
      <label>${UI[ST.currentLang].stdin}</label>
      <textarea class="stdin-input" id="stdin_${i}" placeholder="${UI[ST.currentLang].stdinPlaceholder}" rows="2"></textarea>
    </div>
    <button class="btn run-btn" id="runBtn_${i}" style="margin-top:8px;" onclick="runCode(${i})">
      ${UI[ST.currentLang].run} ▶
    </button>
    <div id="runResult_${i}" class="run-result" style="display:none;"></div>
  `;
}

const imgFid = driveFileId(q.imageUrl);
const imgHtml = q.imageUrl ? `<img class="q-img" src="${escHtml(examImgSrc(q.imageUrl))}" alt="" loading="lazy" referrerpolicy="no-referrer"${imgFid ? ` data-fid="${escHtml(imgFid)}" onerror="examImgFallback(this)"` : ''}>` : '';

return `<div class="q-card" id="qcard_${i}">
  <div class="q-header">
    <span class="q-num">${num} · ${escHtml(typeLabel)}</span>
    <span class="q-pts">${Number(pts) || 0}${UI[ST.currentLang].pts}</span>
  </div>
  <div class="q-title">${escHtml(title)}</div>
  ${content ? `<div class="q-content">${escHtml(content)}</div>` : ''}
  ${imgHtml}
  ${body}
</div>`;
}

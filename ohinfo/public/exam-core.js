// 학생 시험 — 세션·마이페이지·상태·유틸. exam.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { escHtml, safePhotoUrl } from './escape.js';
import { setPageTitle } from './page-title.js';
import { doc, updateDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { saveSession, loadSession, verifyStudentAuth } from './session.js';
import { changeStudentPassword, AuthError } from './student-auth.js';
import { ST } from './exam-state.js?v=202612120003';
import { loadMyExams, renderQuestions } from './exam-run.js?v=202612120003';
import { closeKeyboard } from './exam-submit.js?v=202612120003';

// 문항 이미지가 구글 드라이브 공유 링크(…/file/d/ID/view, open?id=ID)면 <img>로 바로
// 안 뜨므로 썸네일 주소로 바꿔 보여준다. 썸네일이 막히면 lh3 주소로 한 번 더 시도.
export function driveFileId(url) {
  const s = String(url || '');
  if (!/^https:\/\/(drive|docs)\.google\.com\//.test(s)) return '';
  const m = s.match(/\/d\/([\w-]{10,})|[?&]id=([\w-]{10,})/);
  return m ? (m[1] || m[2]) : '';
}
export function examImgSrc(url) {
  const id = driveFileId(url);
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w1600` : String(url || '');
}
window.examImgFallback = img => {
  if (img.dataset.fb) return;
  img.dataset.fb = '1';
  img.src = `https://lh3.googleusercontent.com/d/${img.dataset.fid}=w1600`;
};

// ── 세션 ──
export const _st = loadSession() || {};
if (!_st.id) { window.location.href = 'index.html'; }
// localStorage 세션은 브라우저에서 고칠 수 있다 — 실제 로그인 계정과
// 맞는지 뒤이어 확인하고, 안 맞으면 로그인 화면으로 돌려보낸다.
verifyStudentAuth(_st);
const _nv = v => String(v||'').replace(/학년|년급|학|반|班|кл\./g,'').trim();
export const SESSION = { id: _st.id||'', name: _st.name||'', grade: _nv(_st.grade||''), cls: _nv(_st.class||''), num: String(_st.number||''), schoolName: _st.schoolName||'' };
let _mpStudent = { ..._st }; // mutable copy for mypage updates

// ── 네비 아바타 렌더 ──
function renderAvatar(el, s) {
if (s.photoUrl) {
  el.innerHTML = `<img src="${escHtml(safePhotoUrl(s.photoUrl))}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
} else {
  el.innerText = (s.name||'?')[0];
}
}
renderAvatar(document.getElementById('navAvatar'), _mpStudent);
document.getElementById('navUserName').innerText = _mpStudent.name || '';

// ── 드롭다운 ──
window.toggleUserMenu = () => { document.getElementById('userDropdown').classList.toggle('hidden'); };
document.addEventListener('click', e => {
const nu = document.getElementById('navUser');
if (nu && !nu.contains(e.target)) document.getElementById('userDropdown').classList.add('hidden');
});

// ── 마이페이지 ──
let _mpPhotoB64 = null;
window.openMyPage = () => {
document.getElementById('userDropdown').classList.add('hidden');
_mpPhotoB64 = null;
const prev = document.getElementById('mpPhotoPreview');
if (_mpStudent.photoUrl) { prev.innerHTML = `<img src="${escHtml(safePhotoUrl(_mpStudent.photoUrl))}">`; }
else { prev.innerText = (_mpStudent.name||'?')[0]; }
['mpCurPw','mpNewPw','mpNewPw2'].forEach(id => document.getElementById(id).value = '');
const msg = document.getElementById('mpMsg'); msg.innerText = ''; msg.className = 'modal-msg';
document.getElementById('myPageOverlay').classList.remove('hidden');
};
window.closeMyPage = () => { document.getElementById('myPageOverlay').classList.add('hidden'); };
window.onPhotoChange = (input) => {
if (!input.files || !input.files[0]) return;
const reader = new FileReader();
reader.onload = e => {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    const MAX = 200; let w = img.width, h = img.height;
    if (w > h) { if (w > MAX) { h = Math.round(h*MAX/w); w = MAX; } }
    else { if (h > MAX) { w = Math.round(w*MAX/h); h = MAX; } }
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    _mpPhotoB64 = canvas.toDataURL('image/jpeg', 0.8);
    document.getElementById('mpPhotoPreview').innerHTML = `<img src="${_mpPhotoB64}">`;
  };
  img.src = e.target.result;
};
reader.readAsDataURL(input.files[0]);
};
window.saveMyPage = async () => {
const msgEl = document.getElementById('mpMsg');
msgEl.className = 'modal-msg'; msgEl.innerText = '';
const curPw = document.getElementById('mpCurPw').value;
const newPw = document.getElementById('mpNewPw').value;
const newPw2 = document.getElementById('mpNewPw2').value;
const updates = {};
if (_mpPhotoB64) updates.photoUrl = _mpPhotoB64;
const _t = UI[ST.currentLang];
let pwChange = false;
if (newPw || curPw) {
  if (!curPw) { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpCurPw+' '+(_t.mpErrCur||''); return; }
  if (newPw.length < 4) { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpErrShort; return; }
  if (newPw !== newPw2) { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpErrMatch; return; }
  pwChange = true;
}
if (!Object.keys(updates).length && !pwChange) { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpErrCur; return; }
const saveBtn = document.getElementById('mpSaveBtn'); saveBtn.disabled = true;
try {
  if (pwChange) {
    try { await changeStudentPassword(_mpStudent.id, curPw, newPw); }
    catch (ae) {
      if (ae instanceof AuthError && ae.code === 'wrong-password') { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpErrCur; saveBtn.disabled=false; return; }
      throw ae;
    }
  }
  if (Object.keys(updates).length) await updateDoc(doc(db, 'students', _mpStudent.id), updates);
  Object.assign(_mpStudent, updates);
  saveSession(_mpStudent);
  renderAvatar(document.getElementById('navAvatar'), _mpStudent);
  msgEl.className='modal-msg ok'; msgEl.innerText=_t.mpOk;
  setTimeout(() => closeMyPage(), 1300);
} catch(e) { msgEl.className='modal-msg err'; msgEl.innerText=_t.errPrefix+e.message; }
saveBtn.disabled = false;
};

// ── 상태 ──
export const cmInstances = {};

export const UI = {
ko: {
  title:'시험', sub:'선생님이 알려주신 시험 코드를 입력하세요.', codeLabel:'시험 코드', enter:'입장', back:'← 홈으로', submit:'제출하기', alertInfo:'이탈 감지', pasteBlockInfo:'붙여넣기 차단', run:'실행', running:'실행 중...', noSession:'세션이 없습니다. 먼저 로그인하세요.',
  examList:'시험 목록', loading:'불러오는 중...', noExams:'배정된 시험이 없습니다.', target:'대상', submitted:'제출완료', pts:'점', viewResult:'결과 보기', enterBtn:'입장 →',
  resultNotFound:'결과를 찾을 수 없습니다.', errPrefix:'오류: ', submitErr:'제출 오류: ',
  resultHome:'홈으로', pts2:'점', pct:'%',
  mypage:'마이페이지', home:'홈으로',
  mpTitle:'마이페이지', mpPhotoBtn:'사진 변경', mpPwLabel:'비밀번호 변경', mpCurPw:'현재 비밀번호', mpNewPw:'새 비밀번호 (4자 이상)', mpNewPw2:'새 비밀번호 확인', mpSave:'저장',
  mpErrCur:'현재 비밀번호가 맞지 않습니다.', mpErrShort:'새 비밀번호는 4자 이상이어야 합니다.', mpErrMatch:'새 비밀번호가 일치하지 않습니다.', mpOk:'저장되었습니다.',
  correct:'정답', wrong:'오답 (정답: ', wrongHidden:'오답', answersLater:'정답은 선생님이 공개하면 볼 수 있습니다.', myAnswer:'내 답', correctIs:'정답', netErr:'인터넷 연결이 불안정합니다. 잠시 후 다시 시도해 주세요.', retry:'다시 시도', testPass:'테스트케이스 통과', manualGrade:'수동 채점 필요',
  sessionExpired:'로그인이 만료되었습니다. 다시 로그인한 뒤 제출해 주세요.',
  draftKept:'작성한 답안은 이 기기에 저장되어 있습니다. 잠시 후 다시 제출하기를 눌러 주세요.',
  pendingKept:'답안은 선생님께 전달되어 보관되었습니다. 이 화면을 선생님께 보여 주세요.',
  gradingPending:'채점 중', scoreLinkedShort:'점수는 시험 점수 확인에서', scoreLinkedMsg:'채점이 끝났어요.\n점수와 문항별 사유는 [시험 점수 확인]에서 볼 수 있어요. (선생님이 반별로 공개한 뒤에 보여요)', scoreLinkedBtn:'시험 점수 확인 열기', myAnswers:'내가 쓴 답',
  pendingResultMsg:'제출이 완료되었습니다.\n서술형 문항은 선생님이 채점한 후 최종 점수를 확인할 수 있어요.',
  stdin:'표준 입력 (stdin)', stdinPlaceholder:'입력이 필요한 경우 입력 값을 넣어주세요.',
  noOutput:'(출력 없음)', runErr:'실행 오류: ', runBusy:'실행 서버가 잠시 바쁩니다. 코드 잘못이 아니니 잠시 뒤 다시 실행해 보세요.',
  gradeUnit:'학년', classUnit:'반', timesUnit:'회', qUnit:'문항', qnaTip:'정보 관련 질문이나 웹사이트 버그가 있으면 알려주세요.',
  sortNew:'최신순', sortLike:'인기순',
},
zh: {
  title:'考试', sub:'请输入老师告知的考试代码。', codeLabel:'考试代码', enter:'进入', back:'← 返回主页', submit:'提交', alertInfo:'切换检测', pasteBlockInfo:'粘贴拦截', run:'运行', running:'运行中...', noSession:'未登录。请先登录。',
  examList:'考试列表', loading:'加载中...', noExams:'没有分配的考试。', target:'对象', submitted:'已提交', pts:'分', viewResult:'查看结果', enterBtn:'进入 →',
  resultNotFound:'找不到结果。', errPrefix:'错误: ', submitErr:'提交错误: ',
  resultHome:'返回主页', pts2:'分', pct:'%',
  mypage:'我的页面', home:'返回主页',
  mpTitle:'我的页面', mpPhotoBtn:'更换照片', mpPwLabel:'修改密码', mpCurPw:'当前密码', mpNewPw:'新密码 (至少4位)', mpNewPw2:'确认新密码', mpSave:'保存',
  mpErrCur:'当前密码不正确。', mpErrShort:'新密码至少需要4位。', mpErrMatch:'两次输入的新密码不一致。', mpOk:'已保存。',
  correct:'正确', wrong:'错误 (正确答案: ', wrongHidden:'错误', answersLater:'老师公布后即可查看正确答案。', myAnswer:'我的答案', correctIs:'正确答案', netErr:'网络连接不稳定，请稍后再试。', retry:'重试', testPass:'测试用例通过', manualGrade:'需要人工评分',
  sessionExpired:'登录已过期，请重新登录后提交。',
  draftKept:'已作答的内容已保存在本设备上。请稍后再次点击提交。',
  pendingKept:'答案已保存并传给老师。请把此画面给老师看。',
  gradingPending:'评分中', scoreLinkedShort:'成绩请在“考试成绩查询”查看', scoreLinkedMsg:'批改已完成。\n成绩和各题评语请在【考试成绩查询】查看。（老师按班公开后可见）', scoreLinkedBtn:'打开考试成绩查询', myAnswers:'我的答案',
  pendingResultMsg:'提交成功。\n论述题由老师批改后即可查看最终成绩。',
  stdin:'标准输入 (stdin)', stdinPlaceholder:'如需输入，请填写输入值。',
  noOutput:'(无输出)', runErr:'运行错误: ', runBusy:'运行服务器暂时繁忙，不是代码的问题。请稍后再运行。',
  gradeUnit:'年级', classUnit:'班', timesUnit:'次', qUnit:'题', qnaTip:'有信息课相关的问题或网站错误，请告诉我们。',
  sortNew:'最新', sortLike:'热门',
},
ru: {
  title:'Тест', sub:'Введите код теста, который сообщил учитель.', codeLabel:'Код теста', enter:'Войти', back:'← На главную', submit:'Отправить', alertInfo:'Обнаружений', pasteBlockInfo:'Блок вставки', run:'Запуск', running:'Запуск...', noSession:'Сессия не найдена. Пожалуйста, войдите.',
  examList:'Список тестов', loading:'Загрузка...', noExams:'Нет назначенных тестов.', target:'для', submitted:'Сдано', pts:'б.', viewResult:'Результат', enterBtn:'Войти →',
  resultNotFound:'Результат не найден.', errPrefix:'Ошибка: ', submitErr:'Ошибка отправки: ',
  resultHome:'На главную', pts2:'б.', pct:'%',
  mypage:'Мой профиль', home:'На главную',
  mpTitle:'Мой профиль', mpPhotoBtn:'Сменить фото', mpPwLabel:'Сменить пароль', mpCurPw:'Текущий пароль', mpNewPw:'Новый пароль (мин. 4)', mpNewPw2:'Подтвердить пароль', mpSave:'Сохранить',
  mpErrCur:'Неверный текущий пароль.', mpErrShort:'Новый пароль должен быть не менее 4 символов.', mpErrMatch:'Пароли не совпадают.', mpOk:'Сохранено.',
  correct:'Правильно', wrong:'Неверно (ответ: ', wrongHidden:'Неверно', answersLater:'Правильные ответы появятся, когда учитель их откроет.', myAnswer:'Мой ответ', correctIs:'Ответ', netErr:'Нестабильное соединение. Повторите попытку чуть позже.', retry:'Повторить', testPass:'тест-кейс пройден', manualGrade:'Требует проверки',
  sessionExpired:'Сессия истекла. Войдите снова и отправьте работу.',
  draftKept:'Ваши ответы сохранены на этом устройстве. Попробуйте отправить ещё раз чуть позже.',
  pendingKept:'Ответы сохранены и переданы учителю. Покажите этот экран учителю.',
  gradingPending:'Проверяется', scoreLinkedShort:'Баллы — в «Проверке баллов»', scoreLinkedMsg:'Проверка завершена.\nБаллы и комментарии смотрите в разделе «Проверка баллов». (Они появятся после того, как учитель откроет их для класса)', scoreLinkedBtn:'Открыть «Проверку баллов»', myAnswers:'Мои ответы',
  pendingResultMsg:'Отправка завершена.\nОкончательный балл будет доступен после проверки эссе учителем.',
  stdin:'Стандартный ввод (stdin)', stdinPlaceholder:'Введите тестовые данные.',
  noOutput:'(нет вывода)', runErr:'Ошибка выполнения: ', runBusy:'Сервер выполнения временно занят — это не ошибка в коде. Запустите ещё раз чуть позже.',
  gradeUnit:'кл.', classUnit:'гр.', timesUnit:' раз', qUnit:' вопр.', qnaTip:'Если есть вопросы по информатике или ошибки на сайте, сообщите нам.',
  sortNew:'Новые', sortLike:'Популярные',
},
en: {
  title:'Exam', sub:'Enter the exam code provided by your teacher.', codeLabel:'Exam Code', enter:'Enter', back:'← Home', submit:'Submit', alertInfo:'Tab switches', pasteBlockInfo:'Paste blocked', run:'Run', running:'Running...', noSession:'No session found. Please log in first.',
  examList:'Exam List', loading:'Loading...', noExams:'No exams assigned.', target:'for', submitted:'Submitted', pts:'pts', viewResult:'View Result', enterBtn:'Enter →',
  resultNotFound:'Result not found.', errPrefix:'Error: ', submitErr:'Submit error: ',
  resultHome:'Home', pts2:'pts', pct:'%',
  mypage:'My Page', home:'Home',
  mpTitle:'My Page', mpPhotoBtn:'Change Photo', mpPwLabel:'Change Password', mpCurPw:'Current password', mpNewPw:'New password (min. 4)', mpNewPw2:'Confirm new password', mpSave:'Save',
  mpErrCur:'Current password is incorrect.', mpErrShort:'New password must be at least 4 characters.', mpErrMatch:'Passwords do not match.', mpOk:'Saved.',
  correct:'Correct', wrong:'Wrong (answer: ', wrongHidden:'Wrong', answersLater:'Correct answers will be shown once your teacher releases them.', myAnswer:'My answer', correctIs:'Answer', netErr:'Your connection is unstable. Please try again in a moment.', retry:'Retry', testPass:'test cases passed', manualGrade:'Manual grading required',
  sessionExpired:'Your login has expired. Please sign in again and submit.',
  draftKept:'Your answers are saved on this device. Please press Submit again in a moment.',
  pendingKept:'Your answers have been saved for your teacher. Please show this screen to your teacher.',
  gradingPending:'Grading in progress', scoreLinkedShort:'See your score in Score Check', scoreLinkedMsg:'Grading is done.\nSee your score and feedback in [Score Check]. (Visible after your teacher publishes it for your class)', scoreLinkedBtn:'Open Score Check', myAnswers:'My answers',
  pendingResultMsg:'Submission complete.\nYour final score will be available after your teacher grades the essay question(s).',
  stdin:'Standard Input (stdin)', stdinPlaceholder:'Enter test input values if needed.',
  noOutput:'(no output)', runErr:'Run error: ', runBusy:'The code runner is busy for a moment — your code is not the problem. Please run it again shortly.',
  gradeUnit:'', classUnit:'', timesUnit:'', qUnit:' questions', qnaTip:'Let us know if you have questions about the class or find a bug on the site.',
  sortNew:'Newest', sortLike:'Popular',
},
};

// ── 유틸 ──
export function showLoading(v) { document.getElementById('loadingOverlay').style.display = v ? 'flex' : 'none'; }
// 시험 시간(§8.32): 끝나는 시각까지는 홈 대신 시험 목록으로 돌아간다.
// 다른 학생 화면은 exam-lock.js가 여기로 되돌려 보낸다.
let examLock = null;
const lockOn = () => !!examLock && examLock.endAt > Date.now();
export function goHome() {
if (!lockOn()) { window.location.href = 'home.html'; return; }
if (!document.getElementById('step2').classList.contains('hidden')) return; // 푸는 중
document.getElementById('step3').classList.add('hidden');
document.getElementById('step0').classList.remove('hidden');
loadMyExams();
}
const LOCK_TXT = {
ko: t => `<b>시험 시간입니다 · ${t}까지</b><br>끝날 때까지 다른 화면은 열리지 않습니다. 제출했으면 조용히 기다려 주세요.`,
zh: t => `<b>考试时间 · 到 ${t}</b><br>结束前不能打开其他页面。提交后请安静等待。`,
ru: t => `<b>Время теста · до ${t}</b><br>До конца другие страницы не открываются. После сдачи подождите тихо.`,
en: t => `<b>Exam time · until ${t}</b><br>Other pages stay closed until then. If you have submitted, please wait quietly.`,
};
function renderLock() {
const el = document.getElementById('lockBanner'); if (!el) return;
const on = lockOn();
el.classList.toggle('hidden', !on);
const back = document.getElementById('ui-back-btn'); if (back) back.classList.toggle('hidden', on);
const rb = document.getElementById('resultHomeBtn');
if (rb) rb.textContent = on ? (UI[ST.currentLang].examList || '시험 목록') : (UI[ST.currentLang].back || '홈으로').replace(/^←\s*/, '');
if (!on) return;
const d = new Date(examLock.endAt);
const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
el.innerHTML = (LOCK_TXT[ST.currentLang] || LOCK_TXT.ko)(t);
}
async function refreshLock(fresh) {
try { const { currentLock } = await import('/exam-lock.js'); examLock = await currentLock({ fresh }); } catch { examLock = null; }
renderLock();
}
refreshLock(false);
setInterval(() => refreshLock(true), 60 * 1000);
export function toggleDark() { document.body.classList.toggle('dark'); localStorage.setItem('dark', document.body.classList.contains('dark') ? '1' : '0'); }
if (localStorage.getItem('dark') === '1') document.body.classList.add('dark');

window.toggleLangDD = () => { document.getElementById('langGlobeDD').classList.toggle('hidden'); };
window.closeLangDD = () => { document.getElementById('langGlobeDD').classList.add('hidden'); };
document.addEventListener('click', e => {
const lg = document.getElementById('langGlobe');
if (lg && !lg.contains(e.target)) closeLangDD();
});
function updateLangCheck(lang) {
['ko','zh','ru','en'].forEach(l => {
  const el = document.getElementById('lck-'+l);
  if (el) el.innerHTML = l === lang ? '<svg width="13" height="13"><use href="#ic-check"/></svg>' : '';
});
setPageTitle('exam', null, lang);
}
updateLangCheck(ST.currentLang);
localStorage.setItem('ohinfo_lang', ST.currentLang);

export function setLang(lang) {
ST.currentLang = lang;
localStorage.setItem('ohinfo_lang', lang);
if (lang !== 'ru') closeKeyboard();
updateLangCheck(lang);
applyLangUI();
if (ST.questions.length) renderQuestions();
}

function applyLangUI() {
const t = UI[ST.currentLang];
// step0 title
const t0 = document.getElementById('ui-title0'); if (t0) t0.innerText = t.examList;
const brand = document.getElementById('navBrandTitle'); if (brand) brand.innerText = t.title;
const qtip = document.querySelector('.qna-tip'); if (qtip) qtip.innerText = t.qnaTip;
const si = document.getElementById('sessionInfo'); if (si) si.innerText = `${classStr()} ${numStr(SESSION.num)} ${SESSION.name}`;
if (ST.currentExam && !document.getElementById('step2').classList.contains('hidden')) updateExamHead();
const backEl = document.getElementById('ui-back-btn'); if (backEl) backEl.innerText = t.back;
// step2
const sb = document.getElementById('ui-submit-btn'); if (sb) sb.innerText = t.submit;
const ai = document.getElementById('alertInfo');
if (ai) ai.innerHTML = `${t.alertInfo}: <b id="alertCount">${ST.alertCount}</b>${t.timesUnit}`;
const pbi = document.getElementById('pasteBlockInfo');
if (pbi) pbi.innerHTML = `${t.pasteBlockInfo}: <b id="pasteBlockCountEl">${ST.pasteBlockCount}</b>${t.timesUnit}`;
// step3 result button
const rb = document.querySelector('#step3 .btn.accent'); if (rb) rb.innerText = t.resultHome;
// nav user dropdown
const ddMy = document.querySelector('#userDropdown .user-dropdown-item:first-child'); if (ddMy) ddMy.innerHTML = `<svg width="15" height="15"><use href="#ic-user"/></svg> ${t.mypage}`;
const ddHome = document.querySelector('#userDropdown .user-dropdown-item.danger'); if (ddHome) ddHome.innerHTML = `<svg width="15" height="15"><use href="#ic-home"/></svg> ${t.home}`;
// mypage modal
const mpT = document.querySelector('#myPageOverlay .modal-title'); if (mpT) mpT.innerText = t.mpTitle;
const mpPb = document.querySelector('.btn-photo-change'); if (mpPb) mpPb.innerText = t.mpPhotoBtn;
const mpPwL = document.querySelector('.modal-section-label'); if (mpPwL) mpPwL.innerText = t.mpPwLabel;
const mpC = document.getElementById('mpCurPw'); if (mpC) mpC.placeholder = t.mpCurPw;
const mpN = document.getElementById('mpNewPw'); if (mpN) mpN.placeholder = t.mpNewPw;
const mpN2 = document.getElementById('mpNewPw2'); if (mpN2) mpN2.placeholder = t.mpNewPw2;
const mpSv = document.getElementById('mpSaveBtn'); if (mpSv) mpSv.innerText = t.mpSave;
renderLock();
// re-render exam list with new language
if (!document.getElementById('step0').classList.contains('hidden')) loadMyExams();
// result score unit
const rt = document.getElementById('resultTotal');
if (rt && rt.dataset.score !== undefined) {
  const score = parseInt(rt.dataset.score); const total = parseInt(rt.dataset.total);
  if (!isNaN(score) && !isNaN(total)) {
    const pct = total > 0 ? Math.round(score/total*100) : 0;
    rt.innerText = `/ ${total}${t.pts2} (${pct}${t.pct})`;
  }
}
}

// 학년·반·번호를 고른 언어로
function classStr() {
const t = UI[ST.currentLang];
if (ST.currentLang === 'ko') return `${SESSION.grade}학년 ${SESSION.cls}반`;
if (ST.currentLang === 'zh') return `${SESSION.grade}${t.gradeUnit}${SESSION.cls}${t.classUnit}`;
if (ST.currentLang === 'ru') return `${SESSION.grade} ${t.gradeUnit} ${SESSION.cls} ${t.classUnit}`;
return `Grade ${SESSION.grade} Class ${SESSION.cls}`;
}
function numStr(n) { return ST.currentLang === 'ko' ? `${n}번` : ST.currentLang === 'zh' ? `${n}号` : `№${n}`; }
function formStr(f) { return ST.currentLang === 'ko' ? `${f}형` : ST.currentLang === 'zh' ? `${f}卷` : ST.currentLang === 'ru' ? `вариант ${f}` : `Form ${f}`; }
// 시험 제목: 그 언어 제목이 있으면 그걸
export function examTitleOf(x) {
const tt = x?.titles || {};
return (ST.currentLang !== 'ko' && tt[ST.currentLang]) || x?.title || '';
}
export function updateExamHead() {
document.getElementById('examTitle').innerText = examTitleOf(ST.currentExam);
// 시험지 유형(A/B/C형)을 쓰는 시험이면 같이 보여준다 — 선생님이 교실에서 확인할 수 있게.
document.getElementById('examSubInfo').innerText = `${classStr()} · ${SESSION.name} · ${ST.questions.length}${UI[ST.currentLang].qUnit}${ST.currentAssignment.form ? ` · ${formStr(ST.currentAssignment.form)}` : ''}`;
}

// 세션 정보 표시
document.getElementById('sessionInfo').innerText = `${classStr()} ${numStr(SESSION.num)} ${SESSION.name}`;

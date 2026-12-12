// 학생 시험 — 시작(입구): 다른 파일이 모두 준비된 뒤에 실행되도록 시작 코드와 window 노출만 여기 둠. exam.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { doc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { authReady } from './session.js';
import { ST } from './exam-state.js?v=202612120003';
import { _st, goHome, setLang, toggleDark } from './exam-core.js?v=202612120003';
import { buildKeyboard, closeKeyboard, init, kbBackspace, kbInsert, kbToggleShift, openKeyboard } from './exam-submit.js?v=202612120003';

buildKeyboard();
document.addEventListener('focusin', e => {
const el = e.target;
if (ST.currentLang === 'ru' && !ST.submitted && el?.matches?.('textarea.sa-input')) openKeyboard(el);
});
window.kbInsert = kbInsert;
window.kbBackspace = kbBackspace;
window.kbToggleShift = kbToggleShift;
window.closeKeyboard = closeKeyboard;

init();


// window 노출
window.setLang = setLang;
window.toggleDark = toggleDark;
window.goHome = goHome;

if (_st.id) {
authReady().then(() => onSnapshot(doc(db, 'qna_threads', _st.id), snap => {
  const badge = document.getElementById('qnaBadge');
  if (badge) badge.classList.toggle('on', !!(snap.exists() && snap.data().unreadByStudent));
}, () => {}));
}

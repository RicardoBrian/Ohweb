// 선생님 구글 로그인(admin.kakainfo.com). 아이폰 홈 화면 웹앱에서는 팝업이 안 되므로 리디렉트로 하고,
// firebase-config.js 가 그때 authDomain 을 이 주소로 바꾼다(/__/auth 는 functions/__ 가 firebaseapp.com 으로 비춤).
import { auth } from './firebase-config.js';
import { GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

export function standalone() {
  try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch { return false; }
}
export function googleSignIn() {
  const p = new GoogleAuthProvider();
  return standalone() ? signInWithRedirect(auth, p) : signInWithPopup(auth, p);
}
// 리디렉트에서 돌아오면 결과를 마무리(로그인 상태는 onAuthStateChanged 가 그대로 받는다)
if (standalone()) getRedirectResult(auth).catch(e => console.warn('리디렉트 로그인', e.code || e.message));

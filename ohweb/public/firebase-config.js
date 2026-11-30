import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// 홈 화면에 추가한 웹앱(주소창 없음)으로 열렸나 — login.js 와 같은 판단
function standalone() {
  try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch { return false; }
}

const firebaseConfig = {
  apiKey: "AIzaSyB1SuaWwJgUY6SrCnmN8dmhG2cnVnGcl2s",
  // 아이폰 홈 화면 웹앱은 같은 주소로 리디렉트 로그인(/__/auth 는 functions/__ 가 firebaseapp.com 으로 비춤). 그 밖에는 그대로.
  authDomain: standalone() && /(^|\.)kakainfo\.com$/.test(location.hostname) ? location.hostname : "ohweb-93062.firebaseapp.com",
  projectId: "ohweb-93062",
  storageBucket: "ohweb-93062.firebasestorage.app",
  messagingSenderId: "1027347539839",
  appId: "1:1027347539839:web:b3b8e8a02986a6e4cb1c4a",
  measurementId: "G-6QD89WX54B"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const auth = getAuth(app);

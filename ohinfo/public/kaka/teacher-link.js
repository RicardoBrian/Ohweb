// 학생이 담당 교사의 Firebase 에 붙는다(PLATFORM-DESIGN §9.2). 아직 어느 화면도 부르지 않는다 — 첫 교사를 등록하는 날 학생 공통 스크립트(stu.js)에서 한 번 부른다.
//   linkTeacher({ studentDocId, idToken })  →  담당 교사 이메일 또는 null
// 1) 서버 /api/teacher-token 이 명렬로 담당 교사를 찾고, 그 교사 프로젝트용 커스텀 토큰을 준다(교사가 없으면 teacher:null — 내 DB 그대로).
// 2) 받으면 교사 Firebase 앱을 따로 열어 그 토큰으로 로그인하고 db.js 에 등록한다. 이후 teacherDb(이메일) 이 교사 DB 를 준다.
// 요청 수 줄이기: 같은 로그인 세션에서는 결과(교사 없음 포함)를 sessionStorage 에 두고 다시 묻지 않는다.
import { registerTeacher } from './db.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const memo = {};
const store = (typeof sessionStorage !== 'undefined') ? sessionStorage : { getItem: k => memo[k] ?? null, setItem: (k, v) => { memo[k] = v; } };

export async function linkTeacher({ studentDocId, idToken, apiBase = '', fetchImpl = fetch, load = loadFirebase }) {
  const memoKey = 'kaka_teacher_' + studentDocId;
  const hit = store.getItem(memoKey);
  if (hit === 'none') return null;
  const res = await fetchImpl(`${apiBase}/api/teacher-token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ studentDocId, idToken }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) throw new Error(body.error || '교사 연결에 실패했습니다.');
  if (!body.teacher) { store.setItem(memoKey, 'none'); return null; }
  const { email, firebase, token } = body.teacher;
  const { initializeApp, getAuth, signInWithCustomToken, getFirestore } = await load();
  const app = initializeApp(firebase, 'teacher-' + email);
  const auth = getAuth(app);
  await signInWithCustomToken(auth, token);
  registerTeacher(email, { db: getFirestore(app), auth });
  return email;
}

async function loadFirebase() {
  const [a, au, fs] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
  return { initializeApp: a.initializeApp, getAuth: au.getAuth, signInWithCustomToken: au.signInWithCustomToken, getFirestore: fs.getFirestore };
}

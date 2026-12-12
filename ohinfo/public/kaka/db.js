// 데이터 통로 한 곳(PLATFORM-DESIGN §9.3). 화면은 Firestore 를 firebase-config.js 에서 바로 꺼내지 않고 여기서 받는다.
//   rosterDb()        학생 명렬·교사 목록이 든 내 DB(ohweb-93062)
//   teacherDb(교사)   그 교사의 수업 데이터 DB(과목·차시·제출물·점수 …)
// 지금은 둘 다 같은 DB 를 준다(교사는 나 하나). 교사마다 따로 쓰는 날(§10 3단계 뒤쪽)에도 부르는 쪽은 그대로다.
// 화면의 공통 스크립트(선생님 k.js · 학생 stu.js)가 자기 origin 의 firebase-config 로 먼저 initDb 를 부른다 —
// admin.kakainfo.com 이 kakainfo.com/kaka/db.js 를 불러 써도 로그인 상태가 갈라지지 않게 이 파일은 firebase-config 를 import 하지 않는다.
let roster = null, auth = null;
const teachers = new Map(); // 교사 이메일 → { db, auth }  (교사 Firebase 를 따로 붙이면 여기에 등록)

export function initDb({ db, auth: a }) { roster = db; auth = a; }
export function rosterDb() { if (!roster) throw new Error('initDb 를 먼저 부르세요'); return roster; }
export function teacherDb(teacher) { return (teacher && teachers.get(String(teacher).toLowerCase())?.db) || rosterDb(); }
export function teacherAuth(teacher) { return (teacher && teachers.get(String(teacher).toLowerCase())?.auth) || auth; }
// 교사 Firebase 를 따로 붙일 때만 쓴다(아직 쓰는 곳 없음).
export function registerTeacher(email, handle) { teachers.set(String(email).toLowerCase(), handle); }

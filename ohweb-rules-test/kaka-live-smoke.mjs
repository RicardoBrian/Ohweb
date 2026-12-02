// 배포 뒤 점검(kaká): **실제 배포된 파일**(admin.kakainfo.com, kakainfo.com)을 브라우저로 연다.
// 로그인·DB 만 에뮬레이터로 바꾸고(firebase-config.js 바꿔치기, /api/lesson 은 이 레포 서버 코드를 에뮬레이터에 붙임) 나머지는 진짜다.
// 로컬 e2e 가 못 잡는 것(배포 누락, 캐시 헤더, 다른 도메인 모듈·CORS, 리다이렉트)을 잡으려는 것.
// 실행: npm run smoke:kaka  (배포가 끝난 뒤)
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { onRequest as lessonApi } from '../ohinfo/functions/api/lesson.js';
import { onRequest as examApi } from '../ohinfo/functions/api/exam.js';

const FB = new URL('./.fbcdn', import.meta.url).pathname;
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'students/StuA'), { name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, registered: true });
  await setDoc(doc(db, 'courses/C1'), { name: '정보', year: 2027, semester: 1, schoolName: 'S중', grade: '1', classes: ['2'], units: [{ id: 'u1', name: '파이썬' }], status: 'active' });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'C1', unitId: 'u1', order: 1, name: '첫 코드', docId: 'D1', openTo: ['2'], standards: [], updatedAt: '2027-03-02' });
  await setDoc(doc(db, 'docs/D1'), { kind: 'lesson', courseId: 'C1', lessonId: 'L1', tr: {}, blocks: [
    { id: 'p1', type: 'paragraph', data: { text: '오늘은 print 를 씁니다.' } },
    { id: 'py1', type: 'tool', data: { tool: 'python', title: '인사하기', desc: '', starter: "print('안녕')" } },
  ] });
  await setDoc(doc(db, 'student_forms/F1'), { title: '좋아하는 과목', ownerId: 'StuA', ownerName: '김학생', status: 'open', allowAnon: true, questions: [{ id: 'q1', type: 'mc', text: '어느 과목?', options: ['정보', '수학'], required: true }] });
  await setDoc(doc(db, 'classes/B1'), { name: '정보 게시판', schoolName: 'S중', grade: '1', group: '2', status: 'ON', boardLayout: 'grid', columns: [] });
  await setDoc(doc(db, 'ai_assignments/AS1'), { title: '개 고양이', schoolName: 'S중', grade: 1, class: 2, status: 'ON', kind: 'image', groupSize: 2 });
  await setDoc(doc(db, 'score_assessments/AS1'), { title: '1차 수행평가', subject: '정보', term: '2027-1', maxScore: 20, classKeys: ['S중__g1__c2'], publishedClasses: ['S중__g1__c2'], criteria: [{ label: '완성도', max: 20 }] });
  await setDoc(doc(db, 'score_results/AS1_StuA'), { assessmentId: 'AS1', studentId: 'StuA', published: true, title: '1차 수행평가', subject: '정보', score: 18, maxScore: 20, status: 'normal', items: [], deductions: [] });
  await setDoc(doc(db, 'student_form_responses/R1'), { formId: 'F1', ownerId: 'StuA', respondentId: 'anonymous', respondentName: '익명', answers: [{ question: '어느 과목?', type: 'mc', answer: '정보' }] });
});
const signUp = async (email, password) => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).localId;
await signUp('stua@ohinfo.local', 'pass99');
const adminUid = await signUp(ADMIN_EMAIL, 'adminpw1');
await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/ohweb-93062/accounts:update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: adminUid, emailVerified: true }) });

const conf = sign => `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
if (!auth.currentUser) await signInWithEmailAndPassword(auth, ${sign});`;
const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'ohweb-93062' };

// 진짜 사이트(https)에서 에뮬레이터(127.0.0.1)로 가는 요청을 막지 않게
const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
await ctx.route('**/*', async r => {
  const u = r.request().url();
  if (u === 'https://admin.kakainfo.com/firebase-config.js') return r.fulfill({ status: 200, contentType: 'text/javascript', body: conf(`'${ADMIN_EMAIL}', 'adminpw1'`) });
  if (u === 'https://kakainfo.com/firebase-config.js') return r.fulfill({ status: 200, contentType: 'text/javascript', body: conf("'stua@ohinfo.local', 'pass99'") });
  const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (g) return r.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
  const api = { 'https://kakainfo.com/api/lesson': lessonApi, 'https://kakainfo.com/api/exam': examApi }[u];
  if (api) {
    const res = await api({ request: new Request(u, { method: 'POST', headers: r.request().headers(), body: r.request().postData() }), env: apiEnv });
    return r.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  }
  if (u.includes('/api/')) return r.abort(); // 번역·코드 실행은 점검에서 부르지 않는다
  return r.continue();
});
await ctx.addInitScript(() => {
  if (location.host === 'kakainfo.com' && !localStorage.getItem('ohinfo_student')) localStorage.setItem('ohinfo_student', JSON.stringify({ id: 'StuA', name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, _loginAt: Date.now(), _exp: Date.now() + 3600000 }));
});
const page = await ctx.newPage();
let errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|cdn-cgi|세션 확인 실패/.test(m.text())) errors.push(m.text()); });
let fails = 0;
const check = async (label, url, ready) => {
  errors = [];
  const t = Date.now();
  await page.goto(url);
  const ok = await page.waitForFunction(ready, null, { timeout: 20000 }).then(() => true, () => false);
  if (process.env.SHOT) await page.screenshot({ path: path.join(process.env.SHOT, label.replace(/[^가-힣A-Za-z0-9]+/g, "-") + ".png") }).catch(() => {});   // SHOT=폴더 → 화면마다 찍기
  const bad = !ok || errors.length;
  if (bad) fails++;
  console.log(`${bad ? '❌' : '✅'} ${label} (${Date.now() - t}ms)${!ok ? ' — 화면이 안 뜸' : ''}${errors.length ? ' — ' + errors.join(' | ').slice(0, 300) : ''}`);
};

await check('선생님 오늘', 'https://admin.kakainfo.com/k/', () => document.body.textContent.includes('정보') && !document.querySelector('[aria-busy="true"]'));
await check('선생님 과목', 'https://admin.kakainfo.com/k/course.html?id=C1', () => document.querySelector('.k-lesson__title')?.textContent === '첫 코드');
await check('선생님 차시 문서', 'https://admin.kakainfo.com/k/lesson.html?id=L1', () => window.kEditor && document.querySelector('.ce-paragraph') && document.querySelector('#present svg'));
await check('선생님 학생 작업', 'https://admin.kakainfo.com/k/work.html?lesson=L1', () => document.querySelector('.who button') && document.querySelector('.sum'));
await check('학생 오늘 차시', 'https://kakainfo.com/k/', () => document.querySelector('.kd-tool__slot a'));
await check('학생 파이썬', 'https://kakainfo.com/k/py.html?lesson=L1&block=py1', () => window.kCm && kCm.getValue().includes("print('안녕')") && document.querySelector('#run svg'));
await check('학생 내 정보', 'https://kakainfo.com/k/me.html', () => document.querySelector('#pwform') && document.querySelector('#pick svg') && document.querySelector('#photo').textContent === '김');
await check('학생 질문하기', 'https://kakainfo.com/k/qna.html', () => document.querySelector('#form #send svg') && document.querySelector('.log .empty'));
await check('선생님 질문', 'https://admin.kakainfo.com/k/qna.html', () => document.querySelector('.threads') && document.querySelector('.k-header__end a[aria-current="page"]')?.getAttribute('href') === 'qna.html');
await check('선생님 도구·타이머', 'https://admin.kakainfo.com/k/timer.html', () => document.querySelector('.presets [data-min]') && document.querySelector('#run'));
await check('선생님 공지 메모', 'https://admin.kakainfo.com/k/notice.html', () => document.querySelector('#t-ko') && document.querySelector('#pick svg'));
await check('학생 내 설문지', 'https://kakainfo.com/k/forms.html#res=F1', () => document.querySelector('.fc-bar__val')?.textContent === '1 · 100%' && document.querySelector('[data-act="copy"] svg'));
await check('설문 응답(옛 formfill → k/form)', 'https://kakainfo.com/formfill?id=F1', () => location.pathname.startsWith('/k/form') && document.querySelectorAll('.k-choice').length === 2);
await check('선생님 설문지', 'https://admin.kakainfo.com/k/forms.html', () => document.querySelector('.forms [data-act="show"] svg') && document.querySelector('#lead').textContent.includes('응답 1개'));
await check('선생님 관리', 'https://admin.kakainfo.com/k/manage.html#students', () => document.querySelector('.k-table tbody tr td b')?.textContent === '김학생' && document.querySelector('.k-header__end a[aria-current="page"]')?.getAttribute('href') === 'manage.html');
await check('학생 내 점수(옛 score.html)', 'https://kakainfo.com/score.html', () => location.pathname.startsWith('/k/score') && document.querySelector('.list a .sc')?.textContent === '18 / 20');
await check('선생님 옛 시험 점수 확인 → kaká 채점', 'https://admin.kakainfo.com/score.html#a=AS1', () => location.pathname.startsWith('/k/grade') && /[?&]a=AS1/.test(location.search) && document.querySelector('#tb tr'));
await check('선생님 시험 관리(admin.html, kaká 모양)', 'https://admin.kakainfo.com/admin.html', () => document.body.classList.contains('kaka') && document.querySelector('#section-exam.active') && typeof window.saveExam === 'function' && getComputedStyle(document.querySelector('.k-header')).position === 'sticky');
await check('학생 시험(kaká 모양)', 'https://kakainfo.com/exam.html', () => document.body.classList.contains('kaka') && document.querySelector('#kLogo svg') && getComputedStyle(document.querySelector('.login-card')).borderTopWidth === '0px');
await check('선생님 정보 게시판(옛 #paddlet)', 'https://admin.kakainfo.com/admin.html#paddlet', () => location.pathname.endsWith('/k/boards') && document.querySelector('tr.g b')?.textContent === '정보 게시판' && document.querySelector('tr[data-id] .k-ibtn svg'));
await check('선생님 AI 실험실(옛 #ailab)', 'https://admin.kakainfo.com/admin.html#ailab', () => location.pathname.endsWith('/k/ailab') && document.querySelector('.k-header') && document.querySelector('#aiPane .ag-name')?.textContent.includes('개 고양이'));
await check('선생님 자리 배치(kaká 모양)', 'https://admin.kakainfo.com/seats.html', () => document.querySelector('.k-logo svg') && getComputedStyle(document.body).backgroundColor !== '' && document.body.classList.contains('kaka'));

await browser.close(); await env.cleanup();
console.log(fails ? `\n${fails}개 실패` : '\n모두 통과');
process.exit(fails ? 1 : 0);

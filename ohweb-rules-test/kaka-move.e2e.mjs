// 옛 kakainfo 화면을 kaká로 옮긴 것(PLATFORM-DESIGN §8.19) e2e — 기능을 옮길 때마다 여기에 늘린다.
// 1) 내 정보(k/me.html): 사진 바꾸기·지우기, 비밀번호 바꾸기, 체험 계정 막힘, 영어, kaká 메뉴·옛 마이페이지에서 들어가기
// 3) 교사 도구: admin k/tools.html·k/timer.html·k/notice.html, 옛 timer.html·notice.html → 새 화면 (자리 배치는 test:seats)
// 4) 설문지: 학생 k/forms.html(만들기·결과·응답 지우기·마감) · 응답 k/form.html(필수·쪽 넘기기·고치기·익명·영어·마감) · 선생님 admin k/forms.html · 옛 formlab·formfill·forms.html → 새 화면
// 5) 관리: admin k/manage.html(학생: 명단 맞춤·잠금 풀기·고치기·더하기·CSV·지우기 / 학교 / 앱 공개) · 옛 admin.html#students → 새 화면
// 6) 정보 게시판·AI 실험실: admin k/boards.html(묶음·켜고 끄기·만들기 여러 반·고치기·복사·학생 글 번역·지우기) · k/ailab.html(옛 admin-ailab.js에 kaká 모양) · 옛 admin.html#paddlet·#ailab → 새 화면
// 7) 점수: 학생 k/score.html(공개된 것만·항목·감점·메모·이의신청·영어) · 옛 score.html → 새 화면 · 선생님 score.html은 모양만 kaká(동작은 test:score)
// 9) 설명글: admin k/notes.html(노션에 남은 페이지·만들기) · 편집기 lesson.html?note=(도구 없음·공개·비밀번호) · 공개 화면 k/note.html(비밀번호·언어·없는 주소) · /api/note(초안·옛 노션 주소·메모 빼기)
// 8) 시험: 선생님 admin.html(남은 구역 = 시험 관리) 모양만 kaká — 시험·문제 만들기, 탭. 학생 exam.html 모양은 test:exam
//    과목 [평가] 탭(k/course.html#assess): 배정별 채점 현황 → [채점] = admin.html#grade=시험&as=배정
// 2) 질문하기: 학생 k/qna.html(보내기·첨부·밤 잠금·선생님 답 읽음) · 선생님 admin k/qna.html(목록·새 질문·답장·알림 끄기·?student=) · 옛 qna.html·messages.html → 새 화면
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, Timestamp, updateDoc, deleteDoc } from 'firebase/firestore';
import { onRequest as lessonApi } from '../ohinfo/functions/api/lesson.js';
import { onRequest as noteApi } from '../ohinfo/functions/api/note.js';

const ROOT = new URL('../ohinfo/public', import.meta.url).pathname;
const ADMIN_ROOT = new URL('../ohweb/public', import.meta.url).pathname;
const KAKA = new URL('../ohinfo/public/kaka', import.meta.url).pathname;
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const SHOT = process.env.SHOT_DIR;
const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'students/StuA'), { name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, registered: true });
  await setDoc(doc(db, 'students/trial-1'), { name: '체험학생', schoolName: '체험학교', grade: '1', class: '1', number: 1, registered: true });
  await setDoc(doc(db, 'courses/C1'), { name: '정보', schoolName: 'S중', grade: '1', classes: ['2'], units: [{ id: 'u1', name: '알고리즘' }], status: 'active' });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'C1', unitId: 'u1', order: 1, name: '반복문', docId: 'D1', openTo: ['2'], updatedAt: '2027-03-02' });
  await setDoc(doc(db, 'docs/D1'), { kind: 'lesson', courseId: 'C1', lessonId: 'L1', blocks: [{ id: 'b1', type: 'paragraph', data: { text: '글' } }], tr: {} });
});
const signUp = async (email, password) => fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
const signIn = async (email, password) => (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).ok;
await signUp('stua@ohinfo.local', 'pass99');
await signUp('trial-1@ohinfo.local', 'kakainfo');
await signUp('stub@ohinfo.local', 'pass99');
const adminUid = (await (await signUp(ADMIN_EMAIL, 'adminpw1')).json()).localId;
await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/ohweb-93062/accounts:update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: adminUid, emailVerified: true }) });
// 질문: 이학생(StuB)은 옛 화면에서 나눈 대화가 있다
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore(), at = m => Timestamp.fromMillis(Date.now() - m * 60000);
  await setDoc(doc(db, 'students/StuB'), { name: '이학생', schoolName: 'S중', grade: '1', class: '3', number: 4, registered: true });
  await setDoc(doc(db, 'qna_threads/StuB'), { studentName: '이학생', schoolName: 'S중', grade: '1', class: '3', number: 4, emailNotify: true, unreadByAdmin: false, unreadByStudent: false, lastMessageAt: at(60) });
  await setDoc(doc(db, 'qna_threads/StuB/messages/m1'), { sender: 'student', text: '숙제가 어디 있나요?', attachments: [{ name: 'shot.png', url: 'https://drive.google.com/file/d/IMG123/view' }], createdAt: at(62) });
  await setDoc(doc(db, 'qna_threads/StuB/messages/m2'), { sender: 'admin', text: '게시판에 있어요', attachments: [], createdAt: at(60), readAt: at(59) });
  await setDoc(doc(db, 'qna_threads/bad"id'), { studentName: '나쁜 ID', lastMessageAt: at(1) });
  // 질문 화면을 열기만 하고 보내지 않은 학생(옛 화면이 만든 빈 대화방) — 선생님 목록에 없어야 한다
  await setDoc(doc(db, 'qna_threads/StuEmpty'), { studentName: '빈학생', schoolName: 'S중', grade: '1', class: '2', number: 9, emailNotify: true, unreadByAdmin: false, unreadByStudent: false, lastMessageAt: at(0.5) });
});
const thread = async id => { for (let i = 0; ; i++) { try { return await thread1(id); } catch (e) { if (i > 3) throw e; await new Promise(r => setTimeout(r, 500)); } } };
// 테스트 쪽 Firestore 가 가끔 "offline" 으로 끊겨 다시 읽는다
const until = async f => { for (let i = 0; i < 25; i++) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)); } return false; };
const thread1 = async id => { let d; await env.withSecurityRulesDisabled(async c => { const db = c.firestore(); d = { ...(await getDoc(doc(db, 'qna_threads/' + id))).data(), msgs: (await getDocs(collection(db, `qna_threads/${id}/messages`))).docs.map(x => x.data()).sort((a, b) => a.createdAt?.toMillis() - b.createdAt?.toMillis()) }; }); return d; };
const stuDoc = async id => { let d; await env.withSecurityRulesDisabled(async c => { d = (await getDoc(doc(c.firestore(), 'students/' + id))).data(); }); return d; };

let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };

// 화면: 로그인 계정은 주소의 ?as= 로 고른다(firebase-config.js 바꿔치기)
const conf = (email, pw) => `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
if (!auth.currentUser) await signInWithEmailAndPassword(auth, '${email}', '${pw}');`;
let who = ['stua@ohinfo.local', 'pass99'];
const type = p => p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8';
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/firebase-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(conf(...who)); }
  try { const body = readFileSync(path.join(ROOT, p)); res.writeHead(200, { 'content-type': type(p) }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(8099);
const adminConf = conf(ADMIN_EMAIL, 'adminpw1');
const asrv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/firebase-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(adminConf); }
  try { const body = readFileSync(path.join(ADMIN_ROOT, p)); res.writeHead(200, { 'content-type': type(p) }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(8098);
// 시계: 질문은 한국 시간 밤 10시~아침 7시에 막힌다. 지금 시각보다 늦지 않은 낮/밤 시각을 고른다(로그인 토큰이 미래에 만든 것이 되지 않게)
const kstH = () => new Date(Date.now() + 9 * 3600000).getUTCHours();
const kstDay = () => { const d = new Date(Date.now() + 9 * 3600000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 9 * 3600000; };
const DAY = () => { const h = kstH(); return h >= 7 && h < 22 ? Date.now() : h >= 22 ? kstDay() + 14 * 3600000 : kstDay() - 10 * 3600000; };
const NIGHT = () => { const h = kstH(); return h >= 22 || h < 7 ? Date.now() : kstDay() + 6.5 * 3600000; };
const gas = []; // Apps Script(첨부 올리기·선생님 알림)에 간 요청
const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'ohweb-93062' };

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const newCtx = async (stu, lang, at) => {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: SHOT ? 2 : 1 });
  await ctx.route('**/*', async route => {
    const u = route.request().url();
    const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
    if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
    if (u.endsWith('/api/note')) {
      const res = await noteApi({ request: new Request(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: route.request().postData() }), env: apiEnv });
      return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
    }
    if (u.endsWith('/api/lesson')) {
      const res = await lessonApi({ request: new Request(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: route.request().postData() }), env: apiEnv });
      return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
    }
    const k = u.match(/^https:\/\/kakainfo\.com\/kaka\/([a-z-]+\.(css|svg|js))(?:\?v=\w+)?$/);
    if (k) return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(KAKA, k[1])) });
    if (u.startsWith('https://script.google.com/')) {
      const b = JSON.parse(route.request().postData()); gas.push(b);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b.action === 'notify' ? { ok: true } : { url: 'https://drive.google.com/file/d/UP' + gas.length + '/view' }) });
    }
    if (u.endsWith('/api/translate')) { const { texts, targetLang } = JSON.parse(route.request().postData()); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ translations: texts.map(t => ({ text: '[' + targetLang + '] ' + t })) }) }); }
    if (u.startsWith('https://drive.google.com/thumbnail')) return route.fulfill({ status: 200, contentType: 'image/png', body: png });
    if (u.startsWith('https://lh3.googleusercontent.com/d/')) return /BADLH3/.test(u) ? route.fulfill({ status: 403, body: '' }) : route.fulfill({ status: 200, contentType: 'image/png', body: png });   // BADLH3 = lh3가 막힌 경우(thumbnail로 넘어가는지)
    if (u.startsWith('https://cdn.jsdelivr.net/npm/@editorjs/') || u.startsWith('https://cdn.jsdelivr.net/npm/katex@') || u.startsWith('https://cdnjs.cloudflare.com/ajax/libs/prism/')) return route.continue(); // 설명글 편집기
    if (u.startsWith('http://localhost:8099') || u.startsWith('http://localhost:8098') || u.startsWith('http://127.0.0.1')) return route.continue();
    return route.abort();
  });
  if (at) await ctx.clock.setFixedTime(at);
  await ctx.addInitScript(([s, l]) => {
    if (s && !localStorage.getItem('ohinfo_student')) localStorage.setItem('ohinfo_student', JSON.stringify({ ...s, _loginAt: Date.now(), _exp: Date.now() + 3600000 }));
    if (l) localStorage.setItem('ohinfo_lang', l);
  }, [stu, lang]);
  return ctx;
};
const errors = [];
const watch = page => {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|세션 확인 실패/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
};
const A = { id: 'StuA', name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3 };
// 400×300 빨간 PNG
const png = Buffer.from((await (async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const p = await b.newPage();
  const u = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#c00'; x.fillRect(0, 0, 400, 300); return c.toDataURL('image/png'); });
  await b.close(); return u;
})()).split(',')[1], 'base64');

try {
  // ── 내 정보 ──
  let ctx = await newCtx(A), page = await ctx.newPage(); watch(page);
  await page.goto('http://localhost:8099/k/me.html');
  await page.waitForSelector('#pwform');
  ok('내 정보: 학교·반·번호, 이름, 사진 없으면 첫 글자', (await page.textContent('.k-page__eyebrow')).includes('S중 1학년 2반 3번') && (await page.textContent('.me__name')) === '김학생' && (await page.textContent('#photo')) === '김');
  ok('사진 없으면 지우기 버튼 없음', await page.isHidden('#del'));
  ok('아이콘 버튼에 이름(data-tip·aria-label)', await page.evaluate(() => document.querySelector('#pick').dataset.tip === '사진 바꾸기' && document.querySelector('#pick svg')));
  await page.setInputFiles('#file', { name: 'me.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => document.querySelector('#pmsg').textContent === '저장했습니다.');
  let d = await stuDoc('StuA');
  ok('사진 저장: 학생 문서 photoUrl = 긴 변 200 JPEG', d.photoUrl?.startsWith('data:image/jpeg;base64,') && await page.evaluate(() => new Promise(r => { const i = new Image(); i.onload = () => r(i.width === 200 && i.height === 150); i.src = document.querySelector('#photo img').src; })));
  ok('세션에도 사진(다른 화면 아바타용)', await page.evaluate(() => JSON.parse(localStorage.getItem('ohinfo_student')).photoUrl?.startsWith('data:image/jpeg')));
  await page.reload(); await page.waitForSelector('#photo img');
  ok('다시 열어도 사진', await page.isVisible('#del'));
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'me.png'), fullPage: true });
  await page.click('#del');
  await page.waitForFunction(() => document.querySelector('#photo').textContent === '김');
  ok('사진 지우기 → 빈 값, 첫 글자', (await stuDoc('StuA')).photoUrl === '');

  const pw = async (cur, nw, nw2) => {
    await page.fill('#cur', cur); await page.fill('#nw', nw); await page.fill('#nw2', nw2);
    await page.click('#change');
    await page.waitForFunction(() => document.querySelector('#wmsg').textContent && !document.querySelector('#change').disabled);
    return page.textContent('#wmsg');
  };
  ok('지금 비밀번호 빈칸', (await pw('', 'newpw77', 'newpw77')) === '지금 비밀번호를 쓰세요.');
  ok('새 비밀번호 짧음', (await pw('pass99', 'abc', 'abc')).includes('4자 이상'));
  ok('두 칸 다름', (await pw('pass99', 'newpw77', 'newpw78')).includes('다릅니다'));
  ok('지금 비밀번호 틀림', (await pw('wrong1', 'newpw77', 'newpw77')).includes('맞지 않습니다'));
  ok('아직 옛 비밀번호 그대로', await signIn('stua@ohinfo.local', 'pass99'));
  ok('바꾸기 → 알림, 칸 비움', (await pw('pass99', 'newpw77', 'newpw77')).includes('바꿨습니다') && (await page.inputValue('#cur')) === '');
  ok('새 비밀번호로 로그인되고 옛 것은 안 됨', await signIn('stua@ohinfo.local', 'newpw77') && !(await signIn('stua@ohinfo.local', 'pass99')));
  ok('화면 오류 없음', !errors.length, errors.join(' | '));
  await ctx.close(); who = ['stua@ohinfo.local', 'newpw77'];

  // 영어
  ctx = await newCtx(A, 'en'); page = await ctx.newPage(); watch(page);
  await page.goto('http://localhost:8099/k/me.html'); await page.waitForSelector('#pwform');
  ok('영어: 제목·칸·버튼', (await page.textContent('h1')) === 'My profile' && (await page.textContent('#pwform')).includes('Current password') && (await page.textContent('#change')) === 'Change' && (await page.textContent('.k-page__eyebrow')).includes('Grade 1, Class 2, No. 3'));
  // kaká 메뉴·아바타에서 들어가기
  await page.goto('http://localhost:8099/k/'); await page.waitForSelector('main h1');
  await page.click('#lang-btn');
  ok('kaká 언어 메뉴: 언어만(게시판·질문·내 정보·로그아웃 없음)', await page.evaluate(() => { const m = document.querySelector('.lang .k-menu'); return m.querySelectorAll('[data-lang]').length === 4 && m.querySelectorAll('button').length === 4; }));
  await page.click('#lang-btn');
  await page.click('.k-header .k-avatar');
  ok('kaká 프로필(학번) → 내 정보·로그아웃', await page.evaluate(() => [...document.querySelectorAll('.um-menu button')].map(b => b.textContent).join('|') === 'My info|Log out'));
  await page.click('.um-menu [data-um-go="me"]'); await page.waitForURL('**/k/me.html');
  ok('[내 정보] → /k/me.html', true);
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'students/StuA'), { photoUrl: PNG }, { merge: true }); });
  await page.evaluate(P => { const k = 'ohinfo_student'; const s = JSON.parse(localStorage.getItem(k)); s.photoUrl = P; localStorage.setItem(k, JSON.stringify(s)); }, PNG);
  await page.goto('http://localhost:8099/k/'); await page.waitForSelector('main h1');
  ok('사진이 있으면 학번 대신 프로필 사진', await page.evaluate(() => !!document.querySelector('.k-header .k-avatar.has-photo img')));
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'student-header.png'), fullPage: false });
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'students/StuA'), { photoUrl: '' }, { merge: true }); });
  await ctx.close();

  // 옛 첫 화면의 마이페이지 메뉴 → 새 화면
  ctx = await newCtx(A); page = await ctx.newPage(); watch(page);
  await page.goto('http://localhost:8099/home.html?stay'); await page.waitForSelector('#dropMyPage', { state: 'attached' });
  await page.evaluate(() => document.querySelector('#dropMyPage').click());
  await page.waitForURL('**/k/me.html');
  ok('옛 마이페이지 메뉴 → /k/me.html', true);
  await ctx.close();

  // 체험 계정: 사진·비밀번호 막힘
  who = ['trial-1@ohinfo.local', 'kakainfo'];
  ctx = await newCtx({ id: 'trial-1', name: '체험학생', schoolName: '체험학교', grade: '1', class: '1', number: 1 }); page = await ctx.newPage(); watch(page);
  await page.goto('http://localhost:8099/k/me.html'); await page.waitForSelector('#pwform');
  ok('체험 계정: 안내, 사진·비밀번호 칸 막힘', (await page.textContent('main')).includes('체험 계정은') && await page.isDisabled('#pick') && await page.isDisabled('#cur') && await page.isDisabled('#change'));
  await ctx.close();
  ok('화면 오류 없음(내 정보)', !errors.length, errors.join(' | '));

  // ── 질문하기 ──
  // 학생(김학생, 비밀번호는 위에서 바꿈): 처음 들어오면 빈 안내(대화방은 보낼 때 생김)
  who = ['stua@ohinfo.local', 'newpw77'];
  ctx = await newCtx(A, null, DAY()); page = await ctx.newPage(); watch(page);
  await page.goto('http://localhost:8099/k/qna.html');
  await page.waitForSelector('.log .empty');
  ok('학생 질문: 빈 대화 안내, 보내기 열림', (await page.textContent('.log')).includes('아직 대화가 없습니다') && !(await page.isDisabled('#text')) && await page.isHidden('#lock'));
  await new Promise(r => setTimeout(r, 1500));
  let th = await thread('StuA');
  ok('열기만 하면 대화방 문서를 만들지 않음', !th.studentName);
  await page.fill('#text', '반복문이 어려워요\n두 줄');
  await page.press('#text', 'Enter');
  await page.waitForFunction(() => document.querySelector('.m--me .m__text')?.textContent.includes('두 줄'));
  await page.waitForFunction(() => !document.querySelector('#send').disabled);
  th = await thread('StuA');
  ok('Enter → 보냄: messages(sender student), 대화방 새 질문 표시', th.msgs.length === 1 && th.msgs[0].sender === 'student' && th.msgs[0].text === '반복문이 어려워요\n두 줄' && th.unreadByAdmin === true && th.studentName === '김학생' && th.emailNotify === true && th.unreadByStudent === false);
  ok('선생님 알림(Apps Script notify)', gas.some(g => g.action === 'notify' && g.preview === '반복문이 어려워요\n두 줄' && g.studentName === '김학생'));
  await page.setInputFiles('#file', [{ name: 'q.png', mimeType: 'image/png', buffer: png }, { name: 'code.py', mimeType: 'text/plain', buffer: Buffer.from('print(1)') }]);
  ok('첨부 칩 2개', (await page.$$('#files .k-chip')).length === 2);
  await page.click('#files button[data-i="1"]');
  await page.setInputFiles('#file', { name: 'code.py', mimeType: 'text/plain', buffer: Buffer.from('print(1)') });
  await page.click('#send');
  await page.waitForFunction(() => document.querySelectorAll('.m--me').length === 2 && document.querySelector('.m--me:last-child .att a') && !document.querySelector('#send').disabled);
  th = await thread('StuA');
  const up = gas.filter(g => !g.action);
  ok('첨부: 드라이브로 올려 주소 저장(옛 폴더 이름 그대로)', up.length === 2 && up[0].folder === '정보질문/S중_123_김학생' && th.msgs[1].attachments.map(a => a.name).join() === 'q.png,code.py' && th.msgs[1].text === '', JSON.stringify(up.map(u => u.folder)));
  ok('첨부 그림은 lh3 직접 주소로 뜸', await page.waitForFunction(() => { const i = document.querySelector('.m--me:last-child .att img'); return i && i.complete && i.naturalWidth > 0 && i.src.startsWith('https://lh3.googleusercontent.com/d/'); }, null, { timeout: 5000 }).then(() => true, () => false));
  ok('lh3가 막히면 drive thumbnail로', await page.evaluate(async () => { const i = document.querySelector('.m--me:last-child .att img'); const c = i.cloneNode(); c.dataset.fid = 'BADLH3'; c.removeAttribute('data-fb'); document.body.append(c); c.src = 'https://lh3.googleusercontent.com/d/BADLH3=w400';
    for (let k = 0; k < 30 && !(c.complete && c.naturalWidth > 0 && c.src.includes('drive.google.com/thumbnail')); k++) await new Promise(r => setTimeout(r, 100)); const ok = c.src.includes('drive.google.com/thumbnail?id=BADLH3') && c.naturalWidth > 0; c.remove(); return ok; }));
  ok('첨부 그림은 미리 보기, 파일은 링크', await page.evaluate(() => !!document.querySelector('.m--me:last-child .att img[data-big]') && document.querySelector('.m--me:last-child .att a').textContent.includes('code.py')));
  ok('보낸 뒤 칸·칩 비움', (await page.inputValue('#text')) === '' && !(await page.$$('#files .k-chip')).length);

  // 선생님
  const actx = await newCtx(A); const ap = await actx.newPage(); watch(ap);
  await ap.goto('http://localhost:8098/k/qna.html');
  await ap.waitForFunction(() => document.querySelectorAll('.threads button').length === 2);
  ok('선생님: 최근 대화 먼저, 이상한 ID·질문 없는 빈 대화방은 뺌', (await ap.$$eval('.th__name', e => e.map(x => x.textContent))).join() === '김학생새 질문,이학생');
  ok('선생님: 새 질문 수·머리글 질문 아이콘에 불', (await ap.textContent('#sum')) === '대화 2개, 안 읽은 질문 1개' && (await ap.title()).startsWith('(1)') && await ap.evaluate(() => document.querySelector('.k-header__end a[aria-current="page"]')?.getAttribute('href') === 'qna.html'));
  await ap.check('#unread');
  ok('안 읽은 것만', (await ap.$$('.threads button')).length === 1);
  await ap.uncheck('#unread');
  await ap.click('.threads button[data-id="StuA"]');
  await ap.waitForFunction(() => document.querySelectorAll('#log .m').length === 2);
  await ap.waitForFunction(() => !document.querySelector('.threads .k-chip'));
  ok('열면 읽음(새 질문 표시 사라짐), 주소에 ?student=', await until(async () => (await thread('StuA')).unreadByAdmin === false) && ap.url().endsWith('?student=StuA'));
  if (SHOT) await ap.screenshot({ path: path.join(SHOT, 'qna-teacher.png') });
  await ap.fill('#text', '어디가 어려운지 코드를 보여 줄래요?');
  await ap.press('#text', 'Enter');
  await ap.waitForFunction(() => document.querySelectorAll('#log .m--me').length === 1);
  ok('선생님 답장: sender admin', await until(async () => (th = await thread('StuA')).msgs[2]?.sender === 'admin'));
  // 학생 화면에 바로 보이고 읽음으로
  await page.waitForFunction(() => document.querySelector('.m:not(.m--me) .m__text')?.textContent.includes('코드를 보여'));
  ok('학생: 선생님 답이 바로 보임(선생님 이름표)', (await page.textContent('.m:not(.m--me) .m__who')) === '선생님');
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'qna-student.png') });
  await ap.waitForFunction(() => document.querySelector('#log .m--me .m__time')?.textContent.includes('· 읽음'));
  ok('학생이 보면 선생님 화면에 읽음', await until(async () => (await thread('StuA')).unreadByStudent === false));
  // 학생이 또 보내면 보고 있는 선생님 화면은 바로 읽음
  await page.fill('#text', '여기요'); await page.press('#text', 'Enter');
  await ap.waitForFunction(() => document.querySelectorAll('#log .m').length === 4);
  await ap.waitForFunction(() => document.querySelector('#sum').textContent === '대화 2개');
  ok('보고 있는 대화에 온 질문은 바로 읽음', await until(async () => (await thread('StuA')).unreadByAdmin === false));
  await ap.click('#notify');
  await ap.waitForFunction(() => document.querySelector('#notify').textContent === '알림 끔');
  ok('알림 끄기 → emailNotify false', await until(async () => (await thread('StuA')).emailNotify === false));
  const before = gas.filter(g => g.action === 'notify').length;
  await page.fill('#text', '알림 없이'); await page.press('#text', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('.m--me').length === 4 && !document.querySelector('#send').disabled);
  ok('알림 끈 학생은 알림을 안 보냄', gas.filter(g => g.action === 'notify').length === before);
  // 옛 대화(이학생): 첨부 그림·읽음 그대로
  await ap.goto('http://localhost:8098/messages.html?student=StuB');
  await ap.waitForURL('**/k/qna.html?student=StuB');
  await ap.waitForFunction(() => document.querySelectorAll('#log .m').length === 2);
  ok('옛 messages.html?student= → 새 화면 그 학생', (await ap.textContent('.chat__head h2')) === '이학생' && await ap.evaluate(() => !!document.querySelector('#log .att img') && document.querySelector('#log .m--me .m__time').textContent.includes('읽음')));
  await ap.click('#log .att img'); await ap.waitForSelector('.big img');
  ok('그림 누르면 크게', true);
  await actx.close(); await ctx.close();

  // 영어 + 옛 qna.html → 새 화면
  ctx = await newCtx(A, 'en', DAY()); page = await ctx.newPage(); watch(page);
  await page.goto('http://localhost:8099/qna.html');
  await page.waitForURL('**/k/qna.html'); await page.waitForSelector('.log .m');
  ok('옛 qna.html → /k/qna.html, 영어', (await page.textContent('h1')) === 'Ask your teacher' && (await page.textContent('.m__who')) === 'Teacher');
  await page.goto('http://localhost:8099/k/'); await page.waitForSelector('main h1');
  await page.click('.qna-fab'); await page.waitForSelector('.qna-pop iframe');
  const qf = page.frameLocator('.qna-pop iframe');
  await qf.locator('.log .m').first().waitFor();
  ok('오른쪽 아래 질문 단추 → 작은 창에 질문 대화(창 안 머리글 없음, 단추 안 겹침)', await qf.locator('.k-header').isHidden() && (await qf.locator('.m__who').first().textContent()) === 'Teacher'
    && await page.evaluate(() => document.querySelectorAll('.qna-fab').length === 1) && await qf.locator('.qna-fab').count() === 0);
  await page.click('.qna-pop [data-qna-close]');
  ok('질문 창 닫기', await page.locator('.qna-pop').count() === 0);
  await ctx.close();
  // 밤: 보낼 수 없음
  ctx = await newCtx(A, null, NIGHT()); page = await ctx.newPage(); watch(page);
  await page.goto('http://localhost:8099/k/qna.html'); await page.waitForSelector('.log .m');
  ok('밤 10시~아침 7시: 안내, 칸·보내기 막힘', await page.isVisible('#lock') && await page.isDisabled('#text') && await page.isDisabled('#send'));
  await ctx.close();

  // ── 교사 도구 ──
  {
    const tctx = await newCtx(A); const tp = await tctx.newPage(); watch(tp);
    await tp.goto('http://localhost:8098/k/tools.html'); await tp.waitForSelector('.tools a');
    ok('도구: 머리글 [도구], 타이머·공지 메모·자리 배치', (await tp.$$eval('.tools b', e => e.map(x => x.textContent))).join() === '타이머,실시간 자막,공지 메모,자리 배치,정보 게시판,AI 실험실,설문지,설명글' && await tp.evaluate(() => document.querySelector('.k-nav a[aria-current="page"]')?.textContent === '도구'));
    await tp.goto('http://localhost:8098/timer.html'); await tp.waitForURL('**/k/timer.html'); await tp.waitForSelector('.presets');
    ok('옛 timer.html → k/timer.html', true);
    await tp.fill('#title', '문제 풀기');
    await tp.click('[data-min="1"]');
    await tp.waitForFunction(() => document.querySelector('#run.is-on') && /^00:5\d$/.test(document.querySelector('#num').textContent), null, { timeout: 4000 });
    ok('타이머: 1분 누르면 바로 시작, 줄어듦', true);
    await tp.waitForFunction(() => document.querySelector('#runTr')?.textContent.includes('[en] 문제 풀기'));
    ok('제목을 세 언어로 번역해 함께', (await tp.textContent('#runTr')).includes('[zh-cn] 문제 풀기') && (await tp.textContent('.run__ko')) === '문제 풀기');
    await tp.keyboard.press('Space');
    ok('Space → 멈춤', (await tp.textContent('#label')) === '멈춤');
    await tp.click('[data-adj="60"]');
    ok('+1분', /^01:5\d$/.test(await tp.textContent('#num')));
    if (SHOT) await tp.screenshot({ path: path.join(SHOT, 'timer-run.png') });
    await tp.click('#back');
    ok('돌아가기 → 최근 쓴 타이머에 남음(번역도)', (await tp.textContent('#recent')).includes('문제 풀기 · 1분') && await tp.evaluate(() => JSON.parse(localStorage.getItem('timerRecent'))[0].en === '[en] 문제 풀기'));

    await tp.goto('http://localhost:8098/notice.html'); await tp.waitForURL('**/k/notice.html'); await tp.waitForSelector('#t-ko');
    ok('옛 notice.html → k/notice.html', true);
    await tp.fill('#t-ko', '내일은 교과서를 가져오세요');
    await tp.click('#tr');
    await tp.waitForFunction(() => document.querySelector('#t-zh').value && document.querySelector('#t-ru').value);
    ok('공지: 번역 → 중국어·러시아어(영어는 고를 때만)', (await tp.inputValue('#t-zh')) === '[zh-cn] 내일은 교과서를 가져오세요' && !(await tp.$('#t-en')));
    await tp.fill('#t-ru', '고친 러시아어');
    await tp.click('#show'); await tp.waitForSelector('#view.is-on .v-cell');
    ok('띄우기: 위 한국어, 아래 중국어·러시아어(고친 번역)', (await tp.$$eval('.v-cell .v-text', e => e.map(x => x.textContent))).join('|') === '[zh-cn] 내일은 교과서를 가져오세요|고친 러시아어' && (await tp.textContent('.v-top .v-text')) === '내일은 교과서를 가져오세요');
    const fs0 = await tp.$eval('.v-top .v-text', e => parseFloat(e.style.fontSize));
    await tp.mouse.move(400, 400); await tp.click('[data-act="bigger"]');
    ok('글자 크게', (await tp.$eval('.v-top .v-text', e => parseFloat(e.style.fontSize))) === fs0 + 4);
    if (SHOT) await tp.screenshot({ path: path.join(SHOT, 'notice-view.png') });
    await tp.keyboard.press('Escape');
    ok('Esc → 고치기로', !(await tp.$('#view.is-on')) && (await tp.inputValue('#t-ko')) === '내일은 교과서를 가져오세요');
    await tctx.close();
  }
  // ── 설문지 ──
  {
    const formDocs = async () => { let out; await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
      out = { forms: (await getDocs(collection(db, 'student_forms'))).docs.map(d => ({ id: d.id, ...d.data() })), resps: (await getDocs(collection(db, 'student_form_responses'))).docs.map(d => ({ id: d.id, ...d.data() })) }; }); return out; };
    let sctx = await newCtx(A, null, DAY()), sp = await sctx.newPage(); watch(sp);
    await sp.goto('http://localhost:8099/formlab.html'); await sp.waitForURL('**/k/forms.html'); await sp.waitForSelector('.page .none');
    ok('옛 formlab.html → /k/forms.html, 빈 목록', (await sp.textContent('.page .none')) === '아직 만든 설문이 없습니다.');
    await sp.click('a[href="#new"]'); await sp.waitForSelector('#f-title');
    await sp.fill('#f-title', '좋아하는 과목');
    await sp.fill('.qe[data-i="0"] [data-f="text"]', '어느 과목?');
    await sp.fill('.qe[data-i="0"] .qe__opt[data-k="0"] input', '정보'); await sp.fill('.qe[data-i="0"] .qe__opt[data-k="1"] input', '수학');
    await sp.check('.qe[data-i="0"] [data-f="required"]');
    await sp.click('[data-act="addq"]'); await sp.selectOption('.qe[data-i="1"] [data-f="type"]', 'short'); await sp.fill('.qe[data-i="1"] [data-f="text"]', '까닭은?');
    await sp.click('[data-act="addsec"]'); await sp.fill('.qe[data-i="2"] [data-f="text"]', '둘째 쪽');
    await sp.click('[data-act="addq"]'); await sp.selectOption('.qe[data-i="3"] [data-f="type"]', 'checkbox'); await sp.fill('.qe[data-i="3"] [data-f="text"]', '해 본 것');
    await sp.fill('.qe[data-i="3"] .qe__opt[data-k="0"] input', '파이썬'); await sp.fill('.qe[data-i="3"] .qe__opt[data-k="1"] input', '스크래치');
    await sp.click('.qe[data-i="3"] [data-act="addopt"]'); await sp.fill('.qe[data-i="3"] .qe__opt[data-k="2"] input', '앱 인벤터');
    await sp.check('[data-k="allowEdit"]');
    ok('만들기: 아이콘 버튼(그림·빼기)에 이름', await sp.evaluate(() => document.querySelector('.qe [data-act="qimg"]').dataset.tip === '그림 넣기' && !!document.querySelector('.qe [data-act="rmq"] svg')));
    if (SHOT) await sp.screenshot({ path: path.join(SHOT, 'forms-edit.png'), fullPage: true });
    await sp.click('#save'); await sp.waitForSelector('.titlerow');
    let fd = await formDocs(), F = fd.forms[0];
    ok('저장: student_forms 하나(만든 사람·질문 4개·번역·응답 수정 허용)', fd.forms.length === 1 && F.ownerId === 'StuA' && F.questions.length === 4 && F.questions[2].type === 'section' && F.questions[3].options.join() === '파이썬,스크래치,앱 인벤터' && F.allowEdit === true && F.allowAnon === true && F.status === 'open' && F.i18n?.en?.questions?.[0]?.text === '[en] 어느 과목?', JSON.stringify(F).slice(0, 300));
    ok('결과: 응답 없음, 나눌 주소 = /k/form.html?id=', (await sp.textContent('#out')).includes('아직 응답이 없습니다.') && (await sp.textContent('#link')) === `https://kakainfo.com/k/form.html?id=${F.id}`);
    await sctx.close();

    // 응답(로그인한 김학생): 옛 formfill → 새 화면, 필수, 쪽 넘기기
    sctx = await newCtx(A, null, DAY()); sp = await sctx.newPage(); watch(sp);
    await sp.goto(`http://localhost:8099/formfill.html?id=${F.id}`); await sp.waitForURL('**/k/form.html?id=*'); await sp.waitForSelector('#fill');
    ok('옛 formfill.html?id= → /k/form.html?id=, 1/2쪽', (await sp.textContent('h1')) === '좋아하는 과목' && (await sp.textContent('.k-progress__val')) === '1 / 2쪽');
    await sp.click('#next');
    ok('꼭 답할 질문을 비우면 안내, 다음 쪽으로 안 감', await sp.isVisible('#err0') && (await sp.textContent('#err0')) === '꼭 답해야 하는 질문입니다.');
    await sp.click('.q[data-gi="0"] .k-choice:has-text("정보")'); await sp.fill('.q[data-gi="1"] input', '재미있어서');
    await sp.click('#next'); await sp.waitForSelector('.sec h2');
    ok('둘째 쪽: 쪽 제목', (await sp.textContent('.sec h2')) === '둘째 쪽');
    await sp.click('.k-choice:has-text("파이썬")'); await sp.click('.k-choice:has-text("앱 인벤터")');
    if (SHOT) await sp.screenshot({ path: path.join(SHOT, 'form-fill.png'), fullPage: true });
    await sp.click('#next'); await sp.waitForSelector('.state h1');
    await until(async () => (await formDocs()).resps.length === 1);
    fd = await formDocs();
    const R = fd.resps[0];
    ok('내기: 응답 = 본인·이름·질문 순서 답', (await sp.textContent('.state h1')) === '냈습니다' && fd.resps.length === 1 && R.respondentId === 'StuA' && R.respondentName === '3 김학생' && R.ownerId === 'StuA' && JSON.stringify(R.answers.map(a => a.answer)) === JSON.stringify(['정보', '재미있어서', ['파이썬', '앱 인벤터']]), JSON.stringify(R || {}).slice(0, 300));
    await sp.click('.state .k-btn'); await sp.waitForSelector('#fill');
    ok('다시 열면 낸 답이 채워진 채 고치기', (await sp.textContent('.meta')).includes('낸 응답을 고치는 중') && (await sp.inputValue('.q[data-gi="1"] input')) === '재미있어서' && await sp.isChecked('.q[data-gi="0"] input[value="정보"]'));
    await sp.fill('.q[data-gi="1"] input', '쉬워서'); await sp.click('#next'); await sp.waitForSelector('.sec h2'); await sp.click('#next'); await sp.waitForSelector('.state h1');
    ok('고치기 → 같은 응답 문서가 바뀜', await until(async () => { const r = (await formDocs()).resps; return r.length === 1 && r[0].answers[1].answer === '쉬워서' && !!r[0].editedAt; }));
    await sctx.close();

    // 익명(로그인 안 한 사람) + 영어
    sctx = await newCtx(null, 'en', DAY()); sp = await sctx.newPage(); watch(sp);
    await sp.goto(`http://localhost:8099/k/form.html?id=${F.id}`); await sp.waitForSelector('#fill');
    ok('로그인 안 해도 열림, 영어(번역된 질문)', (await sp.textContent('.q__label')).startsWith('[en] 어느 과목?') && (await sp.textContent('#next')) === 'Next' && !(await sp.$('.back')));
    await sp.click('.k-choice:has-text("[en] 정보")'); await sp.click('#next'); await sp.waitForSelector('.sec h2'); await sp.click('#next'); await sp.waitForSelector('.state h1');
    ok('익명 응답 = anonymous', (await sp.textContent('.state h1')) === 'Submitted' && await until(async () => (await formDocs()).resps.some(r => r.respondentId === 'anonymous' && r.answers[0].answer === '정보')));
    await sctx.close();

    // 결과(만든 학생): 요약 막대, 한 명씩, 응답 지우기, 마감
    sctx = await newCtx(A, null, DAY()); sp = await sctx.newPage(); watch(sp);
    await sp.goto(`http://localhost:8099/k/forms.html#res=${F.id}`); await sp.waitForSelector('.fc-bar');
    ok('요약: 보기마다 막대(정보 2 · 100%)', (await sp.$$eval('.fc-bar', e => e.slice(0, 2).map(x => x.textContent))).join('|') === '정보2 · 100%|수학0 · 0%' && (await sp.textContent('.meta')).startsWith('응답 2개'));
    if (SHOT) await sp.screenshot({ path: path.join(SHOT, 'forms-res.png'), fullPage: true });
    await sp.click('[data-tab="each"]'); await sp.waitForSelector('.resps li');
    ok('한 명씩: 이름(익명 포함)', (await sp.$$eval('.resps summary b', e => e.map(x => x.textContent))).sort().join() === '3 김학생,익명');
    await sp.click('.resps li:has-text("익명") [data-act="delr"]');
    ok('응답 지우기', await until(async () => (await formDocs()).resps.length === 1) && (await sp.$$('.resps li')).length === 1);
    await sp.click('[data-act="status"]'); await sp.waitForSelector('.titlerow .k-chip:not(.k-chip--done)');
    ok('마감하기 → status closed', await until(async () => (await formDocs()).forms[0].status === 'closed'));
    await sp.goto(`http://localhost:8099/k/form.html?id=${F.id}`); await sp.waitForSelector('.state h1');
    ok('마감한 설문은 응답 화면에 안내', (await sp.textContent('.state h1')) === '마감된 설문입니다');
    await sp.goto('http://localhost:8099/k/forms.html'); await sp.waitForSelector('.list li');
    ok('목록: 제목·마감·응답 수', (await sp.textContent('.list li b')) === '좋아하는 과목마감' && (await sp.textContent('.list small')).startsWith('응답 1개'));
    await sctx.close();
    ok('학생 kaká 메뉴의 설문지 → /k/forms.html', readFileSync(path.join(ROOT, 'k/index.html'), 'utf8').includes("['/k/forms.html', t().form]"));

    // 선생님
    const tctx = await newCtx(A); const tp = await tctx.newPage(); watch(tp);
    await tp.goto('http://localhost:8098/forms.html'); await tp.waitForURL('**/k/forms.html'); await tp.waitForSelector('.forms li');
    ok('옛 forms.html → k/forms.html: 한 줄 요약, 반별 묶음', (await tp.textContent('#lead')) === '학생이 만든 설문 1개, 응답 1개, 만든 학생 1명' && (await tp.textContent('.grp h2')).startsWith('S중 1학년 2반') && (await tp.textContent('.row__m')).includes('S중 10203 김학생'), await tp.textContent('#list'));
    await tp.click('[data-act="show"]'); await tp.waitForSelector('.panel .fc-bar');
    ok('응답 보기: 요약(글 답에 이름)', (await tp.textContent('.panel .fc-texts')).includes('3 김학생쉬워서'));
    if (SHOT) await tp.screenshot({ path: path.join(SHOT, 'forms-admin.png'), fullPage: true });
    await tp.click('[data-view="owner"]');
    ok('학생별 묶음', (await tp.textContent('.grp h2')).startsWith('S중 10203 김학생'));
    await tp.click('[data-act="status"]');
    ok('다시 열기', await until(async () => (await formDocs()).forms[0].status === 'open'));
    await tp.click('[data-act="del"]');
    ok('지우기: 설문·응답 모두', await until(async () => { const d = await formDocs(); return !d.forms.length && !d.resps.length; }) && (await tp.textContent('#list')).includes('학생이 만든 설문이 아직 없습니다.'));
    await tctx.close();
  }
  // ── 관리(학교·학생·앱 공개) ──
  {
    const fsGet = async p => { let d; await env.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), p)); d = s.exists() ? s.data() : null; }); return d; };
    const fsAll = async col => { let d; await env.withSecurityRulesDisabled(async c => { d = (await getDocs(collection(c.firestore(), col))).docs.map(x => ({ id: x.id, ...x.data() })); }); return d; };
    await env.withSecurityRulesDisabled(async c => {
      const db = c.firestore();
      await setDoc(doc(db, 'schools/SC1'), { name: 'S중', code: 's', createdAt: Timestamp.now() });
      await setDoc(doc(db, 'student_directory/StuB'), { schoolName: 'S중', grade: '1', class: '3', number: 4, registered: true, locked: true, failedAttempts: 5 });
      await setDoc(doc(db, 'student_directory/Gone'), { schoolName: 'S중', grade: '1', class: '9', number: 1, registered: false });
    });
    const pwCalls = [];
    const mctx = await newCtx(A); const mp = await mctx.newPage(); watch(mp);
    await mctx.route('**/api/reset-student-password', async route => {
      const b = JSON.parse(route.request().postData()); pwCalls.push(b);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: b.studentDocIds.map(id => ({ id, ok: true })) }) });
    });
    const dlg = async (fill = {}) => { await mp.waitForSelector('.k-dialog'); for (const [k, v] of Object.entries(fill)) { if (typeof v === 'boolean') await mp.setChecked(`.k-dialog [name="${k}"]`, v); else await mp.fill(`.k-dialog [name="${k}"]`, v); } await mp.click('.k-dialog .k-dialog__actions button:last-child'); await mp.waitForSelector('.k-dialog', { state: 'detached' }); };
    await mp.goto('http://localhost:8098/admin.html#students'); await mp.waitForURL('**/k/manage.html#students'); await mp.waitForSelector('.k-table tbody tr');
    ok('옛 admin.html#students → k/manage.html, 머리글 톱니에 불, [학생 계정] 탭', await mp.evaluate(() => document.querySelector('.k-header__end a[aria-current="page"]')?.getAttribute('href') === 'manage.html' && document.querySelector('[data-tab="students"]').getAttribute('aria-selected') === 'true' && document.querySelector('[data-tab="students"]').textContent === '학생 계정'));
    ok('공개 명단 맞춤: 빠진 학생 추가, 지워진 학생 정리', await until(async () => (await fsGet('student_directory/StuA'))?.schoolName === 'S중' && !(await fsGet('student_directory/Gone'))));
    await mp.selectOption('#f-school', 'S중');
    ok('학교 고르면 그 학교 학생만(이름 순서·잠김 표시)', (await mp.$$eval('.k-table tbody tr td b', e => e.map(x => x.textContent))).join() === '김학생,이학생' && (await mp.textContent('.sum')) === '2명, 잠김 1명');
    await mp.click('tr:has-text("이학생") [data-act="unlock"]');
    ok('잠금 풀기 → 명단·학생 문서 모두', await until(async () => (await fsGet('student_directory/StuB')).locked === false && (await fsGet('students/StuB')).failedAttempts === 0) && (await mp.textContent('.sum')) === '2명');
    await mp.click('tr:has-text("김학생") td b');
    await dlg({ name: '김학생', reset: true, master: true });
    ok('고치기: 1234로 초기화(서버) + 마스터', await until(async () => { const s = await fsGet('students/StuA'); return s.isMaster === true && s.mustChangePassword === true && s.registered === true; }) && pwCalls.some(c => c.studentDocIds.join() === 'StuA' && c.newPassword === '1234'));
    await mp.click('[data-act="add"]');
    await dlg({ grade: '1', class: '2', number: '7', name: '박새로' });
    let added;
    ok('학생 더하기: 학생·명단 문서 + 계정', await until(async () => { added = (await fsAll('students')).find(s => s.name === '박새로'); return added && added.registered === true && (await fsGet('student_directory/' + added.id))?.class === '2'; }) && added.schoolName === 'S중');
    await mp.setInputFiles('#csvfile', { name: 'm.csv', mimeType: 'text/csv', buffer: Buffer.from('학교,학년,반,번호,이름\nS중,2,1,1,최가람\nS중,2,1,2,"정나래"\n') });
    await mp.waitForSelector('.csv');
    ok('CSV 미리 보기', (await mp.textContent('.csv p')).startsWith('CSV에서 2명을 읽었습니다.'));
    await mp.click('[data-act="csv-go"]');
    ok('CSV 올리기 → 2명 + 계정', await until(async () => (await fsAll('students')).filter(s => s.grade === '2' && s.registered).length === 2) && pwCalls.some(c => c.studentDocIds.length === 2));
    if (SHOT) await mp.screenshot({ path: path.join(SHOT, 'manage-students.png'), fullPage: true });
    await mp.click('tr:has-text("박새로") [data-act="del"]');
    await dlg();
    ok('학생 지우기 → 학생·명단 문서', await until(async () => !(await fsGet('students/' + added.id)) && !(await fsGet('student_directory/' + added.id))));

    await mp.click('[data-tab="schools"]'); await mp.waitForSelector('#addschool');
    ok('학교: 목록·학생 수', (await mp.textContent('.k-table tbody')).includes('S중s4명'));
    await mp.fill('#addschool [name="name"]', '새학교'); await mp.click('#addschool button');
    await mp.waitForSelector('tr[data-name="새학교"]');
    ok('학교 더하기', (await fsAll('schools')).some(s => s.name === '새학교'));
    await mp.click('tr[data-name="새학교"] [data-act="delschool"]'); await dlg();
    ok('학교 지우기', await until(async () => !(await fsAll('schools')).some(s => s.name === '새학교')));
    // 로그인 화면 학교 순서: 학생용 / 연수용(2026-12-01 사용자)
    const ordOf = () => mp.$$eval('#ord [data-cat]', ss => ss.map(s => s.dataset.cat + ':' + [...s.querySelectorAll('li[data-school]')].map(l => l.dataset.school).join(',')));
    await mp.waitForFunction(() => !document.querySelector('#ord li[data-school="새학교"]') && document.querySelector('#ord li[data-school]'));
    ok('학교 순서: 처음엔 모두 학생용', JSON.stringify(await ordOf()) === JSON.stringify(['student:체험학교,S중', 'training:']), JSON.stringify(await ordOf()));
    await mp.click('li[data-school="S중"] [data-ord="up"]');
    ok('위로 → 순서 바뀌고 저장', JSON.stringify(await ordOf()) === JSON.stringify(['student:S중,체험학교', 'training:']) && await until(async () => JSON.stringify((await fsGet('appSettings/loginSchools'))?.student) === '["S중","체험학교"]'));
    await mp.click('li[data-school="체험학교"] [data-ord="move"]');
    ok('연수로 → 연수용 칸, 저장', JSON.stringify(await ordOf()) === JSON.stringify(['student:S중', 'training:체험학교']) && await until(async () => { const d = await fsGet('appSettings/loginSchools'); return JSON.stringify(d?.training) === '["체험학교"]' && JSON.stringify(d?.student) === '["S중"]'; }));
    await mp.reload(); await mp.waitForSelector('#ord li[data-school]');
    ok('다시 열어도 그대로', JSON.stringify(await ordOf()) === JSON.stringify(['student:S중', 'training:체험학교']));

    await mp.click('[data-tab="apps"]'); await mp.waitForSelector('#a-school');
    await mp.selectOption('#a-school', 'S중'); await mp.waitForSelector('tr[data-row]');
    ok('앱 공개: 학생이 있는 반만(학년 묶음)', (await mp.$$eval('tr[data-row] b', e => e.map(x => x.textContent))).join() === '1학년 2반,1학년 3반,2학년 1반');
    await mp.check('tr[data-row="S중__g1__c2"] [data-app="form"]');
    ok('켜기 → appSettings/학교__g학년__c반', await until(async () => (await fsGet('appSettings/S중__g1__c2'))?.apps?.form === true));
    await mp.selectOption('#a-grade', '1');
    await mp.click('[data-col="ai"][data-on="1"]');
    ok('열 모두 켜기 = 보이는 반만(1학년)', await until(async () => (await fsGet('appSettings/S중__g1__c3'))?.apps?.ai === true) && !(await fsGet('appSettings/S중__g2__c1')) && (await mp.textContent('th:has([data-col="ai"]) small')) === '2/2반');
    if (SHOT) await mp.screenshot({ path: path.join(SHOT, 'manage-apps.png'), fullPage: true });
    await mctx.close();
  }
  // ── 정보 게시판·AI 실험실 관리 ──
  {
    const fsGet = async p => { let d; await env.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), p)); d = s.exists() ? s.data() : null; }); return d; };
    const fsAll = async col => { let d; await env.withSecurityRulesDisabled(async c => { d = (await getDocs(collection(c.firestore(), col))).docs.map(x => ({ id: x.id, ...x.data() })); }); return d; };
    await env.withSecurityRulesDisabled(async c => {
      const db = c.firestore();
      await setDoc(doc(db, 'classes/B1'), { name: '정보 게시판', schoolName: 'S중', grade: '1', group: '2', status: 'ON', boardLayout: 'grid', columns: [], desc: '', ex: '', popup: '', createdAt: Timestamp.now() });
      await setDoc(doc(db, 'classes/B2'), { name: '정보 게시판', schoolName: 'S중', grade: '1', group: '3', status: 'OFF', boardLayout: 'grid', columns: [], createdAt: Timestamp.now() });
      await setDoc(doc(db, 'posts/P1'), { classTitle: '정보 게시판', boardKey: '정보 게시판__S중__g1__c2', srcLang: 'ko', subKo: '안녕', msgKo: '내용', num: '3', name: '김학생' });
      await setDoc(doc(db, 'posts/P2'), { classTitle: '정보 게시판', boardKey: '정보 게시판__S중__g1__c3', srcLang: 'ko', subKo: '다른 반', msgKo: '' });
    });
    const bctx = await newCtx(A); const bp = await bctx.newPage(); watch(bp);
    await bp.goto('http://localhost:8098/admin.html#paddlet'); await bp.waitForURL('**/k/boards.html'); await bp.waitForSelector('tr.g');
    ok('옛 admin.html#paddlet → k/boards.html, 머리글 [도구]', await bp.evaluate(() => document.querySelector('.k-nav a[aria-current="page"]')?.textContent === '도구'));
    ok('같은 게시판끼리 묶음(반 2곳, 켜짐 1)', (await bp.textContent('tr.g small')).includes('2개 반 · 켜짐 1') && (await bp.$$('tr[data-id]')).length === 2);
    await bp.click('tr.g [data-act="all"]');
    ok('모두 켜기', await until(async () => (await fsGet('classes/B2'))?.status === 'ON'));
    await bp.waitForSelector('tr.g:has-text("켜짐 2")');
    await bp.uncheck('tr[data-id="B1"] [data-act="onoff"]');
    ok('하나 끄기', await until(async () => (await fsGet('classes/B1'))?.status === 'OFF') && (await fsGet('classes/B2')).status === 'ON');
    await bp.click('[data-act="new"]'); await bp.waitForSelector('#ed');
    await bp.fill('#ed [name="name"]', '새 게시판'); await bp.fill('#ed [name="ex"]', '안내 글');
    await bp.click('label.k-choice:has(input[value="columns"])'); await bp.fill('#ed [name="columns"]', 'A\nB');
    await bp.selectOption('#p-school', 'S중'); await bp.selectOption('#p-grade', '1'); await bp.selectOption('#p-class', '2'); await bp.click('[data-act="pend"]');
    await bp.selectOption('#p-class', '3'); await bp.click('[data-act="pend"]');
    ok('반 두 곳 담기', (await bp.$$('#chips .k-chip')).length === 2);
    await bp.click('#save');
    let made;
    ok('만들기 → 반마다 문서 + 네 언어 + 칼럼', await until(async () => (made = (await fsAll('classes')).filter(c => c.name === '새 게시판')).length === 2)
      && made.every(c => c.status === 'ON' && c.boardLayout === 'columns' && c.columnsEn.join() === '[en] A,[en] B' && c.nameZh === '[zh-cn] 새 게시판' && c.exRu === '[ru] 안내 글' && c.schoolName === 'S중' && c.grade === '1')
      && made.map(c => c.group).sort().join() === '2,3');
    await bp.waitForSelector('tr.g:has-text("새 게시판")');
    await bp.click('tr[data-id="B1"] [data-act="edit"] >> nth=-1'); await bp.waitForSelector('#ed');
    ok('고치기: 지금 반이 골라져 있음', (await bp.inputValue('#p-grade')) === '1' && (await bp.inputValue('#p-class')) === '2');
    await bp.fill('#ed [name="desc"]', '설명 바꿈'); await bp.click('#save');
    ok('고치기 저장(반 그대로)', await until(async () => { const b = await fsGet('classes/B1'); return b.desc === '설명 바꿈' && b.descEn === '[en] 설명 바꿈' && b.group === '2' && b.status === 'OFF'; }));
    await bp.waitForSelector('tr.g');
    await bp.click('tr.g:has-text("새 게시판") [data-act="copy"]'); await bp.waitForSelector('#ed .note');
    ok('다른 반에 복사: 내용 채워짐', (await bp.inputValue('#ed [name="name"]')) === '새 게시판' && (await bp.inputValue('#ed [name="columns"]')) === 'A\nB');
    await bp.click('#ed a[href="#"]'); await bp.waitForSelector('tr.g');
    await bp.click('tr[data-id="B1"] [data-act="tx"]'); await bp.waitForSelector('.k-dialog .tx');
    ok('학생 글 번역: 이 반 글만, 빠진 글 골라짐', (await bp.$$('.k-dialog .tx label')).length === 1 && await bp.isChecked('.k-dialog .tx input[value="P1"]'));
    await bp.click('.k-dialog .k-dialog__actions button:last-child');
    ok('번역 → 글에 네 언어', await until(async () => { const p = await fsGet('posts/P1'); return p.subEn === '[en] 안녕' && p.msgZh === '[zh-cn] 내용' && p.subKo === '안녕'; }));
    await bp.click('tr[data-id="B2"] [data-act="del"]'); await bp.click('.k-dialog .k-dialog__actions button:last-child');
    ok('지우기(글은 남김)', await until(async () => !(await fsGet('classes/B2'))) && !!(await fsGet('posts/P2')));
    if (SHOT) await bp.screenshot({ path: path.join(SHOT, 'boards.png'), fullPage: true });

    await bp.goto('http://localhost:8098/admin.html#ailab'); await bp.waitForURL('**/k/ailab.html'); await bp.waitForSelector('#aiT_title');
    ok('옛 admin.html#ailab → k/ailab.html(옛 배정 화면이 kaká 머리글 안에)', await bp.evaluate(() => !!document.querySelector('.k-header') && document.querySelector('[data-ai-tab="assign"]').classList.contains('accent')));
    await bp.selectOption('#aiT_school', 'S중'); await bp.fill('#aiT_title', '개 고양이');
    await bp.click('#aiT_go');
    ok('AI 수업 배정(옛 동작 그대로)', await until(async () => (await fsAll('ai_assignments')).some(a => a.title === '개 고양이' && a.schoolName === 'S중')));
    await bp.click('[data-ai-tab="pairs"]'); await bp.waitForSelector('[data-ai-tab="pairs"].accent');
    ok('모둠 탭: 수업 고르기', !!(await bp.$('#aiPane select[data-ai="pickAs"] optgroup[label="개 고양이 · S중"]')));
    if (SHOT) await bp.screenshot({ path: path.join(SHOT, 'ailab-admin.png'), fullPage: true });
    await bctx.close();
  }
  // ── 내 점수(학생)·시험 점수 확인(선생님 모양) ──
  {
    const fsGet = async p => { let d; await env.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), p)); d = s.exists() ? s.data() : null; }); return d; };
    await env.withSecurityRulesDisabled(async c => {
      const db = c.firestore();
      await setDoc(doc(db, 'score_results/AS1_StuA'), { assessmentId: 'AS1', studentId: 'StuA', classKey: 'S중__g1__c2', published: true, title: '1차 수행평가', subject: '정보', term: '2026-2', score: 18, maxScore: 20, status: 'normal',
        items: [{ label: '설계', score: 8, max: 10, reason: '순서도 빠짐' }, { label: '완성', score: 10, max: 10, reason: '' }], deductions: [{ code: 'A1', label: '분량 미달' }], memo: '잘했어요', note: '선생님만', publishedAt: Timestamp.fromMillis(Date.now() - 60000) });
      await setDoc(doc(db, 'score_results/AS2_StuA'), { assessmentId: 'AS2', studentId: 'StuA', published: false, title: '비공개 평가', score: 1, maxScore: 10 });
    });
    const sctx = await newCtx(A); const sp = await sctx.newPage(); watch(sp);
    await sp.goto('http://localhost:8099/score.html'); await sp.waitForURL('**/k/score.html'); await sp.waitForSelector('.list a');
    ok('옛 score.html → k/score.html, 공개된 것만', (await sp.$$('.list a')).length === 1 && (await sp.textContent('.list')).includes('18 / 20'));
    await sp.click('.list a'); await sp.waitForSelector('#main .big');
    const t = await sp.innerText('#main');
    ok('자세히: 항목·사유·감점·메모(비고는 안 보임)', /순서도 빠짐/.test(t) && /분량 미달/.test(t) && /잘했어요/.test(t) && !/선생님만/.test(t));
    await sp.fill('#dt', '설계 점수 확인 부탁'); await sp.click('#ds');
    ok('이의신청 → dispute', await until(async () => (await fsGet('score_results/AS1_StuA'))?.dispute?.text === '설계 점수 확인 부탁') && /보냈어요/.test(await sp.textContent('#dm')));
    ok('보낸 뒤: 접수됨 칩·다시 보내기', (await sp.textContent('.k-chip--warn'))?.includes('접수됨') && (await sp.textContent('#ds')) === '다시 보내기');
    await sp.click('#back'); await sp.waitForSelector('.list a');
    ok('← 목록으로', (await sp.textContent('#back')).includes('수업으로'));
    // 학기 점수 확인 서명: 목록 아래 학기마다 한 칸. 빈 칸이면 안 되고, 그리면 score_signs/{학기}_{학생}
    ok('학기 서명 칸: 그 학기 점수 목록', /2026년 2학기 점수 확인 서명/.test(await sp.textContent('.sign')) && /1차 수행평가/.test(await sp.textContent('.sign .sumtbl')) && !(await sp.$('#main .big')));
    ok('학기 칸: 과목 총점·등급(18/20 = 90% → A)', /정보 총점\s*18\s*\/\s*20\s*등급\s*A/.test(await sp.innerText('.sign .row.tot')), await sp.innerText('.sign .row.tot'));
    await sp.click('#pa20262');
    ok('학기 서명: 빈 칸으로 [동의하고 서명] → 안내', /서명해 주세요/.test(await sp.textContent('#pm20262')));
    const bx = await sp.locator('#pad20262').boundingBox();
    await sp.mouse.move(bx.x + 30, bx.y + 40); await sp.mouse.down(); await sp.mouse.move(bx.x + 120, bx.y + 70, { steps: 6 }); await sp.mouse.move(bx.x + 200, bx.y + 30, { steps: 6 }); await sp.mouse.up();
    await sp.click('#pa20262');
    ok('학기 서명 → score_signs{sig PNG, at, items}', await until(async () => { const a = await fsGet('score_signs/2026-2_StuA'); return a?.sig?.startsWith('data:image/png;base64,') && !!a.at && a.items?.[0]?.id === 'AS1_StuA'; }));
    await sp.waitForSelector('.sign img.sig');
    ok('서명한 뒤: 서명 그림·[다시 서명], 서명 칸 숨김', await sp.isVisible('#pre20262') && await sp.isHidden('#padw20262'));
    // 서명 뒤 점수가 바뀌면 다시 서명하라고
    await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'score_results/AS1_StuA'), { score: 17, updatedAt: Timestamp.fromMillis(Date.now() + 5000) }, { merge: true }); });
    await sp.reload(); await sp.waitForSelector('.sign');
    ok('서명 뒤 점수 바뀜 → 다시 서명 안내·서명 칸 다시 보임', /다시 확인하고 서명/.test(await sp.textContent('.sign')) && await sp.isVisible('#pad20262'));
    if (SHOT) await sp.screenshot({ path: path.join(SHOT, 'score-student.png'), fullPage: true });
    await sctx.close();
    const ectx = await newCtx(A, 'en'); const ep = await ectx.newPage(); watch(ep);
    await ep.goto('http://localhost:8099/k/score.html'); await ep.waitForSelector('.list a');
    ok('영어', (await ep.textContent('h1')) === 'My scores' && (await ep.textContent('.list')).includes('Request a review'));
    await ectx.close();
    const tctx = await newCtx(A); const tp2 = await tctx.newPage(); watch(tp2);
    await tp2.goto('http://localhost:8098/score.html'); await tp2.waitForURL('**/k/grades.html**'); await tp2.waitForSelector('h1');
    ok('선생님 옛 score.html → kaká 채점 목록(과목 없이 열면 머리글 불 없음)', await tp2.evaluate(() => document.querySelector('h1').textContent === '채점' && !document.querySelector('.k-header [aria-current="page"]')));
    await tctx.close();
  }
  // ── 시험 관리(선생님, admin.html — 모양만 kaká) ──
  {
    const fsAll = async col => { let d; await env.withSecurityRulesDisabled(async c => { d = (await getDocs(collection(c.firestore(), col))).docs.map(x => ({ id: x.id, ...x.data() })); }); return d; };
    const xctx = await newCtx(A); const xp = await xctx.newPage(); watch(xp);
    await xp.goto('http://localhost:8098/admin.html'); await xp.waitForSelector('#section-exam.active #examTab-list:not(.hidden)');
    await xp.waitForSelector('.k-header__end a[href="k/manage.html"]');
    ok('admin.html = 시험 관리(첫 구역), kaká 공통 머리글(k/ 주소), 옛 메뉴 없음', await xp.evaluate(() => document.body.classList.contains('kaka') && document.querySelector('.k-nav a')?.getAttribute('href') === 'k/index.html'
      && !document.querySelector('nav.nav') && !document.querySelector('.side-menu') && document.title === '시험 관리 · kaká'));
    ok('kaká 모양: 탭 밑줄·카드 테두리 없음', await xp.evaluate(() => { const c = getComputedStyle(document.querySelector('#examTab-list .pane-list')); const t = getComputedStyle(document.getElementById('examSubTab-list'));
      return c.borderTopWidth === '0px' && c.boxShadow === 'none' && t.boxShadow.includes('inset'); }));
    await xp.fill('#exam_title', '정보 단원평가'); await xp.click('#examTab-list .pane-form .btn.accent');
    let ex;
    ok('시험 만들기(옛 동작 그대로)', await until(async () => !!(ex = (await fsAll('exams')).find(e => e.title === '정보 단원평가'))));
    await xp.click('#examSubTab-questions'); await xp.waitForSelector('#examTab-questions:not(.hidden)');
    await xp.waitForFunction(id => !!document.querySelector(`#exam_ctx option[value="${id}"]`), ex.id); await xp.selectOption('#exam_ctx', ex.id);   // 위쪽 「시험」에서 고르면 문항의 대상 시험도
    await xp.waitForFunction(id => document.getElementById('q_examId').value === id, ex.id); await xp.selectOption('#q_type', 'sa');
    await xp.fill('#q_title', '2+3은?'); await xp.fill('#q_answer_sa', '5');
    await xp.click('#examTab-questions .pane-form button.btn.accent:has-text("저장")');
    ok('문제 추가', await until(async () => (await fsAll('exam_questions')).some(q => q.examId === ex.id && q.title === '2+3은?' && q.titleEn === '[en] 2+3은?')));
    for (const t of ['assign', 'results', 'legacy', 'list']) { await xp.click('#examSubTab-' + t); await xp.waitForSelector(`#examTab-${t}:not(.hidden)`); }
    ok('탭 다섯 개가 모두 열림', await xp.evaluate(() => document.getElementById('examSubTab-list').classList.contains('accent')));
    // 시험 시간(§8.32): 묶음의 [시험 시간] → 저장, 시험 중이면 [시험 끝내기]
    await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'exam_assignments/ASL1'), { examId: ex.id, schoolName: 'S중', grade: '1', class: '2', status: 'ON', createdAt: Timestamp.now() }); });
    await xp.reload(); await xp.waitForSelector('#section-exam.active #examTab-list:not(.hidden)');
    // 새로고침 직후엔 시험 관리가 처음 탭을 다시 그리므로, 배정 탭이 자리 잡을 때까지 누른다
    const openAssign = async sel => { for (let i = 0; i < 30; i++) { await xp.click('#examSubTab-assign'); await xp.waitForTimeout(500);
      if (await xp.evaluate(q => { const b = document.querySelector(q); return !!b && !!b.offsetParent; }, sel)) { await xp.waitForTimeout(800); return; } } throw new Error('배정 탭 안 열림'); };
    await openAssign('.ag-h button[onclick^="openLockModal"]');
    ok('배정 줄에 ON/OFF 스위치 없음(시간으로만), 예전에 켜 둔 배정은 [열림 · 닫기]', await xp.evaluate(() => !document.querySelector('.ag-r input[onchange^="toggleAsStatus"]') && !!document.querySelector('.ag-r button[onclick^="closeLegacyAs"]')));
    await xp.click('.ag-h button:has-text("시험 시간")'); await xp.waitForSelector('#lockModal');
    // 기본값(지금+5분 반올림 ~ +50분)은 23:10 넘으면 자정을 넘어 저장이 막히므로, 시각과 상관없게 내일 10:00~10:50을 직접 넣는다
    await xp.evaluate(() => { const t = new Date(Date.now() + 86400000);
      document.getElementById('lk_date').value = `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;
      document.getElementById('lk_s').value = '10:00'; document.getElementById('lk_e').value = '10:50'; });
    await xp.click('#lockModal .btn.accent');
    const fsDoc = async p => { let d; await env.withSecurityRulesDisabled(async c => { d = (await getDoc(doc(c.firestore(), p))).data(); }); return d; };
    ok('[시험 시간] 저장 → 배정에 시작·끝 시각(50분), 스위치 상태는 꺼짐', await until(async () => { const a = await fsDoc('exam_assignments/ASL1'); return a.lockStart && a.lockEnd && a.lockEnd.toMillis() - a.lockStart.toMillis() === 50 * 60000 && a.status === 'OFF'; }));
    ok('배정 줄에 시험 시간 표시', await xp.evaluate(() => /시험 시간 \d+\/\d+ \d\d:\d\d~\d\d:\d\d/.test(document.querySelector('.ag-r .ag-rs').textContent)));
    await env.withSecurityRulesDisabled(async c => { await updateDoc(doc(c.firestore(), 'exam_assignments/ASL1'), { lockStart: Timestamp.fromMillis(Date.now() - 60000) }); });
    await xp.reload(); await xp.waitForSelector('#section-exam.active #examTab-list:not(.hidden)');
    await openAssign('.ag-r button[onclick^="endExamLock"]');
    ok('시험 중: 줄에 "시험 중" + [시험 끝내기]', await xp.evaluate(() => document.querySelector('.ag-r .ag-rs').textContent.includes('시험 중')));
    await xp.click('.ag-r button:has-text("시험 끝내기")');
    ok('[시험 끝내기] → 끝 시각 지금 + 닫힘', await until(async () => { const a = await fsDoc('exam_assignments/ASL1'); return a.status === 'OFF' && a.lockEnd.toMillis() <= Date.now(); }));
    await env.withSecurityRulesDisabled(async c => { await deleteDoc(doc(c.firestore(), 'exam_assignments/ASL1')); });   // 아래 [평가] 탭 검사의 배정 수에 안 끼게
    if (SHOT) await xp.screenshot({ path: path.join(SHOT, 'exam-admin.png'), fullPage: true });
    await xp.goto('http://localhost:8098/k/tools.html'); await xp.waitForSelector('.tools');
    ok('[도구]엔 시험 없음(과목 [평가] 탭 → 시험 관리)', await xp.evaluate(() => !document.querySelector('.tools a[href="../admin.html#exam"]')));
    await xctx.close();
  }
  // ── 과목 [평가] 탭: 시험 채점 현황 → [채점]이 문항별 채점을 그 배정으로 연다(§8.22) ──
  {
    await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
      await setDoc(doc(db, 'exams/EG1'), { title: '중간 서술 시험', createdAt: Timestamp.now() });
      await setDoc(doc(db, 'exam_questions/QG1'), { examId: 'EG1', order: 1, type: 'essay', points: 5, text: '알고리즘을 설명하세요' });
      await setDoc(doc(db, 'exam_questions/QG2'), { examId: 'EG1', order: 2, type: 'mc', points: 2, text: '고르기', options: ['a', 'b'] });
      await setDoc(doc(db, 'exam_assignments/ASG1'), { examId: 'EG1', schoolName: 'S중', grade: '1', class: '2', status: 'ON', createdAt: Timestamp.now() });
      await setDoc(doc(db, 'exam_assignments/ASG9'), { examId: 'EG1', schoolName: '다른중', grade: '1', class: '2', status: 'OFF', createdAt: Timestamp.now() });
      await setDoc(doc(db, 'exam_progress/ASG1_StuA'), { asId: 'ASG1', examId: 'EG1', studentId: 'StuA', status: 'submitted', grade: '1', class: '2', num: '3', name: '김학생', needsManual: true });
      await setDoc(doc(db, 'exam_results/RG1'), { asId: 'ASG1', examId: 'EG1', studentId: 'StuA', questionId: 'QG1', type: 'essay', feedback: 'manual', value: '차례대로 한다', score: 0, aiScore: 4, aiReason: '맞음', aiFlag: true, grade: '1', class: '2', num: '3', name: '김학생' });
      await setDoc(doc(db, 'exam_results/RG2'), { asId: 'ASG1', examId: 'EG1', studentId: 'StuA', questionId: 'QG2', type: 'mc', feedback: 'correct', value: '0', score: 2, grade: '1', class: '2', num: '3', name: '김학생' });
      await setDoc(doc(db, 'score_assessments/SAG1'), { title: '중간 서술 시험', source: { type: 'exam', examId: 'EG1', asIds: ['ASG1'] } });
    });
    const gctx = await newCtx(A); const gp = await gctx.newPage(); watch(gp);
    await gp.goto('http://localhost:8098/k/course.html?id=C1#assess'); await gp.waitForSelector('.gtable');
    ok('평가 탭: 이 과목 반 배정만, 제출 1/1명·채점할 답 1개·AI 제안(확인 필요)', await gp.evaluate(() => { const t = document.querySelector('#body').textContent;
      return document.querySelectorAll('.gtable tbody tr').length === 1 && t.includes('중간 서술 시험') && t.includes('1/1명') && t.includes('채점할 답 1개') && t.includes('AI 제안 1개(확인 필요 1)')
        && !!document.querySelector('a.k-ibtn[href="grade.html?a=SAG1"]') && document.querySelector('.k-tab[aria-selected="true"]').textContent.startsWith('평가'); }));
    if (SHOT) await gp.screenshot({ path: path.join(SHOT, 'course-assess.png'), clip: { x: 0, y: 0, width: 900, height: 420 } });
    await gp.click('a.k-ibtn[href*="as=ASG1"]');
    await gp.waitForSelector('#examTab-results:not(.hidden) #qGradeBoard:not(.hidden) .qg-card');
    ok('[채점] → 시험 관리 결과 · 문항별 채점, 그 배정, 서술 답', await gp.evaluate(() => document.getElementById('res_asId').value === 'ASG1' && document.getElementById('resultTable').classList.contains('hidden')
      && document.getElementById('qGradeBoard').textContent.includes('차례대로 한다') && location.hash === '#exam'));
    await gp.goto('http://localhost:8098/k/course.html?id=C1#assess'); await gp.waitForSelector('.gtable');
    await gp.click('a.k-ibtn[href="../admin.html#grade=EG1"]');
    await gp.waitForSelector('#qGradeBoard:not(.hidden) .qg-card');
    ok('시험 전체 [채점] → 시험 전체 배정', await gp.evaluate(() => document.getElementById('res_asId').value === 'exam:EG1'));
    await gctx.close();
  }
  // ── 설명글(§8.20) ──
  {
    const fsGet = async p => { let d; await env.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), p)); d = s.exists() ? s.data() : null; }); return d; };
    await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
      await setDoc(doc(db, 'notion_pages/메신저'), { title: '메신저 사용법', category: '교내연수자료', pageId: 'abc123', url: '' });
      await setDoc(doc(db, 'notion_pages/수업1'), { title: '수업', category: '2026정보', pageId: 'def456' });
      await setDoc(doc(db, 'appSettings/ohnotion_site'), { kaka: { 수업1: 'nt-def456' } }, { merge: true });
    });
    const nctx = await newCtx(A); const np = await nctx.newPage(); watch(np);
    await np.goto('http://localhost:8098/k/notes.html'); await np.waitForSelector('#body .none, #body .grp');
    ok('설명글 목록: 노션에 남은 페이지 1개(차시로 옮긴 것은 빠짐)', await np.evaluate(() => /남은 페이지가 1개/.test(document.getElementById('mig').textContent)));
    await np.click('#new'); await np.waitForSelector('.k-dialog');
    await np.fill('.k-dialog [name="title"]', '교내 와이파이 안내'); await np.fill('.k-dialog [name="slug"]', 'wifi 안내'); await np.fill('.k-dialog [name="category"]', '안내');
    await np.click('.k-dialog .k-dialog__actions button:last-child');
    await np.waitForURL(/lesson\.html\?note=/);
    const nid = new URL(np.url()).searchParams.get('note');
    const n = await fsGet('docs/' + nid);
    ok('새 설명글: 초안, 주소 띄어쓰기→-, 제목 번역', n?.kind === 'note' && n.status === 'draft' && n.slug === 'wifi-안내' && n.i18n?.en === '[en] 교내 와이파이 안내', JSON.stringify(n));
    await np.waitForSelector('.codex-editor .ce-paragraph');
    ok('편집기: 머리 "설명글 · 안내", 도구 블록·현황판 없음, 설정 단추', await np.evaluate(() => document.querySelector('.k-page__eyebrow').textContent.includes('설명글 · 안내') && !document.querySelector('.pal[aria-label="도구 넣기"]')
      && !!document.querySelector('.pal[aria-label="글 넣기"]') && !document.querySelector('a[href^="live.html"]') && !!document.getElementById('note-set')));
    await np.click('.codex-editor .ce-paragraph'); await np.keyboard.type('비밀번호는 칠판에 있습니다.');
    ok('글 저장(docs 블록)', await until(async () => JSON.stringify((await fsGet('docs/' + nid)).blocks || []).includes('칠판')));
    await np.click('#note-set'); await np.waitForSelector('.k-dialog');
    await np.check('.k-dialog [name="status"][value="public"]'); await np.fill('.k-dialog [name="pw"]', '1234');
    await np.click('.k-dialog .k-dialog__actions button:last-child'); await np.waitForSelector('.k-dialog', { state: 'detached' });
    ok('설정: 공개 + 비밀번호(note_secrets), 공개 표시', await until(async () => { const d = await fsGet('docs/' + nid), x = await fsGet('note_secrets/' + nid); return d.status === 'public' && d.locked === true && x?.password === '1234'; })
      && await np.evaluate(() => document.getElementById('note-chip').textContent.includes('공개')));
    await np.goto('http://localhost:8098/k/notes.html'); await np.waitForSelector('#body .grp');
    ok('목록: 분류별, 공개·비밀번호 표시, 주소', await np.evaluate(() => { const g = document.querySelector('.grp'); return g.querySelector('h2').textContent === '안내' && /공개/.test(g.textContent) && /비밀번호/.test(g.textContent) && g.textContent.includes('kakainfo.com/n/wifi-안내'); }));
    if (SHOT) await np.screenshot({ path: path.join(SHOT, 'notes-admin.png'), fullPage: true });
    await np.goto('http://localhost:8098/k/tools.html'); await np.waitForSelector('.tools');
    ok('[도구]에 설명글', await np.evaluate(() => !!document.querySelector('.tools a[href="notes.html"]')));
    await nctx.close();
    const sctx = await newCtx(null); const sp = await sctx.newPage(); watch(sp);
    await sp.goto('http://localhost:8099/k/note.html?n=' + encodeURIComponent('wifi-안내')); await sp.waitForSelector('#pwf');
    await sp.fill('#pw', '0000'); await sp.click('#pwf button');
    ok('공개 화면: 틀린 비밀번호 → 안내', await until(() => sp.evaluate(() => /맞지 않/.test(document.querySelector('.err')?.textContent || ''))));
    await sp.fill('#pw', '1234'); await sp.click('#pwf button'); await sp.waitForSelector('article.kd');
    ok('맞는 비밀번호 → 제목·본문', await sp.evaluate(() => document.querySelector('h1').textContent === '교내 와이파이 안내' && document.querySelector('article.kd').textContent.includes('칠판')));
    await sp.click('[data-lang="en"]');
    ok('언어 바꾸기 → 제목 번역', await sp.evaluate(() => document.querySelector('h1').textContent === '[en] 교내 와이파이 안내'));
    if (SHOT) await sp.screenshot({ path: path.join(SHOT, 'note-public.png'), fullPage: true });
    await sp.goto('http://localhost:8099/k/note.html?n=' + encodeURIComponent('없는주소')); await sp.waitForSelector('main h1');
    ok('없는 주소 → "찾는 글이 없습니다"', await sp.evaluate(() => /Page not found|찾는 글/.test(document.querySelector('h1').textContent)));
    await sctx.close();
    await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
      await setDoc(doc(db, 'docs/nn-x'), { kind: 'note', title: '초안', slug: 'draft1', status: 'draft', blocks: [] });
      await setDoc(doc(db, 'docs/nn-y'), { kind: 'note', title: '연수', slug: 'new-slug', notionSlug: '옛주소', status: 'public', blocks: [{ id: 'a', type: 'paragraph', data: { text: '본문' } }, { id: 'b', type: 'note', data: { text: '메모' } }, { id: 'c', type: 'tool', data: { tool: 'python' } }], tr: { en: { a: { src: 'x', data: { text: 'Body' } }, b: { src: 'x', data: { text: 'Memo' } } } } });
    });
    const call = async body => (await noteApi({ request: new Request('http://x/api/note', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env: apiEnv })).json();
    ok('/api/note: 초안은 없는 글', (await call({ slug: 'draft1' })).error === 'notfound');
    const y = await call({ slug: '옛주소' });
    ok('/api/note: 옛 노션 주소로 찾고, 메모·도구 블록과 그 번역은 뺌', y.note?.title === '연수' && y.note.blocks.length === 1 && !y.note.tr.en.b && y.note.tr.en.a.data.text === 'Body', JSON.stringify(y).slice(0, 300));
    ok('/api/note: 비밀번호 글은 비밀번호 없이 본문 없음', (await call({ slug: 'wifi-안내' })).locked === true && !(await call({ slug: 'wifi-안내' })).note);
  }
  ok('화면 오류 없음(전체)', !errors.length, errors.join(' | '));
} catch (e) { fails++; console.log('❌ 실패: ' + e.message); }
await browser.close(); srv.close(); asrv.close(); await env.cleanup();
console.log(fails ? `\n${fails}개 실패` : '\n모두 통과');
process.exit(fails ? 1 : 0);

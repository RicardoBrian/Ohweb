// 옛 kakainfo 화면을 kaká로 옮긴 것(PLATFORM-DESIGN §8.19) e2e — 기능을 옮길 때마다 여기에 늘린다.
// 1) 내 정보(k/me.html): 사진 바꾸기·지우기, 비밀번호 바꾸기, 체험 계정 막힘, 영어, kaká 메뉴·옛 마이페이지에서 들어가기
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { onRequest as lessonApi } from '../ohinfo/functions/api/lesson.js';

const ROOT = new URL('../ohinfo/public', import.meta.url).pathname;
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
const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'ohweb-93062' };

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const newCtx = async (stu, lang) => {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: SHOT ? 2 : 1 });
  await ctx.route('**/*', async route => {
    const u = route.request().url();
    const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
    if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
    if (u.endsWith('/api/lesson')) {
      const res = await lessonApi({ request: new Request(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: route.request().postData() }), env: apiEnv });
      return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
    }
    if (u.startsWith('http://localhost:8099') || u.startsWith('http://127.0.0.1')) return route.continue();
    return route.abort();
  });
  await ctx.addInitScript(([s, l]) => {
    if (!localStorage.getItem('ohinfo_student')) localStorage.setItem('ohinfo_student', JSON.stringify({ ...s, _loginAt: Date.now(), _exp: Date.now() + 3600000 }));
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
  ok('kaká 번호 아바타 → 내 정보', (await page.getAttribute('.k-avatar', 'href')) === '/k/me.html');
  await page.click('#lang-btn');
  ok('kaká 언어 메뉴: 옛 첫 화면 대신 내 정보', await page.evaluate(() => !!document.querySelector('[data-go="/k/me.html"]') && !document.querySelector('[data-go="/home.html?stay"]') && document.querySelector('[data-go="/k/me.html"]').textContent === 'My profile'));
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
  ok('화면 오류 없음(전체)', !errors.length, errors.join(' | '));
} catch (e) { fails++; console.log('❌ 실패: ' + e.message); }
await browser.close(); srv.close(); await env.cleanup();
console.log(fails ? `\n${fails}개 실패` : '\n모두 통과');
process.exit(fails ? 1 : 0);

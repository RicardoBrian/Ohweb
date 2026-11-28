// AI 실험실(ailab.html) 화면 안전망 — 학기 중에 쓰는 화면이라, 모양을 kaká로 바꿔도 동작이 그대로인지 본다.
//   이미지 분류 모둠(대표·모둠원) 5단계를 모두 열어 보고, 표·글 분류 수업도 첫 화면을 연다. 오류가 없어야 한다.
//   kaká 차시에서 ?as=&from= 으로 들어오면 머리글에 "← 차시"가 있고, 차시 화면 AI 실험실 카드에 우리 모둠 단계가 보인다.
//   SHOT_DIR 을 주면 단계마다 화면을 찍는다.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { onRequest as lessonApi } from '../ohinfo/functions/api/lesson.js';

const STU_ROOT = new URL('../ohinfo/public', import.meta.url).pathname;
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const SHOT = process.env.SHOT_DIR;

const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
const EM = { StuA: 'stua@ohinfo.local', StuB: 'stub@ohinfo.local' };
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'students/StuA'), { name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, registered: true });
  await setDoc(doc(db, 'students/StuB'), { name: '박학생', schoolName: 'S중', grade: '1', class: '2', number: 5, registered: true });
  const A = (id, title, extra = {}) => setDoc(doc(db, 'ai_assignments/' + id), { title, schoolName: 'S중', grade: '1', class: '2', status: 'ON', output: 'both', ...extra });
  await A('A1', '가위바위보 AI', { kind: 'image' });
  await A('A2', '표로 예측하기', { kind: 'table' });
  await A('A3', '글 분류하기', { kind: 'text' });
  const pair = (id, asId, extra = {}) => setDoc(doc(db, 'ai_pairs/' + id), { asId, no: 1, members: ['StuA', 'StuB'], memberEmails: [EM.StuA, EM.StuB], leaderId: 'StuA', memberNames: { StuA: '김학생', StuB: '박학생' }, ...extra });
  await pair('P1', 'A1', { round: 1, currentProjectId: 'P1_1' });
  await pair('P2', 'A2'); await pair('P3', 'A3');
  await setDoc(doc(db, 'ai_projects/P1_1'), { asId: 'A1', pairId: 'P1', round: 1, memberEmails: [EM.StuA, EM.StuB], schoolName: 'S중', grade: '1', class: '2',
    step: 5, defined: true, topic: '가위바위보', problem: '손 모양을 알아맞힌다', counts: { train: {}, test: {} },
    labels: [{ id: 'l1', name: '가위', owners: ['StuA'], tr: {} }, { id: 'l2', name: '바위', owners: ['StuB'], tr: {} }],
    appLabels: {}, app: { title: '가위바위보', theme: 'minimal' }, published: false, createdAt: new Date(), updatedAt: new Date() });
  // kaká 차시: AI 실험실 블록(2반 → A1)
  await setDoc(doc(db, 'courses/C1'), { name: '정보', schoolName: 'S중', grade: '1', classes: ['2'], units: [{ id: 'u1', name: '인공지능' }], status: 'active' });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'C1', unitId: 'u1', order: 1, name: 'AI 모델 만들기', docId: 'D1', openTo: ['2'], updatedAt: '2026-11-01' });
  await setDoc(doc(db, 'docs/D1'), { kind: 'lesson', blocks: [{ id: 'al1', type: 'tool', data: { tool: 'ailab', title: '가위바위보 AI', desc: '모둠과 함께 만듭니다.', labs: { 2: { id: 'A1', title: '가위바위보 AI' } } } }], tr: {} });
});
const signUp = async (email, password) => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json());
await signUp(EM.StuA, 'pass99'); await signUp(EM.StuB, 'pass99');

const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'ohweb-93062' };
let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };

const conf = email => `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
if (!auth.currentUser) await signInWithEmailAndPassword(auth, '${email}', 'pass99');`;
const type = p => p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.png') ? 'image/png' : p.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8';
// 포트마다 다른 학생으로 로그인(8099 = 김학생 대표, 8097 = 박학생 모둠원)
const serve = (port, email) => http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/firebase-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(conf(email)); }
  try { const body = readFileSync(path.join(STU_ROOT, p)); res.writeHead(200, { 'content-type': type(p) }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(port);
const sv1 = serve(8099, EM.StuA), sv2 = serve(8097, EM.StuB);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
await ctx.route('**/*', async route => {
  const u = route.request().url();
  const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
  const k = u.match(/^https:\/\/kakainfo\.com\/(kaka\/[^?#]+)(?:\?[^#]*)?$/);
  if (k) { try { return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(STU_ROOT, k[1])) }); } catch { return route.fulfill({ status: 404, body: '' }); } }
  if (u.endsWith('/api/lesson')) {
    const res = await lessonApi({ request: new Request(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: route.request().postData() }), env: apiEnv });
    return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  }
  if (u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort(); // tfjs·드라이브 등 바깥은 막는다(화면이 그래도 떠야 한다)
});
await ctx.addInitScript(() => {
  const who = location.port === '8097' ? { id: 'StuB', name: '박학생', number: 5 } : { id: 'StuA', name: '김학생', number: 3 };
  if (!localStorage.getItem('ohinfo_student')) localStorage.setItem('ohinfo_student', JSON.stringify({ ...who, schoolName: 'S중', grade: '1', class: '2', _loginAt: Date.now(), _exp: Date.now() + 3600000 }));
});
const errors = [];
const watchErr = (p, tag) => { p.on('pageerror', e => errors.push(tag + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|세션 확인 실패|net::/.test(m.text())) errors.push(tag + m.text().slice(0, 200)); }); };

try {
  const p = await ctx.newPage(); watchErr(p, '대표: ');
  // 차시에서 들어옴: ?as=A1&from=L1
  await p.goto('http://localhost:8099/ailab.html?as=A1&from=L1');
  await p.waitForSelector('.stepper button.cur', { timeout: 25000 });
  ok('대표: ?as= 로 그 수업 모둠 프로젝트가 열림(5단계까지 열림)', await p.locator('.stepper button:not([disabled])').count() === 5);
  const back = await p.$('#backLesson');
  ok('차시에서 들어오면 머리글에 차시로 돌아가는 링크', !!back && (await back.getAttribute('href'))?.endsWith('/k/#lesson=L1') && await back.isVisible());
  for (const n of [1, 2, 3, 4, 5]) {
    await p.click(`.stepper button[data-v="${n}"]`);
    await p.waitForSelector(`.stepper button.cur[data-v="${n}"]`, { timeout: 8000 });
    await p.waitForTimeout(400);
    const txt = await p.textContent('#main');
    ok(`대표: ${n}단계 화면이 뜸`, txt.length > 80 && !/오류|error/i.test(await p.textContent('.stepper')), txt.slice(0, 120));
    if (SHOT) await p.screenshot({ path: `${SHOT}/ailab-step${n}.png`, fullPage: false });
  }
  await p.click('[data-act="tab"][data-v="board"]');
  await p.waitForTimeout(500);
  ok('대표: 현황판 탭', (await p.textContent('#main')).includes('김학생'));
  if (SHOT) await p.screenshot({ path: `${SHOT}/ailab-board.png` });
  const b = await ctx.newPage(); watchErr(b, '모둠원: ');
  await b.goto('http://localhost:8097/ailab.html?as=A1');
  await b.waitForSelector('.stepper button.cur', { timeout: 25000 });
  ok('모둠원: 같은 프로젝트, 차시에서 온 게 아니면 돌아가기 링크 없음', await b.locator('.stepper button:not([disabled])').count() === 5 && !(await (await b.$('#backLesson'))?.isVisible()));
  for (const [as, name] of [['A2', '표'], ['A3', '글']]) {
    await p.evaluate(() => sessionStorage.clear());
    await p.goto(`http://localhost:8099/ailab.html?as=${as}`);
    await p.waitForSelector('.stepper button.cur', { timeout: 25000 });
    ok(`${name} 분류 수업: 새 프로젝트가 만들어지고 1단계가 뜸`, (await p.textContent('#main')).length > 80);
    if (SHOT) await p.screenshot({ path: `${SHOT}/ailab-${as}.png` });
  }
  // kaká 차시 화면: AI 실험실 카드에 우리 모둠 단계 + [열기] → ?as=A1&from=L1
  await p.goto('http://localhost:8099/k/#lesson=L1');
  await p.waitForSelector('.kd-tool__slot a', { timeout: 20000 });
  ok('차시 카드: [열기] 주소에 수업·차시', (await p.getAttribute('.kd-tool__slot a', 'href')) === '/ailab.html?as=A1&from=L1', await p.getAttribute('.kd-tool__slot a', 'href'));
  await p.waitForSelector('.kd-tool .kd-lab', { timeout: 10000 }).catch(() => {});
  ok('차시 카드: 우리 모둠 · 5단계 배포', /5단계/.test(await p.textContent('.kd-tool')) && /박학생/.test(await p.textContent('.kd-tool')), await p.textContent('.kd-tool'));
  if (SHOT) await p.locator('.kd-tool').screenshot({ path: `${SHOT}/ailab-card.png` });
  ok('화면 오류 없음', errors.length === 0, errors.join(' | '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message.split('\n')[0]); }

await browser.close(); sv1.close(); sv2.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

// 시험 [실시간] 현황판 e2e — admin.html 기준선 + 과목 화면 안 현황판(PLATFORM-DESIGN §8.42·§8.54 조각 8)
//   A·B형 시험: 답 수의 분모 = 그 학생 시험지 문항 수(공통 + 그 형) · 자리판 = 그 반 마지막 컴퓨터실 자리 배치, 기본 교사 시점(교탁 아래·좌우 반대) · [학생 시점으로]
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp } from 'firebase/firestore';

const ADMIN_ROOT = new URL('../ohweb/public', import.meta.url).pathname;
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
const room = n => ({ name: n, rows: 2, cols: 3, cells: 'ss.ss.', order: 'row' }); // 자리 1·2 / 3·4, 오른쪽 통로
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  const st = (id, name, number) => setDoc(doc(db, 'students/' + id), { name, schoolName: 'S중', grade: '1', class: '2', number, registered: true });
  await st('S1', '가학생', 1); await st('S2', '나학생', 2); await st('S3', '다학생', 3); await st('S4', '라학생', 4); await st('S5', '마학생', 5);
  await setDoc(doc(db, 'courses/C1'), { name: '정보', year: 2026, semester: 2, schoolName: 'S중', grade: '1', classes: ['2'], units: [], status: 'active' });
  await setDoc(doc(db, 'exams/EX'), { title: '윤리 시험', forms: ['A', 'B'], courseId: 'C1', createdAt: '2027-03-01' });
  const q = (id, order, form) => setDoc(doc(db, 'exam_questions/' + id), { examId: 'EX', order, title: id, type: 'mc', form, points: 1 });
  await q('A1', 1, 'A'); await q('A2', 2, 'A'); await q('A3', 3, 'A'); await q('B1', 4, 'B'); await q('B2', 5, 'B'); await q('B3', 6, 'B'); await q('C1', 7, '');
  await setDoc(doc(db, 'exam_assignments/AS1'), { examId: 'EX', schoolName: 'S중', grade: '1', class: '2', status: 'OFF', duration: 45, formMode: 'student', formByStudent: { S1: 'A', S2: 'B', S3: 'A', S4: 'B' }, createdAt: '2027-03-02' });
  const now = new Date().toISOString();
  await setDoc(doc(db, 'exam_progress/AS1_S1'), { asId: 'AS1', studentId: 'S1', name: '가학생', class: '2', num: '1', status: 'started', startTime: now, form: 'A', answeredCount: 2, alertCount: 1, liveAnswers: { A1: '첫 답', A2: '' }, lastSeenAt: Timestamp.now() });
  await setDoc(doc(db, 'exam_progress/AS1_S2'), { asId: 'AS1', studentId: 'S2', name: '나학생', class: '2', num: '2', status: 'started', startTime: now, form: 'B', answeredCount: 4, lastSeenAt: Timestamp.now() });
  const key = 'S중__g1__c2';
  // 마지막 것은 일반 교실, 그 전 것이 컴퓨터실 → 컴퓨터실 것을 쓴다
  await setDoc(doc(db, 'seat_plans/P1'), { classKey: key, title: '컴실 옛 배치', room: room('컴실'), seats: [{ no: 1, sid: 'S4' }, { no: 2, sid: 'S3' }, { no: 3, sid: 'S2' }, { no: 4, sid: 'S1' }], createdAt: Timestamp.fromMillis(Date.now() - 86400000 * 3) });
  await setDoc(doc(db, 'seat_plans/P2'), { classKey: key, title: '컴실 새 배치', room: room('컴실'), seats: [{ no: 1, sid: 'S1' }, { no: 2, sid: 'S2' }, { no: 3, sid: 'S3' }, { no: 4, sid: 'S4' }], createdAt: Timestamp.fromMillis(Date.now() - 86400000) });
  await setDoc(doc(db, 'seat_plans/P3'), { classKey: key, title: '2-1 교실', room: room('2-1'), seats: [{ no: 1, sid: 'S5' }], createdAt: Timestamp.now() });
});
const signUp = async (email, password) => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).localId;
const adminUid = await signUp(ADMIN_EMAIL, 'adminpw1');
await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/ohweb-93062/accounts:update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: adminUid, emailVerified: true }) });

let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const conf = `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
if (!auth.currentUser) await signInWithEmailAndPassword(auth, '${ADMIN_EMAIL}', 'adminpw1');`;
const type = p => p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8';
const sv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/firebase-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(conf); }
  try { const body = readFileSync(path.join(ADMIN_ROOT, p)); res.writeHead(200, { 'content-type': type(p) }); res.end(body); } catch { res.writeHead(404); res.end(); }
}).listen(8098);
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.route('**/*', async route => {
  const u = route.request().url();
  const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
  const kk = u.match(/^https:\/\/kakainfo\.com\/kaka\/([a-z-]+\.(css|svg|js))(?:\?v=\w+)?$/);
  if (kk) return route.fulfill({ status: 200, contentType: type(kk[1]), body: readFileSync(new URL('../ohinfo/public/kaka/' + kk[1], import.meta.url).pathname) });
  if (u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
const errors = [];
try {
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  await p.goto('http://localhost:8098/admin.html#grade=EX&as=AS1');
  await p.waitForFunction(() => document.getElementById('res_asId')?.value === 'AS1', null, { timeout: 20000 });
  await p.click('#resModeLive');
  await p.waitForSelector('.live-grid.is-seats .live-card', { timeout: 15000 });
  const cards = await p.$$eval('.live-card', cs => cs.map(c => c.querySelector('.lc-name').textContent + '|' + c.textContent.replace(/\s+/g, ' ')));
  ok('A형 학생 = 답 2/4문항(공통 1 + A형 3) · A형', cards.some(c => c.startsWith('1. 가학생') && /답 2\/4문항 · A형/.test(c)), JSON.stringify(cards));
  ok('B형 학생 = 답 4/4문항', cards.some(c => c.startsWith('2. 나학생') && /답 4\/4문항 · B형/.test(c)));
  const seatNames = () => p.$$eval('.live-grid.is-seats > *', cs => cs.map(c => c.querySelector('.lc-name')?.textContent || (c.classList.contains('live-gap') ? '_' : '□')));
  // 교사 시점: 아래 줄(3·4번 자리)이 위로, 좌우 반대 → [통로, 4, 3] [통로, 2, 1]
  ok('자리판 = 마지막 컴퓨터실 배치(일반 교실 배치 아님), 기본 교사 시점', JSON.stringify(await seatNames()) === JSON.stringify(['_', '4. 라학생', '3. 다학생', '_', '2. 나학생', '1. 가학생']), JSON.stringify(await seatNames()));
  ok('교사 시점: 칠판·교탁이 아래', await p.evaluate(() => { const w = document.querySelector('.live-seatwrap'); return w.lastElementChild.classList.contains('live-front'); }));
  ok('자리 배치에 없는 학생은 아래 따로', /자리 배치에 없는 학생/.test(await p.textContent('#liveBoard')) && cards.some(c => c.startsWith('5. 마학생')));
  await p.click('text=학생 시점으로');
  await p.waitForFunction(() => document.querySelector('.live-seatwrap').firstElementChild.classList.contains('live-front'));
  ok('[학생 시점으로] → 교탁 위, 1번 자리 왼쪽 위', JSON.stringify(await seatNames()) === JSON.stringify(['1. 가학생', '2. 나학생', '_', '3. 다학생', '4. 라학생', '_']), JSON.stringify(await seatNames()));
  await p.goto('about:blank'); await p.goto('http://localhost:8098/admin.html#grade=EX&as=AS1'); await p.waitForFunction(() => document.getElementById('res_asId')?.value === 'AS1', null, { timeout: 20000 });
  await p.click('#resModeLive'); await p.waitForSelector('.live-seatwrap');
  ok('보는 방향을 기억', await p.evaluate(() => document.querySelector('.live-seatwrap').firstElementChild.classList.contains('live-front')));
  // ── 과목 화면 안 현황판 ──
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'exam_assignments/AS1'), { status: 'ON' }, { merge: true }); });
  await p.evaluate(() => localStorage.removeItem('live_flip'));
  await p.goto('http://localhost:8098/k/course.html?id=C1#exam');
  await p.waitForSelector('[data-em-live="AS1"]', { timeout: 20000 });
  await p.evaluate(() => { window.__same = 1; });
  await p.click('[data-em-live="AS1"]');
  await p.waitForSelector('#elBoard .live-seatwrap .live-card', { timeout: 15000 });
  ok('[현황]은 페이지 이동 없이 과목 화면 안(#live=AS1)', await p.evaluate(() => window.__same === 1 && location.hash === '#live=AS1' && document.querySelector('h2.t-h2').textContent.includes('윤리 시험')));
  const ncards = await p.$$eval('#elBoard .live-card', cs => cs.map(c => c.textContent.replace(/\s+/g, ' ')));
  ok('A형 2/4·B형 4/4 문항(분모는 그 시험지 문항 수), 이탈 1 표시', ncards.some(c => /가학생.*답 2\/4문항 · A형.*이탈 1/.test(c)) && ncards.some(c => /나학생.*답 4\/4문항 · B형/.test(c)));
  ok('자리판·교사 시점·자리 밖 학생 따로', await p.evaluate(() => document.querySelector('.live-seatwrap').lastElementChild.classList.contains('live-front') && /자리 배치에 없는 학생/.test(document.getElementById('elBoard').textContent)));
  ok('범례: 미입장 3 · 푸는 중 2', await p.evaluate(() => { const t = document.querySelector('.live-legend').textContent; return t.includes('미입장 3') && t.includes('푸는 중 2'); }));
  await p.click('[data-el-flip]');
  await p.waitForFunction(() => document.querySelector('.live-seatwrap').firstElementChild.classList.contains('live-front'));
  ok('[학생 시점으로] → 교탁 위', true);
  await p.click('.live-card[data-sid="S1"]');
  await p.waitForSelector('.el-peek', { timeout: 5000 });
  ok('카드를 누르면 현재 답(읽기 전용): 이름·첫 답·아직 답 없음', await p.evaluate(() => { const t = document.getElementById('elPeek').textContent; return t.includes('가학생') && t.includes('첫 답') && t.includes('아직 답 없음'); }));
  await p.evaluate(() => { document.getElementById('elBoard').dataset.keep = '1'; });
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'exam_progress/AS1_S5'), { asId: 'AS1', studentId: 'S5', name: '마학생', class: '2', num: '5', status: 'started', startTime: new Date().toISOString(), answeredCount: 1, lastSeenAt: Timestamp.now() }); await setDoc(doc(c.firestore(), 'exam_progress/AS1_S1'), { alertCount: 2, liveAnswers: { A1: '고친 답' } }, { merge: true }); });
  await p.waitForFunction(() => document.getElementById('elPeek').textContent.includes('고친 답') && document.querySelector('.live-legend').textContent.includes('푸는 중 3'), null, { timeout: 15000 });
  ok('실시간: 학생이 답을 고치면 열려 있는 답 보기와 범례가 바로 바뀜(화면 안 새로고침 없이)', await p.evaluate(() => window.__same === 1));
  await p.click('[data-el-close]');
  ok('[닫기]: 답 보기 사라짐', await p.evaluate(() => !document.querySelector('.el-peek')));
  await p.click('[data-el-back]'); await p.waitForSelector('.em-x');
  ok('← 시험 목록으로(#exam), 구독 끊김', await p.evaluate(() => location.hash === '#exam'));
  await p.goto('http://localhost:8098/k/course.html?id=C1#live=AS1'); await p.reload();
  ok('#live=배정 주소로 바로 열기', await p.waitForSelector('#elBoard .live-card', { timeout: 15000 }).then(() => true).catch(() => false));
  ok('화면 오류 없음', errors.length === 0, errors.join(' | '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message.split('\n')[0]); }
await browser.close(); sv.close(); await env.cleanup();
console.log(fails ? `실패 ${fails}건` : '전부 통과');
process.exit(fails ? 1 : 0);

// 과목 [평가] › 시험 관리를 과목 화면 안에서(PLATFORM-DESIGN §8.54, k/exam-manage.js) — 목록·배정 상태·지정/빼기·끝내기, 무거운 화면은 admin.html?course= 로 갔다가 돌아옴.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';

const ADMIN_ROOT = process.env.ADMIN_ROOT || new URL('../ohweb/public', import.meta.url).pathname; // (나누기 전 비교용으로 다른 폴더를 줄 수 있다)
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
const live = { lockStart: new Date(Date.now() - 600000), lockEnd: new Date(Date.now() + 3600000), status: 'OFF' };
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore(), S = (p, d) => setDoc(doc(db, p), d);
  await S('courses/C1', { name: '정보', year: 2026, semester: 2, schoolName: 'S중', grade: '1', classes: ['1', '2'], units: [], status: 'active' });
  await S('exams/EXA', { title: '가 시험(정보 지정)', courseId: 'C1', desc: '기말', createdAt: '2027-03-05' });
  await S('exams/EXC', { title: '다 시험(미지정)', createdAt: '2027-03-03' });
  await S('exams/EXD', { title: '라 시험(다른 과목)', courseId: 'C2', createdAt: '2027-03-02' });
  await S('exam_assignments/ASA1', { examId: 'EXA', schoolName: 'S중', grade: '1', class: '1', code: 'K1', createdAt: '2027-03-05', ...live });
  await S('exam_assignments/ASA2', { examId: 'EXA', schoolName: 'S중', grade: '1', class: '2', code: 'K2', status: 'OFF', createdAt: '2027-03-05' });
  await S('exams/EXG', { title: '지 시험(배정 없음)', courseId: 'C1', createdAt: '2027-03-04' });
  await S('exam_assignments/ASF1', { examId: 'EXF', schoolName: 'S중', grade: '1', class: '1', status: 'OFF', formMode: 'student', formByStudent: { S1: 'A', S2: 'B', S3: 'A' }, createdAt: '2027-03-05' });
  await S('exam_progress/ASF1_S2', { asId: 'ASF1', examId: 'EXF', studentId: 'S2', status: 'started', startTime: new Date().toISOString(), form: 'B', grade: '1', class: '1', num: 2, name: '이' });
  await S('exams/EXF', { title: '유형 시험', courseId: 'C1', forms: ['A', 'B'], createdAt: '2027-03-01' });
  for (const [i, n] of [[1, '김'], [2, '이'], [3, '박']]) await S('students/S' + i, { name: n, schoolName: 'S중', grade: '1', class: '1', number: i });
  await S('students/S9', { name: '다른반', schoolName: 'S중', grade: '1', class: '2', number: 1 });
  await S('exam_progress/ASA2_S1', { asId: 'ASA2', examId: 'EXA', studentId: 'S1', status: 'submitted', needsManual: true, grade: '1', class: '2', num: 1, name: '박서준' });
  await S('exam_progress/ASA1_S1', { asId: 'ASA1', examId: 'EXA', studentId: 'S1', status: 'submitted', needsManual: false, grade: '1', class: '1', num: 1, name: '김하늘', totalScore: 80, totalPoints: 100, form: 'A', startTime: new Date('2027-03-05T09:00:00'), submitTime: '2027-03-05T09:30:00', alertCount: 5 });
  await S('exam_progress/ASA1_S2', { asId: 'ASA1', examId: 'EXA', studentId: 'S2', status: 'submitted', needsManual: false, grade: '1', class: '1', num: 2, name: '=이도윤', totalScore: 60, totalPoints: 100 });
});
const signUp = async (email, password) => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).localId;
const adminUid = await signUp(ADMIN_EMAIL, 'adminpw1');
await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/ohweb-93062/accounts:update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: adminUid, emailVerified: true }) });

await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'classlog_users/' + adminUid), { schoolCode: 'SC', teacherId: 'T1', status: 'approved' }); });
const day = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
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
  const k = u.match(/^https:\/\/kakainfo\.com\/kaka\/([a-z-]+\.(css|svg|js))(?:\?v=\w+)?$/);
  if (k) return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(new URL('../ohinfo/public/kaka/' + k[1], import.meta.url).pathname) });
  if (u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
const errors = [];
const readDoc = async path => { let d; await env.withSecurityRulesDisabled(async c => { d = (await getDoc(doc(c.firestore(), path))).data(); }); return d; };
const p = await ctx.newPage();
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|net::/.test(m.text())) errors.push(m.text()); });
p.on('dialog', d => d.accept());
const B = 'http://localhost:8098';
const menu = async (scope, attr) => { await p.click(`${scope} .em-more:has([${attr}]) > summary`); await p.click(`${scope} [${attr}]`); }; // ⋯ 메뉴를 열고 항목 누르기
// 내 시간표를 캐시에 미리 넣어 둔다(교시 고르기용). 1학년 1반은 내일 2교시(10:00~10:50)에만 수업
await p.addInitScript(([d]) => { try { localStorage.setItem('kaka_tt', JSON.stringify({ id: 'SC:T1', at: Date.now(), times: ['1(09:00)', '2(10:00)', '3(11:00)'], lessons: [{ date: d, period: 2, grade: '1', class: '1', subjectName: '정보' }] })); } catch (e) {} }, [day]);
const hhmm = async id => { await new Promise(r => setTimeout(r, 700)); const d = await readDoc('exam_assignments/' + id); return d.lockStart ? d.lockStart.toDate().toTimeString().slice(0, 5) + '~' + d.lockEnd.toDate().toTimeString().slice(0, 5) : ''; };
try {
  await p.goto(B + '/k/course.html?id=C1#exam');
  await p.waitForSelector('.em-x[data-exam="EXF"] .em-as li', { timeout: 20000 });
  // 교시로 시험 시간
  await p.click('.em-x[data-exam="EXF"] [data-em-lock="ASF1"]');
  await p.waitForSelector('.k-dialog select[name="per"]', { timeout: 5000 });
  ok('시험 시간 창: 내 시간표가 있으면 교시 고르기가 보임(1~3교시 + 시간표대로)', await p.evaluate(() => document.querySelector('.k-dialog select[name="per"]').options.length === 5));
  await p.fill('.k-dialog input[name="day"]', day); await p.selectOption('.k-dialog select[name="per"]', '3');
  await p.click('.k-dialog .k-btn--primary');
  await p.waitForFunction(() => !document.querySelector('.k-dialog'), null, { timeout: 8000 });
  ok('3교시 고르면 직접 쓴 시각 대신 그 교시 시각(11:00~11:50)', await hhmm('ASF1') === '11:00~11:50', await hhmm('ASF1'));
  await p.click('.em-x[data-exam="EXF"] [data-em-lock="ASF1"]');
  await p.fill('.k-dialog input[name="day"]', day); await p.selectOption('.k-dialog select[name="per"]', 'tt');
  await p.click('.k-dialog .k-btn--primary');
  await p.waitForFunction(() => !document.querySelector('.k-dialog'), null, { timeout: 8000 });
  ok('시간표대로: 그날 1반 수업 교시(2교시 10:00~10:50)', await hhmm('ASF1') === '10:00~10:50', await hhmm('ASF1'));
  // 배정 만들기 + 시간표대로 (2반은 그날 수업 없음)
  await p.click('.em-x[data-exam="EXG"] [data-em-assign]');
  await p.waitForSelector('.k-dialog select[name="per"]');
  await p.fill('.k-dialog input[name="day"]', day); await p.selectOption('.k-dialog select[name="per"]', 'tt');
  await p.click('.k-dialog .k-btn--primary');
  await new Promise(r => setTimeout(r, 600));
  ok('시간표에 수업 없는 반(2반)이 끼면 거절: 쓴 값·교시 그대로 대화상자가 다시 열림', await p.evaluate(() => document.querySelector('.k-dialog select[name="per"]')?.value === 'tt' && document.querySelector('.k-dialog input[name="day"]')?.value !== ''));
  await p.uncheck('.k-dialog input[name="c_2"]'); await p.click('.k-dialog .k-btn--primary');
  await p.waitForSelector('.em-x[data-exam="EXG"] .em-as li', { timeout: 10000 });
  let g; await env.withSecurityRulesDisabled(async c => { const q = await c.firestore().collection('exam_assignments').where('examId', '==', 'EXG').get(); g = q.docs.map(d => ({ id: d.id, ...d.data() })); });
  ok('배정 + 시간표대로: 1반만·10:00~10:50', g.length === 1 && g[0].class === '1' && await hhmm(g[0].id) === '10:00~10:50');
  // 시험지 유형
  await p.evaluate(() => { window.__same = 1; });
  await menu('.em-x[data-exam="EXF"]', 'data-em-form="ASF1"');
  await p.waitForSelector('.k-dialog select[name="mode"]');
  ok('유형 창: 학생별·응시 시작한 학생(이)은 B형 고정(고르기 없음)', await p.evaluate(() => document.querySelector('select[name="mode"]').value === 'student' && !document.querySelector('select[name="f_S2"]') && document.querySelector('.k-dialog').textContent.includes('B형 고정') && !!document.querySelector('select[name="f_S1"]')));
  await p.selectOption('select[name="f_S1"]', 'B'); await p.click('.k-dialog .k-btn--primary');
  await p.waitForFunction(() => !document.querySelector('.k-dialog'), null, { timeout: 8000 });
  ok('학생별 저장: S1 B·S3 A·S2(시작함) B 그대로', JSON.stringify((await readDoc('exam_assignments/ASF1')).formByStudent) === JSON.stringify({ S1: 'B', S2: 'B', S3: 'A' }));
  await menu('.em-x[data-exam="EXF"]', 'data-em-form="ASF1"');
  await p.check('input[name="auto"]'); await p.click('.k-dialog .k-btn--primary');
  await p.waitForFunction(() => !document.querySelector('.k-dialog'), null, { timeout: 8000 });
  ok('번호순 다시 나누기: S1 A·S3 A, 응시 시작한 S2 는 B 그대로', JSON.stringify((await readDoc('exam_assignments/ASF1')).formByStudent) === JSON.stringify({ S1: 'A', S2: 'B', S3: 'A' }));
  await menu('.em-x[data-exam="EXF"]', 'data-em-form="ASF1"');
  await p.selectOption('select[name="mode"]', 'B'); await p.click('.k-dialog .k-btn--primary');
  await p.waitForFunction(() => !document.querySelector('.k-dialog'), null, { timeout: 8000 });
  ok('반 전체 B형: formMode B', (await readDoc('exam_assignments/ASF1')).formMode === 'B');
  ok('유형 없는 시험엔 [시험지 유형] 메뉴가 없음', !(await p.$('.em-x[data-exam="EXA"] [data-em-form]')));
  // 정답 공개
  ok('처음엔 정답 비공개(메뉴: 정답 공개하기)', (await p.textContent('.em-x[data-exam="EXF"] [data-em-reveal="ASF1"]')).includes('정답 공개하기'));
  await menu('.em-x[data-exam="EXF"]', 'data-em-reveal="ASF1"');
  await p.waitForFunction(() => [...document.querySelectorAll('.em-x[data-exam="EXF"] .em-as li > .t-small')].some(x => x.textContent.includes('정답 공개')), null, { timeout: 8000 });
  ok('정답 공개 켬: revealAnswers true·줄에 표시', (await readDoc('exam_assignments/ASF1')).revealAnswers === true);
  await menu('.em-x[data-exam="EXF"]', 'data-em-reveal="ASF1"');
  await p.waitForFunction(() => ![...document.querySelectorAll('.em-x[data-exam="EXF"] .em-as li > .t-small')].some(x => x.textContent.includes('정답 공개')), null, { timeout: 8000 });
  ok('다시 누르면 비공개', (await readDoc('exam_assignments/ASF1')).revealAnswers === false);
  // 지금 바로 열기
  await menu('.em-x[data-exam="EXF"]', 'data-em-open="ASF1"');
  await p.waitForFunction(() => document.querySelector('.em-x[data-exam="EXF"] .em-as li')?.textContent.includes('진행 중'), null, { timeout: 8000 });
  const op = await readDoc('exam_assignments/ASF1');
  ok('지금 바로 열기: status ON·openedAt 기록·줄이 진행 중, 열린 뒤엔 메뉴에서 빠짐', op.status === 'ON' && !!op.openedAt && !(await p.$('.em-x[data-exam="EXF"] [data-em-open="ASF1"]')));
  ok('페이지 이동 없이 처리됨', await p.evaluate(() => window.__same === 1));
  ok('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { fails++; console.log('❌ 예외: ' + e.message.split('\n')[0], JSON.stringify(errors).slice(0, 600)); }
await browser.close(); sv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

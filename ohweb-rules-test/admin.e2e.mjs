// 시험 관리(admin.html) 안전망 — 파일을 나눠도 동작이 그대로인지 본다(PLATFORM-DESIGN §10 4단계).
//   관리자 로그인 → 시험 목록 → 시험 추가 → 문제 관리 → 배정 관리 → 결과 조회 → 채점 모달 → 문항별 채점 → 화면 오류 없음
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp } from 'firebase/firestore';

const ADMIN_ROOT = process.env.ADMIN_ROOT || new URL('../ohweb/public', import.meta.url).pathname; // (나누기 전 비교용으로 다른 폴더를 줄 수 있다)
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
  await st('S1', '가학생', 1); await st('S2', '나학생', 2);
  await setDoc(doc(db, 'exams/EX'), { title: '윤리 시험', createdAt: '2027-03-01' });
  await setDoc(doc(db, 'exam_questions/Q1'), { examId: 'EX', order: 1, type: 'mc', title: '1+1은?', options: ['2', '3'], points: 10 });
  await setDoc(doc(db, 'exam_answers/Q1'), { examId: 'EX', answer: '0', testCases: [] });
  await setDoc(doc(db, 'exam_questions/Q2'), { examId: 'EX', order: 2, type: 'essay', title: '까닭을 쓰시오', points: 20 });
  await setDoc(doc(db, 'exam_assignments/AS1'), { examId: 'EX', schoolName: 'S중', grade: '1', class: '2', status: 'OFF', duration: 45, createdAt: '2027-03-02' });
  const now = new Date().toISOString();
  await setDoc(doc(db, 'exam_progress/AS1_S1'), { asId: 'AS1', examId: 'EX', studentId: 'S1', name: '가학생', grade: '1', class: '2', num: '1', status: 'submitted', needsManual: true, startTime: now, submitTime: now });
  await setDoc(doc(db, 'exam_progress/AS1_S2'), { asId: 'AS1', examId: 'EX', studentId: 'S2', name: '나학생', grade: '1', class: '2', num: '2', status: 'submitted', needsManual: false, score: 10, startTime: now, submitTime: now });
  const r = (id, sid, q, extra) => setDoc(doc(db, 'exam_results/' + id), { asId: 'AS1', examId: 'EX', studentId: sid, name: sid === 'S1' ? '가학생' : '나학생', ...extra });
  await r('R1', 'S1', 1, { qIdx: 0, questionId: 'Q1', type: 'mc', title: '1+1은?', value: '0', check: 'correct', feedback: 'manual', maxScore: 10, score: 0 });
  await r('R2', 'S1', 2, { qIdx: 1, questionId: 'Q2', type: 'essay', title: '까닭을 쓰시오', value: '그냥 그렇다', feedback: 'manual', maxScore: 20, score: 0 });
  await r('R3', 'S2', 1, { qIdx: 0, questionId: 'Q1', type: 'mc', title: '1+1은?', value: '0', check: 'correct', feedback: 'correct', maxScore: 10, score: 10 });
  await r('R4', 'S2', 2, { qIdx: 1, questionId: 'Q2', type: 'essay', title: '까닭을 쓰시오', value: '모른다', feedback: '', maxScore: 20, score: 5, teacherGradedAt: now });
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
  if (u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
const errors = [];
const p = await ctx.newPage();
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|net::/.test(m.text())) errors.push(m.text()); });
try {
  await p.goto('http://localhost:8098/admin.html');
  await p.waitForSelector('#examList .exam-row, #examList [class*=row], #examList > *:not(.empty-state)', { timeout: 20000 }).catch(() => {});
  await p.waitForFunction(() => document.getElementById('examList')?.textContent.includes('윤리 시험'), null, { timeout: 20000 }).catch(() => {});
  ok('로그인 후 시험 관리 화면', (await p.textContent('#section-exam h1')).includes('시험 관리') && await p.isVisible('#section-exam'));
  ok('시험 목록: 윤리 시험', (await p.textContent('#examList')).includes('윤리 시험'));
  await p.fill('#exam_title', '새 시험'); await p.evaluate(() => window.saveExam());
  await p.waitForFunction(() => document.getElementById('examList').textContent.includes('새 시험'), null, { timeout: 10000 }).catch(() => {});
  ok('시험 추가: 목록에 뜸', (await p.textContent('#examList')).includes('새 시험'));
  await p.evaluate(() => window.setExamCtx && window.setExamCtx(''));
  await p.evaluate(() => { sessionStorage.setItem('_examCtx', 'EX'); });
  await p.reload();
  await p.waitForFunction(() => document.getElementById('examList')?.textContent.includes('윤리 시험'), null, { timeout: 20000 });
  await p.evaluate(() => window.showExamTab('questions'));
  await p.waitForFunction(() => document.getElementById('qList')?.textContent.includes('1+1은?'), null, { timeout: 10000 }).catch(() => {});
  ok('문제 관리: 문항 두 개', (await p.textContent('#qList')).includes('1+1은?') && (await p.textContent('#qList')).includes('까닭을 쓰시오'));
  await p.evaluate(() => window.showExamTab('assign'));
  await p.waitForFunction(() => document.getElementById('assignList')?.textContent.includes('윤리 시험'), null, { timeout: 10000 }).catch(() => {});
  ok('배정 관리: 배정 한 개', (await p.textContent('#assignList')).includes('윤리 시험') && (await p.textContent('#assignList')).includes('1'));
  await p.evaluate(() => window.showExamTab('results'));
  await p.waitForFunction(() => document.getElementById('res_asId')?.options.length > 1, null, { timeout: 10000 });
  await p.selectOption('#res_asId', 'AS1');
  await p.waitForFunction(() => document.getElementById('resultTable')?.textContent.includes('가학생'), null, { timeout: 10000 }).catch(() => {});
  const tbl = await p.textContent('#resultTable');
  ok('결과 조회: 학생 두 명·채점 전 표시', tbl.includes('가학생') && tbl.includes('나학생') && tbl.includes('채점 전'));
  await p.evaluate(() => window.gradeStudent('AS1', 'S1', 'AS1_S1'));
  await p.waitForSelector('#gradeModal', { timeout: 10000 });
  const gm = await p.textContent('#gradeModal');
  ok('채점 모달: 이름·문항·학생 답', gm.includes('가학생 채점') && gm.includes('까닭을 쓰시오') && gm.includes('그냥 그렇다'));
  await p.evaluate(() => document.getElementById('gradeModal').remove());
  await p.evaluate(() => window.setResultMode('grade'));
  await p.waitForFunction(() => !document.getElementById('qGradeBoard').classList.contains('hidden') && document.getElementById('qGradeBoard').textContent.includes('그냥 그렇다'), null, { timeout: 10000 }).catch(() => {});
  ok('문항별 채점: 학생 답이 보임', (await p.textContent('#qGradeBoard')).includes('그냥 그렇다') || (await p.textContent('#qGradeBoard')).includes('까닭을 쓰시오'), (await p.textContent('#qGradeBoard')).slice(0, 120));
  const board = await p.innerHTML('#qGradeBoard');
  ok('문항별 채점 보드: 이모지 없음·아이콘 사용(§7.2)', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{23F3}]/u.test(board) && board.includes('#ic-ai'), board.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u)?.[0] || '');
  await p.evaluate(() => window.setResultMode('live'));
  await p.waitForSelector('.live-grid', { timeout: 10000 }).catch(() => {});
  ok('실시간 현황판 열림', await p.locator('.live-grid').count() > 0);
  ok('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { fails++; console.log('❌ 예외: ' + e.message.split('\n')[0], JSON.stringify(errors).slice(0, 600)); }
await browser.close(); sv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

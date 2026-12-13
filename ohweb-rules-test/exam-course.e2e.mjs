// 시험의 과목 소속(courseId) — 시험 관리 ?course= 필터·미지정 구역·지정/해제·새 시험 자동 소속, 과목 [평가] 탭의 시험 목록(examGradeRows) 호환.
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
const room = n => ({ name: n, rows: 2, cols: 3, cells: 'ss.ss.', order: 'row' }); // 자리 1·2 / 3·4, 오른쪽 통로
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore(), S = (p, d) => setDoc(doc(db, p), d);
  await S('courses/C1', { name: '정보', year: 2026, semester: 2, schoolName: 'S중', grade: '1', classes: ['1', '2'], units: [], status: 'active' });
  await S('courses/C2', { name: '앱 프로그래밍', year: 2026, semester: 2, schoolName: 'S중', grade: '2', classes: ['1'], units: [], status: 'active' });
  await S('exams/EXA', { title: '가 시험(정보 지정)', courseId: 'C1', createdAt: '2027-03-05' });
  await S('exams/EXB', { title: '나 시험(배정만 맞음)', createdAt: '2027-03-04' });
  await S('exams/EXC', { title: '다 시험(미지정)', createdAt: '2027-03-03' });
  await S('exams/EXD', { title: '라 시험(앱 지정)', courseId: 'C2', createdAt: '2027-03-02' });
  await S('exam_assignments/ASB', { examId: 'EXB', schoolName: 'S중', grade: '1', class: '2', status: 'OFF', createdAt: '2027-03-04' });
  await S('exam_assignments/ASD', { examId: 'EXD', schoolName: 'S중', grade: '1', class: '2', status: 'OFF', createdAt: '2027-03-02' });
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
  const k = u.match(/^https:\/\/kakainfo\.com\/kaka\/([a-z-]+\.(css|svg|js))(?:\?v=\w+)?$/);
  if (k) return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(new URL('../ohinfo/public/kaka/' + k[1], import.meta.url).pathname) });
  if (u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
const errors = [];
const readDoc = async path => { let d; await env.withSecurityRulesDisabled(async c => { d = (await getDoc(doc(c.firestore(), path))).data(); }); return d; };
const p = await ctx.newPage();
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|net::/.test(m.text())) errors.push(m.text()); });
const titles = sel => p.$$eval(sel + ' .ag-name', els => els.map(e => e.textContent));
try {
  await p.goto('http://localhost:8098/admin.html?course=C1&legacy=1#exam');
  await p.waitForFunction(() => document.getElementById('examList')?.textContent.includes('가 시험'), null, { timeout: 20000 });
  ok('?course= : 그 과목 시험만 본문에', (await titles('#examList > .ag-list')).join() === '가 시험(정보 지정)', (await titles('#examList > .ag-list')).join());
  ok('?course= : 미지정 시험은 접힌 구역(2개)', !(await p.$eval('#examUnassigned', d => d.open)) && (await p.textContent('#examUnassigned summary')).includes('2개'));
  ok('?course= : 다른 과목 시험은 안 보임', !(await p.textContent('#examList')).includes('라 시험'));
  await p.click('#examUnassigned summary');
  await p.click('#examUnassigned .ag-g:has-text("다 시험") button:has-text("이 과목에 지정")');
  await p.waitForFunction(() => document.getElementById('examList').querySelector('.ag-list')?.textContent.includes('다 시험'), null, { timeout: 10000 });
  ok('미지정 → 이 과목에 지정: courseId 저장·본문으로 올라옴', (await readDoc('exams/EXC'))?.courseId === 'C1' && (await p.textContent('#examUnassigned')).includes('나 시험') && !(await p.textContent('#examUnassigned')).includes('다 시험'));
  await p.selectOption('#examList > .ag-list .ag-g:has-text("다 시험") select', '');
  await p.waitForFunction(() => document.getElementById('examUnassigned')?.textContent.includes('다 시험'), null, { timeout: 10000 });
  ok('지정 풀기: courseId 필드가 사라짐', (await readDoc('exams/EXC')) && !('courseId' in (await readDoc('exams/EXC'))));
  await p.fill('#exam_title', '새 시험'); await p.evaluate(() => window.saveExam());
  await p.waitForFunction(() => document.getElementById('examList').querySelector('.ag-list')?.textContent.includes('새 시험'), null, { timeout: 10000 });
  let nid; await env.withSecurityRulesDisabled(async c => { const q = await c.firestore().collection('exams').where('title', '==', '새 시험').get(); nid = q.docs[0]?.data().courseId; });
  ok('?course= 에서 만든 새 시험: courseId 자동', nid === 'C1');
  await p.goto('http://localhost:8098/admin.html#exam');
  await p.waitForFunction(() => document.getElementById('examList')?.textContent.includes('가 시험'), null, { timeout: 20000 });
  const all = await titles('#examList');
  ok('과목 밖: 시험 전부 + 과목 표시', all.length === 5 && !(await p.$('#examUnassigned')) && (await p.textContent('#examList')).includes('앱 프로그래밍'), all.join());
  await p.selectOption('#examList .ag-g:has-text("라 시험") select', 'C1');
  await new Promise(r => setTimeout(r, 800));
  ok('과목 밖에서 과목 바꾸기', (await readDoc('exams/EXD'))?.courseId === 'C1');
  await p.selectOption('#examList .ag-g:has-text("라 시험") select', 'C2');
  await new Promise(r => setTimeout(r, 800));
  // 과목 [평가] 탭이 쓰는 목록
  const rows = async cid => p.evaluate(async cid => {
    const { examGradeRows } = await import('/k/exam-status.js?v=1213');
    const { db } = await import('/firebase-config.js');
    const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js');
    const c = { id: cid, ...(await getDoc(doc(db, 'courses', cid))).data() };
    return (await examGradeRows(c)).map(x => x.examId + ':' + x.rows.length);
  }, cid);
  const r1 = await rows('C1'), r2 = await rows('C2');
  ok('[평가] 탭: courseId 시험(배정 없어도) + 배정 맞는 미지정 시험, 중복 없음', r1.length === 3 && r1.includes('EXA:0') && r1.includes('EXB:1') && new Set(r1.map(x => x.split(':')[0])).size === 3, r1.join());
  ok('[평가] 탭: 다른 과목 courseId 시험은 배정이 맞아도 제외', !r1.some(x => x.startsWith('EXD')), r1.join());
  ok('[평가] 탭: 다른 과목은 자기 시험', r2.join() === 'EXD:1', r2.join());
  ok('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { fails++; console.log('❌ 예외: ' + e.message.split('\n')[0], JSON.stringify(errors).slice(0, 600)); }
await browser.close(); sv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

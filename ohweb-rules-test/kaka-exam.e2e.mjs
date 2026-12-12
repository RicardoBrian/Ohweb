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
  await S('exam_progress/ASA2_S1', { asId: 'ASA2', examId: 'EXA', studentId: 'S1', status: 'submitted', needsManual: true });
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
p.on('dialog', d => d.accept());
const B = 'http://localhost:8098';
try {
  await p.goto(B + '/k/course.html?id=C1#assess');
  await p.waitForSelector('a[data-sub="exam"]', { timeout: 20000 });
  await p.evaluate(() => { window.__same = 1; });
  await p.click('a[data-sub="exam"]');
  await p.waitForSelector('.em-x', { timeout: 15000 });
  ok('[시험 관리]는 페이지 이동 없이 과목 화면 안에서', await p.evaluate(() => window.__same === 1 && location.pathname.endsWith('/k/course.html') && location.hash === '#exam'));
  ok('안쪽 탭 [시험 관리]가 현재', await p.$eval('a[data-sub="exam"]', a => a.getAttribute('aria-current') === 'page'));
  const t = await p.textContent('#body');
  ok('이 과목 시험만 본문에(다른 과목 시험 안 보임)', t.includes('가 시험') && !t.includes('라 시험'));
  ok('배정 상태: 1반 열림·2반 닫힘·코드·시험 중·채점 대기', await p.$eval('.em-x[data-exam="EXA"]', el => { const r = [...el.querySelectorAll('.em-as li')].map(l => l.textContent); return r.length === 2 && r[0].includes('열림') && r[0].includes('K1') && r[1].includes('닫힘') && el.textContent.includes('시험 중 1') && el.textContent.includes('채점 대기 1'); }));
  if (process.env.SHOT_DIR) await p.screenshot({ path: process.env.SHOT_DIR + '/exam-manage.png', clip: { x: 0, y: 0, width: 1100, height: 520 } });
  ok('미지정 시험은 접힌 구역', !(await p.$eval('#em-rest', d => d.open)) && (await p.textContent('#em-rest summary')).includes('1개'));
  await p.click('#em-rest summary');
  await p.click('#em-rest [data-em-set]');
  await p.waitForSelector('.em-x[data-exam="EXC"]:not(#em-rest *)', { timeout: 10000 });
  ok('[이 과목에 지정] → courseId 저장·본문으로 올라옴', (await readDoc('exams/EXC'))?.courseId === 'C1' && !(await p.$('#em-rest')));
  await p.click('.em-x[data-exam="EXC"] [data-em-unset]');
  await p.waitForSelector('#em-rest', { timeout: 10000 });
  const c = await readDoc('exams/EXC');
  ok('[빼기] → courseId 필드 삭제·미지정 구역으로', c && !('courseId' in c));
  await p.click('.em-x[data-exam="EXA"] [data-em-end="ASA1"]');
  await p.waitForFunction(() => !document.querySelector('[data-em-end]'), null, { timeout: 10000 });
  const a1 = await readDoc('exam_assignments/ASA1');
  ok('[지금 시험 끝내기] → lockEnd 지금·status OFF·줄이 닫힘', a1.status === 'OFF' && a1.lockEnd.toMillis() <= Date.now() + 1000 && (await p.textContent('.em-x[data-exam="EXA"]')).includes('시험 중') === false);
  // 새 시험·고치기·지우기(대화상자)
  await p.click('[data-em-new]');
  await p.fill('.k-dialog input[name="title"]', '  새 기말 ');
  await p.fill('.k-dialog input[name="desc"]', '설명글');
  await p.selectOption('.k-dialog select[name="forms"]', 'AB');
  await p.check('.k-dialog input[name="shuffle"]');
  await p.click('.k-dialog .k-btn--primary');
  await p.waitForSelector('.em-x:has-text("새 기말")', { timeout: 10000 });
  let nx; await env.withSecurityRulesDisabled(async c => { const q = await c.firestore().collection('exams').where('title', '==', '새 기말').get(); nx = { id: q.docs[0]?.id, ...q.docs[0]?.data() }; });
  ok('[새 시험]: 대화상자로 만들면 courseId·제목(공백 정리)·유형·섞기 저장, 목록에 바로', nx.courseId === 'C1' && nx.desc === '설명글' && nx.forms.join() === 'A,B' && nx.shuffleForms === true && !!nx.createdAt);
  await p.click(`.em-x[data-exam="${nx.id}"] [data-em-edit]`);
  ok('고치기 대화상자에 현재 값이 채워짐', await p.evaluate(() => document.querySelector('.k-dialog input[name="title"]').value === '새 기말' && document.querySelector('.k-dialog select[name="forms"]').value === 'AB' && document.querySelector('.k-dialog input[name="shuffle"]').checked));
  await p.fill('.k-dialog input[name="title"]', '새 기말 고침'); await p.selectOption('.k-dialog select[name="forms"]', ''); await p.uncheck('.k-dialog input[name="shuffle"]');
  await p.click('.k-dialog .k-btn--primary');
  await p.waitForSelector('.em-x:has-text("새 기말 고침")', { timeout: 10000 });
  const ed = await readDoc(`exams/${nx.id}`);
  ok('고치기 저장: 제목·유형 없음·섞기 끔, courseId 유지', ed.title === '새 기말 고침' && ed.forms.length === 0 && ed.shuffleForms === false && ed.courseId === 'C1');
  await p.click(`.em-x[data-exam="${nx.id}"] [data-em-edit]`); await p.click('.k-dialog [data-x]');
  await p.click(`.em-x[data-exam="${nx.id}"] [data-em-del]`);
  ok('지우기는 되돌릴 수 없다는 확인을 먼저 보임', (await p.textContent('.k-dialog')).includes('되돌릴 수 없습니다'));
  await p.click('.k-dialog [data-x]');
  ok('확인에서 닫으면 안 지워짐', !!(await readDoc(`exams/${nx.id}`)));
  await p.click(`.em-x[data-exam="${nx.id}"] [data-em-del]`); await p.click('.k-dialog .k-btn--danger');
  await p.waitForFunction(id => !document.querySelector(`.em-x[data-exam="${id}"]`), nx.id, { timeout: 10000 });
  ok('지우기: 시험 문서 삭제·목록에서 사라짐', !(await readDoc(`exams/${nx.id}`)));
  await p.click('[data-em-new]'); await p.click('.k-dialog .k-btn--primary');
  ok('제목 없이 만들면 안 만들어짐', (await p.$$('.em-x')).length === 2);
  // 무거운 화면으로 갔다가 돌아오기
  await p.click('.em-x[data-exam="EXA"] a[href*="tab=questions"]');
  await p.waitForFunction(() => location.pathname.endsWith('/admin.html'), null, { timeout: 15000 });
  await p.waitForFunction(() => document.getElementById('examTab-questions') && !document.getElementById('examTab-questions').classList.contains('hidden'), null, { timeout: 20000 });
  ok('문제 단추 → admin.html 문제 관리가 그 시험으로 열림', await p.evaluate(() => document.getElementById('exam_ctx')?.value === 'EXA'));
  ok('admin.html 위에 같은 과목 머리 + [시험 관리] 현재', await p.waitForSelector('#kCourseHead a[data-sub="exam"][aria-current="page"]', { timeout: 15000 }).then(() => true).catch(() => false));
  await p.click('#kCourseHead a[data-sub="exam"]');
  await p.waitForSelector('.em-x', { timeout: 15000 });
  ok('머리의 [시험 관리]로 같은 과목 [평가] › 시험 관리에 돌아옴', await p.evaluate(() => location.pathname.endsWith('/k/course.html') && location.search.includes('id=C1') && location.hash === '#exam'));
  // 채점 링크는 과목 머리를 단 채로 열고 안쪽 탭은 [채점]
  await p.goto(B + '/admin.html?course=C1#grade=EXA');
  ok('문항별 채점 화면: 안쪽 탭 [채점] 현재', await p.waitForSelector('#kCourseHead a[data-sub="grade"][aria-current="page"]', { timeout: 20000 }).then(() => true).catch(() => false));
  ok('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { fails++; console.log('❌ 예외: ' + e.message.split('\n')[0], JSON.stringify(errors).slice(0, 600)); }
await browser.close(); sv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

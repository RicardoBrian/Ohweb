// 우리 반 장래희망 e2e: 학생 화면(261223.html) → 규칙 → 번역 넣기(tools/career) → 선생님 화면(k/career.html).
// 선생님 계정은 시험용 주소로 바꿔 끼운다(규칙의 isAdmin 과 k.js 의 ADMIN_EMAIL 을 같이). 실제 isAdmin 은 rules.test.mjs 가 본다.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, deleteDoc, collection, serverTimestamp, Timestamp } from 'firebase/firestore';

const P = r => new URL(r, import.meta.url).pathname, STU = P('../ohinfo/public'), TEA = P('../ohweb/public'), FB = P('./.fbcdn');
const TEACHER = 'teacher@example.test';
const swap = (s, re, to) => { if (!re.test(s)) throw new Error('바꿀 곳이 없음: ' + re); return s.replace(re, to); };
const rules = swap(readFileSync(P('../ohweb-firestore.rules'), 'utf8'), /function isAdmin\(\) \{[^}]*\}/, `function isAdmin() { return request.auth != null && request.auth.token.email == '${TEACHER}' && request.auth.token.email_verified == true; }`);
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  const st = (id, cls, number, name, x = {}) => Promise.all([
    setDoc(doc(db, 'students/' + id), { name, schoolName: '관산중학교', grade: '2', class: cls, number, registered: true, ...x }),
    setDoc(doc(db, 'student_directory/' + id), { schoolName: '관산중학교', grade: '2', class: cls, number, registered: true, locked: false, failedAttempts: 0 }),
  ]);
  await st('StuA', '1', 3, '김가'); await st('StuB', '1', 4, '이나'); await st('StuC', '2', 5, '박다'); await st('StuT', '1', 30, '깍두기', { isTester: true });
});
const acct = async (email, verified) => {
  const u = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts';
  const j = await (await fetch(u + ':signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'pass99', returnSecureToken: true }) })).json();
  if (verified) await fetch(u + ':update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: j.localId, emailVerified: true }) });
};
for (const s of ['stua', 'stub', 'stuc']) await acct(s + '@ohinfo.local');
await acct(TEACHER, true);

let fails = 0; const ok = (c, l) => { if (!c) fails++; console.log((c ? '✅ ' : '❌ ') + l); };
const pass = async (p, l) => { try { await p; ok(true, l); } catch (e) { ok(false, l + ' — ' + e.message); } };
const read = async id => { let v; await env.withSecurityRulesDisabled(async c => { v = (await getDoc(doc(c.firestore(), id))).data(); }); return v; };

// ── 규칙 ──
{
  const as = id => env.authenticatedContext(id, { email: id.toLowerCase() + '@ohinfo.local' }).firestore(), good = { lang: 'ru', undecided: false, job: 'a', reason: 'b', effort: 'c', plan: 'd', updatedAt: serverTimestamp() };
  const a = as('StuA'), b = as('StuB'), none = env.unauthenticatedContext().firestore(), t = env.authenticatedContext('t', { email: TEACHER, email_verified: true }).firestore();
  await pass(assertSucceeds(setDoc(doc(a, 'career_notes/StuA'), good)), '규칙: 본인 쓰기');
  await pass(assertSucceeds(setDoc(doc(a, 'career_notes/StuA'), { ...good, job: 'z' })), '규칙: 본인 고치기');
  await pass(assertSucceeds(getDoc(doc(a, 'career_notes/StuA'))), '규칙: 본인 읽기');
  await pass(assertFails(getDoc(doc(b, 'career_notes/StuA'))), '규칙: 친구는 못 읽음');
  await pass(assertFails(setDoc(doc(b, 'career_notes/StuA'), good)), '규칙: 친구는 못 씀');
  await pass(assertFails(getDocs(collection(b, 'career_notes'))), '규칙: 학생은 목록 못 봄');
  await pass(assertFails(getDoc(doc(none, 'career_notes/StuA'))), '규칙: 로그인 없이 못 읽음');
  await pass(assertFails(setDoc(doc(none, 'career_notes/StuB'), good)), '규칙: 로그인 없이 못 씀');
  await pass(assertFails(setDoc(doc(b, 'career_notes/StuB'), { ...good, extra: 1 })), '규칙: 다른 필드 거부');
  await pass(assertFails(setDoc(doc(b, 'career_notes/StuB'), { ...good, reason: 'x'.repeat(3001) })), '규칙: 너무 긴 글 거부');
  await pass(assertFails(setDoc(doc(b, 'career_notes/StuB'), { ...good, updatedAt: Timestamp.fromMillis(1) })), '규칙: 가짜 시각 거부');
  await pass(assertFails(deleteDoc(doc(a, 'career_notes/StuA'))), '규칙: 학생은 못 지움');
  await pass(assertFails(getDoc(doc(a, 'career_notes_ko/StuA'))), '규칙: 학생은 번역 못 읽음');
  await pass(assertFails(setDoc(doc(a, 'career_notes_ko/StuA'), { job: 'x' })), '규칙: 학생은 번역 못 씀');
  await pass(assertSucceeds(getDocs(collection(t, 'career_notes'))), '규칙: 선생님은 목록 읽음');
  await pass(assertSucceeds(deleteDoc(doc(t, 'career_notes/StuA'))), '규칙: 선생님은 지움');
}

// ── 화면 ──
const conf = `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });`;
const type = p => p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8';
const serve = (root, port) => http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p === '/261223') p += '.html'; if (p.endsWith('/')) p += 'index.html';
  try {
    let b = p === '/firebase-config.js' ? conf : readFileSync(path.join(root, p));
    if (p === '/k/k.js') b = swap(String(b), /const ADMIN_EMAIL = '[^']*'/, `const ADMIN_EMAIL = '${TEACHER}'`);
    r.writeHead(200, { 'content-type': type(p) }); r.end(b);
  } catch { r.writeHead(404); r.end(); }
}).listen(port);
const s1 = serve(STU, 8097), s2 = serve(TEA, 8098), S = 'http://localhost:8097', A = 'http://localhost:8098';
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
async function newPage(opt = {}) {
  const ctx = await browser.newContext({ acceptDownloads: true, ...opt });
  await ctx.route('**/*', route => {
    const u = route.request().url(), m = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
    if (m) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, m[1])) });
    if (u.startsWith('https://kakainfo.com/kaka/')) { const p = new URL(u).pathname; return route.fulfill({ status: 200, contentType: type(p), headers: { 'access-control-allow-origin': '*' }, body: readFileSync(path.join(STU, p)) }); }
    if (u.includes('/xlsx.full.min.js')) return route.fulfill({ status: 200, contentType: 'text/javascript', body: `window.XLSX = { utils: { aoa_to_sheet: a => { window.__aoa = a; return {}; }, book_new: () => ({}), book_append_sheet() {} }, writeFile: (w, n) => { window.__xl = n; } };` }); // 가짜: 넘긴 표만 본다
    return /^http:\/\/(localhost|127\.0\.0\.1)/.test(u) ? route.continue() : route.abort();
  });
  const page = await ctx.newPage(); page.on('pageerror', e => { if (e.message !== 'no session') errors.push(e.message); }); return page; // no session = stu.js 가 로그인 화면으로 보낼 때 일부러 던짐
}
const shot = async (p, n) => { if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, n + '.png'), fullPage: true }); };
async function login(page, cls, number) {
  await page.waitForFunction(() => document.querySelectorAll('#loginSchool option').length > 1, null, { timeout: 15000 });
  await page.selectOption('#loginSchool', '관산중학교'); await page.waitForTimeout(300);
  await page.selectOption('#loginGrade', '2'); await page.waitForTimeout(200);
  await page.selectOption('#loginClass', cls); await page.waitForTimeout(300);
  await page.selectOption('#loginNumber', String(number)); await page.fill('#loginPw', 'pass99');
  await page.evaluate(() => window.doLogin());
}
try {
  const p = await newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(S + '/261223'); await p.waitForSelector('[data-pick=ru]'); await shot(p, '1-lang');
  await p.click('[data-pick=ru]'); await login(p, '1', 3);
  await p.waitForSelector('#f-job', { timeout: 20000 });
  ok(new URL(p.url()).pathname.startsWith('/261223'), '언어 → 로그인 → 261223 으로 돌아옴');
  ok((await p.textContent('h1')) === 'Моя мечта' && (await p.textContent('.k-page__eyebrow')).includes('№ 3'), '러시아어 화면 · 본인 번호가 자동으로 보임');
  await p.click('#f-job'); ok(await p.isVisible('#kk-ru'), '러시아어 화상 키보드가 뜸');
  await p.click('#kk-ru [data-k="п"]'); await p.click('#kk-ru [data-k="о"]');
  ok((await p.inputValue('#f-job')) === 'по', '화상 키보드로 글자가 들어감');
  ok(await p.evaluate(() => [...document.querySelectorAll('#kk-ru button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })), '휴대폰 폭에서 자판이 안 잘림');
  await shot(p, '2-form-ru');
  await p.evaluate(() => document.querySelector('form').requestSubmit());
  ok((await p.textContent('#e-reason')) !== '' && (await p.textContent('#e-job')) === '', '빈 칸만 알려 줌');
  ok(!(await read('career_notes/StuA')), '빈 칸이 있으면 저장 안 됨');
  await p.fill('#f-job', 'повар'); await p.fill('#f-reason', 'Мне нравится <b>готовить</b>'); await p.fill('#f-effort', 'Готовлю дома');
  await p.click('[data-lang=ko]'); ok((await p.inputValue('#f-reason')).includes('готовить') && (await p.textContent('h1')) === '나의 꿈', '언어를 바꿔도 쓰던 글이 남음');
  await p.click('[data-lang=ru]');
  await p.reload(); await p.waitForSelector('#f-effort'); ok((await p.inputValue('#f-effort')) === 'Готовлю дома', '새로 열어도 쓰던 글이 살아 있음');
  await p.fill('#f-plan', 'Буду учить корейский'); await p.evaluate(() => document.querySelector('form').requestSubmit());
  await p.waitForSelector('dl', { timeout: 20000 }); await shot(p, '3-done');
  ok((await p.textContent('dl')).includes('<b>готовить</b>') && !(await p.$('dl b')), '제출한 글이 글자 그대로 보임');
  const d = await read('career_notes/StuA'); ok(d?.job === 'повар' && d.lang === 'ru' && d.undecided === false, 'DB 에 저장됨');
  await p.reload(); await p.waitForSelector('dl'); ok(!(await p.$('form')), '다시 들어오면 제출한 글이 보임');

  // 정하지 못함(중국어) — 다른 학생
  const q = await newPage(); await q.goto(S + '/261223'); await q.click('[data-pick=zh]'); await login(q, '1', 4); await q.waitForSelector('#und', { timeout: 20000 });
  await q.check('#und'); ok((await q.textContent('label[for=f-job]')).includes('领域'), '못 정함을 고르면 관심 분야를 물음');
  await q.fill('#f-job', '音乐'); await q.fill('#f-reason', '喜欢'); await q.fill('#f-effort', '练习'); await q.fill('#f-plan', '加油');
  ok(!(await q.isVisible('#kk-ru').catch(() => false)), '중국어 화면에는 러시아어 키보드가 안 뜸');
  await q.evaluate(() => document.querySelector('form').requestSubmit()); await q.waitForSelector('dl', { timeout: 20000 });
  ok((await read('career_notes/StuB')).undecided === true, '정하지 못함이 저장됨');
  // 다른 반
  const o = await newPage(); await o.goto(S + '/261223'); await o.click('[data-pick=ko]'); await login(o, '2', 5); await o.waitForSelector('[data-act=out]', { timeout: 20000 });
  ok(!(await o.$('form')) && (await o.textContent('.lead')).includes('2학년 1반'), '다른 반 학생에게는 쓰는 칸이 안 나옴');

  // 번역 넣기 → 학생이 다시 고침
  const run = (...a) => execFileSync('node', [P('../tools/career/translate.mjs'), ...a], { env: { ...process.env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181' }, encoding: 'utf8' });
  const pend = JSON.parse(run('pending')); ok(pend.length === 2, '번역할 글 2개를 찾음');
  const f = path.join(mkdtempSync(path.join(os.tmpdir(), 'career-')), 'ko.json');
  writeFileSync(f, JSON.stringify(pend.map(x => ({ ...x, job: x.id === 'StuA' ? '요리사' : '음악', reason: '이유 번역', effort: '노력 번역', plan: '계획 번역' }))));
  ok(run('apply', f).split('✅').length === 3 && JSON.parse(run('pending')).length === 0, '번역을 넣으면 남은 글 0개');

  // 선생님 화면
  const t = await newPage({ viewport: { width: 1280, height: 800 } }); await t.goto(A + '/k/career.html'); await t.waitForSelector('#login');
  await t.evaluate(async e => { const [{ auth }, m] = await Promise.all([import('/firebase-config.js'), import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js')]); await m.signInWithEmailAndPassword(auth, e, 'pass99'); }, TEACHER);
  await t.goto(A + '/k/career.html'); await t.waitForSelector('.cr-q', { timeout: 20000 });
  ok((await t.textContent('#sum')).includes('2명 중 2명') && (await t.$$('#list li')).length === 2, '선생님: 테스트 계정 빼고 2명');
  ok((await t.textContent('#one')).includes('요리사') && (await t.textContent('#one')).includes('повар') && !(await t.$('#one b')), '선생님: 번역과 원문이 나란히, 글은 글자 그대로');
  await shot(t, '4-teacher');
  await t.click('#xl'); await t.waitForFunction(() => window.__xl, null, { timeout: 15000 });
  const x = await t.evaluate(() => window.__aoa);
  ok(x.length === 3 && x[1][1] === '김가' && x[1][4] === '요리사' && x[1][8] === 'повар' && x[2][3] === '예' && x.every(r => r.length === x[0].length), '선생님: 엑셀 표에 번역·원문이 맞는 칸에');
  await p.click('[data-act=edit]'); await p.fill('#f-plan', 'Новый план'); await p.evaluate(() => document.querySelector('form').requestSubmit()); await p.waitForSelector('dl', { timeout: 20000 });
  await t.click('#re'); await t.waitForFunction(() => document.querySelector('#one').textContent.includes('Новый план'), null, { timeout: 15000 });
  ok((await t.textContent('#one')).includes('번역한 뒤에 학생이') && (await t.textContent('#sum')).includes('번역이 필요한 글 1개'), '학생이 고치면 번역이 예전 글이라고 알려 줌');
  await t.goto(A + '/k/tools.html'); await t.waitForSelector('a[href="career.html"]'); ok(true, '도구 목록에 있음');
  ok(!errors.length, '화면 오류 없음' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} catch (e) { ok(false, '중단: ' + e.message + ' / ' + errors.slice(0, 3).join(' | ')); }
await browser.close(); s1.close(); s2.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}개` : '\n모두 통과'); process.exit(fails ? 1 : 0);

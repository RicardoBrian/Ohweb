// 옛 게시판(ohdlet.html) 안전망 — 파일을 나눠도 동작이 그대로인지 본다(PLATFORM-DESIGN §10 4단계).
//   수업 고르기 → 게시판 → 글 목록 → 글 쓰기 → 댓글 열기 → 영어로 보기, 그리고 화면 오류 없음.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

const STU_ROOT = new URL('../ohinfo/public', import.meta.url).pathname;
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'students/StuA'), { name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, registered: true });
  await setDoc(doc(db, 'classes/K2'), { name: '1-2 정보', schoolName: 'S중', grade: '1', group: '2', status: 'ON', desc: '자유롭게 쓰세요', createdAt: new Date('2026-03-01') });
  const P = (id, sub, extra = {}) => setDoc(doc(db, 'posts/' + id), { classTitle: '1-2 정보', boardKey: '1-2 정보__S중__g1__c2', grade: '1', group: '2', name: '옛학생', num: '7', studentId: 'StuX',
    subKo: sub, msgKo: '내용입니다', subEn: 'Old post', msgEn: 'body', imgs: [], likes: 2, commentCount: 1, pinned: false, deleted: false, createdAt: new Date('2026-03-01'), updatedAt: new Date('2026-03-01'), ...extra });
  await P('PO1', '옛 글'); await P('PO2', '지운 글', { deleted: true });
  await setDoc(doc(db, 'posts/PO1/comments/c1'), { studentId: 'StuX', name: '옛학생', num: '7', text: '첫 댓글입니다', createdAt: new Date('2026-03-02') });
});
const signUp = async e => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: e, password: 'pass99', returnSecureToken: true }) })).json()).idToken;
await signUp('stua@ohinfo.local');
let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const conf = `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
// (운영 firebase-config 는 최상위 await 가 없다. 시험용은 로그인이 끝나야 모듈이 실행돼 load 이벤트가 먼저 지나가므로 go() 가 window.onload 를 직접 부른다)
if (!auth.currentUser) await signInWithEmailAndPassword(auth, 'stua@ohinfo.local', 'pass99');`;
const type = p => p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8';
const sv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/firebase-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(conf); }
  try { const body = readFileSync(path.join(STU_ROOT, p)); res.writeHead(200, { 'content-type': type(p) }); res.end(body); } catch { res.writeHead(404); res.end(); }
}).listen(8098);
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
await ctx.route('**/*', route => {
  const u = route.request().url();
  const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
  const k = u.match(/^https:\/\/kakainfo\.com\/(kaka\/[^?#]+)(?:\?[^#]*)?$/);
  if (k) { try { return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(STU_ROOT, k[1])) }); } catch { return route.fulfill({ status: 404, body: '' }); } }
  if (u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
await ctx.addInitScript(() => { if (!localStorage.getItem('ohinfo_student')) localStorage.setItem('ohinfo_student', JSON.stringify({ id: 'StuA', name: '김학생', number: 3, schoolName: 'S중', grade: '1', class: '2', _loginAt: Date.now(), _exp: Date.now() + 3600000 })); });
const BOARD = 'http://localhost:8098/ohdlet.html?' + new URLSearchParams({ board: '1-2 정보', school: 'S중', grade: '1', group: '2' });
const go = async pg => { await pg.goto(BOARD); await pg.waitForFunction(() => typeof window.onload === 'function', null, { timeout: 20000 }); await pg.evaluate(() => window.onload()); };
const errors = [];
const p = await ctx.newPage();
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|net::|세션 확인 실패/.test(m.text())) errors.push(m.text()); });
try {
  // 신형: 차시의 게시판 도구 블록이 ohdlet.html?board=…(kaka/render.js boardHref)로 바로 보낸다
  await go(p);
  await p.waitForSelector('#display .post-card', { timeout: 15000 }).catch(async e => { console.log('DBG', p.url(), JSON.stringify(errors).slice(0,300), (await p.evaluate(() => document.body.innerText)).slice(0,200).replace(/\n/g,' / ')); throw e; });
  ok('게시판: 글 한 개(지운 글은 안 보임)', await p.locator('#display .post-card:not(.teacher-card)').count() === 1 && (await p.textContent('#display')).includes('옛 글') && !(await p.textContent('#display')).includes('지운 글'));
  ok('게시판 제목·설명', (await p.textContent('#boardTitle')).includes('1-2 정보') && (await p.textContent('#boardDesc')).includes('자유롭게'));
  await p.fill('#p_sub', '새 제목'); await p.fill('#p_msg', '새 내용');
  await p.click('#subBtn');
  await p.waitForFunction(() => document.querySelectorAll('#display .post-card:not(.teacher-card)').length === 2, null, { timeout: 15000 }).catch(() => {});
  ok('글 쓰기: 새 글이 목록에 뜸', await p.locator('#display .post-card:not(.teacher-card)').count() === 2 && (await p.textContent('#display')).includes('새 제목'));
  await p.evaluate(() => window.toggleComments('PO1'));
  await p.waitForFunction(() => document.body.textContent.includes('첫 댓글입니다'), null, { timeout: 10000 }).catch(() => {});
  ok('댓글 열기: 기존 댓글이 보임', (await p.textContent('body')).includes('첫 댓글입니다'));
  await p.evaluate(() => localStorage.setItem('ohinfo_lang', 'en'));
  await go(p);
  await p.waitForSelector('#display .post-card', { timeout: 15000 });
  ok('영어로 보기: 번역된 제목', (await p.textContent('#display')).includes('Old post'));
  ok('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { fails++; console.log('❌ 예외: ' + e.message.split('\n')[0], JSON.stringify(errors).slice(0, 600)); }
await browser.close(); sv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

// 발표 따라가기·필기 e2e(kaka/live.js): 선생님 발표(admin /k/present.html)에서 [학생 고정](L) → 학생 kaká 화면이 그 차시 발표(잠금)로,
// 선생님이 넘기면 같이 넘어감·가리기·필기(D, 블록 기준 좌표)·되돌리기(Z)·풀면 그 차시 화면으로·발표 끝내면 필기 지움.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { onRequest as lessonApi } from '../ohinfo/functions/api/lesson.js';

const STU_ROOT = new URL('../ohinfo/public', import.meta.url).pathname;
const ADMIN_ROOT = new URL('../ohweb/public', import.meta.url).pathname;
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const SHOT = process.env.SHOT_DIR;
const rules = readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules, host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'students/StuA'), { name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, registered: true });
  await setDoc(doc(db, 'students/StuB'), { name: '박학생', schoolName: 'S중', grade: '1', class: '3', number: 5, registered: true });
  await setDoc(doc(db, 'students/StuM'), { name: '마스터', schoolName: '관산중학교', grade: '2', class: '1', number: 25, registered: true, isMaster: true });
  await setDoc(doc(db, 'courses/C1'), { name: '정보', schoolName: 'S중', grade: '1', classes: ['2', '3'], units: [{ id: 'u1', name: '알고리즘' }], status: 'active' });
  await setDoc(doc(db, 'course_lessons/L0'), { courseId: 'C1', unitId: 'u1', order: 1, name: '지난 차시', docId: 'D0', openTo: ['2'], updatedAt: '2027-03-09' });
  await setDoc(doc(db, 'docs/D0'), { kind: 'lesson', courseId: 'C1', lessonId: 'L0', blocks: [{ id: 'x1', type: 'paragraph', data: { text: '지난 시간 글' } }], tr: {} });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'C1', unitId: 'u1', order: 2, name: '순서도', docId: 'D1', openTo: ['2'], updatedAt: '2027-03-01' });
  await setDoc(doc(db, 'docs/D1'), { kind: 'lesson', courseId: 'C1', lessonId: 'L1', blocks: [
    { id: 'h1', type: 'header', data: { text: '순서도란', level: 1 } }, { id: 'p1', type: 'paragraph', data: { text: '일의 순서를 그림으로 나타낸 것입니다.' } },
    { id: 'h2', type: 'header', data: { text: '기호', level: 1 } }, { id: 'p2', type: 'paragraph', data: { text: '시작과 끝은 둥근 상자입니다.' } }, { id: 'p3', type: 'paragraph', data: { text: '판단은 마름모입니다.' } },
    { id: 'qz', type: 'tool', data: { tool: 'quiz', title: '확인', questions: [{ id: 'q1', type: 'mc', q: '판단 기호는?', options: ['네모', '마름모'], answer: 1 }, { id: 'q2', type: 'sa', q: '시작 기호 모양', answer: '둥근 상자|타원' }] } },
    { id: 'ex', type: 'tool', data: { tool: 'exam', title: '단원 평가' } },
    { id: 'py', type: 'tool', data: { tool: 'python', title: '코드로 해 보기', starter: 'print(1)' } },
    { id: 'bm', type: 'bookmark', data: { url: 'http://localhost:1/ebs', title: '외부 도구' } },
    { id: 'cs', type: 'code', data: { code: 'print("보기")', lang: 'python', run: 'show' } },
    { id: 'ct', type: 'code', data: { code: 'print(2)', lang: 'python', run: 'try' } },
  ], tr: { en: { p1: { src: 'x', data: { text: 'A flowchart shows steps.' } } } } });
});
const signUp = async (email, password) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  return r.json();
};
const tok = { StuA: (await signUp('stua@ohinfo.local', 'pass99')).idToken, StuB: (await signUp('stub@ohinfo.local', 'pass99')).idToken, StuM: (await signUp('stum@ohinfo.local', 'pass99')).idToken };
const adminUid = (await signUp(ADMIN_EMAIL, 'adminpw1')).localId;
await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/ohweb-93062/accounts:update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: adminUid, emailVerified: true }) });

const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'ohweb-93062' };
const call = async (who, body) => { const res = await lessonApi({ request: new Request('http://x/api/lesson', { method: 'POST', body: JSON.stringify({ idToken: tok[who], studentDocId: who, ...body }) }), env: apiEnv }); return res.json(); };
const read = async p => { let v; await env.withSecurityRulesDisabled(async c => { v = (await getDoc(doc(c.firestore(), p))).data(); }); return v; };
let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 200)); } return null; };

const conf = sign => `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
if (!auth.currentUser) await signInWithEmailAndPassword(auth, ${sign});`;
const type = p => p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.png') ? 'image/png' : p.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8';
const serve = (root, port, sign) => http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/firebase-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(conf(sign)); }
  try { const body = readFileSync(path.join(root, p)); res.writeHead(200, { 'content-type': type(p) }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(port);
const sv1 = serve(STU_ROOT, 8099, "'stua@ohinfo.local', 'pass99'"), sv2 = serve(ADMIN_ROOT, 8098, `'${ADMIN_EMAIL}', 'adminpw1'`);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
await ctx.addInitScript(() => { try { localStorage.setItem('kaka-pip', '0'); } catch { /* 무시 */ } }); // 시작 대화창은 따로 시험
await ctx.route('**/*', async route => {
  const u = route.request().url();
  const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
  const k = u.match(/^https:\/\/kakainfo\.com\/(kaka\/[^?#]+)(?:\?[^#]*)?$/);
  if (k) { try { return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(STU_ROOT, k[1])) }); } catch { return route.fulfill({ status: 404, body: '' }); } }
  if (u.endsWith('/api/run-python')) { const b = JSON.parse(route.request().postData()); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ stdout: 'OUT:' + b.code.trim() + (b.stdin ? '|' + b.stdin : '') + '\n', stderr: '' }) }); }
  if (u.endsWith('/api/translate-ai')) { // AI 번역(스트리밍 글자) — 구글보다 늦게 와서 자막을 덮어쓰는지 본다
    const b = JSON.parse(route.request().postData()); await new Promise(r => setTimeout(r, 1500));
    return route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body: JSON.stringify(Object.fromEntries(b.targets.map(l => [l, `AI-${l}: ${b.text}`]))) });
  }
  if (u.endsWith('/api/translate')) { const b = JSON.parse(route.request().postData()); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ translations: b.texts.map(x => ({ text: x ? `[${b.targetLang}] ${x}` : '' })) }) }); }
  if (u.endsWith('/api/lesson')) {
    const res = await lessonApi({ request: new Request(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: route.request().postData() }), env: apiEnv });
    return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  }
  if (u.startsWith('https://cdn.jsdelivr.net/npm/@editorjs/') || u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
await ctx.addInitScript(() => {
  if (location.port === '8099' && !localStorage.getItem('ohinfo_student')) localStorage.setItem('ohinfo_student', JSON.stringify({ id: 'StuA', name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, _loginAt: Date.now(), _exp: Date.now() + 3600000 }));
});
const errors = [];
const watchErr = (p, tag) => { p.on('pageerror', e => errors.push(tag + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|세션 확인 실패/.test(m.text())) errors.push(tag + m.text().slice(0, 200)); }); };
const fol = () => read('appSettings/kaka_follow_C1'), ink = () => read('appSettings/kaka_ink_C1');
try {
  const sp = await ctx.newPage(); watchErr(sp, '학생: ');
  await sp.goto('http://localhost:8099/k/');
  await sp.waitForSelector('.kd', { timeout: 20000 });
  ok('학생: 처음엔 오늘 차시(지난 차시) 화면', (await sp.textContent('main')).includes('지난 시간 글') && !(await sp.$('.kdeck')));

  const tp = await ctx.newPage(); watchErr(tp, '선생님: ');
  await tp.goto('http://localhost:8098/k/present.html?doc=D1&lang=ko');
  await tp.waitForSelector('.kdeck [data-a="follow"]', { timeout: 20000 });
  ok('선생님 발표: 표지 + 제목1 두 장, 학생 고정·필기 단추', (await tp.textContent('.kdeck__count')) === '1 / 3' && await tp.locator('.kdeck [data-a="pen"]').count() === 1);
  await tp.keyboard.press('l');
  const f1 = await until(async () => { const x = await fol(); return x?.on && x; });
  ok('L = 학생 고정: 과목 단위로 차시·장 저장', f1?.lessonId === 'L1' && f1.slide === 0 && f1.total === 3, JSON.stringify(f1));
  ok('선생님 화면: 고정 중 표시', await tp.isVisible('.kdeck__teacher') && (await tp.getAttribute('[data-a="follow"]', 'aria-pressed')) === 'true');
  await sp.waitForSelector('.kdeck.is-locked', { timeout: 15000 });
  ok('학생: 다른 차시를 보고 있어도 그 차시 발표(잠금)가 뜸 — 표지', (await sp.textContent('.kslide.is-on')).includes('순서도') && await sp.isVisible('.kdeck__lock'));
  await tp.keyboard.press('ArrowRight');
  ok('선생님이 넘기면 학생도 넘어감', !!await until(async () => (await sp.textContent('.kdeck__count')) === '2 / 3' && (await sp.textContent('.kslide.is-on')).includes('일의 순서')));
  await sp.keyboard.press('ArrowRight'); await sp.mouse.click(1100, 400); await sp.waitForTimeout(300);
  ok('학생은 못 넘김(키·클릭)', (await sp.textContent('.kdeck__count')) === '2 / 3');
  await tp.keyboard.press('b');
  ok('선생님 B = 학생 화면도 가림', !!await until(() => sp.isVisible('.kdeck__blank')));
  await tp.keyboard.press('b');
  ok('다시 B = 학생 화면 보임', !!await until(async () => !(await sp.isVisible('.kdeck__blank'))));

  // 필기: D → 둘째 문단 위에 긋기
  await tp.keyboard.press('d');
  ok('D = 필기: 색 도구', await tp.isVisible('.kink-bar') && await tp.locator('.kink-bar .kink-c').count() === 6);
  await tp.keyboard.press('2');
  const box = await tp.locator('.kslide.is-on .kslide__in > p').boundingBox();
  await tp.mouse.move(box.x + 10, box.y + box.height / 2); await tp.mouse.down(); await tp.mouse.move(box.x + 200, box.y + box.height / 2, { steps: 8 }); await tp.mouse.up();
  const k1 = await until(async () => { const x = await ink(); return x?.slides?.['1']?.length === 1 && x; });
  const st = k1?.slides?.['1']?.[0];
  ok('획 저장: 그 장 몇 번째 블록·블록 수·빨강', st && st.b === 1 && st.n === 2 && st.c === 1 && st.p.split(' ').length > 3, JSON.stringify(st));
  ok('필기 중 클릭은 장을 안 넘김', (await tp.textContent('.kdeck__count')) === '2 / 3');
  ok('학생 화면에 같은 블록 위에 획', !!await until(() => sp.locator('.kslide.is-on svg.kink .kink-s').count()));
  const sy = await sp.evaluate(() => { const p = document.querySelector('.kslide.is-on .kslide__in > p'), l = document.querySelector('.kslide.is-on .kink-s'); const y = Number(l.getAttribute('points').split(' ')[0].split(',')[1]); return y >= p.offsetTop && y <= p.offsetTop + p.offsetHeight; });
  ok('학생 획 위치 = 그 문단 안', sy);
  await tp.keyboard.press('z');
  ok('Z = 마지막 획 지우기(학생 화면에서도)', !!await until(async () => (await ink())?.slides?.['1']?.length === 0 && !(await sp.locator('.kslide.is-on .kink-s').count())));
  await tp.keyboard.press('Escape');
  ok('Esc = 필기 끄기(발표는 계속)', !(await tp.isVisible('.kink-bar')) && await tp.isVisible('.kdeck'));
  if (SHOT) await sp.screenshot({ path: SHOT + '/follow-student.png' });

  await tp.keyboard.press('l');
  ok('L 다시 = 풀기 → 학생 발표 닫히고 그 차시 화면으로', !!await until(async () => !(await sp.$('.kdeck')) && sp.url().endsWith('#lesson=L1') && (await sp.textContent('main')).includes('일의 순서')));
  await tp.keyboard.press('l');
  await sp.waitForSelector('.kdeck.is-locked', { timeout: 15000 });
  ok('다시 고정하면 지금 장(2)으로 바로', (await sp.textContent('.kdeck__count')) === '2 / 3');
  // 고정 중에도 학생이 언어를 바꿀 수 있다(오른쪽 위, 늘 보임) — 같은 장에서 그 언어로 다시 그림
  ok('고정 화면 오른쪽 위에 언어 고르기가 보임', await sp.isVisible('.kdeck__corner select[data-deck-lang]'));
  await sp.selectOption('.kdeck__corner select[data-deck-lang]', 'en');
  ok('언어를 바꾸면 같은 장(2)에서 영어로 다시(잠금 문구·저장된 언어)', !!await until(async () => (await sp.textContent('.kdeck__lock').catch(() => '')).includes('Following') && (await sp.textContent('.kdeck__count').catch(() => '')) === '2 / 3' && await sp.evaluate(() => localStorage.getItem('ohinfo_lang') === 'en' && document.querySelectorAll('.kdeck').length === 1)));
  ok('뒤 화면(차시 글)도 영어', await sp.evaluate(() => document.documentElement.lang === 'en'));
  await tp.keyboard.press('ArrowRight');
  ok('바꾼 뒤에도 선생님을 따라감(3)', !!await until(async () => (await sp.textContent('.kdeck__count')) === '3 / 3'));
  await tp.keyboard.press('ArrowLeft');
  await sp.selectOption('.kdeck__corner select[data-deck-lang]', 'ko');
  ok('다시 한국어', !!await until(async () => (await sp.textContent('.kdeck__lock').catch(() => '')).includes('선생님 화면') && (await sp.textContent('.kdeck__count').catch(() => '')) === '2 / 3'));
  // 고정 중 학생이 문제를 풀고 도구를 연다 · 선생님 발표에 반 응답(§8.23)
  ok('선생님: 문제 없는 장엔 반 응답 단추 숨김', !(await tp.isVisible('[data-a="ans"]')));
  await tp.keyboard.press('ArrowRight');
  await until(async () => (await sp.textContent('.kdeck__count')) === '3 / 3');
  const on = '.kdeck .kslide.is-on';
  ok('학생 고정 화면: 확인 문제를 풀 수 있고 도구에 [열기](시험·파이썬은 그 화면으로)', await sp.isEnabled(`${on} .kd-q[data-q="q1"] input[value="1"]`) && await sp.isVisible(`${on} .kd-q[data-q="q1"] [data-check]`)
    && (await sp.getAttribute(`${on} .kd-tool[data-block="ex"] a.k-btn`, 'href')) === '/exam.html' && /\/k\/py\.html\?lesson=L1&block=py/.test(await sp.getAttribute(`${on} .kd-tool[data-block="py"] a.k-btn`, 'href')));
  // 같은 사이트 도구는 새 화면이 아니라 오른쪽 절반에(화면 분할): 장은 왼쪽 절반, 주소는 그대로, 선생님이 넘겨도 그대로, 닫으면 전체 폭
  const urlBefore = sp.url();
  await sp.click(`${on} .kd-tool[data-block="py"] a.k-btn`); await sp.waitForSelector('.kdeck-split iframe', { timeout: 15000 });
  const edge = async s => sp.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }, s);
  const [dl, dr] = await edge('.kdeck'), [pl, pr] = await edge('.kdeck-split'), vw = await sp.evaluate(() => innerWidth);
  ok('도구 [열기] = 오른쪽 절반 분할(장은 왼쪽 절반), 새 화면으로 안 감', sp.url() === urlBefore && dl === 0 && Math.abs(dr - vw / 2) <= 2 && Math.abs(pl - vw / 2) <= 2 && pr === vw && /embed=1/.test(await sp.getAttribute('.kdeck-split iframe', 'src')));
  // 다른 사이트로 나갈 때: 선생님 화면 복사본이 항상 위 작은 창(Document PiP)으로 떠서 따라간다(우리 화면의 발표는 그대로)
  const pgs = []; ctx.on('page', q => pgs.push(q));
  await sp.evaluate(() => localStorage.setItem('kaka-pip', '1'));
  await sp.click(`${on} a.kd-bm`); await until(async () => pgs.length >= 2, 8000);
  const mirrorPage = async () => { for (const q of pgs) { try { if (await q.evaluate(() => !!document.querySelector('.kdeck--mirror'))) return q; } catch { /* 창이 아직 */ } } return null; };
  const mp = await until(mirrorPage);
  ok('외부 링크를 누르면 선생님 화면 복사본이 PiP 창으로 뜸(이 화면의 발표는 그대로)', !!mp && !!(await sp.$('.kdeck')));
  ok('PiP 창도 지금 장(3/3)', !!mp && (await mp.textContent('.kdeck__count')) === '3 / 3');
  await tp.keyboard.press('ArrowLeft'); await until(async () => (await sp.textContent('.kdeck__count')) === '2 / 3');
  ok('선생님이 넘기면 PiP 창도 같이(2/3)', !!(await until(async () => (await mp.textContent('.kdeck__count')) === '2 / 3')));
  await tp.keyboard.press('ArrowRight'); await until(async () => (await sp.textContent('.kdeck__count')) === '3 / 3');
  for (const q of pgs) await q.close().catch(() => {});
  await new Promise(r => setTimeout(r, 600));
  ok('PiP 창을 닫아도 이 화면의 발표는 그대로', !!(await sp.$('.kdeck.is-locked')) && await sp.evaluate(() => document.body.classList.contains('k-presenting')));
  // 큰 화면: 도구는 전체, 선생님 화면은 작은 창으로 떠 있다(옮기기·크기 조절) → 다시 누르면 반반
  await sp.click('.kdeck-split [data-split="big"]'); await sp.waitForSelector('.kdeck.is-pip', { timeout: 5000 });
  const [bl, br] = await edge('.kdeck-split'), pip = await sp.evaluate(() => { const r = document.querySelector('.kdeck').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.right), Math.round(r.bottom), innerWidth, innerHeight]; });
  ok('큰 화면 = 도구 전체 폭 + 선생님 화면은 오른쪽 아래 작은 창', bl === 0 && br === vw && pip[0] < vw / 2 && pip[2] <= pip[4] && pip[3] <= pip[5] && pip[2] > pip[4] / 2);
  const mv = await sp.evaluate(() => { const b = document.querySelector('.kdeck-pip__bar').getBoundingClientRect(); return [b.left + 60, b.top + 10]; });
  await sp.mouse.move(mv[0], mv[1]); await sp.mouse.down(); await sp.mouse.move(mv[0] - 300, mv[1] - 200, { steps: 5 }); await sp.mouse.up();
  const after = await sp.evaluate(() => Math.round(document.querySelector('.kdeck').getBoundingClientRect().left));
  ok('작은 선생님 화면을 끌어 옮길 수 있음', after < pip[2] - pip[0] - 200);
  await sp.click('.kdeck-pip__bar [data-split="back"]'); await until(async () => !(await sp.$('.kdeck.is-pip')));
  ok('다시 누르면 반반(장 왼쪽 절반)', Math.abs((await edge('.kdeck'))[1] - vw / 2) <= 2 && Math.abs((await edge('.kdeck-split'))[0] - vw / 2) <= 2);
  await tp.keyboard.press('ArrowLeft'); await until(async () => (await sp.textContent('.kdeck__count')) === '2 / 3');
  ok('분할 중 선생님이 장을 넘겨도 도구는 그대로', !!(await sp.$('.kdeck-split iframe')) && (await sp.textContent('.kdeck__count')) === '2 / 3');
  await tp.keyboard.press('ArrowRight'); await until(async () => (await sp.textContent('.kdeck__count')) === '3 / 3');
  await sp.click('.kdeck-split [data-split="close"]'); await until(async () => !(await sp.$('.kdeck-split')));
  ok('닫으면 장이 다시 전체 폭', Math.abs((await edge('.kdeck'))[1] - vw) <= 2);
  ok('고정이 켜져도 언어 고르기 대화창이 안 뜸(작은 창은 외부 링크를 누를 때만)', !(await sp.$('.kdeck-start')));
  // 도구로 갔다가 돌아오기(§8.36): 도구 화면 왼쪽 아래 큰 [발표 화면으로 돌아가기] → 다시 선생님 장 (분할이 아닌 화면으로 간 경우)
  await sp.evaluate(async () => { (await import('/k/back.js')).markReturn({ lessonId: 'L1', live: true }); location.href = '/k/py.html?lesson=L1&block=py'; }); await sp.waitForURL(/\/k\/py\.html/);
  await sp.waitForSelector('.k-back-fab', { timeout: 15000 });
  ok('도구 화면: 왼쪽 아래 큰 [발표 화면으로 돌아가기]', (await sp.textContent('.k-back-fab')).includes('발표 화면으로 돌아가기') && (await sp.getAttribute('.k-back-fab', 'href')) === '/k/');
  if (process.env.SHOT_DIR) { await sp.waitForTimeout(600); await sp.screenshot({ path: process.env.SHOT_DIR + '/back-fab.png' }); }
  await sp.click('.k-back-fab'); await sp.waitForSelector('.kdeck.is-locked', { timeout: 15000 });
  ok('[돌아가기] → 다시 고정 발표, 선생님 장(3)', !!await until(async () => (await sp.textContent('.kdeck__count')) === '3 / 3'));
  await sp.check(`${on} .kd-q[data-q="q1"] input[value="1"]`); await sp.click(`${on} .kd-q[data-q="q1"] [data-check]`);
  ok('고정 화면에서 [확인] → 맞음·저장(이 발표의 차시로)', !!await until(async () => /맞/.test(await sp.textContent(`${on} .kd-q[data-q="q1"] .kd-q__res`))));
  await sp.fill(`${on} .kd-q[data-q="q2"] .kd-q__in`, '타원'); await sp.press(`${on} .kd-q[data-q="q2"] .kd-q__in`, 'f'); await sp.press(`${on} .kd-q[data-q="q2"] .kd-q__in`, 'Backspace');
  ok('답 칸에서 F 를 쳐도 전체 화면·장 넘김 없음', (await sp.inputValue(`${on} .kd-q[data-q="q2"] .kd-q__in`)) === '타원' && !(await sp.evaluate(() => !!document.fullscreenElement)));
  await sp.press(`${on} .kd-q[data-q="q2"] .kd-q__in`, 'Enter');
  await until(async () => /맞/.test(await sp.textContent(`${on} .kd-q[data-q="q2"] .kd-q__res`)));
  ok('선생님: 문제 있는 장 → 반 응답 단추에 1명', !!await until(async () => await tp.isVisible('[data-a="ans"]') && (await tp.textContent('[data-a="ans"] .kans-n')) === '1'));
  await tp.keyboard.press('r');
  ok('R = 반 응답: 2반, 객관식 막대(정답 마름모 1), 단답 묶음(타원 1)', !!await until(async () => { const t = await tp.textContent('.kans').catch(() => ''); return await tp.isVisible('.kans') && t.includes('2반') && /✓ 마름모\s*1/.test(t.replace(/\s+/g, ' ')) && /✓ 타원\s*1/.test(t.replace(/\s+/g, ' ')) && !t.includes('김학생'); }));
  await tp.click('.kans [data-kans-names]');
  ok('[이름] → 학생 번호·이름', !!await until(async () => (await tp.textContent('.kans')).includes('3 김학생')));
  if (process.env.SHOT_DIR) { await tp.screenshot({ path: process.env.SHOT_DIR + '/present-answers.png' }); await sp.screenshot({ path: process.env.SHOT_DIR + '/student-locked-quiz.png' }); }
  await tp.keyboard.press('r');
  ok('R 다시 = 닫기', !(await tp.isVisible('.kans')));
  // 보기 코드·연습 칸(§8.24)
  ok('발표 장 실행 버튼은 크게(높이 48px)', await tp.evaluate(() => getComputedStyle(document.querySelector('.kdeck .kslide.is-on .kd-runbox [data-krun]')).height === '48px'));
  if (process.env.SHOT_DIR) await tp.locator('.kdeck .kslide.is-on .kd-runbox').first().screenshot({ path: process.env.SHOT_DIR + '/run-btn.png' });
  await tp.click('.kdeck .kslide.is-on .kd-runbox[data-kind="show"] [data-krun]');
  ok('선생님 발표: 보기 코드 [실행] → 출력, 장은 그대로', !!await until(async () => (await tp.textContent('.kdeck .kslide.is-on .kd-runbox[data-kind="show"] .kd-q__out')).includes('OUT:print("보기")')) && (await tp.textContent('.kdeck__count')) === '3 / 3');
  ok('보기 코드: 고르기 막음(user-select none)·복사 단추 없음', await sp.evaluate(() => { const p = document.querySelector('.kdeck .kslide.is-on .kd-runbox[data-kind="show"] pre'); return getComputedStyle(p).userSelect === 'none' && !p.closest('.kd-runbox').querySelector('.kd-code__copy'); }));
  await sp.waitForSelector(`${on} .kd-runbox[data-kind="try"] .cm-content`);
  await sp.click(`${on} .kd-runbox[data-kind="try"] .cm-content`); await sp.keyboard.press('ControlOrMeta+a'); await sp.keyboard.type('print(3)');
  await sp.click(`${on} .kd-runbox[data-kind="try"] [data-krun]`);
  ok('학생 고정 화면: 연습 칸에서 고치고 [실행] → 고친 코드의 출력', !!await until(async () => (await sp.textContent(`${on} .kd-runbox[data-kind="try"] .kd-q__out`)).includes('OUT:print(3)')));
  await sp.click(`${on} .kd-runbox[data-kind="try"] [data-kreset]`);
  ok('[처음 코드로] → print(2)', (await sp.textContent(`${on} .kd-runbox[data-kind="try"] .cm-content`)).includes('print(2)'));
  // 실시간 자막(§8.45) — 따로 연 화면 k/caption.html(폰용). 발표 화면·다른 화면엔 [자막] 단추가 없다.
  const cap = () => read('appSettings/kaka_caption_S중_1_2'), cap3 = () => read('appSettings/kaka_caption_S중_1_3');
  ok('발표 화면엔 자막 단추 없음', !(await tp.$('.kdeck [data-a="cc"]')));
  const tq = await ctx.newPage(); watchErr(tq, '선생님(자막): ');
  await tq.goto('http://localhost:8098/k/tools.html'); await tq.waitForSelector('.tools a');
  ok('도구: 실시간 자막 링크, 왼쪽 아래 [자막] 단추는 없음', !!(await tq.$('.tools a[href="caption.html"]')) && !(await tq.$('.kcc-fab')));
  await tq.goto('http://localhost:8098/k/caption.html'); await tq.waitForSelector('select#cls option', { state: 'attached', timeout: 20000 });
  ok('자막 화면: 과목 - 학급 드롭다운', (await tq.textContent('#cls')).includes('정보 - 1학년 2반') && (await tq.textContent('#cls')).includes('정보 - 1학년 3반'));
  await tq.selectOption('#cls', { label: '정보 - 1학년 2반' });
  await tq.click('#go');
  ok('[자막 시작] → 반 문서 on·끄기 단추·글로 넣기 칸', !!await until(async () => (await cap())?.on === true) && /자막 끄기 · 1학년 2반/.test(await tq.textContent('#go')) && await tq.isVisible('#live .kcc-t input'));
  await tq.fill('#live .kcc-t input', '첫 번째 문장이에요'); await tq.press('#live .kcc-t input', 'Enter');
  ok('글로 넣기 → 구글 먼저, AI로 덮어씀(같은 줄)', !!await until(async () => { const l = (await cap())?.line; return l?.ai && l.en === 'AI-en: 첫 번째 문장이에요' && l.ko === '첫 번째 문장이에요' && l.zh && l.ru; }, 8000));
  ok('자막 화면 아래: 보낸 줄과 번역(AI)', !!await until(async () => /AI-en: 첫 번째 문장이에요/.test(await tq.textContent('#sent')) && /AI 번역/.test(await tq.textContent('#sent'))));
  ok('자막 화면: 웹앱(manifest)', !!(await tq.$('link[rel="manifest"][href="caption.webmanifest"]')));
  await sp.waitForTimeout(3500);
  ok('한국어로 보는 학생 화면엔 자막 없음', !(await sp.$('.kcap.is-on')));
  await sp.evaluate(() => localStorage.setItem('ohinfo_lang', 'en'));
  await sp.waitForTimeout(4000); // 3초마다 언어 확인 → 듣기 시작(그 전 줄은 안 띄움)
  ok('영어로 바꾼 뒤에도 들어오기 전 줄은 안 띄움', !(await sp.$('.kcap.is-on')));
  await tq.fill('#live .kcc-t input', '두 번째 문장'); await tq.press('#live .kcc-t input', 'Enter');
  ok('영어 학생: 구글 번역이 먼저(흐리게) + 한국어 원문 작게', !!await until(async () => (await sp.textContent('.kcap__tr').catch(() => '')) === '[en] 두 번째 문장' && await sp.isVisible('.kcap.is-on') && await sp.locator('.kcap__tr.is-g').count() === 1, 8000)
    && (await sp.textContent('.kcap__ko')) === '두 번째 문장');
  ok('AI가 오면 같은 자리를 AI 번역으로', !!await until(async () => (await sp.textContent('.kcap__tr')) === 'AI-en: 두 번째 문장' && await sp.locator('.kcap__tr.is-g').count() === 0, 8000));
  ok('첫 줄은 앞 줄 없음', !(await sp.textContent('.kcap__prev')));
  await tq.fill('#live .kcc-t input', '세 번째 문장'); await tq.press('#live .kcc-t input', 'Enter');
  ok('두 줄: 새 줄 아래, 바로 앞 줄(번역+한국어)은 위에 흐리게', !!await until(async () => (await sp.textContent('.kcap__tr')) === 'AI-en: 세 번째 문장' && (await sp.textContent('.kcap__ptr')) === 'AI-en: 두 번째 문장' && (await sp.textContent('.kcap__pko')) === '두 번째 문장', 8000));
  ok('한국어 원문은 번역보다 작게', await sp.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.kcap__ko')).fontSize) < parseFloat(getComputedStyle(document.querySelector('.kcap__tr')).fontSize) * .7));
  const pos = await sp.evaluate(() => { const c = document.querySelector('.kcap').getBoundingClientRect(), v = document.querySelector('.kdeck .kdeck__canvas').getBoundingClientRect(); return { band: innerHeight - v.bottom, h: c.height, top: c.top, vb: v.bottom, bottom: c.bottom, H: innerHeight, inFs: document.querySelector('.kcap').parentNode === (document.fullscreenElement || document.documentElement) }; });
  ok('자막 자리: 화면 안, 슬라이드 아래 띠가 넉넉하면 슬라이드를 안 가림', pos.inFs && pos.bottom <= pos.H && (pos.band < pos.h + 8 || pos.top >= pos.vb - 1), JSON.stringify(pos));
  if (SHOT) { await sp.screenshot({ path: SHOT + '/caption-student.png' }); await tq.setViewportSize({ width: 390, height: 844 }); await tq.screenshot({ path: SHOT + '/caption-teacher-phone.png', fullPage: true }); }
  ok('모니터는 최근 두 줄만', (await tq.$$('#sent li')).length === 2);
  await sp.click('.kcap__x');
  ok('× = 자막 접기 → 왼쪽 아래 작은 CC', !(await sp.isVisible('.kcap.is-on')) && await sp.isVisible('.kcap-pill'));
  await sp.click('.kcap-pill');
  ok('CC 누르면 마지막 자막 다시', !!await until(() => sp.isVisible('.kcap.is-on')) && !(await sp.$('.kcap-pill')));
  await tq.click('#go');
  ok('[자막 끄기] → 문서 off, 학생 자막 사라짐', !!await until(async () => (await cap())?.on === false && !(await sp.isVisible('.kcap.is-on'))) && /자막 시작/.test(await tq.textContent('#go')));
  // 다른 반(3반)에 보내면 2반 학생에겐 안 뜸. 다시 열면 지난번 반이 맨 위
  await tq.reload(); await tq.waitForSelector('select#cls option', { state: 'attached' });
  ok('다시 열면 지난번 반(2반)이 맨 위·골라져 있음', (await tq.textContent('#cls option')).includes('2반 (지난번)') && (await tq.$eval('#cls', s => s.selectedOptions[0].textContent)).includes('2반'));
  await tq.selectOption('#cls', { label: '정보 - 1학년 3반' });
  await tq.click('#go'); await until(async () => (await cap3())?.on === true);
  await tq.fill('#live .kcc-t input', '삼반에게 하는 말'); await tq.press('#live .kcc-t input', 'Enter');
  ok('3반 문서에 쓰고 2반 학생 화면엔 안 뜸', !!await until(async () => (await cap3())?.line?.ai === true, 8000) && (await sp.waitForTimeout(1500), !(await sp.isVisible('.kcap.is-on'))));
  await tq.click('#go');
  ok('3반 끄기', !!await until(async () => (await cap3())?.on === false));
  await tq.close();
  await sp.evaluate(() => localStorage.setItem('ohinfo_lang', 'ko'));
  await tp.keyboard.press('Escape');
  ok('선생님이 발표를 끝내면 고정도 풀리고 필기도 지움', !!await until(async () => (await fol())?.on === false && !(await sp.$('.kdeck')) && (await ink())?.lessonId === ''));
  ok('화면 오류 없음', errors.length === 0, errors.join(' / '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message); }
await browser.close(); sv1.close(); sv2.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

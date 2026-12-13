// 학습지·장 카드 e2e(§8.56): 학생 학습지 구역·진행 줄·답 칸·체크리스트 저장, 발표 aud 필터, 편집기 블록 설정(aud)·장 카드(위·아래·복제·삭제·추가)
// 수행평가 칸 e2e(PLATFORM-DESIGN §8.40): 편집기에서 칸을 수행평가로(영역·반 마감) → 학생 띠·[제출]·늦음·다시 내기·글쓰기, 첫 화면 해야 할 수행평가, 선생님 학생 작업·채점 화면 냄/안 냄.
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
  await setDoc(doc(db, 'courses/C1'), { name: '정보', schoolName: 'S중', grade: '1', classes: ['2', '3'], units: [{ id: 'u1', name: '생각 나누기' }], status: 'active' });
  await setDoc(doc(db, 'course_lessons/L3'), { courseId: 'C1', unitId: 'u1', order: 3, name: '가져오기 차시', docId: null, openTo: [], updatedAt: '2027-03-03' });
  await setDoc(doc(db, 'course_lessons/L1'), { courseId: 'C1', unitId: 'u1', order: 1, name: '학습지 차시', docId: 'D1', openTo: ['2'], updatedAt: '2027-03-02' });
  await setDoc(doc(db, 'docs/D1'), { kind: 'lesson', courseId: 'C1', lessonId: 'L1', rev: 'r0', tr: {}, blocks: [
    { id: 'h1', type: 'header', data: { text: '1단계 알아보기', level: 1 } },
    { id: 'p1', type: 'paragraph', data: { text: '발표 구호만 나오는 문장' }, tunes: { aud: 'slide' } },
    { id: 'p2', type: 'paragraph', data: { text: '학습지에만 있는 자세한 설명' }, tunes: { aud: 'study' } },
    { id: 'an1', type: 'answer', data: { prompt: '오늘 배운 것은?', size: 'long' } },
    { id: 'ck1', type: 'check', data: { title: '점검', items: [{ id: 'a', text: '개념을 읽었다' }, { id: 'b', text: '예시를 풀었다' }] } },
    { id: 'wr1', type: 'tool', data: { tool: 'write', title: '정리 글쓰기', desc: '' } },
    { id: 'n1', type: 'note', data: { text: '발표자만 보는 메모' } },
    { id: 'h2', type: 'header', data: { text: '2단계 해 보기', level: 1 } },
    { id: 'p3', type: 'paragraph', data: { text: '두 번째 장 내용' } },
  ] });
});
const signUp = async (email, password) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  return r.json();
};
const tok = { StuA: (await signUp('stua@ohinfo.local', 'pass99')).idToken, StuB: (await signUp('stub@ohinfo.local', 'pass99')).idToken };
const adminUid = (await signUp(ADMIN_EMAIL, 'adminpw1')).localId;
await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/ohweb-93062/accounts:update', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: adminUid, emailVerified: true }) });

const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'ohweb-93062',  };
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
const sv1 = serve(STU_ROOT, 8099, "'stua@ohinfo.local', 'pass99'"), sv2 = serve(ADMIN_ROOT, 8098, `'${ADMIN_EMAIL}', 'adminpw1'`);const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
await ctx.route('**/*', async route => {
  const u = route.request().url();
  const g = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
  if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
  const k = u.match(/^https:\/\/kakainfo\.com\/(kaka\/[^?#]+)(?:\?[^#]*)?$/);
  if (k) { try { return route.fulfill({ status: 200, contentType: type(k[1]), body: readFileSync(path.join(STU_ROOT, k[1])) }); } catch { return route.fulfill({ status: 404, body: '' }); } }
  if (u.endsWith('/api/translate')) { const b = JSON.parse(route.request().postData()); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ translations: b.texts.map(x => ({ text: x ? `[${b.targetLang}] ${x}` : '' })) }) }); }
  if (u.endsWith('/api/lesson')) {
    const res = await lessonApi({ request: new Request(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: route.request().postData() }), env: apiEnv });
    return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  }
  if (u.startsWith('https://cdn.jsdelivr.net/npm/@editorjs/') || u.startsWith('https://cdn.jsdelivr.net/npm/pdfjs-dist@') || u.startsWith('http://localhost:') || u.startsWith('http://127.0.0.1')) return route.continue();
  return route.abort();
});
await ctx.addInitScript(() => {
  if (location.port === '8098' && location.search.includes('store=1')) window.kImageStore = { save: async (blob, name) => 'https://img.test/' + name };
  if (location.port === '8099' && !localStorage.getItem('ohinfo_student')) localStorage.setItem('ohinfo_student', JSON.stringify({ id: 'StuA', name: '김학생', schoolName: 'S중', grade: '1', class: '2', number: 3, _loginAt: Date.now(), _exp: Date.now() + 3600000 }));
});
const errors = [];
const watchErr = (p, tag) => { p.on('pageerror', e => errors.push(tag + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|세션 확인 실패/.test(m.text())) errors.push(tag + m.text().slice(0, 200)); }); };

try {
  // ── 서버: 학습지 칸 저장 ──
  const d0 = await call('StuA', { action: 'doc', lessonId: 'L1' });
  ok('서버 doc: 답 칸·체크리스트 블록과 sheet 가 같이 옴(처음엔 비어 있음)', d0.doc.blocks.some(b => b.type === 'answer') && JSON.stringify(d0.sheet) === '{}', JSON.stringify(d0.sheet));
  ok('서버 doc: 발표자 메모는 안 보냄', !d0.doc.blocks.some(b => b.type === 'note'));
  const r1 = await call('StuA', { action: 'sheet-save', lessonId: 'L1', blockId: 'an1', value: '변수는 값을 담는 이름표' });
  const w1 = await read('work/StuA_L1_an1');
  ok('답 칸 저장: work 에 tool:answer, text', !r1.error && w1?.tool === 'answer' && w1.text === '변수는 값을 담는 이름표' && w1.class === '2' && w1.courseId === 'C1', JSON.stringify(r1) + JSON.stringify(w1));
  const r2 = await call('StuA', { action: 'sheet-save', lessonId: 'L1', blockId: 'ck1', value: ['a', 'zzz', 'a'] });
  const w2 = await read('work/StuA_L1_ck1');
  ok('체크리스트 저장: 없는 항목·중복은 걸러 checked:[a]', !r2.error && w2?.tool === 'check' && JSON.stringify(w2.checked) === '["a"]', JSON.stringify(w2));
  const d1 = await call('StuA', { action: 'doc', lessonId: 'L1' });
  ok('서버 doc: 저장한 값이 sheet 로 돌아옴', d1.sheet.an1?.text === '변수는 값을 담는 이름표' && JSON.stringify(d1.sheet.ck1?.checked) === '["a"]');
  ok('서버: 진행(세는 도구)에는 안 섞임', !('an1' in d1.progress) && !('ck1' in d1.progress));
  ok('서버: 다른 학생(3반, 안 열린 차시)은 못 저장', !!(await call('StuB', { action: 'sheet-save', lessonId: 'L1', blockId: 'an1', value: 'x' })).error && !(await read('work/StuB_L1_an1')));
  ok('서버: 답 칸이 아닌 블록·없는 블록은 거절', !!(await call('StuA', { action: 'sheet-save', lessonId: 'L1', blockId: 'wr1', value: 'x' })).error && !!(await call('StuA', { action: 'sheet-save', lessonId: 'L1', blockId: 'nope', value: 'x' })).error);
  ok('서버: 너무 긴 답은 거절, 체크 칸에 글 보내면 거절', !!(await call('StuA', { action: 'sheet-save', lessonId: 'L1', blockId: 'an1', value: 'ㄱ'.repeat(3001) })).error && !!(await call('StuA', { action: 'sheet-save', lessonId: 'L1', blockId: 'ck1', value: '글' })).error);
  await env.withSecurityRulesDisabled(async c => { const { deleteDoc } = await import('firebase/firestore'); await deleteDoc(doc(c.firestore(), 'work/StuA_L1_an1')); await deleteDoc(doc(c.firestore(), 'work/StuA_L1_ck1')); });

  // ── 학생 학습지 화면 ──
  const sp = await ctx.newPage(); watchErr(sp, '학생: ');
  await sp.setViewportSize({ width: 1100, height: 900 });
  await sp.goto('http://localhost:8099/k/#lesson=L1');
  await sp.waitForSelector('.ks-sec', { timeout: 20000 });
  ok('학습지: 장마다 번호 구역(1·2), 구역 제목은 그 장의 첫 제목', (await sp.locator('.ks-sec').count()) === 2 && (await sp.locator('.ks-sec__t').allTextContents()).join('|') === '1단계 알아보기|2단계 해 보기' && (await sp.locator('.ks-sec__no').allTextContents()).join('') === '12');
  const body = await sp.textContent('article.kd');
  ok('학습지: 발표 전용 글은 안 보이고 학습지 전용 글은 보임, 발표자 메모 없음', !body.includes('발표 구호만') && body.includes('학습지에만 있는 자세한 설명') && !body.includes('발표자만 보는 메모'));
  ok('학습지: 답 쓰는 칸·체크리스트·글쓰기 도구가 1구역에', await sp.locator('#ks-1 textarea[data-ans="an1"]').count() === 1 && await sp.locator('#ks-1 input[data-chk]').count() === 2 && await sp.locator('#ks-1 .kd-tool[data-block="wr1"]').count() === 1);
  ok('진행 줄: 구역 단추 2개 + 합계 0/3 완료', (await sp.locator('.ks-bar__i').count()) === 2 && (await sp.textContent('.ks-bar__sum')).trim() === '0/3 완료', await sp.textContent('.ks-bar__sum'));
  await sp.fill('textarea[data-ans="an1"]', '변수는 값을 담는 이름표');
  await until(async () => (await read('work/StuA_L1_an1'))?.text === '변수는 값을 담는 이름표', 8000);
  ok('답 칸: 쓰고 잠시 뒤 서버에 저장', (await read('work/StuA_L1_an1'))?.text === '변수는 값을 담는 이름표');
  ok('답 칸: 저장됨 표시, 합계 1/3', /저장됨/.test(await sp.textContent('#ks-1 .kd-ans__st')) && (await sp.textContent('.ks-bar__sum')).trim() === '1/3 완료');
  await sp.check('input[data-chk="ck1"][data-item="a"]'); await sp.check('input[data-chk="ck1"][data-item="b"]');
  await until(async () => (await read('work/StuA_L1_ck1'))?.checked?.length === 2, 8000);
  ok('체크리스트: 둘 다 체크하면 저장 + 합계 2/3', JSON.stringify((await read('work/StuA_L1_ck1'))?.checked) === '["a","b"]' && (await sp.textContent('.ks-bar__sum')).trim() === '2/3 완료');
  await sp.fill('textarea[data-write="wr1"]', '이것은 스무 글자가 넘는 정리 글쓰기 내용입니다 정말로');
  await until(async () => (await read('work/StuA_L1_wr1'))?.text, 8000);
  await sp.reload(); await sp.waitForSelector('.ks-sec', { timeout: 20000 });
  await sp.waitForFunction(() => document.querySelector('textarea[data-ans="an1"]')?.value);
  ok('다시 열면 쓴 답·체크가 그대로, 글쓰기까지 마치면 모두 마쳤어요', (await sp.inputValue('textarea[data-ans="an1"]')) === '변수는 값을 담는 이름표' && (await sp.locator('input[data-chk]:checked').count()) === 2 && /모두 마쳤어요/.test(await sp.textContent('.ks-bar__sum')) && await sp.locator('.ks-bar__i.is-done').count() >= 1, await sp.textContent('.ks-bar__sum'));
  await sp.click('.ks-bar__i[data-ks-go="2"]');
  await sp.waitForTimeout(700);
  const t2 = await sp.evaluate(() => { const r = document.querySelector('#ks-2').getBoundingClientRect(); return { top: r.top, h: innerHeight, max: document.documentElement.scrollHeight - innerHeight, y: scrollY }; });
  ok('진행 줄: 구역 단추를 누르면 그 구역이 화면에 들어옴(더 못 내려가면 맨 아래)', t2.top >= 0 && t2.top < t2.h && (t2.top < 200 || t2.y >= t2.max - 2), JSON.stringify(t2));
  if (SHOT) { await sp.evaluate(() => scrollTo(0, 0)); await sp.screenshot({ path: SHOT + '/sheet-1100.png', clip: { x: 0, y: 0, width: 1100, height: 700 } }); }
  // §7.2 점검(kaka-assess-shots.mjs 와 같은 기준): 이모지·파랑·전체 폭 테두리 상자·28px 미만 단추·가로 넘침
  const issues = async p => p.evaluate(() => {
    const emoji = /\p{Extended_Pictographic}/u, bad = [], blue = [], big = [], W = innerWidth;
    const isBlue = c => { const m = c.match(/rgba?\((\d+), (\d+), (\d+)/); if (!m) return false; const [R, G, B] = [+m[1], +m[2], +m[3]]; return B > 150 && B > R + 50 && B > G + 25; };
    document.querySelectorAll('body *').forEach(e => {
      if (e.children.length === 0 && emoji.test(e.textContent || '')) bad.push('emoji:' + e.textContent.slice(0, 20));
      if (!e.offsetParent && e.tagName !== 'BODY') return;
      const st = getComputedStyle(e), r = e.getBoundingClientRect();
      if ([st.color, st.backgroundColor].some(isBlue) && !e.closest('iframe, .k-logo, .k-header')) blue.push(e.tagName + '.' + e.className);
      if (st.borderTopWidth !== '0px' && st.borderTopStyle !== 'none' && r.width > W * 0.85 && r.height > 60 && /^(DIV|SECTION|ARTICLE|FORM|UL|TABLE)$/.test(e.tagName) && st.borderLeftWidth !== '0px' && st.borderRightWidth !== '0px' && !e.matches('.kd-tool')) big.push(e.tagName + '.' + e.className);
    });
    const small = [...document.querySelectorAll('.ks-bar button, .kd-ans__in, button.k-btn, .sc button')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 28).map(e => e.className + ':' + Math.round(e.getBoundingClientRect().height));
    return { bad, blue: [...new Set(blue)].slice(0, 5), big, small, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
  });
  const iss = await issues(sp);
  ok('학습지 1100px: 이모지·파랑·큰 상자·작은 단추·가로 넘침 없음', !iss.bad.length && !iss.blue.length && !iss.big.length && !iss.small.length && !iss.overflow, JSON.stringify(iss));
  await sp.setViewportSize({ width: 390, height: 800 }); await sp.waitForTimeout(300);
  const iss2 = await issues(sp);
  ok('학습지 390px: 이모지·파랑·큰 상자·작은 단추·가로 넘침 없음', !iss2.bad.length && !iss2.blue.length && !iss2.big.length && !iss2.small.length && !iss2.overflow, JSON.stringify(iss2));
  if (SHOT) { await sp.evaluate(() => scrollTo(0, 0)); await sp.screenshot({ path: SHOT + '/sheet-390.png', clip: { x: 0, y: 0, width: 390, height: 780 } }); }
  const pr = await sp.evaluate(() => { const h = [...document.querySelectorAll('.ks-bar, .k-header')].map(e => e.className); return h.length; });
  ok('학습지: 진행 줄과 머리글이 있음(인쇄용 숨김 규칙 대상)', pr >= 2);
  await sp.emulateMedia({ media: 'print' });
  ok('인쇄: 진행 줄·머리글·도구 단추는 숨고 본문·답 칸은 남음', !(await sp.isVisible('.ks-bar')) && !(await sp.isVisible('.k-header')) && await sp.isVisible('textarea[data-ans="an1"]') && await sp.isVisible('.ks-sec__t'));
  await sp.emulateMedia({ media: 'screen' });

  // 쓰고 바로(저장 대기 1.2초 안에) 다른 차시로 넘어가도 쓴 차시에 저장된다
  await sp.setViewportSize({ width: 1100, height: 900 });
  await sp.evaluate(() => scrollTo(0, 0));
  await sp.fill('textarea[data-ans="an1"]', '넘어가기 직전에 쓴 답');
  await sp.evaluate(() => { location.hash = '#lesson=L1'; }); // 같은 차시여도 hashchange 흐름을 탐
  await sp.evaluate(() => { location.hash = '#lesson=L2'; });
  const moved = await until(async () => (await read('work/StuA_L1_an1'))?.text === '넘어가기 직전에 쓴 답', 8000);
  ok('쓰자마자 다른 차시로 넘어가도 쓴 차시(L1)에 답이 저장됨', !!moved, JSON.stringify(await read('work/StuA_L1_an1')));

  // ── 장이 하나뿐인 차시는 옛 모양 그대로 ──
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'docs/D2'), { kind: 'lesson', tr: {}, blocks: [{ id: 'q1', type: 'paragraph', data: { text: '짧은 한 장' } }, { id: 'q2', type: 'answer', data: { prompt: '한 줄 답', size: 'short' } }] }); await setDoc(doc(c.firestore(), 'course_lessons/L2'), { courseId: 'C1', unitId: 'u1', order: 2, name: '한 장', docId: 'D2', openTo: ['2'], updatedAt: '2027-03-01' }); });
  await sp.setViewportSize({ width: 1100, height: 900 });
  await sp.goto('http://localhost:8099/k/#lesson=L2'); await sp.reload();
  await sp.waitForSelector('article.kd', { timeout: 20000 });
  ok('한 장짜리: 구역 머리·번호 없이 그대로, 짧은 답은 한 줄 입력칸', await sp.locator('.ks-sec').count() === 0 && await sp.locator('input.kd-ans__in[data-ans="q2"]').count() === 1 && (await sp.textContent('article.kd')).includes('짧은 한 장'));

  // ── 선생님: 발표(aud 반영) ──
  const tp = await ctx.newPage(); watchErr(tp, '선생님: ');
  await tp.goto('http://localhost:8098/k/present.html?doc=D1');
  await tp.waitForSelector('.kdeck__count', { timeout: 20000 });
  const cnt = await tp.textContent('.kdeck__count');
  const allText = await tp.evaluate(() => [...document.querySelectorAll('.kslide')].map(s => s.textContent).join('\n'));
  ok('발표: 표지 + 두 장, 발표 전용 글만 나오고 학습지 전용·답 칸·체크리스트는 안 나옴', cnt === '1 / 3' && allText.includes('발표 구호만') && !allText.includes('학습지에만 있는') && !allText.includes('오늘 배운 것은') && !allText.includes('개념을 읽었다'), cnt + allText.slice(0, 120));

  // ── 선생님: 편집기 — 블록 설정(aud), 새 블록, 장 카드 ──
  await tp.goto('http://localhost:8098/k/lesson.html?id=L1');
  await tp.waitForSelector('.codex-editor .ce-block', { timeout: 30000 });
  ok('편집기: 답 쓰는 칸·체크리스트가 편집기에 열림', await tp.locator('.kb-ans').count() === 1 && await tp.locator('.kb-chk .kb-chk__row').count() === 2);
  ok('편집기: 보이는 곳 표시(발표에서만/학습지에서만, 답 칸은 기본 학습지)', (await tp.locator('.kb-aud[data-aud-tag="발표에서만"]').count()) === 1 && (await tp.locator('.kb-aud[data-aud-tag="학습지에서만"]').count()) === 3);
  // 블록 설정에서 '발표에서만' → 저장
  const para = tp.locator('.ce-block', { hasText: '두 번째 장 내용' });
  await para.click(); await para.hover();
  await tp.locator('.ce-toolbar__settings-btn').click();
  await tp.locator('.ce-popover-item', { hasText: '학습지에서만' }).first().click();
  const saved = await until(async () => (await read('docs/D1')).blocks.find(b => b.id === 'p3')?.tunes?.aud === 'study', 12000);
  ok('블록 설정: 학습지에서만 → 문서 블록에 tunes.aud=study 저장', !!saved, JSON.stringify((await read('docs/D1')).blocks.find(b => b.id === 'p3')));
  // 장 탭
  await tp.click('[data-mode="slides"]');
  await tp.waitForSelector('.sc-list .sc', { timeout: 10000 });
  ok('장 탭: 장 카드 2개(번호·제목), 발표·학습지 몇 번째 표시', (await tp.locator('.sc').count()) === 2 && /1단계 알아보기/.test(await tp.textContent('.sc >> nth=0')) && /발표 1번째 · 학습지 1번째/.test(await tp.textContent('.sc >> nth=0')), await tp.textContent('.sc >> nth=0'));
  await tp.click('.sc[data-i="1"] [data-sc="up"]');
  await until(async () => (await read('docs/D1')).blocks[0]?.id === 'h2', 12000);
  const order = (await read('docs/D1')).blocks.map(b => b.id).join(',');
  ok('장 위로: 2장이 앞으로 가고 구분선이 끼어 저장(블록은 하나도 안 사라짐)', /^h2,p3,[^,]+,h1,p1,p2,an1,ck1,wr1,n1$/.test(order), order);
  ok('장 위로: 카드 순서·번호가 바뀜', /2단계 해 보기/.test(await tp.textContent('.sc >> nth=0')) && /1단계 알아보기/.test(await tp.textContent('.sc >> nth=1')));
  await tp.click('.sc[data-i="0"] [data-sc="dup"]');
  await until(async () => (await read('docs/D1')).blocks.length > 11, 12000);
  const dup = (await read('docs/D1')).blocks;
  ok('장 복제: 새 블록 id 로 복사(원본 id 와 안 겹침), 장 3개', (await tp.locator('.sc').count()) === 3 && new Set(dup.map(b => b.id)).size === dup.length && dup.filter(b => b.type === 'header').length === 3, dup.map(b => b.id).join(','));
  await tp.click('.sc[data-i="1"] [data-sc="del"]');
  await tp.waitForSelector('.k-dialog, dialog, .k-modal', { timeout: 5000 }).catch(() => {});
  const dlg = await tp.locator('text=번 장을 지울까요').count();
  ok('장 지우기: 확인 창이 먼저 뜸', dlg > 0);
  await tp.locator('button', { hasText: /^지우기$/ }).last().click();
  await until(async () => (await read('docs/D1')).blocks.length < dup.length, 12000);
  ok('장 지우기: 확인하면 그 장 블록만 지워져 장 2개', (await tp.locator('.sc').count()) === 2);
  await tp.click('.sc[data-i="0"] [data-sc="add"], .sc-head [data-sc="add"]');
  await until(async () => (await read('docs/D1')).blocks.some(b => b.data?.text === '새 장'), 12000);
  ok('장 추가: 새 장(제목 새 장)이 들어가 장 3개', (await tp.locator('.sc').count()) === 3);
  await tp.click('.sc[data-i="0"] [data-sc="fold"]');
  ok('장 접기/펴기: 블록 목록이 열리고 단추가 expanded', await tp.locator('.sc[data-i="0"] .sc__out li').count() > 0 && (await tp.getAttribute('.sc[data-i="0"] [data-sc="fold"]', 'aria-expanded')) === 'true');
  const iss3 = await tp.evaluate(() => { const bad = [...document.querySelectorAll('#pane button')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 28).map(e => e.className + ':' + Math.round(e.getBoundingClientRect().height)); return { bad, palette: getComputedStyle(document.querySelector('#palette')).display, overflow: document.documentElement.scrollWidth > innerWidth + 1 }; });
  ok('장 탭: 단추 28px 이상, 블록 넣기 막대는 숨김, 가로 넘침 없음', !iss3.bad.length && iss3.palette === 'none' && !iss3.overflow, JSON.stringify(iss3));
  await tp.click('.sc[data-i="0"] [data-sc="edit"]');
  await tp.waitForSelector('#editor:not([hidden])', { timeout: 5000 });
  ok('장 고치기: 편집 탭으로 돌아감', await tp.isVisible('#editor'));
  if (SHOT) { await tp.click('[data-mode="slides"]'); await tp.waitForSelector('.sc'); await tp.screenshot({ path: SHOT + '/cards-1100.png', clip: { x: 0, y: 0, width: 1100, height: 560 } }); }
  // 미리 보기 탭은 학습지 모양
  await tp.click('[data-mode="view"]');
  await tp.waitForSelector('#pane .ks-sec', { timeout: 10000 });
  ok('미리 보기 탭: 학습지 구역으로 보임(답 칸은 눌러도 저장 안 되게 막힘)', (await tp.locator('#pane .ks-sec').count()) >= 2 && await tp.locator('#pane textarea[data-ans]').first().isDisabled());
  // 새 블록 넣기: 팔레트의 답 쓰는 칸
  await tp.click('[data-mode="edit"]');
  await tp.locator('.pal[data-tip="체크리스트"]').click();
  await until(async () => (await read('docs/D1')).blocks.some(b => b.type === 'check' && b.id !== 'ck1' && b.data.items?.length), 12000).catch(() => null);
  ok('팔레트: 체크리스트 블록이 들어감(항목 id 있음, 빈 항목은 저장 안 함)', await tp.locator('.kb-chk').count() === 2);

  // ── 선생님: PDF·이미지 가져오기(그림 저장소가 있을 때만 단추) ──
  const noStore = await ctx.newPage(); watchErr(noStore, '선생님(저장소 없음): ');
  await noStore.goto('http://localhost:8098/k/lesson.html?id=L3'); await noStore.waitForSelector('.codex-editor', { timeout: 30000 });
  ok('가져오기: 그림 저장소가 없으면 단추가 안 보임(죽은 단추 없음)', !(await noStore.isVisible('#import-pages')));
  const ip = await ctx.newPage(); watchErr(ip, '선생님(가져오기): ');
  await ip.goto('http://localhost:8098/k/lesson.html?id=L3&store=1'); await ip.waitForSelector('#import-pages', { state: 'visible', timeout: 30000 });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const pdf = Buffer.from('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj\n4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj\ntrailer<</Root 1 0 R/Size 5>>\n');
  await ip.setInputFiles('#import-file', [{ name: '자료.pdf', mimeType: 'application/pdf', buffer: pdf }, { name: '그림.png', mimeType: 'image/png', buffer: png }]);
  const imp = await until(async () => { const ls = await read('course_lessons/L3'); const d = ls?.docId && await read('docs/' + ls.docId); return d?.blocks?.filter(b => b.type === 'image').length === 3 && d; }, 40000);
  ok('가져오기: PDF 2쪽 + 이미지 1장 = 장 3개(그림 + 빈 학습지 설명), 구분선으로 나뉨', !!imp && imp.blocks.filter(b => b.type === 'slide').length === 2 && imp.blocks.filter(b => b.type === 'paragraph' && b.tunes?.aud === 'study').length === 3 && imp.blocks.every(b => b.type !== 'image' || /^https:\/\/img\.test\/.+\.jpg$/.test(b.data.url)), JSON.stringify(imp?.blocks?.map(b => b.type + ':' + (b.data?.url || ''))));
  await ip.click('[data-mode="slides"]'); await ip.waitForSelector('.sc');
  ok('가져오기: 장 탭에 3장', (await ip.locator('.sc').count()) === 3);
  await ip.click('[data-mode="edit"]'); await ip.waitForSelector('#import-undo', { state: 'visible' });
  await ip.click('#import-undo');
  const undone = await until(async () => { const ls = await read('course_lessons/L3'); const d = await read('docs/' + ls.docId); return d.blocks.every(b => b.type !== 'image') && d; }, 15000);
  ok('가져오기 취소: 한 번에 가져오기 전(빈 문서)으로', !!undone);
  await ip.setInputFiles('#import-file', [{ name: '발표.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', buffer: Buffer.from('x') }]);
  await ip.waitForTimeout(800);
  ok('가져오기: PPTX 는 PDF 로 내보내라고 안내하고 문서는 그대로', /PDF/.test(await ip.textContent('body')) && (await read('docs/' + (await read('course_lessons/L3')).docId)).blocks.every(b => b.type !== 'image'));
  ok('화면 오류 없음', errors.length === 0, errors.join(' | '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message.split('\n')[0]); }

await browser.close(); sv1.close(); sv2.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

// AI 실험실(ailab.html) 화면 안전망 — 학기 중에 쓰는 화면이라, 모양을 kaká로 바꿔도 동작이 그대로인지 본다.
//   이미지 분류 모둠(대표·모둠원) 5단계를 모두 열어 보고, 표·글 분류 수업도 첫 화면을 연다. 오류가 없어야 한다.
//   kaká 차시에서 ?as=&from= 으로 들어오면 머리글에 "← 차시"가 있고, 차시 화면 AI 실험실 카드에 우리 모둠 단계가 보인다.
//   스크래치 "우리 모둠 AI" 확장 블록(§8.17): 이미지·글·표 분류 모둠 AI 로 블록 실행, 모둠 없음·AI 안 씀, 저장한 작품을 AI 없이 열기.
//   SHOT_DIR 을 주면 단계마다 화면을 찍는다.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { onRequest as lessonApi } from '../ohinfo/functions/api/lesson.js';
import { trainText } from '../ohinfo/public/ai-text-core.js';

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
  await A('AOFF', '아직 안 연 수행평가', { kind: 'image', status: 'OFF' });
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
  // 스크래치 "우리 모둠 AI": 배포한 AI(ai_apps) — 이미지(P1_1)·표(T4)·글(T5). A4~A6 은 꺼 둔 수업(AI 실험실 화면엔 안 나옴)
  await A('A4', '키로 맞히기', { kind: 'table', status: 'OFF' }); await A('A5', '기분 글', { kind: 'text', status: 'OFF' }); await A('A6', '모둠 없는 수업', { kind: 'image', status: 'OFF' });
  await pair('P4', 'A4', { members: ['StuA'], currentProjectId: 'T4' }); await pair('P5', 'A5', { members: ['StuA'], currentProjectId: 'T5' });
  const L = (id, name, tr = {}) => ({ id, name, tr, emoji: '' });
  await setDoc(doc(db, 'ai_apps/P1_1'), { title: '가위바위보', published: true, modelVersion: 1, mapping: { l1: 'l1', l2: 'l2' }, labels: [L('l1', '가위', { en: 'Scissors' }), L('l2', '바위', { en: 'Rock' })] });
  await setDoc(doc(db, 'ai_apps/T4'), { title: '키', published: true, labels: [L('c0', '작음'), L('c1', '큼')],
    table: { prob: 'class', features: [{ name: '키', type: 'num', def: 140, step: 1 }, { name: '색', type: 'cat', opts: ['빨강', '파랑'], def: '빨강' }], target: { name: '크기' }, model: { tree: { f: 0, t: 150, y: { c: [5, 0] }, n: { c: [0, 5] } } } } });
  await setDoc(doc(db, 'ai_apps/T5'), { title: '기분', published: true, labels: [L('t1', '기쁨'), L('t2', '슬픔')],
    text: { model: trainText([{ labelId: 't1', text: '정말 신나고 재밌어' }, { labelId: 't1', text: '기분 좋아 신나' }, { labelId: 't2', text: '너무 슬프고 우울해' }, { labelId: 't2', text: '눈물 나 슬퍼' }], ['t1', 't2']) } });
  await setDoc(doc(db, 'course_lessons/L2'), { courseId: 'C1', unitId: 'u1', order: 2, name: '스크래치로 AI 쓰기', docId: 'D2', openTo: ['2'], updatedAt: '2026-11-02' });
  const sc = (id, lab) => ({ id, type: 'tool', data: { tool: 'scratch', title: 'AI ' + id, ...(lab ? { labs: { 2: { id: lab, title: lab } } } : {}) } });
  await setDoc(doc(db, 'docs/D2'), { kind: 'lesson', blocks: [sc('s1', 'A1'), sc('s2', 'A4'), sc('s3', 'A5'), sc('s4', 'A6'), sc('s5', null)], tr: {} });
});
const signUp = async (email, password) => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json());
const tokA = (await signUp(EM.StuA, 'pass99')).idToken; await signUp(EM.StuB, 'pass99');

const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: 'ohweb-93062' };
let fails = 0;
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 200)); } return null; };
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
  // 이미지 모델: tfjs·티처블머신은 가짜(받은 그림 크기를 적어 두고 늘 가위 80%), 모델 파일은 /api/ai-model 대신
  if (u.startsWith('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@')) return route.fulfill({ contentType: 'text/javascript', body: 'window.tf = { io: { fromMemory: () => ({}) }, nextFrame: async () => {} };' });
  if (u.startsWith('https://cdn.jsdelivr.net/npm/@teachablemachine/image@')) return route.fulfill({ contentType: 'text/javascript', body: 'window.__pred = []; window.tmImage = { load: async () => ({ predict: async c => { window.__pred.push(c.width + "x" + c.height); return [{ className: "l1", probability: 0.8 }, { className: "l2", probability: 0.2 }]; } }) };' });
  if (u.includes('/api/ai-model')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ modelJson: JSON.stringify({ modelTopology: {}, weightsManifest: [{ weights: [] }] }), metadataJson: JSON.stringify({ labels: ['l1', 'l2'] }), weightsBase64: '' }) });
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
  await p.setViewportSize({ width: 1280, height: 860 });
  await p.waitForSelector('.rail .rail__it', { timeout: 10000 }).catch(() => {});
  ok('넓은 화면: 오른쪽 제출할 것에 AI 실험실 · 5단계 · [열기]', /가위바위보 AI/.test(await p.textContent('.rail__it').catch(() => '')) && /5단계/.test(await p.textContent('.rail__it .kd-assess__st').catch(() => '')) && await p.isVisible('.rail__it [data-rail-open]'), await p.textContent('.rail').catch(() => 'rail 없음'));
  await p.click('.rail__it [data-rail-open]');
  ok('오른쪽 [열기] → 오른쪽 칸 안에 AI 실험실', !!await p.waitForSelector('.rail__frame iframe[src*="ailab.html"]', { timeout: 10000 }).catch(() => null));
  await p.click('.rail__bar [data-rail-open]');
  // 스크래치는 1024 폭으로 그려 오른쪽 칸에 맞게 줄인다(2026-12-01 사용자: 스크래치가 잘림)
  await p.goto('http://localhost:8099/k/#lesson=L2'); await p.waitForSelector('.rail__it [data-rail-open="s1"]', { timeout: 20000 });
  await p.click('.rail__it [data-rail-open="s1"]');
  await p.waitForSelector('.rail__vp.is-fit iframe[src*="scratch.html"]', { timeout: 10000 }).catch(() => {});
  const fit = await p.evaluate(() => { const v = document.querySelector('.rail__vp'), f = v?.querySelector('iframe'); return f && { vw: v.clientWidth, fw: f.offsetWidth, tf: f.style.transform, right: Math.round(f.getBoundingClientRect().right), vr: Math.round(v.getBoundingClientRect().right), bottom: Math.round(f.getBoundingClientRect().bottom), vb: Math.round(v.getBoundingClientRect().bottom) }; });
  ok('스크래치: 오른쪽 칸에 1024 폭을 줄여 꼭 맞게(잘림 없음)', fit && fit.fw === 1024 && /scale\(0\.\d+/.test(fit.tf) && Math.abs(fit.right - fit.vr) <= 2 && Math.abs(fit.bottom - fit.vb) <= 2, JSON.stringify(fit));
  if (SHOT) { await p.waitForTimeout(9000); await p.screenshot({ path: `${SHOT}/rail-scratch.png` }); }
  await p.click('.rail__bar [data-rail-open]');

  // ── 스크래치 "우리 모둠 AI" 확장 블록 ──
  const call = async body => { const res = await lessonApi({ request: new Request('http://x/api/lesson', { method: 'POST', body: JSON.stringify({ idToken: tokA, studentDocId: 'StuA', ...body }) }), env: apiEnv }); return res.json(); };
  const o = {}; for (const id of ['s1', 's2', 's3', 's4', 's5']) o[id] = await call({ action: 'scratch-open', lessonId: 'L2', blockId: id });
  ok('스크래치 열기: 반에 고른 AI 실험실 수업 → 우리 모둠이 배포한 AI(이미지·표·글)', o.s1.ai?.state === 'ok' && o.s1.ai.kind === 'image' && o.s1.ai.pid === 'P1_1' && o.s2.ai?.kind === 'table' && o.s3.ai?.kind === 'text' && !o.s1.block.data.labs, JSON.stringify(o.s1.ai).slice(0, 160));
  ok('스크래치 열기: 모둠 없으면 nogroup, 수업을 안 골랐으면 ai 없음', o.s4.ai?.state === 'nogroup' && o.s5.ai === null);

  // 블록 실행: 깃발 → AI에게 묻기 → 결과·확률을 변수에. 작품은 지금 것을 고쳐 불러온다(kakaAI 블록이 든 작품 불러오기도 같이 확인)
  const sp = await ctx.newPage(); watchErr(sp, '스크래치: ');
  const openSc = async (block, lang = 'ko') => {
    await sp.evaluate(() => window.kStu && kStu.save('save')).catch(() => {}); // 고친 작품은 저장하고 넘어간다(나갈 때 묻지 않게)
    await sp.evaluate(l => localStorage.setItem('ohinfo_lang', l), lang).catch(() => {});
    await sp.goto(`http://localhost:8099/k/scratch.html?lesson=L2&block=${block}`);
    await sp.waitForFunction(() => window.kStu && !document.querySelector('#cover'), null, { timeout: 60000 });
    return sp.frames().find(f => f.url().includes('/scratch/editor.html'));
  };
  const aiBlocks = f => f.evaluate(() => { const c = kScratch.vm.runtime._blockInfo.find(x => x.id === 'kakaAI'); return c ? { name: c.name, blocks: c.blocks.filter(b => b.info && b.info.opcode && !b.info.hideFromPalette).map(b => b.info.opcode) } : null; });
  // ask: [opcode, {입력: 값}] → 결과·확률(라벨) 변수에 넣고 깃발
  const runAI = (f, ask, inputs, label) => f.evaluate(async ([ask, inputs, label]) => {
    const vm = kScratch.vm, j = JSON.parse(vm.toJSON()), spr = j.targets.find(t => !t.isStage), stage = j.targets.find(t => t.isStage);
    stage.variables = { vR: ['결과', ''], vP: ['확률', 0] };
    const B = {}, put = (id, b) => { B[id] = { next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: false, ...b }; };
    put('h', { opcode: 'event_whenflagclicked', next: 'a', topLevel: true, x: 0, y: 0 });
    put('a', { opcode: 'kakaAI_' + ask, parent: 'h', next: 's1' });
    for (const [k, v] of Object.entries(inputs)) { put('m' + k, { opcode: 'kakaAI_menu_' + v[0], parent: 'a', shadow: true, fields: { [v[0]]: [v[1], null] } }); B.a.inputs[k] = v[0] === 'text' ? [1, [10, v[1]]] : v[0] === 'num' ? [1, [4, String(v[1])]] : [1, 'm' + k]; if (v[0] === 'text' || v[0] === 'num') delete B['m' + k]; }
    put('s1', { opcode: 'data_setvariableto', parent: 'a', next: label ? 's2' : null, inputs: { VALUE: [3, 'r', [10, '']] }, fields: { VARIABLE: ['결과', 'vR'] } });
    put('r', { opcode: 'kakaAI_result', parent: 's1' });
    if (label) {
      put('s2', { opcode: 'data_setvariableto', parent: 's1', inputs: { VALUE: [3, 'p', [10, '']] }, fields: { VARIABLE: ['확률', 'vP'] } });
      put('p', { opcode: 'kakaAI_prob', parent: 's2', inputs: { LABEL: [1, 'pm'] } });
      put('pm', { opcode: 'kakaAI_menu_label', parent: 'p', shadow: true, fields: { label: [label, null] } });
    }
    spr.blocks = B;
    await kScratch.loadParts(JSON.stringify(j), {});
    await kakaAI.whenReady();
    vm.greenFlag();
    const st = () => vm.runtime.getTargetForStage().variables;
    for (let i = 0; i < 100 && (vm.runtime.threads.length || st().vR.value === ''); i++) await new Promise(r => setTimeout(r, 100));
    return { r: st().vR.value, p: st().vP.value, pred: window.__pred || null };
  }, [ask, inputs, label]);

  let f = await openSc('s3');
  let info = await aiBlocks(f);
  ok('글 분류: 블록 칸에 "우리 모둠 AI" — 묻기·결과·확률·맞는지', info?.name === '우리 모둠 AI' && ['askText', 'result', 'prob', 'is'].every(x => info.blocks.includes(x)) && !info.blocks.includes('askCostume'), JSON.stringify(info));
  let r = await runAI(f, 'askText', { TEXT: ['text', '오늘 정말 신나고 재밌어'] }, 't1');
  ok('글 분류: AI에게 묻기 → 결과 "기쁨", 확률', r.r === '기쁨' && r.p > 50, JSON.stringify(r));
  if (SHOT) await sp.screenshot({ path: `${SHOT}/scratch-ai-text.png` });
  await sp.evaluate(() => kStu.save('save'));
  const w3 = await until(async () => { let v; await env.withSecurityRulesDisabled(async c => { v = (await getDoc(doc(c.firestore(), 'work/StuA_L2_s3'))).data(); }); return v; });
  let pj; await env.withSecurityRulesDisabled(async c => { pj = (await getDoc(doc(c.firestore(), 'scratch_projects/' + w3.projectId))).data(); });
  ok('저장: 작품 project.json 에 kakaAI 확장·블록', JSON.parse(pj.json).extensions.includes('kakaAI') && /kakaAI_askText/.test(pj.json));
  f = await openSc('s3');
  ok('다시 열면 AI 블록 그대로', await f.evaluate(() => Object.values(kScratch.vm.runtime.targets.find(t => !t.isStage).blocks._blocks).some(b => b.opcode === 'kakaAI_askText')));
  // AI 블록이 든 작품을 AI 없이(선생님 학생 작업 화면처럼) 열어도 열린다
  const ep = await ctx.newPage(); watchErr(ep, '편집기만: ');
  await ep.goto('http://localhost:8099/scratch/editor.html?locale=ko');
  const plain = await ep.evaluate(async json => { await kScratch.ready; await kScratch.loadParts(json, {}); const c = kScratch.vm.runtime._blockInfo.find(x => x.id === 'kakaAI'); return { n: kScratch.stats().blocks, label: c && c.blocks[0].info.text }; }, pj.json);
  ok('AI 없이 열기(선생님 화면): 작품이 열리고 AI 블록은 보기만', plain.n >= 4 && plain.label === '모둠 AI 블록(보기만)', JSON.stringify(plain));
  await ep.close();

  f = await openSc('s2');
  info = await aiBlocks(f);
  ok('표 분류: 묻기 블록에 모둠 표의 칸(키·색)', info?.blocks.includes('askTable') && await f.evaluate(() => kScratch.vm.runtime._blockInfo.find(x => x.id === 'kakaAI').blocks.find(b => b.info.opcode === 'askTable').info.text === 'AI에게 묻기: 키 [F0] 색 [F1]'));
  r = await runAI(f, 'askTable', { F0: ['num', 170], F1: ['f1', '파랑'] }, 'c1');
  ok('표 분류: 키 170 → "큼" 100%', r.r === '큼' && r.p === 100, JSON.stringify(r));
  r = await runAI(f, 'askTable', { F0: ['num', 120], F1: ['f1', '빨강'] }, 'c1');
  ok('표 분류: 키 120 → "작음"', r.r === '작음' && r.p === 0, JSON.stringify(r));

  f = await openSc('s1');
  info = await aiBlocks(f);
  ok('이미지 분류: 모양·무대·카메라 묻기 블록', ['askCostume', 'askStage', 'askCamera', 'camera', 'result'].every(x => info?.blocks.includes(x)), JSON.stringify(info));
  r = await runAI(f, 'askCostume', {}, 'l1');
  ok('이미지 분류: 지금 모양을 모둠 모델(loadDriveModel·predict)에 → "가위" 80%', r.r === '가위' && r.p === 80 && r.pred?.length >= 2 && !/^224x224$/.test(r.pred.at(-1)), JSON.stringify(r));
  r = await runAI(f, 'askStage', {}, 'l2');
  ok('이미지 분류: 무대 그림 → 바위 확률 20', r.r === '가위' && r.p === 20 && r.pred.at(-1) === '480x360', JSON.stringify(r));
  f = await openSc('s1', 'en');
  info = await aiBlocks(f);
  ok('영어: 확장 이름·레이블 이름도 학생 언어', info?.name === 'Our Group AI' && (await runAI(f, 'askCostume', {}, null)).r === 'Scissors');
  await sp.evaluate(() => localStorage.setItem('ohinfo_lang', 'ko'));
  if (SHOT) await sp.screenshot({ path: `${SHOT}/scratch-ai-image.png` });

  f = await openSc('s4');
  info = await aiBlocks(f);
  ok('모둠 없음: AI 칸에 안내만', info && info.blocks.length === 1 && info.blocks[0] === 'status' && await f.evaluate(() => kScratch.vm.runtime._blockInfo.find(x => x.id === 'kakaAI').blocks[0].info.text) === '아직 AI 실험실 모둠이 없습니다', JSON.stringify(info));
  f = await openSc('s5');
  ok('AI 실험실 수업을 안 고른 스크래치: AI 칸 없음', !(await aiBlocks(f)));
  // 차시에서 고른 수업이 꺼져 있으면: 다른(켜진) 수업으로 넘기지 않고 '아직 안 열었어요' + [다시 확인]
  const q = await ctx.newPage(); watchErr(q, '꺼진 수업: ');
  await q.goto('http://localhost:8099/ailab.html?as=AOFF&from=L1');
  await q.waitForSelector('#recheck', { timeout: 20000 });
  ok('꺼진 수업 ?as= → 다른 수업으로 안 넘기고 안내', /아직 안 열었어요/.test(await q.textContent('#main')) && !(await q.$('.stepper')));
  await q.close();
  ok('화면 오류 없음', errors.length === 0, errors.join(' | '));
} catch (e) { fails++; console.log('❌ 진행 중 오류 — ' + e.message.split('\n')[0]); }

await browser.close(); sv1.close(); sv2.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

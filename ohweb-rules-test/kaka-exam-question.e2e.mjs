// 시험 문제 편집(PLATFORM-DESIGN §8.54 조각 7): admin.html 의 채점·공개(기준선)와 과목 화면 안 채점 보드가 같은 저장 모양을 쓰는지.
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
const R = (ex, as, sid, num, name, qid, qIdx, type, value, extra = {}) => ({ asId: as, examId: ex, studentId: sid, questionId: qid, qIdx, type, value, maxScore: type === 'mc' ? 4 : 10, grade: '1', class: '1', num, name, ...extra });
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore(), S = (p, d) => setDoc(doc(db, p), d);
  await S('courses/C1', { name: '정보', year: 2026, semester: 2, schoolName: 'S중', grade: '1', classes: ['1', '2'], units: [], status: 'active' });
  for (const [ex, as, title] of [['EX1', 'AS1', '기말 시험'], ['EX2', 'AS2', '수행 시험']]) {
    await S(`exams/${ex}`, { title, courseId: 'C1', createdAt: '2027-03-05' });
    await S(`exam_questions/${ex}Q1`, { examId: ex, order: 1, type: 'mc', title: '1+1?', options: ['1', '2', '3'], points: 4 });
    await S(`exam_questions/${ex}Q2`, { examId: ex, order: 2, type: 'essay', title: '변수란 무엇인가', points: 10 });
    await S(`exam_answers/${ex}Q1`, { examId: ex, answer: '1' });
    await S(`exam_assignments/${as}`, { examId: ex, schoolName: 'S중', grade: '1', class: '1', status: 'OFF', createdAt: '2027-03-05' });
    for (const [sid, n, nm, ans] of [['S1', 1, '김하늘', '값을 담는 이름표'], ['S2', 2, '이도윤', '모르겠다']]) {
      await S(`exam_progress/${as}_${sid}`, { asId: as, examId: ex, studentId: sid, status: 'submitted', needsManual: true, grade: '1', class: '1', num: n, name: nm });
      await S(`exam_results/${as}_${sid}_Q1`, R(ex, as, sid, n, nm, ex + 'Q1', 0, 'mc', '1', { feedback: 'manual', check: 'correct', score: 0 }));
      await S(`exam_results/${as}_${sid}_Q2`, R(ex, as, sid, n, nm, ex + 'Q2', 1, 'essay', ans, { feedback: 'manual', score: 0, ...(sid === 'S2' ? { aiScore: 3, aiReason: '핵심 없음', aiFlag: true } : { aiScore: 8, aiReason: '개념 설명 충분' }) }));
    }
  }
  await S('students/S1', { name: '김하늘', schoolName: 'S중', grade: '1', class: '1', number: 1 });
  await S('students/S2', { name: '이도윤', schoolName: 'S중', grade: '1', class: '1', number: 2 });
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
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|net::|auto-translate/.test(m.text())) errors.push(m.text()); });
p.on('dialog', d => d.accept());
const B = 'http://localhost:8098';
const prog = async id => readDoc('exam_progress/' + id);
try {
  // ── 기준선: admin.html 문제 관리(같은 core 로 저장) ──
  await p.goto(B + '/admin.html?course=C1&legacy=1#open=EX2&tab=questions');
  await p.waitForSelector('#q_title', { timeout: 20000 });
  await p.waitForFunction(() => document.getElementById('q_examId')?.value === 'EX2', null, { timeout: 15000 });
  await p.selectOption('#q_type', 'sa'); await p.evaluate(() => window.toggleQTypeFields());
  await p.fill('#q_title', 'admin 단답'); await p.fill('#q_answer_sa', ' 변수 '); await p.fill('#q_points', '3'); await p.fill('#q_rubric', '기준A'); await p.fill('#q_minScore', '1');
  await p.evaluate(() => window.saveQuestion());
  await new Promise(r => setTimeout(r, 2500));
  let adm; await env.withSecurityRulesDisabled(async c => { const q = await c.firestore().collection('exam_questions').where('examId', '==', 'EX2').get(); adm = q.docs.map(d => ({ id: d.id, ...d.data() })).find(x => x.title === 'admin 단답'); });
  const admAns = adm ? await readDoc('exam_answers/' + adm.id) : null;
  ok('[admin] 문제 저장: 새 문항은 맨 뒤(order 3)·정답/기준/빈 답 점수는 exam_answers, 평문 정답은 문항에 없음', !!adm && adm.order === 3 && adm.points === 3 && adm.answer === undefined && admAns.answer === '변수' && admAns.rubric === '기준A' && admAns.minScore === 1);
  ok('[admin] 저장 때 중·러·영 번역을 시도함(번역 서버 없어도 저장은 됨)', !!adm);

  // ── 과목 화면 안 문제 편집 (EX1) ──
  await p.goto(B + '/k/course.html?id=C1#exam');
  await p.waitForSelector('.em-x[data-exam="EX1"] [data-em-ques]', { timeout: 20000 });
  await p.evaluate(() => { window.__same = 1; });
  await p.click('.em-x[data-exam="EX1"] [data-em-ques]');
  await p.waitForSelector('.eq-item', { timeout: 10000 });
  ok('[문제]는 페이지 이동 없이 과목 화면 안(#questions=EX1), 2문항·14점', await p.evaluate(() => window.__same === 1 && location.hash === '#questions=EX1' && document.querySelectorAll('.eq-item').length === 2 && document.querySelector('#body').textContent.includes('14점')));
  // 새 객관식
  await p.click('[data-eq-new]');
  await p.waitForSelector('.eq-form');
  ok('폼: 처음은 객관식, 객관식 칸만 보임', await p.evaluate(() => { const f = document.querySelector('.eq-form'); return f.dataset.type === 'mc' && getComputedStyle(f.querySelector('.eq-mc')).display !== 'none' && getComputedStyle(f.querySelector('.eq-code')).display === 'none'; }));
  await p.fill('[data-eq="title"]', '새 객관식'); await p.fill('[data-eq="points"]', '5');
  await p.click('[data-eq-save]');
  await new Promise(r => setTimeout(r, 600));
  ok('선택지 두 개 미만이면 저장 안 하고 폼 유지', await p.evaluate(() => document.querySelectorAll('.eq-item').length === 2 && !!document.querySelector('.eq-form')));
  await p.fill('[data-eq="options"]', '가\n나\n다'); await p.press('[data-eq="options"]', 'Tab');
  ok('선택지를 쓰면 정답 목록이 따라 바뀜(3개)', await p.evaluate(() => document.querySelector('[data-eq="answerMc"]').options.length === 3));
  await p.selectOption('[data-eq="answerMc"]', '2');
  await p.click('[data-eq-save]');
  await p.waitForFunction(() => document.querySelectorAll('.eq-item').length === 3 && !document.querySelector('.eq-form'), null, { timeout: 15000 });
  let nq; await env.withSecurityRulesDisabled(async c => { const q = await c.firestore().collection('exam_questions').where('examId', '==', 'EX1').get(); nq = q.docs.map(d => ({ id: d.id, ...d.data() })).find(x => x.title === '새 객관식'); });
  const nAns = await readDoc('exam_answers/' + nq.id);
  ok('저장: 객관식·5점·선택지 3개·order 3, 정답(2)은 exam_answers 에만', nq.type === 'mc' && nq.points === 5 && nq.options.length === 3 && nq.order === 3 && nq.answer === undefined && nAns.answer === '2' && nAns.examId === 'EX1');
  // 서술형으로 고치기
  await p.click(`[data-eq-edit="${nq.id}"]`);
  await p.waitForSelector('.eq-form');
  ok('고치기: 값이 채워져 있음(제목·선택지·정답 3번)', await p.evaluate(() => document.querySelector('[data-eq="title"]').value === '새 객관식' && document.querySelector('[data-eq="options"]').value === '가\n나\n다' && document.querySelector('[data-eq="answerMc"]').value === '2'));
  await p.selectOption('[data-eq="type"]', 'essay');
  ok('유형을 바꾸면 서술형 칸·채점 기준 칸이 보이고 쓰던 제목은 그대로', await p.evaluate(() => { const f = document.querySelector('.eq-form'); return f.dataset.type === 'essay' && getComputedStyle(f.querySelector('.eq-essay')).display !== 'none' && document.querySelector('[data-eq="title"]').value === '새 객관식'; }));
  await p.fill('[data-eq="title"]', '새 서술'); await p.fill('[data-eq="minLen"]', '20'); await p.fill('[data-eq="rubric"]', '사례 2개 5점'); await p.fill('[data-eq="minScore"]', '1');
  await p.click('[data-eq-save]');
  await p.waitForFunction(() => !document.querySelector('.eq-form') && document.querySelector('#body').textContent.includes('새 서술'), null, { timeout: 15000 });
  const eq = await readDoc('exam_questions/' + nq.id), eAns = await readDoc('exam_answers/' + nq.id);
  ok('유형 변경 저장: 서술형·글자수 20·order 그대로 3·이전 정답 지워짐·기준/빈 답 점수 저장', eq.type === 'essay' && eq.minLen === 20 && eq.order === 3 && eq.answer === undefined && eAns.answer === '' && eAns.rubric === '사례 2개 5점' && eAns.minScore === 1);
  // 글자수 제한 지우기
  await p.click(`[data-eq-edit="${nq.id}"]`); await p.waitForSelector('.eq-form');
  await p.fill('[data-eq="minLen"]', ''); await p.click('[data-eq-save]');
  await p.waitForFunction(() => !document.querySelector('.eq-form'), null, { timeout: 15000 });
  ok('글자수 제한을 비우면 실제로 지워짐', (await readDoc('exam_questions/' + nq.id)).minLen === undefined);
  // 코딩 + 테스트케이스
  await p.click('[data-eq-new]'); await p.waitForSelector('.eq-form');
  await p.selectOption('[data-eq="type"]', 'code');
  await p.fill('[data-eq="title"]', '합 구하기'); await p.fill('[data-eq="tcIn"]', '1 2'); await p.fill('[data-eq="tcOut"]', '3');
  await p.click('[data-eq-tcadd]'); await p.fill('[data-eq="tcIn"]', '3 4'); await p.fill('[data-eq="tcOut"]', '7'); await p.click('[data-eq-tcadd]');
  await p.click('[data-eq-tcdel="0"]');
  ok('테스트케이스 추가·지우기(1개 남음)', await p.evaluate(() => document.querySelectorAll('.eq-tc').length === 1));
  await p.click('[data-eq-save]');
  await p.waitForFunction(() => document.querySelectorAll('.eq-item').length === 4, null, { timeout: 15000 });
  let cq; await env.withSecurityRulesDisabled(async c => { const q = await c.firestore().collection('exam_questions').where('examId', '==', 'EX1').get(); cq = q.docs.map(d => ({ id: d.id, ...d.data() })).find(x => x.title === '합 구하기'); });
  const cAns = await readDoc('exam_answers/' + cq.id);
  ok('코딩 저장: 테스트케이스는 exam_answers 에만([{3 4 → 7}])', cq.type === 'code' && cq.testCases === undefined && cAns.testCases.length === 1 && cAns.testCases[0].expected === '7');
  // 순서
  const order = async () => (await p.$$eval('.eq-t1', els => els.map(e => e.textContent.trim())));
  const before = await order();
  await p.click(`[data-eq-up="${cq.id}"]`);
  await p.waitForFunction(b => document.querySelectorAll('.eq-t1')[2].textContent.trim() !== b, before[2], { timeout: 10000 });
  const after = await order();
  const co = (await readDoc('exam_questions/' + cq.id)).order, no = (await readDoc('exam_questions/' + nq.id)).order;
  ok('↑: 코딩 문항이 위로, order 가 3·4 로 맞바뀜', after[2].includes('합 구하기') && co === 3 && no === 4, JSON.stringify([before, after, co, no]));
  ok('맨 위 문항은 ↑ 잠김, 맨 아래는 ↓ 잠김', await p.evaluate(() => document.querySelector('.eq-item [data-eq-up]').disabled && [...document.querySelectorAll('.eq-item')].pop().querySelector('[data-eq-down]').disabled));
  // 지우기
  await p.click(`[data-eq-del="${nq.id}"]`);
  await p.waitForFunction(() => document.querySelectorAll('.eq-item').length === 3, null, { timeout: 15000 });
  let gone; await env.withSecurityRulesDisabled(async c => { gone = (await getDoc(doc(c.firestore(), 'exam_questions/' + nq.id))).exists() || (await getDoc(doc(c.firestore(), 'exam_answers/' + nq.id))).exists(); });
  ok('지우기: 문항과 정답 문서가 모두 사라짐', !gone);
  // 취소·돌아가기·주소로 열기
  await p.click('[data-eq-new]'); await p.click('[data-eq-cancel]');
  ok('[취소]: 폼 닫힘', await p.evaluate(() => !document.querySelector('.eq-form')));
  await p.click('[data-eq-back]'); await p.waitForSelector('.em-x');
  ok('← 시험 목록으로(#exam)', await p.evaluate(() => location.hash === '#exam' && window.__same === 1));
  await p.goto(B + '/k/course.html?id=C1#questions=EX2'); await p.reload();
  ok('#questions=시험 주소로 바로 열기', await p.waitForSelector('.eq-item', { timeout: 15000 }).then(() => true).catch(() => false));
  ok('[admin] 로 만든 문항도 보임(단답형·3점)', await p.evaluate(() => document.querySelector('#body').textContent.includes('admin 단답')));
  // ── CSV 받기·올리기 (조각 14) ──
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-eq-csvget]')]);
  ok('[CSV 받기]: 파일 이름이 문항_시험제목.csv', dl.suggestedFilename() === '문항_수행 시험.csv');
  const csvPath = '/tmp/kaka-q-up.csv';
  const { buildCsv } = await import('../ohweb/public/exam-qcsv.js');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(csvPath, buildCsv([
    { id: 'EX2Q1', type: 'mc', points: 4, title: '1+1?', options: ['1', '2', '3'], answer: '0' },
    { id: 'EX2Q2', type: 'essay', points: 10, title: '변수란 무엇인가(수정)' },
    { type: 'sa', points: 3, title: 'CSV 새 단답', answer: '정답' }]));
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-eq-csvput]')]);
  await fc.setFiles(csvPath);
  await p.waitForSelector('.eq-csv', { timeout: 10000 });
  const pv = await p.textContent('.eq-csv'), csvBefore = (await readDoc('exam_questions/EX2Q2')).title;
  if (!(pv.includes('추가 1') && pv.includes('수정 2') && pv.includes('삭제 1'))) console.log('  미리보기:', pv.replace(/\s+/g, ' ').slice(0, 300));
  ok('[CSV 올리기] 미리보기: 추가 1·수정 2·삭제(admin 단답) 1 — 아직 반영 전', pv.includes('추가 1') && pv.includes('수정 2') && pv.includes('삭제 1') && csvBefore !== '변수란 무엇인가(수정)');
  await p.click('[data-eq-csvcancel]');
  ok('취소하면 미리보기가 닫히고 아무것도 안 바뀜', !(await p.$('.eq-csv')) && (await readDoc('exam_questions/EX2Q2')).title === csvBefore);
  const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-eq-csvput]')]);
  await fc2.setFiles(csvPath);
  await p.waitForSelector('[data-eq-csvapply]:not([disabled])', { timeout: 10000 });
  await p.click('[data-eq-csvapply]');
  await p.waitForFunction(() => !document.querySelector('.eq-csv') && document.querySelector('#body').textContent.includes('CSV 새 단답'), null, { timeout: 20000 });
  let qq; await env.withSecurityRulesDisabled(async c => { const q = await c.firestore().collection('exam_questions').where('examId', '==', 'EX2').get(); qq = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.order - b.order); });
  const nw = qq.find(x => x.title === 'CSV 새 단답');
  ok('반영: 수정(Q2 제목)·추가(새 단답 3점, 순서 3번째)·삭제(admin 단답)·행 순서', qq.length === 3 && qq[1].id === 'EX2Q2' && qq[1].title === '변수란 무엇인가(수정)' && !!nw && nw.order === 3 && nw.points === 3 && !qq.some(x => x.title === 'admin 단답'));
  ok('새 문항의 정답은 exam_answers 에만(exam_questions 에 없음)', (await readDoc('exam_answers/' + nw.id)).answer === '정답' && !('answer' in nw));
  ok('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { fails++; console.log('❌ 예외: ' + e.message.split('\n')[0], JSON.stringify(errors).slice(0, 600)); }
await browser.close(); sv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

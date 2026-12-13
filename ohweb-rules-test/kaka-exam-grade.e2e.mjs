// 시험 문항별 채점(PLATFORM-DESIGN §8.54 조각 5): admin.html 의 채점·공개(기준선)와 과목 화면 안 채점 보드가 같은 저장 모양을 쓰는지.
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
  for (const [ex, as, title] of [['EX1', 'AS1', '기말 시험'], ['EX2', 'AS2', '수행 시험'], ['EX3', 'AS3', '검토 시험']]) {
    await S(`exams/${ex}`, { title, courseId: 'C1', createdAt: '2027-03-05' });
    await S(`exam_questions/${ex}Q1`, { examId: ex, order: 1, type: 'mc', title: '1+1?', options: ['1', '2', '3'], points: 4 });
    await S(`exam_questions/${ex}Q2`, { examId: ex, order: 2, type: 'essay', title: '변수란 무엇인가', points: 10 });
    await S(`exam_answers/${ex}Q1`, { examId: ex, answer: '1' });
    await S(`exam_assignments/${as}`, { examId: ex, schoolName: 'S중', grade: '1', class: '1', status: 'OFF', createdAt: '2027-03-05' });
    for (const [sid, n, nm, ans] of [['S1', 1, '김하늘', '값을 담는 이름표'], ['S2', 2, '이도윤', 'Я не знаю']]) {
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
let trCalls = 0;
await ctx.route('**/*', async route => {
  const u = route.request().url();
  if (u.endsWith('/api/translate')) { trCalls++; const body = JSON.parse(route.request().postData()); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ translations: body.texts.map(t => ({ text: '번역: ' + t })) }) }); }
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
const prog = async id => readDoc('exam_progress/' + id);
try {
  // ── 과목 화면 안 문항별 채점 ──
  await p.goto(B + '/k/course.html?id=C1#exam');
  await p.waitForSelector('.em-x[data-exam="EX1"] [data-em-grade]', { timeout: 20000 });
  await p.evaluate(() => { window.__same = 1; });
  await p.click('.em-x[data-exam="EX1"] [data-em-grade]');
  await p.waitForSelector('.eg-card', { timeout: 10000 });
  ok('[채점]은 페이지 이동 없이 과목 화면 안(#grade=EX1)', await p.evaluate(() => window.__same === 1 && location.hash === '#grade=EX1' && document.querySelector('#body h2').textContent.includes('기말 시험 — 채점')));
  ok('처음엔 채점할 게 남은 문항(Q2 서술형)·학생 둘·채점 전', (await p.$$('.eg-card')).length === 2 && (await p.textContent('[data-eg-q][aria-pressed="true"]')).includes('Q2') && (await p.textContent('.eg-card')).includes('채점 전'));
  if (process.env.SHOT_DIR) await p.screenshot({ path: process.env.SHOT_DIR + '/exam-grade.png', clip: { x: 0, y: 150, width: 1100, height: 720 } });
  await p.waitForFunction(() => document.querySelector('.eg-ko')?.textContent.includes('번역: Я не знаю'), null, { timeout: 10000 });
  const ko = await readDoc('exam_results/AS1_S2_Q2');
  ok('외국어(러시아어) 답은 한국어 번역이 붙고 exam_results.valueKo 에 저장, 한국어 답은 번역 안 함', ko.valueKo === '번역: Я не знаю' && !(await readDoc('exam_results/AS1_S1_Q2')).valueKo && trCalls === 1, String(trCalls));
  ok('AI 제안이 보임(8점 / 3점 확인 필요)', await p.evaluate(() => { const t = [...document.querySelectorAll('.eg-card')].map(c => c.textContent); return t[0].includes('AI 제안 8점') && t[1].includes('AI 제안 3점') && t[1].includes('확인 필요'); }));
  ok('[AI 제안 모두 적용]은 확인 필요를 뺀 1명', (await p.textContent('[data-eg-aiall]')).includes('1명'));
  await p.click('[data-eg-aiall]');
  await p.waitForFunction(() => document.querySelector('#eg_EX1_S1_Q2, #eg_AS1_S1_Q2')?.textContent.includes('채점함'), null, { timeout: 10000 });
  const a1 = await readDoc('exam_results/AS1_S1_Q2'), a2 = await readDoc('exam_results/AS1_S2_Q2');
  ok('모두 적용: S1 8점·aiApplied·사유=AI 사유, S2(확인 필요)는 그대로', a1.score === 8 && a1.aiApplied === true && a1.feedback === '개념 설명 충분' && !!a1.teacherGradedAt && !a2.teacherGradedAt);
  await p.click('#eg_AS1_S2_Q2 [data-eg-score="AS1_S2_Q2"][data-v="5"]');
  await p.waitForFunction(() => document.querySelector('#eg_AS1_S2_Q2')?.textContent.includes('채점함'), null, { timeout: 10000 });
  const b2 = await readDoc('exam_results/AS1_S2_Q2');
  ok('점수 단추: S2 5점·aiApplied false·채점함', b2.score === 5 && b2.aiApplied === false && !!b2.teacherGradedAt);
  ok('공개 가능 2명·[공개하기] 켜짐', (await p.textContent('.eg-pub')).includes('공개 가능 2') && !(await p.isDisabled('[data-eg-pub]')));
  await p.click('[data-eg-pub="1학년 1반"]');
  await p.waitForFunction(() => document.querySelector('.eg-pub')?.textContent.includes('공개 2'), null, { timeout: 15000 });
  const g1 = await readDoc('exam_progress/AS1_S1'), g2 = await readDoc('exam_progress/AS1_S2');
  ok('공개: 총점(객관식 맞음 4 + 문항) S1 12·S2 9, needsManual 해제', g1.needsManual === false && g1.totalScore === 12 && g2.needsManual === false && g2.totalScore === 9 && g1.totalPoints === 14);
  let sa; await env.withSecurityRulesDisabled(async c => { const q = await c.firestore().collection('score_assessments').where('source.examId', '==', 'EX1').get(); sa = q.docs[0]?.data(); });
  ok('공개하면 시험 점수 확인 평가가 만들어짐', !!sa);
  await p.fill('#eg_AS1_S1_Q2 .eg-score', '6'); await p.press('#eg_AS1_S1_Q2 .eg-score', 'Tab');
  await new Promise(r => setTimeout(r, 1500));
  ok('공개 뒤 점수를 고치면 총점도 맞춤(10)', (await readDoc('exam_progress/AS1_S1')).totalScore === 10);
  await p.fill('#eg_AS1_S1_Q2 .eg-reason', '좋아요'); await p.press('#eg_AS1_S1_Q2 .eg-reason', 'Tab');
  await new Promise(r => setTimeout(r, 800));
  ok('사유만 고치면 사유만 저장', (await readDoc('exam_results/AS1_S1_Q2')).feedback === '좋아요');
  await p.check('[data-eg-todo]');
  ok('[채점 전만 보기]: 다 했으면 보일 답 없음', (await p.textContent('#body')).includes('보일 답이 없어요'));
  await p.click('[data-eg-back]');
  await p.waitForSelector('.em-x', { timeout: 10000 });
  ok('← 시험 목록으로 돌아옴', await p.evaluate(() => location.hash === '#exam' && window.__same === 1));
  await p.goto(B + '/k/course.html?id=C1#grade=EX2&as=AS2'); await p.reload();
  ok('#grade=시험&as=배정 주소로 바로 열기(그 배정만)', await p.waitForSelector('.eg-card', { timeout: 15000 }).then(() => true).catch(() => false));
  // ── AI 채점 기준·요청 (EX2/AS2, 맥 워커는 DB 쓰기로 흉내) ──
  await p.click('#egAiPanel > summary');
  await p.fill('[data-eg-rubric]', '사례 2가지 5점'); await p.press('[data-eg-rubric]', 'Tab');
  await p.fill('[data-eg-min]', '2'); await p.press('[data-eg-min]', 'Tab');
  await p.fill('[data-eg-examrubric]', '맞춤법 감점 없음'); await p.press('[data-eg-examrubric]', 'Tab');
  await new Promise(r => setTimeout(r, 1000));
  const ans = await readDoc('exam_answers/EX2Q2'), exd = await readDoc('exams/EX2');
  ok('AI 기준 저장: 문항 기준·빈 답 점수(exam_answers)·시험 공통 기준(exams)', ans.rubric === '사례 2가지 5점' && ans.minScore === 2 && exd.aiRubric === '맞춤법 감점 없음');
  ok('패널은 다시 그려져도 열린 채', await p.evaluate(() => document.getElementById('egAiPanel').open));
  await p.click('[data-eg-airun="one"]');
  await p.waitForFunction(() => document.querySelector('.eg-aibar')?.textContent.includes('요청했어요'), null, { timeout: 10000 });
  const j1 = (await readDoc('exams/EX2')).aiJob;
  ok('[이 문항만 AI 채점]: aiJob queued·sel=배정ID·문항 Q2만·redo false, 버튼 잠김', j1.status === 'queued' && j1.sel === 'AS2' && j1.questionIds.join() === 'EX2Q2' && j1.redo === false && await p.isDisabled('[data-eg-airun="all"]'));
  await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
    await setDoc(doc(db, 'exam_results/AS2_S1_Q2'), { aiScore: 9, aiReason: '새 기준으로 제안' }, { merge: true });
    await setDoc(doc(db, 'exams/EX2'), { aiJob: { ...j1, status: 'done', message: '1개 제안', finishedAt: new Date().toISOString() } }, { merge: true }); });
  await p.waitForFunction(() => document.querySelector('#body')?.textContent.includes('새 기준으로 제안') && document.querySelector('.eg-aibar')?.textContent.includes('AI 채점 끝'), null, { timeout: 15000 });
  ok('워커가 끝내면 4초 안에 답을 다시 읽어 AI 제안이 보임', true);
  await p.check('[data-eg-redo]');
  await p.click('[data-eg-airun="all"]');
  await p.waitForFunction(() => document.querySelector('.eg-aibar')?.textContent.includes('요청했어요'), null, { timeout: 10000 });
  const j2 = (await readDoc('exams/EX2')).aiJob;
  ok('[시험 전체 AI 채점] + 다시 채점: 서술 문항만·redo true', j2.status === 'queued' && j2.redo === true && j2.questionIds.join() === 'EX2Q2');
  // ── 기준선: admin.html 문항별 채점 (점수 저장·공개) ──
  await p.goto(B + '/admin.html?course=C1&legacy=1#grade=EX2');
  await p.waitForFunction(() => document.getElementById('qGradeBoard')?.textContent.includes('값을 담는 이름표'), null, { timeout: 25000 });
  await p.evaluate(() => window.qgScore('AS2_S1_Q2', 8));
  await new Promise(r => setTimeout(r, 800));
  const r1 = await readDoc('exam_results/AS2_S1_Q2');
  ok('[admin] 점수 저장: score·teacherGradedAt·aiApplied false', r1.score === 8 && !!r1.teacherGradedAt && r1.aiApplied === false);
  await p.evaluate(() => window.qgPublish('1학년 1반'));
  await new Promise(r => setTimeout(r, 1500));
  const pg1 = await prog('AS2_S1'), pg2 = await prog('AS2_S2');
  ok('[admin] 공개: 채점 끝난 학생만 총점(객관식 맞음 4 + 8 = 12)·needsManual 해제', pg1.needsManual === false && pg1.totalScore === 12 && pg1.totalPoints === 14 && pg2.needsManual === true);
  const mc1 = await readDoc('exam_results/AS2_S1_Q1');
  ok('[admin] 객관식은 맞음/틀림으로 점수 채움', mc1.score === 4);
  let sa2; await env.withSecurityRulesDisabled(async c => { const q = await c.firestore().collection('score_assessments').where('source.examId', '==', 'EX2').get(); sa2 = q.docs[0]?.data(); });
  ok('[admin] 공개하면 시험 점수 확인 평가가 만들어짐', !!sa2);
  await p.evaluate(() => window.qgScore('AS2_S1_Q2', 6));
  await new Promise(r => setTimeout(r, 1200));
  ok('[admin] 공개 뒤 점수를 고치면 총점도 맞춤', (await prog('AS2_S1')).totalScore === 10);
  // ── 보는 방식: AI 제안 검토 · 학생별 (조각 13) ──
  await p.goto(B + '/k/course.html?id=C1#grade=EX3&as=AS3'); await p.reload();
  await p.waitForSelector('.eg-card', { timeout: 15000 });
  await p.click('[data-eg-mode="ai"]');
  ok('AI 제안 검토: 시험 전체의 적용 안 한 제안 2개(확인 필요 1) 모아 보임·[모두 적용]은 확인 필요 뺀 1개', await p.evaluate(() => document.querySelectorAll('.eg-grp .eg-card').length === 2 && document.querySelector('[data-eg-aiexam]').textContent.includes('(1개)') && !document.querySelector('[data-eg-q]')));
  await p.click('[data-eg-aiexam]');
  await p.waitForFunction(() => document.querySelectorAll('.eg-grp .eg-card').length === 1, null, { timeout: 10000 });
  const v1 = await readDoc('exam_results/AS3_S1_Q2'), v2 = await readDoc('exam_results/AS3_S2_Q2');
  ok('검토에서 모두 적용: S1 9점·aiApplied, 확인 필요 S2 는 그대로이고 목록에 남음', v1.score === 8 && v1.aiApplied === true && !v2.teacherGradedAt);
  await p.click('[data-eg-mode="s"]');
  ok('학생별: 한 학생의 모든 문항(Q1·Q2)이 한 화면에, 학생 고르기·이전/다음', await p.evaluate(() => document.querySelectorAll('.eg-card').length === 2 && document.querySelectorAll('.eg-qh').length === 2 && !!document.querySelector('select[data-eg-stu]') && document.querySelector('[data-eg-stu-go]').disabled));
  await p.click('[data-eg-stu-go="1"]');
  await p.waitForFunction(() => document.querySelector('select[data-eg-stu]')?.selectedOptions[0]?.textContent.includes('이도윤'), null, { timeout: 5000 });
  await p.click('#eg_AS3_S2_Q2 [data-eg-score="AS3_S2_Q2"][data-v="7"]');
  await p.waitForFunction(() => document.querySelector('#eg_AS3_S2_Q2')?.textContent.includes('채점함'), null, { timeout: 10000 });
  const w2 = await readDoc('exam_results/AS3_S2_Q2');
  ok('학생별에서 점수 단추: S2 7점·채점함, 화면은 그 학생에 그대로', w2.score === 7 && w2.aiApplied === false && await p.evaluate(() => document.querySelector('select[data-eg-stu]').selectedOptions[0].textContent.includes('이도윤')));
  await p.selectOption('select[data-eg-stu]', 'AS3_S1');
  await p.waitForFunction(() => document.querySelector('#eg_AS3_S1_Q2'), null, { timeout: 5000 });
  ok('학생 고르기 목록으로 다른 학생(김하늘)으로 바뀜', await p.evaluate(() => !document.querySelector('#eg_AS3_S2_Q2')));
  await p.goto(B + '/k/course.html?id=C1#result=EX3'); await p.reload();
  await p.waitForSelector('[data-er-stu="AS3_S2"]', { timeout: 15000 });
  await p.click('[data-er-stu="AS3_S2"]');
  await p.waitForSelector('select[data-eg-stu]', { timeout: 15000 });
  ok('결과 표의 [채점] → 채점 화면이 그 학생의 학생별 보기로 열림', await p.evaluate(() => document.querySelector('select[data-eg-stu]').selectedOptions[0].textContent.includes('이도윤') && location.hash.startsWith('#grade=EX3')));
  // ── 결과 PDF (조각 15): 고른 학생만 한 장씩 ──
  await p.goto(B + '/k/course.html?id=C1#result=EX3'); await p.reload();
  await p.waitForSelector('[data-er-pick="AS3_S1"]', { timeout: 15000 });
  await p.check('[data-er-pick="AS3_S1"]');
  const [pop] = await Promise.all([p.context().waitForEvent('page'), p.click('[data-er-pdf]')]);
  await pop.waitForFunction(() => document.body.textContent.includes('획득 점수'), null, { timeout: 15000 });
  const pdfTxt = await pop.evaluate(() => document.body.textContent);
  ok('PDF: 고른 학생(김하늘)만 한 장 — 문제·학생 답·정답·획득 점수, 안 고른 이도윤은 없음', pdfTxt.includes('검토 시험') && pdfTxt.includes('김하늘') && pdfTxt.includes('값을 담는 이름표') && pdfTxt.includes('정답:') && !pdfTxt.includes('이도윤') && !pdfTxt.includes('Я не знаю') && (await pop.$$('h1')).length === 1);
  await pop.close();
  await p.uncheck('[data-er-pick="AS3_S1"]');
  const [pop2] = await Promise.all([p.context().waitForEvent('page'), p.click('[data-er-pdf]')]);
  await pop2.waitForFunction(() => document.querySelectorAll('h1').length === 2, null, { timeout: 15000 });
  ok('아무도 안 고르면 제출한 모두(2장)', true);
  await pop2.close();
  ok('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { fails++; console.log('❌ 예외: ' + e.message.split('\n')[0], JSON.stringify(errors).slice(0, 600)); }
await browser.close(); sv.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

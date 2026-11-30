// 수업일지(ohlog) e2e — 실제 ohlog/public 을 브라우저(Chromium)로 띄우고, Firebase는 에뮬레이터,
// /api/comci·/api/comci-sync 는 실제 함수를 그대로 돌리되, 시간표 저장소(GitHub comci-data 브랜치)만 가짜로 바꾼다.
// 흐름: 관리자 가입(바로 승인) → 교사 신청(대기) → 관리자 승인 → 교사 일지·진도 계획·보강 추가·주간·진도·내보내기.
//   npm run test:classlog   (Java 필요)
import { chromium } from 'playwright-core';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ROOT = new URL('../ohlog/public/', import.meta.url).pathname;
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const SHOTS = process.env.SHOTS; // 화면 캡처 저장 폴더(선택)
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// ── 가짜 시간표 저장소(GitHub) ──
const comci = await import(new URL('../ohlog/functions/api/comci.js', import.meta.url));
const comciSync = await import(new URL('../ohlog/functions/api/comci-sync.js', import.meta.url));
const TEACHERS = ['', ...Array.from({ length: 28 }, (_, i) => `교사${i + 1}*`)];
const SUBJECTS = [27, ...Array.from({ length: 27 }, (_, i) => `과목${i + 1}`)];
SUBJECTS[10] = '수학'; SUBJECTS[12] = '과학A';
// 슬롯마다 반(전체 14개)에 서로 다른 교사를 배정 → 실제처럼 겹침 0. 코드 = 과목*1000 + 교사.
function timetable(week) {
  const classes = [0, 4, 5, 5]; const tbl = [3]; let gi = 0;
  for (let g = 1; g <= 3; g++) {
    const G = [classes[g]];
    for (let c = 1; c <= classes[g]; c++, gi++) {
      const C = [5];
      for (let d = 1; d <= 5; d++) {
        const D = [6];
        for (let p = 1; p <= 6; p++) {
          const t = ((gi + d * 3 + p * 5 + week) % 28) + 1;
          const subj = t === 10 ? 10 : ((t - 1) % 27) + 1;
          const code = subj * 1000 + t;
          D.push(g === 2 && c === 1 && d === 4 && p === 2 ? '>' + code : code);
        }
        C.push(D);
      }
      G.push(C);
    }
    tbl.push(G);
  }
  return tbl;
}
function weekJson(r) {
  const start = r === 1 ? '26-10-26' : '26-11-02';
  return JSON.stringify({
    학급수: [14, 4, 5, 5], 분리: 1000, 강의실: 0, 오늘r: 1, 학교명: '컴시간중',
    일자자료: [[1, '26-10-26 ~ 26-10-31'], [2, '26-11-02 ~ 26-11-07']], 시작일: '20' + start,
    일과시간: ['1(09:00)', '2(09:55)', '3(10:50)', '4(11:45)', '5(13:30)', '6(14:25)', '7(15:20)'],
    담임: [0, [0, 1, 2, 3, 4], [0, 5, 6, 7, 8, 9], [0, 10, 11, 12, 13, 14]], // 3학년 1반 담임 = 10번 교사
    자료446: TEACHERS, 자료492: SUBJECTS, 자료481: timetable(r), 자료147: timetable(r), 자료245: [3],
  });
}
// 저장소의 학교 파일(Actions 가 컴시간에서 받아 쓴 것과 같은 모양)
const schoolFile = (code, name) => ({ code, name, region: '경기', query: name, changedAt: '2026-10-27T00:00:00Z',
  weeks: [1, 2].map((r) => { const raw = JSON.parse(weekJson(r)); return { r, label: raw['일자자료'][r - 1][1], raw }; }) });
const STORE = new Map([['43917_관산중학교.json', schoolFile(43917, '관산중학교')]]);
const dispatched = []; // 워크플로 실행 요청(inputs)

// 저장소 상태: ok | down(계속 503) | hang(아예 응답 없음)
let upstream = 'ok';
// Workers 의 Cache API 흉내(Node 에는 없음): max-age 까지만 보관
const memCache = new Map();
globalThis.caches = { default: {
  async match(req) { const e = memCache.get(req.url); return e && e.exp > Date.now() ? new Response(e.body) : undefined; },
  async delete(req) { return memCache.delete(req.url); },
  async put(req, res) { const m = /max-age=(\d+)/.exec(res.headers.get('cache-control') || ''); memCache.set(req.url, { body: await res.text(), exp: Date.now() + Number(m?.[1] || 0) * 1000 }); },
} };
globalThis.fetch = (orig => async (url, opt) => {
  const u = String(url);
  if (!u.startsWith('https://api.github.com/repos/')) return orig(url, opt);
  const p = new URL(u).pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
  if (p.startsWith('/actions/')) {
    if (p.endsWith('/dispatches')) { const b = JSON.parse(opt.body); dispatched.push(b.inputs || {}); if (b.inputs?.code === '55555') STORE.set(`55555_${b.inputs.name}.json`, schoolFile(55555, '새학교중학교')); if (b.inputs?.code === '66666') STORE.set('66666_옛학교중학교.json', schoolFile(66666, '옛학교중학교')); return new Response(null, { status: 204 }); }
    if (p.endsWith('/runs')) return new Response(JSON.stringify({ workflow_runs: [] }));
    return new Response(JSON.stringify({ state: 'active' }));
  }
  if (upstream === 'hang') return new Promise((_, rej) => opt?.signal?.addEventListener('abort', () => rej(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))));
  if (upstream === 'down') return new Response('{}', { status: 503 });
  if (p === '/contents/') return new Response(JSON.stringify([...STORE.keys()].map((name) => ({ name, sha: name + ':' + JSON.stringify(STORE.get(name)).length }))));
  const f = decodeURIComponent(p.replace('/contents/', ''));
  return STORE.has(f) ? new Response(JSON.stringify(STORE.get(f))) : new Response('{}', { status: 404 });
})(globalThis.fetch);

// ── 정적 서버 + /api/comci ──
const fbconf = `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: 'ohweb-93062', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
window.__signIn = (email) => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })));`;
// 새 버전 감지: 실제 version.js 를 돌리고(ASSETS 는 이 서버가 내보내는 파일 그대로), '배포'는 app.js 내용을 바꿔 흉내 낸다
// (실제처럼 버전값 = 보내는 화면 파일의 해시. 앱은 폰에 보관한 화면 파일로 같은 값을 계산해 비교한다)
const versionMod = () => import(new URL('../ohlog/functions/api/version.js', import.meta.url).href + `?d=${deploySalt}-${appStamp}`); // version.js 는 30초 기억하므로 배포마다 새로 불러온다
let deploySalt = 0, appStamp = '';
const served = (pathname) => {
  if (pathname === '/firebase-config.js') return Buffer.from(fbconf);
  const f = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
  if (!f.startsWith(ROOT) || !existsSync(f)) return null;
  return pathname === '/app.js' && (appStamp || deploySalt) ? Buffer.from(readFileSync(f, 'utf8') + `\n// stamp ${appStamp} ${deploySalt}\n`) : readFileSync(f); // 배포 흉내(내용이 바뀐 app.js)
};
const assets = { fetch: async (u) => { const b = served(new URL(u).pathname); return b ? new Response(b) : new Response('', { status: 404 }); } };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/api/comci' || u.pathname === '/api/comci-sync') {
    const fn = u.pathname === '/api/comci' ? comci : comciSync;
    const body = req.method === 'POST' ? await new Promise((ok) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => ok(d)); }) : undefined;
    const request = new Request('http://localhost' + req.url, { method: req.method, body, headers: { 'content-type': 'application/json' } });
    const r = await (req.method === 'POST' ? fn.onRequestPost : fn.onRequestGet)({ request, env: { GITHUB_TOKEN: 'test' } });
    res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(await r.text()); return;
  }
  if (u.pathname === '/api/version') {
    const r = await (await versionMod()).onRequestGet({ request: new Request('http://localhost' + req.url), env: { ASSETS: assets } });
    const { v } = await r.json();
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify({ v })); return;
  }
  if (u.pathname === '/__upstream') { upstream = u.searchParams.get('mode'); if (u.searchParams.get('clear')) memCache.clear(); res.writeHead(204); res.end(); return; }
  if (u.pathname === '/__deploy') { deploySalt++; res.writeHead(204); res.end(); return; }
  const b = served(u.pathname);
  if (!b) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(u.pathname === '/' ? 'index.html' : u.pathname)] || 'application/octet-stream' });
  res.end(b);
});
await new Promise((r) => server.listen(8098, r));

const env = await initializeTestEnvironment({ projectId: 'ohweb-93062', firestore: { rules: readFileSync(new URL('../ohweb-firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await fetch('http://127.0.0.1:9099/emulator/v1/projects/ohweb-93062/accounts', { method: 'DELETE' });

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
// kaká(admin.kakainfo.com)만 시간표를 읽을 수 있게 CORS(§8.26) — 다른 주소·수업일지 자체 요청엔 헤더 없음, 오류 코드는 그대로
{
  const call = (origin) => comci.onRequestGet({ request: new Request('http://localhost/api/comci?code=abc', { headers: origin ? { origin } : {} }), env: {} });
  const [a, b, c] = await Promise.all([call('https://admin.kakainfo.com'), call('https://evil.example'), call('')]);
  ok('시간표 CORS: kaká 주소만 허용, 나머지는 그대로', a.status === 400 && a.headers.get('access-control-allow-origin') === 'https://admin.kakainfo.com' && !b.headers.get('access-control-allow-origin') && !c.headers.get('access-control-allow-origin') && c.status === 400);
}
async function open(email, viewport = { width: 1440, height: 1000 }, now = '2026-10-29T10:00:00+09:00') {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, timezoneId: 'Asia/Seoul' });
  await ctx.addInitScript(() => { window.__obPoll = [200, 200]; window.__regPoll = [300, 300]; }); // 새 학교 등록 확인 간격(앱은 20·15초)
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    const m = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
    if (m) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, m[1])) });
    if (u.startsWith('http://localhost:8098') || u.startsWith('http://127.0.0.1')) return route.continue();
    return route.abort(); // 폰트 등 외부는 끊는다
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { fails++; console.log('❌ 페이지 오류(' + email + '): ' + e.message); });
  await page.clock.setFixedTime(new Date(now)); // 기본: 목요일(1주차)
  await page.goto('http://localhost:8098/');
  await page.waitForSelector('#screenLogin.show');
  await page.evaluate((e) => window.__signIn(e), email);
  return { ctx, page };
}
const shot = (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });
async function onboard(page, teacherId) {
  await page.waitForSelector('#screenOnboard.show');
  await page.fill('#obQuery', '관산');
  await page.click('#obSearch');
  await page.click('#obSchools .pick-item');
  await page.waitForSelector('#obTeacherSel option[value="10"]', { state: 'attached' });
  await page.selectOption('#obTeacherSel', String(teacherId));
  await page.waitForSelector('#obPreview .week-grid');
  ok('개인정보 동의 전에는 신청 버튼이 꺼져 있음', await page.isDisabled('#obSubmit'));
  await page.check('#obAgree');
}

// 1) 관리자: 가입하면 바로 승인
const A = await open('qjatjr7575@gmail.com');
await onboard(A.page, 10);
await shot(A.page, '01-onboard');
await A.page.click('#obSubmit');
await A.page.waitForSelector('#app:not(.hidden) #sec-today.active');
ok('관리자는 신청 즉시 앱으로 들어감', true);

// 2) 교사: 신청 → 대기 화면
const T = await open('teacher@gmail.com', { width: 390, height: 844 });
await onboard(T.page, 10);
await T.page.click('#obSubmit');
await T.page.waitForSelector('#screenPending.show');
ok('교사는 신청 후 승인 대기 화면', (await T.page.textContent('#pendTitle')).includes('대기'));
{
  let tp = null;
  // 화면은 저장 확인 전에 바뀔 수 있다 → 서버에 들어올 때까지 잠깐 기다린다
  for (let i = 0; i < 30 && !tp; i++) {
    await env.withSecurityRulesDisabled(async (c) => { tp = (await c.firestore().collection('classlog_users').get()).docs.map((d) => d.data()).find((d) => d.email === 'teacher@gmail.com'); });
    if (!tp) await new Promise((r) => setTimeout(r, 200));
  }
  ok('가입 신청에 개인정보 동의(버전·시각)가 저장됨', tp?.privacyVersion === '2026-11-04' && !!tp?.privacyAgreedAt, JSON.stringify(tp));
  // 동의 기록이 없는 기존 사용자(관리자 문서에서 지움) → 다시 열면 동의 창 → 동의하면 앱으로
  let aid = null;
  await env.withSecurityRulesDisabled(async (c) => {
    const d = (await c.firestore().collection('classlog_users').get()).docs.find((x) => x.data().email === 'qjatjr7575@gmail.com');
    aid = d.id; const { privacyVersion, privacyAgreedAt, ...rest } = d.data(); await c.firestore().doc('classlog_users/' + aid).set(rest);
  });
  await A.page.reload();
  await A.page.waitForSelector('#privacyModal.show');
  await A.page.click('#privacyYes');
  await A.page.waitForSelector('#app:not(.hidden) #sec-today.active');
  let ap = null;
  for (let i = 0; i < 30 && ap?.privacyVersion !== '2026-11-04'; i++) {
    await env.withSecurityRulesDisabled(async (c) => { ap = (await c.firestore().doc('classlog_users/' + aid).get()).data(); });
    if (ap?.privacyVersion !== '2026-11-04') await new Promise((r) => setTimeout(r, 200));
  }
  ok('동의 기록 없는 기존 사용자는 동의 창 → 동의 저장 후 앱 사용', ap?.privacyVersion === '2026-11-04');
}
await shot(T.page, '02-pending-m');

// 3) 관리자 승인 → 교사 화면 자동 전환
await A.page.click('.side-item[data-go="admin"]');
await A.page.waitForSelector('#adminList [data-s="approved"]');
await shot(A.page, '03-admin');
await A.page.click('#adminList [data-s="approved"]');
// 폰(홈 화면 앱)에서는 처음 열면 시간표가 나와야 한다
await T.page.waitForSelector('#app:not(.hidden) #sec-week.active', { timeout: 10000 });
ok('승인되면 교사 화면이 자동으로 앱으로 바뀜 — 폰에서는 처음에 시간표', true);
await T.page.waitForSelector('#weekGrid .slot');
const fit = await T.page.evaluate(() => {
  const th = [...document.querySelectorAll('#weekGrid .week-grid th')].map((e) => e.getBoundingClientRect());
  return { right: Math.max(...th.map((r) => r.right)), vw: innerWidth, scrollW: document.documentElement.scrollWidth, ths: th.length };
});
ok('폰 시간표가 월~금 한 화면에 꽉 참(가로 스크롤 없음)', fit.ths === 6 && fit.right <= fit.vw + 0.5 && fit.scrollW <= fit.vw + 0.5, JSON.stringify(fit));
const fill = await T.page.evaluate(() => { const sl = document.querySelector('#weekGrid .slot'); return sl.getBoundingClientRect().width / sl.parentElement.getBoundingClientRect().width; });
ok('폰 시간표 칸이 열 폭을 꽉 채움(안쪽 여백으로 좁아 보이지 않음)', fill > 0.92, String(fill));
ok('칸에 학년 색(--gh)·과목 색(--sh)이 붙음', await T.page.$eval('#weekGrid .slot', (e) => /--gh:\d+;--sh:\d+/.test(e.getAttribute('style'))));
const vfit = await T.page.evaluate(() => {
  const rows = [...document.querySelectorAll('#weekGrid .week-grid tr')];
  return { lastBottom: rows.at(-1).getBoundingClientRect().bottom, tabTop: document.querySelector('.tabbar').getBoundingClientRect().top, periods: rows.length - 1, top: document.querySelector('#weekGrid').getBoundingClientRect().top };
});
ok('폰 시간표가 세로로도 한 화면에 다 들어옴(마지막 교시가 하단 탭 위)', vfit.lastBottom <= vfit.tabTop, JSON.stringify(vfit));
if (SHOTS) await T.page.screenshot({ path: path.join(SHOTS, '02c-week-m-viewport.png') });
const tabs = await T.page.evaluate(() => [...document.querySelectorAll('.tabbar .tab')].map((t) => ({ text: t.textContent.trim(), href: t.getAttribute('href'), target: t.getAttribute('target'), w: t.getBoundingClientRect().width, right: t.getBoundingClientRect().right })));
ok('폰 하단 탭 6개: 시간표·오늘·진도·학급·출석·설정(출석은 외부 링크 탭, 설정 앞)', tabs.map((t) => t.text).join(',') === '시간표,오늘,진도,학급,출석,설정' && tabs[4].href === 'https://attend.gwansan.com' && tabs[4].target === '_blank' && tabs.every((t) => t.w >= 52 && t.right <= 390), JSON.stringify(tabs));
await shot(T.page, '02b-week-m');

// 4) 오늘 수업: 컴시간 수업 목록 + 일지 쓰기
const p = T.page;
await p.click('.tab[data-go="today"]');
await p.waitForSelector('#todayList .lesson');
const hd = await p.evaluate(() => {
  const t = document.getElementById('navTitle').getBoundingClientRect();
  return { h1: getComputedStyle(document.getElementById('todayTitle')).display, text: document.getElementById('navTitle').textContent, center: (t.left + t.right) / 2, vw: innerWidth };
});
ok('폰: 큰 제목은 숨기고 상단 바 가운데에만 "오늘 수업"이 한 번 나옴', hd.h1 === 'none' && hd.text === '오늘 수업' && Math.abs(hd.center - hd.vw / 2) < 3, JSON.stringify(hd));
const n = await p.locator('#todayList .lesson').count();
ok('오늘(목) 수업 카드가 나옴', n > 0, `count=${n}`);
const debug = await p.evaluate(async () => (await (await fetch('/api/comci?code=43917&teacher=10')).json()).debug);
ok('시간표 해석: 과목*1000+교사, 겹침 0', debug.mode === 'subjectHigh' && debug.clashes === 0, JSON.stringify(debug));
await shot(p, '04-today-m');
const [grade, cls] = (await p.locator('#todayList .lesson .who').first().textContent()).trim().match(/^(\d+)-(\d+)/).slice(1);
await p.locator('#todayList .lesson').first().click();
await p.waitForSelector('#logModal.show');
ok('진도 칸은 비어 있고(직접 적기가 기본) 계획표 선택 칸은 따로 없음', (await p.inputValue('#lmUnit')) === '' && (await p.locator('#lmPlan').count()) === 0);
await p.fill('#lmContent', '일차방정식 풀이 연습');
await p.fill('#lmUnit', '2단원 1차시');
await p.fill('#lmHomework', '익힘책 10쪽');
await p.click('#lmSave');
await p.waitForSelector('#todayList .lesson .badge.ok');
ok('일지 저장 후 "작성" 표시', true);

// 4b) 미리 쓴 일지의 칸이 시간표 변경으로 없어지면 → 같은 반·과목의 다음 수업으로 옮김(지난 일지는 그대로)
{
  const uid = await p.evaluate(async () => (await import('./firebase-config.js')).auth.currentUser?.uid);
  const ls = await p.evaluate(async () => {
    const out = [];
    for (const w of [1, 2]) out.push(...(await (await fetch(`/api/comci?code=43917&teacher=10&week=${w}`)).json()).lessons);
    return out.map((x) => ({ date: x.date, period: x.period, grade: x.grade, cls: x.class, subject: x.subjectName }));
  });
  const busy = new Set(ls.map((x) => `${x.date}_${x.period}`));
  const fri = '2026-10-30';
  const gap = [1, 2, 3, 4, 5, 6].find((pp) => !busy.has(`${fri}_${pp}`));
  const key = (x) => `${x.date}_${String(x.period).padStart(2, '0')}`;
  const later = ls.filter((x) => key(x) > key({ date: fri, period: gap })).sort((a, b) => key(a).localeCompare(key(b)));
  const pick = later[0];
  const next = later.find((x) => x.grade === pick.grade && x.cls === pick.cls && x.subject === pick.subject);
  const old = `${fri}_${gap}_${pick.grade}-${pick.cls}`;
  const past = `2026-10-27_${[1, 2, 3, 4, 5, 6].find((pp) => !busy.has(`2026-10-27_${pp}`))}_${pick.grade}-${pick.cls}`;
  const want = `${next.date}_${next.period}_${next.grade}-${next.cls}`;
  await env.withSecurityRulesDisabled(async (c) => {
    const col = c.firestore().collection(`classlog_users/${uid}/logs`);
    const base = { grade: pick.grade, cls: pick.cls, subject: pick.subject, status: 'done', content: '미리 쓴 일지', unit: '3단원', homework: '', note: '' };
    await col.doc(old).set({ ...base, date: fri, period: gap });
    const [pd, pp] = past.split('_');
    await col.doc(past).set({ ...base, date: pd, period: Number(pp), content: '지난 일지' });
  });
  await p.reload();
  await p.waitForSelector('#app:not(.hidden)');
  let st = null;
  for (let i = 0; i < 60; i++) {
    await env.withSecurityRulesDisabled(async (c) => {
      const col = c.firestore().collection(`classlog_users/${uid}/logs`);
      const [a, b, d] = await Promise.all([col.doc(old).get(), col.doc(want).get(), col.doc(past).get()]);
      st = { oldGone: !a.exists, moved: b.data(), pastKept: d.exists };
    });
    if (st.oldGone && st.moved) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  ok('시간표에서 없어진 미리 쓴 일지 → 같은 반·과목 다음 수업으로 옮김(내용·movedFrom 유지)',
    st.oldGone && st.moved?.content === '미리 쓴 일지' && st.moved?.movedFrom === old && st.moved?.date === next.date && st.moved?.period === next.period, JSON.stringify({ old, want, st }));
  ok('지난 날짜 일지는 옮기지 않음', st.pastKept);
  await env.withSecurityRulesDisabled(async (c) => {
    const col = c.firestore().collection(`classlog_users/${uid}/logs`);
    await Promise.all([col.doc(want).delete(), col.doc(past).delete()]);
  });
  await p.reload();
  await p.waitForSelector('#app:not(.hidden)');
}

// 5) 진도 계획: 여러 줄 붙여넣기 → 저장
await p.click('.tab[data-go="progress"]'); // 진도 탭 → 위의 [진도 현황 | 진도 계획]에서 한 번에
await p.click('#sec-progress [data-pp="plan"]');
await p.waitForSelector('#planBulk');
ok('폰: 진도 탭에서 한 번 눌러 진도 계획으로 들어가고, 하단 탭은 "진도"가 켜져 있음', (await p.locator('.tab[data-go="progress"].on').count()) === 1 && (await p.locator('#sec-plan [data-pp="plan"].on').count()) === 1);
await p.selectOption('#planSel', `${grade}_수학`);
await p.waitForSelector('#planBulk');
const ord2 = await p.evaluate(() => ({ side: document.getElementById('planSide').getBoundingClientRect().top, main: document.getElementById('planBody').getBoundingClientRect().top }));
ok('폰: 차시가 아직 없으면 "여러 줄 붙여넣기"가 목록보다 위에 나옴', ord2.side < ord2.main, JSON.stringify(ord2));
await p.fill('#planBulk', '# 2. 일차방정식\n등식의 성질\n일차방정식 풀이\n활용 문제\n# 3. 좌표평면\n순서쌍');
await p.click('#planBulkAdd');
await p.waitForSelector('.plan-row');
ok('계획 4차시 추가', (await p.locator('.plan-row').count()) === 4);
await p.click('#planSave');
await p.waitForSelector('#planSave[disabled]');
await shot(p, '05-plan-m');

// 5-1) 사용 기록: 교사가 연 화면·일지 저장 수가 plans/_usage 에 남고, 관리자 '사용 기록'에 그날 쓴 선생님으로 나옴
{
  let u = null;
  for (let i = 0; i < 30 && !u?.save; i++) {
    await env.withSecurityRulesDisabled(async (c) => {
      const t = (await c.firestore().collection('classlog_users').where('email', '==', 'teacher@gmail.com').get()).docs[0];
      u = (await t.ref.collection('plans').doc('_usage').get()).data()?.days?.['2026-10-29'];
    });
    if (!u?.save) await new Promise((r) => setTimeout(r, 200));
  }
  ok('사용 기록: 교사가 연 화면과 일지 저장 수가 그날 날짜로 남음', u?.week && u?.today && u?.plan && u?.save === 1, JSON.stringify(u));
  await A.page.click('.side-item[data-go="admin"]');
  await A.page.click('[data-act="usage-reload"]');
  await A.page.waitForFunction(() => /일지 저장 1번/.test(document.getElementById('usageBox')?.textContent || ''));
  const txt = await A.page.textContent('#usageBox');
  ok('관리자 사용 기록: 그날 쓴 선생님·화면·저장 수가 보이고, 관리자 본인은 안 셈', /이날 쓴 선생님 1명 \/ 승인 1명/.test(txt) && /시간표/.test(txt) && /1일 사용/.test(txt), txt.slice(0, 200));
  await A.page.fill('#usageDate', '2026-10-28');
  await A.page.dispatchEvent('#usageDate', 'change');
  ok('관리자 사용 기록: 다른 날을 고르면 그날 기준으로 바뀜', /이날 쓴 선생님이 없어요/.test(await A.page.textContent('#usageBox')));
  await shot(A.page, '05-usage');
}

// 6) 계획이 생긴 뒤: 기본은 비어 있고, 추천 칩·▾ 목록에서 골라 채움
await p.click('.tab[data-go="today"]');
await p.locator('#todayList .lesson').first().click();
await p.waitForSelector('#logModal.show');
ok('저장해 둔 진도(직접 적은 글)가 그대로 보임', (await p.inputValue('#lmUnit')) === '2단원 1차시');
await p.click('#lmUnitBtn');
await p.waitForSelector('#lmUnitMenu .combo-opt');
const nextOpt = await p.$eval('#lmUnitMenu .combo-opt.next', (e) => e.dataset.text);
ok('▾ 목록에 계획표가 단원별로 나오고 다음 차시가 강조됨', nextOpt === '등식의 성질' && (await p.locator('#lmUnitMenu .combo-grp').count()) === 2, nextOpt);
await shot(p, '06-log-modal-m');
await p.click('#lmUnitMenu .combo-opt.next');
ok('목록에서 고르면 진도 칸이 채워짐', (await p.inputValue('#lmUnit')) === '등식의 성질');
ok('"저장 후 다음 수업" 버튼이 보임', await p.isVisible('#lmSaveNext'));
await p.click('#lmSaveNext');
await p.waitForSelector('#lmTitle:has-text("2-1")');
ok('저장 후 같은 날 다음 수업(2-1)이 바로 열림, 진도는 비어 있음', (await p.inputValue('#lmUnit')) === '');
ok('계획표가 없는 학년(2학년)에서는 추천 칩이 없음', (await p.locator('#lmSuggest .suggest').count()) === 0);
await p.fill('#lmContent', '쓰다 만 내용');
await p.click('#lmCancel');
await p.waitForSelector('#askModal.show');
ok('쓰던 내용이 있으면 닫기 전에 한 번 확인함', true);
await p.click('#askNo');
await p.fill('#lmContent', '');
await p.click('#lmCancel');
await p.waitForSelector('#logModal.show', { state: 'detached' });
ok('바뀐 게 없으면 확인 없이 닫힘', true);

// 7) 보강 수업 추가 → 오늘 목록에 나옴
await p.click('[data-act="add-extra"]');
await p.fill('#exPeriod', '7');
await p.click('#exSave');
await p.waitForSelector('#todayList .lesson .badge.on');
ok('보강 수업이 오늘 목록에 추가됨', (await p.locator('#todayList .lesson').count()) === n + 1);

// 7a) 일지 화면에서 바로 그 학년·과목의 진도 계획으로
await p.click('.tab[data-go="today"]');
await p.locator('#todayList .lesson', { hasText: '2-1' }).first().click();
await p.waitForSelector('#logModal.show');
await p.click('#lmUnitBtn');
ok('일지 ▾ 목록 맨 아래에 "2학년 수학 진도 계획 만들기"가 있음', (await p.textContent('#lmUnitMenu .go-plan')).includes('2학년 수학 진도 계획 만들기'));
await p.click('#lmUnitMenu .go-plan');
await p.waitForSelector('#sec-plan.active');
ok('누르면 그 학년·과목(2학년 수학)의 계획 화면이 바로 열림', (await p.inputValue('#planSel')) === '2_수학' && (await p.locator('#logModal.show').count()) === 0);

// 7a2) 과목 순서·진도 계획 사용 설정: 가나다순으로 맨 위에 오는 과목(스클처럼 계획이 필요 없는 수업)을 아래로 보내고 계획에서 뺀다
await p.click('.tab[data-go="today"]');
await p.click('[data-act="add-extra"]');
await p.fill('#exPeriod', '5'); await p.fill('#exGrade', '1'); await p.fill('#exCls', '1'); await p.fill('#exSubject', '가나다');
await p.click('#exSave');
await p.waitForSelector('#todayList .lesson:has-text("가나다")');
await p.click('.tab[data-go="progress"]');
await p.click('#sec-progress [data-pp="plan"]');
await p.waitForSelector('#planSel option', { state: 'attached' });
ok('설정 전에는 가나다순이라 "가나다"가 계획 목록 맨 위(매번 바꿔 골라야 하는 문제)', (await p.locator('#planSel option').first().textContent()).includes('가나다'));
await p.click('#sec-plan [data-act="order"]');
await p.waitForSelector('#orderModal.show .order-row');
await p.click('.order-row[data-i="0"] [data-mv="1"]'); // 아래로
ok('과목 순서 설정: ↓ 로 옮기면 순서가 바뀜', (await p.locator('.order-row').first().textContent()).includes('수학'));
await p.click('.order-row[data-i="1"] .ios-switch'); // 가나다는 진도 계획 안 씀
if (SHOTS) await p.screenshot({ path: path.join(SHOTS, '05b-order-m.png') });
await p.click('#orderSave');
await p.waitForSelector('#orderModal.show', { state: 'detached' });
const opts2 = await p.locator('#planSel option').allTextContents();
ok('저장하면 계획 목록에서 "가나다"가 빠지고 "수학"이 맨 위', opts2.length >= 1 && !opts2.some((t) => t.includes('가나다')) && opts2[0].includes('수학'), JSON.stringify(opts2));
let prefsDoc = null;
await env.withSecurityRulesDisabled(async (c) => { const q = await c.firestore().collectionGroup('plans').get(); prefsDoc = q.docs.find((d) => d.id === '_prefs')?.data() || null; });
ok('순서 설정이 Firestore에 저장됨(기기 간 동기화)', JSON.stringify(prefsDoc?.subjectOrder) === JSON.stringify(['수학', '가나다']) && JSON.stringify(prefsDoc?.noPlan) === JSON.stringify(['가나다']), JSON.stringify(prefsDoc));

// 7b) 빠른 시작: 두 번째 실행부터는 저장해 둔 시간표를 먼저 그린다.
//     컴시간은 끊고, Firebase 도구(SDK)는 2.5초 늦춰도 시간표는 그 전에 보여야 한다.
await p.route('**/api/comci*', (r) => r.abort());
await p.route('https://www.gstatic.com/**', async (r) => { await new Promise((res) => setTimeout(res, 2500)); await r.fallback(); });
const t0 = Date.now();
await p.goto('http://localhost:8098/');
await p.waitForSelector('#app:not(.hidden) #sec-week.active #weekGrid .slot', { timeout: 5000 });
const firstPaint = Date.now() - t0;
ok('빠른 시작: Firebase 도구가 2.5초 늦어도 시간표가 먼저 뜸(폰에서는 처음에 시간표)', firstPaint < 2200, `${firstPaint}ms`);
await p.click('.slot', { trial: true }).catch(() => {});
await p.locator('#weekGrid .slot').first().click();
ok('일지를 불러오기 전에는 칸을 눌러도 안 열림(덮어쓰기 방지)', (await p.locator('#logModal.show').count()) === 0);
await p.waitForSelector('#weekGrid .slot.done', { timeout: 15000 });
ok('도구가 도착하면 ✓ 표시(일지 데이터)가 채워짐', true);
await p.unroute('https://www.gstatic.com/**');
await p.unroute('**/api/comci*');

// 7c) 새 버전 감지: 홈 화면 앱은 새로고침이 없으니 앱이 스스로 확인해서 적용한다
const deploy = () => fetch('http://localhost:8098/__deploy');
await p.waitForFunction(() => document.querySelector('#app:not(.hidden)'));
await p.evaluate(() => { window.__marker = 1; });
await p.click('.tab[data-go="settings"]');
await p.click('[data-act="check-update"]');
await p.waitForFunction(() => document.getElementById('toast').textContent.includes('최신'));
const upd = { toast: await p.textContent('#toast'), marker: await p.evaluate(() => window.__marker), url: p.url() };
ok('최신이면 새로고침 없이 "최신 버전이에요"만 알려줌', upd.toast.includes('최신') && upd.marker === 1, JSON.stringify(upd));
await deploy(); // 새 버전 배포
await p.click('.tab[data-go="week"]');
await p.locator('#weekGrid .slot').first().click();
await p.waitForSelector('#logModal.show');
await p.fill('#lmContent', '쓰는 중');
await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
await p.waitForSelector('#updateBar:not(.hidden)');
ok('일지 작성 중에는 자동으로 새로고침하지 않고 알림줄만 띄움', (await p.evaluate(() => window.__marker)) === 1 && (await p.locator('#logModal.show').count()) === 1);
await p.click('#updateBar');
await p.waitForFunction(() => !window.__marker);
await p.waitForSelector('#app:not(.hidden)');
ok('알림줄을 누르면 새 버전으로 다시 열리고 주소의 ?v= 는 정리됨', !p.url().includes('v='));
await p.evaluate(() => { window.__marker = 1; });
await p.waitForTimeout(2000); // 앱이 기준 버전을 기록할 때까지(시작 1.5초 뒤)
await deploy(); // 또 배포 — 이번엔 아무것도 안 하고 있을 때
await p.evaluate(() => { document.activeElement?.blur?.(); document.dispatchEvent(new Event('visibilitychange')); });
await p.waitForFunction(() => !window.__marker, null, { timeout: 8000 });
await p.waitForSelector('#app:not(.hidden)');
ok('아무것도 안 하는 중이면 앱으로 돌아올 때 자동으로 새 버전이 적용됨', true);

// 8) 주간·진도·내보내기 (PC 화면)
const P = A.page; // 관리자도 같은 교사 번호로 가입 → 데이터는 사람마다 따로
await T.page.setViewportSize({ width: 1440, height: 1000 });
await p.click('.side-item[data-go="week"]');
await p.waitForSelector('#weekGrid .slot.done');
ok('주간 표에 작성한 칸 표시', (await p.locator('#weekGrid .slot.done').count()) >= 1);
await shot(p, '07-week-pc');
await p.selectOption('#weekSel', '2');
await p.waitForSelector('#weekGrid .slot');
ok('다음 주 시간표 불러오기', (await p.locator('#weekGrid .slot').count()) > 0);
// 8b) 진도 드롭다운: 같은 학년 다른 반(아직 안 쓴 칸)에서도 계획표·이전 진도가 나옴
await p.locator('#weekGrid .slot:not(.done)', { hasText: /^3-\d/ }).first().click();
await p.waitForSelector('#logModal.show');
ok('다른 3학년 반(진도는 반마다 따로): 비어 있으면 첫 차시 추천 칩이 작게 보임', (await p.textContent('#lmSuggest .suggest')).includes('등식의 성질'));
await p.click('#lmUnitBtn');
await p.waitForSelector('#lmUnitMenu .combo-opt');
ok('같은 학년 다른 반에서도 계획표 4차시 + 이전에 쓴 진도가 목록에 나옴', (await p.locator('#lmUnitMenu .combo-opt').count()) >= 5 && (await p.locator('#lmUnitMenu .combo-sec').allTextContents()).some((t) => t.includes('이전에 쓴 진도')));
await p.click('#lmTitle'); // 바깥을 누르면 목록이 닫힘
ok('목록 바깥을 누르면 닫힘', await p.$eval('#lmUnitMenu', (e) => e.classList.contains('hidden')));
await p.click('#lmContentBtn');
await p.waitForSelector('#lmContentMenu .combo-opt');
await p.click('#lmContentMenu .combo-opt');
{ const v = await p.inputValue('#lmContent'); const o = await p.locator('#lmContentMenu .combo-opt').allTextContents(); ok('이전 수업 내용을 눌러 가져옴', v.includes('일차방정식 풀이 연습'), JSON.stringify({ v, o })); }
await p.fill('#lmContent', '');
await p.click('#lmCancel');
await p.waitForSelector('#logModal.show', { state: 'detached' });

// 8c) 학급 시간표(담임용)
await p.click('.side-item[data-go="class"]');
await p.waitForSelector('#clsGrid .slot.ro');
ok('학급 시간표: 등록 전에는 컴시간에서 찾은 담임 반(3-1)이 기본으로 열리고 "내 학급" 배지가 보임', (await p.textContent('#clsTitle')).includes('3학년 1반') && (await p.textContent('#clsBadge')).includes('내 학급'));
ok('학급 시간표: 과목과 선생님 이름이 보임', /교사\d+\*/.test(await p.textContent('#clsGrid')) && (await p.locator('#clsGrid .slot.mine').count()) >= 1);
await p.selectOption('#clsNum', '2');
await p.waitForSelector('#clsTitle:has-text("3학년 2반")');
await p.waitForSelector('#clsGrid .slot.ro');
await p.selectOption('#clsGrade', '1');
await p.waitForSelector('#clsTitle:has-text("1학년 1반")');
await p.waitForSelector('#clsGrid .slot.ro');
ok('학급 시간표: 학년·반을 바꾸면 그 반 시간표가 나옴', (await p.locator('#clsGrid .slot.ro').count()) > 0);
await shot(p, '07b-class-pc');
// 8c2) 교사별: 다른 선생님 수업은 볼 수만 있고 일지는 못 연다
await p.click('#clsMode button[data-v="teacher"]');
await p.waitForSelector('#clsTeacher:not(.hidden)');
await p.waitForSelector('#clsGrid .slot.ro');
ok('교사별: 선생님 목록에 이름 옆 담당 과목이 같이 나옴', (await p.locator('#clsTeacher option', { hasText: '교사10* · 수학' }).count()) === 1);
ok('교사별: 다른 선생님 시간표가 "보기 전용"으로 나옴(눌러지는 버튼 없음)', (await p.textContent('#clsBadge')).includes('보기 전용') && (await p.locator('#clsGrid .slot.ro').count()) > 0 && (await p.locator('#clsGrid button').count()) === 0);
await shot(p, '07c-teacher-pc');
await p.locator('#clsGrid .slot.ro').first().click();
ok('교사별: 다른 선생님 칸을 눌러도 일지가 열리지 않음', (await p.locator('#logModal.show').count()) === 0);
await p.selectOption('#clsTeacher', '10');
await p.waitForSelector('#clsBadge .badge.on');
ok('교사별: 나를 고르면 "일지는 시간표에서" 안내', (await p.textContent('#clsBadge')).includes('시간표'));
await p.click('#clsMode button[data-v="class"]');

// 8c4) 내 학급 등록: 학급·교사 탭을 열면 등록한 학급이 제일 먼저
await p.waitForSelector('#clsGrid .slot.ro');
ok('학급 시간표: 내 학급이 아닌 반에는 "내 학급으로 설정" 버튼이 보임', (await p.locator('#clsBadge [data-act="set-homeroom"]').count()) === 1);
await p.click('#clsBadge [data-act="set-homeroom"]'); // 지금 보는 1학년 1반을 등록
await p.waitForSelector('#clsBadge .badge.on');
ok('버튼을 누르면 이 반이 "내 학급"으로 표시됨', (await p.textContent('#clsBadge')).includes('내 학급'));
await p.click('.side-item[data-go="progress"]');
await p.click('.side-item[data-go="class"]');
await p.waitForSelector('#clsTitle:has-text("1학년 1반")');
ok('다른 화면에 갔다가 학급·교사 탭을 다시 열면 등록한 학급(1학년 1반)이 제일 먼저 나옴(컴시간 추측 3학년 1반이 아님)', true);
await p.click('.side-item[data-go="settings"]');
await p.selectOption('#hrGrade', '2');
await p.waitForSelector('#hrNum:not(.hidden)');
await p.selectOption('#hrNum', '3');
await p.waitForFunction(() => document.getElementById('hrNum').value === '3');
await p.click('#sec-settings [data-act="order"]');
await p.waitForSelector('#orderModal.show .order-row');
await p.click('#orderSave');
await p.waitForSelector('#orderModal.show', { state: 'detached' });
let prefs2 = null;
await env.withSecurityRulesDisabled(async (c) => { prefs2 = (await c.firestore().collectionGroup('plans').get()).docs.find((d) => d.id === '_prefs')?.data() || null; });
ok('설정에서 2학년 3반으로 바꾸고 과목 순서를 저장해도 내 학급은 그대로(merge)', prefs2?.homeroom?.grade === 2 && prefs2?.homeroom?.cls === 3 && Array.isArray(prefs2?.subjectOrder), JSON.stringify(prefs2));
await p.click('.side-item[data-go="class"]');
await p.waitForSelector('#clsTitle:has-text("2학년 3반")');
ok('바꾼 학급(2학년 3반)이 제일 먼저 나옴', (await p.textContent('#clsBadge')).includes('내 학급'));
await p.click('.side-item[data-go="settings"]');
await p.selectOption('#hrGrade', '');
await p.waitForSelector('#hrNum', { state: 'hidden' });
await p.click('.side-item[data-go="class"]');
await p.waitForSelector('#clsTitle:has-text("3학년 1반")');
ok('지정을 풀면 컴시간에서 찾은 담임 반(3학년 1반)으로 돌아감', true);

// 8c5) 시간표 저장소(GitHub — Actions 가 컴시간에서 받아 둔 것)가 안 될 때, 등록 안 된 학교, 이름 찾기
const capi = (qs) => p.evaluate(async (q) => { const r = await fetch('/api/comci?' + q); return { status: r.status, body: await r.json().catch(() => null) }; }, qs);
const upMode = (m, clear) => fetch(`http://localhost:8098/__upstream?mode=${m}${clear ? '&clear=1' : ''}`);
await upMode('ok'); await capi('code=43917&teacher=10&week=1&fresh=1'); // 정상 응답을 읽어 보관해 둠
await upMode('down');
const st = await capi('code=43917&teacher=10&week=1&fresh=1');
ok('저장소가 503이어도(다시 받기) 마지막으로 읽어 둔 시간표를 내려줌 — 200 + stale', st.status === 200 && st.body.stale === true && st.body.lessons.length > 0, JSON.stringify({ s: st.status, stale: st.body?.stale }));
await p.click('.side-item[data-go="settings"]');
await p.click('#ttRefresh');
await p.waitForFunction(() => document.getElementById('toast').textContent.includes('마지막으로 받아 둔'));
ok('다시 받기: 저장소가 안 되면 "마지막으로 받아 둔 시간표를 보여드려요"라고 안내', true);
await upMode('down', true); // 보관해 둔 것까지 없는 최악의 경우
const hard = await capi('code=43917&teacher=10&week=1&fresh=1');
ok('보관해 둔 것도 없으면 424(5xx 아님 — gwansan.com 이 가리지 않게) + 오류 메시지', hard.status === 424 && !!hard.body?.error, JSON.stringify(hard));
await p.click('#ttRefresh');
await p.waitForFunction(() => document.getElementById('toast').textContent.includes('컴시간이 지금 응답하지 않아요'));
ok('다시 받기 실패: 영어 HTTP 코드 대신 짧은 한국어 안내', !(await p.textContent('#toast')).includes('HTTP'));
await p.click('.side-item[data-go="week"]');
ok('다시 받기가 실패해도 화면의 시간표는 지워지지 않음', (await p.locator('#weekGrid .slot').count()) > 0);
await upMode('ok', true);
const cur = await capi('code=43917&teacher=10');
ok('주를 안 주면 저장된 주 중 오늘이 속한 주(오늘r)', cur.status === 200 && cur.body.week === 1 && cur.body.weeks.length === 2 && cur.body.school?.name === '관산중학교', JSON.stringify({ w: cur.body?.week, n: cur.body?.weeks?.length, school: cur.body?.school }));
const w2 = await capi('code=43917&teacher=10&week=2');
ok('week=2 는 저장된 다음 주 시간표', w2.status === 200 && w2.body.week === 2 && w2.body.lessons.every((x) => x.date >= '2026-11-02'), JSON.stringify(w2.body?.lessons?.[0]));
const un = await capi('code=12345&teacher=10');
ok('등록 안 된 학교: 424 + diag.unregistered(앱이 등록을 안내)', un.status === 424 && un.body?.diag?.unregistered === true, JSON.stringify(un.body));
const sq = await capi('q=' + encodeURIComponent('관 산'));
const sn = await capi('q=' + encodeURIComponent('없는학교'));
ok('이름 찾기: 등록된 학교 중에서 찾음(띄어쓰기 무시), 없으면 빈 목록', sq.body?.schools?.[0]?.sccode === 43917 && sn.body?.schools?.length === 0, JSON.stringify([sq.body, sn.body]));
await upMode('hang', true); // 저장소가 아예 응답하지 않음(연결만 붙들고 있음)
const t1 = Date.now();
const hg = await capi('code=43917&teacher=10&week=1');
const took = Date.now() - t1;
ok('저장소가 아예 응답하지 않아도 대기 시간에 상한(5초)이 있어 오래 붙잡지 않음', hg.status === 424 && took < 6500, `${took}ms ${hg.status}`);
await upMode('down', true); // 아래: 앱의 대체 시간표·자동 보고
// 앱: 기기에 보관된 주가 이번 주를 덮지 않는 상황(보관된 주를 2주 전으로 옮김) + 컴시간 고장 → 최근 주 시간표로 대신 보여주고 자동 보고
await p.evaluate(() => {
  for (const k of Object.keys(localStorage).filter((x) => x.startsWith('classlog:tt:'))) {
    const c = JSON.parse(localStorage.getItem(k));
    const back = (iso) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() - 14); return d.toISOString().slice(0, 10); };
    c.weeks = c.weeks.map((w) => ({ ...w, start: w.start && back(w.start) }));
    localStorage.setItem(k, JSON.stringify(c));
  }
  localStorage.removeItem('classlog:comci-report');
});
await p.click('.side-item[data-go="week"]');
await p.reload(); // 앱을 실제로 다시 시작(같은 주소로 goto 하면 다시 불러오지 않는다)
await p.waitForSelector('#weekGrid .fallback-note', { timeout: 15000 });
ok('컴시간이 안 되면 최근 주 시간표를 이번 주 날짜에 맞춰 보여주고, 그렇다고 안내함', (await p.locator('#weekGrid .slot').count()) > 0 && (await p.textContent('#weekGrid .fallback-note')).includes('컴시간에 연결할 수 없어'));
let autoRep = [];
for (let i = 0; i < 20 && !autoRep.some((d) => d.text.includes('시간표 저장소')); i++) {
  await env.withSecurityRulesDisabled(async (c) => { autoRep = (await c.firestore().collection('classlog_feedback').get()).docs.map((d) => d.data()).filter((d) => d.view === 'auto'); });
  if (!autoRep.some((d) => d.text.includes('시간표 저장소'))) await new Promise((r) => setTimeout(r, 300));
}
ok('실패 원인을 자동으로 보고(텔레그램 알림과 같은 기록) — 오프라인(Failed to fetch)은 보고 안 함', autoRep.some((d) => d.text.includes('자동 진단') && d.text.includes('시간표 저장소')) && !autoRep.some((d) => d.text.includes('Failed to fetch')), JSON.stringify(autoRep.map((d) => d.text.slice(0, 200))));
await upMode('ok', true);
await p.click('.side-item[data-go="settings"]');
await p.click('#ttRefresh');
await p.waitForFunction(() => document.getElementById('toast').textContent.includes('새로 받았어요'));
await p.click('.side-item[data-go="week"]');
await p.waitForSelector('#weekGrid .slot');
ok('컴시간이 돌아오면(다시 받기) 안내가 사라지고 진짜 시간표로 돌아옴', (await p.locator('#weekGrid .fallback-note').count()) === 0);
await upMode('ok', true);
await p.click('.side-item[data-go="progress"]');
await p.waitForSelector('.class-card');
await p.locator(`.class-card[data-k="${grade}-${cls}|수학"]`).click();
await p.waitForSelector('.matrix .ck');
ok('반별 진도 비교표에 ✓ 표시', (await p.locator('.matrix .ck').count()) === 1);
await shot(p, '08-progress-pc');
await p.click('.side-item[data-go="export"]');
await p.waitForSelector('.export-table');
ok('내보내기 표에 기록 1건', (await p.locator('.export-table tr').count()) === 2);
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="csv"]')]);
const csv = readFileSync(await dl.path(), 'utf8');
ok('CSV에 진도·내용이 들어감', csv.includes('등식의 성질') && csv.includes('일차방정식 풀이 연습'), csv.slice(0, 200));
await shot(p, '09-export-pc');

// 8c3) 출석 관리 링크(별도 사이트 — 데이터는 합치지 않고 링크만): PC 사이드바
const att = 'a[href="https://attend.gwansan.com"][target="_blank"][rel~="noopener"]';
ok('출석 관리 링크: PC 사이드바 "연결" 묶음에 새 탭 링크가 있음', (await p.locator(`.side-menu ${att}`).count()) === 1);

// 8d) 푸터(저작권·인스타·메일) + 피드백
ok('푸터: 관산중학교 오범석 저작권', (await p.textContent('#app .credit')).includes('관산중학교 오범석'));
ok('푸터: 인스타그램·메일 링크', (await p.locator('#app .credit a[href="https://instagram.com/nosuk.beom"]').count()) === 1 && (await p.locator('#app .credit a[href="mailto:qjatjr7575@gmail.com"]').count()) === 1);
await p.click('#app .credit [data-act="feedback"]');
await p.waitForSelector('#fbModal.show');
await p.click('#fbKind button[data-v="bug"]');
await p.fill('#fbText', '학급 시간표에서 선택과목이 겹쳐 보여요');
await p.click('#fbSend');
await p.waitForSelector('#fbModal.show', { state: 'detached' });
let fbDocs = [];
await env.withSecurityRulesDisabled(async (c) => { fbDocs = (await c.firestore().collection('classlog_feedback').get()).docs.map((d) => d.data()).filter((d) => d.view !== 'auto'); }); // 자동 진단 보고는 빼고
ok('피드백이 Firestore에 저장됨(종류·내용·보낸 사람)', fbDocs.length === 1 && fbDocs[0].kind === 'bug' && fbDocs[0].text.includes('선택과목') && fbDocs[0].teacherName === '교사10*', JSON.stringify(fbDocs));

// 8e) 목록에 없는 학교: 이름+코드로 추가 → 워크플로가 그 학교만 받아 오면 이름 고르기로 넘어감
{
  const N = await open('newschool@test.com', { width: 390, height: 844 });
  await N.page.waitForSelector('#screenOnboard.show');
  await N.page.fill('#obQuery', '새학교');
  await N.page.click('#obSearch');
  await N.page.waitForSelector('#obSchools .empty-state');
  ok('등록된 학교 중에 없으면 "학교 코드로 추가"가 열리고 이름이 채워짐', (await N.page.$eval('#obAddBox', (d) => d.open)) && (await N.page.inputValue('#obAddName')) === '새학교');
  await N.page.fill('#obAddName', '새학교중');
  await N.page.fill('#obAddCode', '55555');
  await N.page.click('#obAdd');
  await N.page.waitForSelector('#obTeacherSel option[value="10"]', { state: 'attached', timeout: 15000 });
  ok('코드로 추가: 워크플로에 그 학교만 받기를 요청하고(이름·코드), 받아지면 이름 고르기로 넘어감',
    dispatched.some((x) => x.code === '55555' && x.name === '새학교중') && (await N.page.textContent('#obSchoolName')).includes('새학교중학교'), JSON.stringify(dispatched));
  await shot(N.page, '11-add-school-m');
  await N.ctx.close();
}

// 9) 다른 사람 데이터는 안 보임(관리자 일지 0건)
await P.click('.side-item[data-go="export"]');
await P.waitForSelector('#exTable .empty-state');
ok('관리자 계정에는 교사의 일지가 섞이지 않음', true);
await P.click('.side-item[data-go="admin"]');
await P.waitForSelector('#adminFeedback .user-row');
ok('관리자 화면에 받은 피드백이 보임', (await P.textContent('#adminFeedback')).includes('오류 신고'));
await P.click('.side-item[data-go="settings"]');
await shot(P, '10b-settings-pc');
ok('사이드바·상단 바에 "다크 모드" 스위치가 없음', (await P.locator('.dark-toggle, .nav-dark-label').count()) === 0);
ok('홈 화면 추가: 설치할 수 없는 브라우저(아이폰 아님)에서는 카드가 안 보임', await P.locator('#installCard').isHidden());
await P.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = async () => { window.__prompted = 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); });
await P.click('#installBtn');
ok('홈 화면 추가: 안드로이드·PC 크롬은 버튼 하나로 설치 창이 뜸', (await P.evaluate(() => window.__prompted)) === 1);
await P.click('#themeSeg button[data-v="dark"]');
ok('설정에서 다크를 고르면 어두운 화면이 됨', await P.$eval('body', (b) => b.classList.contains('dark')));
await P.click('.side-item[data-go="week"]');
await P.waitForSelector('#weekGrid .slot');
await shot(P, '10-week-dark');

// 9.5) 화면 파일 보관(서비스 워커): 켤 때 바로 뜨고, 끊겨도 열리고, 새 버전은 알아서 바뀐다
{
  await p.goto('http://localhost:8098/#week');
  await p.waitForFunction(() => document.querySelector('#app:not(.hidden)'));
  await p.evaluate(() => navigator.serviceWorker.ready);
  if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) { await p.reload(); await p.waitForFunction(() => document.querySelector('#app:not(.hidden)')); }
  ok('서비스 워커가 화면 파일을 맡음(다음부터 폰에 보관한 화면으로 바로 뜸)', await p.evaluate(() => !!navigator.serviceWorker.controller));
  await p.context().setOffline(true);
  await p.reload();
  let offlineOk = true;
  try { await p.waitForSelector('#app:not(.hidden) #weekGrid .slot', { timeout: 15000 }); } catch { offlineOk = false; }
  ok('인터넷이 끊겨도 보관한 화면과 저장된 시간표로 열림', offlineOk);
  await p.context().setOffline(false);
  await p.waitForTimeout(2000); // 다시 연결될 때 앱이 하는 확인(online)이 끝난 뒤 배포한다 — 안 그러면 그 확인이 새 버전을 먼저 받아 다시 열기가 안 보인다
  appStamp = 'v2'; await deploy(); // 새 버전 배포(app.js 내용과 버전값이 바뀜)
  let loads = 0; const onLoad = () => loads++; p.on('load', onLoad);
  await p.reload(); // 보관본으로 먼저 뜨고, 뒤에서 비교 → 바뀌었으면 알아서 한 번 더 다시 열림
  const until = Date.now() + 20000;
  while (loads < 2 && Date.now() < until) await p.waitForTimeout(250);
  p.off('load', onLoad);
  await p.waitForFunction(() => document.querySelector('#app:not(.hidden)'));
  let newCode = false;
  for (let i = 0; i < 20 && !newCode; i++) { try { newCode = await p.evaluate(() => fetch('/app.js').then((r) => r.text()).then((t) => t.includes('stamp v2'))); } catch {} if (!newCode) await p.waitForTimeout(250); }
  ok('새 버전을 배포하면 보관본을 새로 받고 앱이 스스로 다시 열림', loads >= 2 && newCode, JSON.stringify({ loads, newCode }));
  // 막힌 상태(아이폰 홈 화면 앱에서 '앱 업데이트 확인'을 눌러야 바뀌던 것): 보관본은 옛 버전인데 서비스 워커는 최신이라고 믿는다
  // → 서비스 워커는 아무것도 안 알려주지만, 앱이 보관본으로 계산한 버전과 서버 버전이 달라서 스스로 새로 받아야 한다
  appStamp = 'v3'; await deploy();
  await p.evaluate(async () => {
    const v = (await (await fetch('/api/version', { cache: 'no-store' })).json()).v;
    await (await caches.open('classlog-shell-v1')).put('/__shell-version', new Response(v));
  });
  const stuck = await p.evaluate(async () => (await (await caches.match('/app.js')).text()).includes('stamp v3'));
  let loads3 = 0; const onLoad3 = () => loads3++; p.on('load', onLoad3);
  await p.reload(); // 옛 보관본으로 뜬다 → 앱이 버전 차이를 보고 새로 받아 한 번 더 다시 열어야 한다
  let fixed = false;
  for (let i = 0; i < 60 && !fixed; i++) { try { fixed = await p.evaluate(async () => (await (await caches.match('/app.js'))?.text())?.includes('stamp v3') && document.querySelector('#app:not(.hidden)') && !!navigator.serviceWorker.controller); } catch {} if (!fixed) await p.waitForTimeout(250); }
  for (let i = 0; i < 40 && loads3 < 2; i++) await p.waitForTimeout(250);
  p.off('load', onLoad3);
  ok('보관본이 옛 버전인데 서비스 워커가 최신이라고 여겨도, 켜면 버튼 없이 새 버전으로 바뀜', !stuck && fixed && loads3 >= 2, JSON.stringify({ stuck, fixed, loads3 }));
  // 지난 주 저장본: 컴시간 목록에 없는 지난 주도 주 선택에 남는다
  const opts = await p.locator('#weekSel option').allTextContents();
  ok('받아 본 지난 주 시간표는 "저장본"으로 주 선택에 남음', opts.some((t) => t.includes('저장본')), JSON.stringify(opts));
}

// 9y) 일요일에 처음 열면 다가오는 월요일이 든 주(컴시간이 일요일에 이미 그 주를 '이번 주'로 줘도 2주 뒤로 건너뛰지 않음)
{
  const S2 = await open('teacher@gmail.com', { width: 390, height: 844 }, '2026-10-25T20:00:00+09:00');
  await S2.page.waitForSelector('#weekGrid .slot');
  const sel = await S2.page.inputValue('#weekSel');
  const th = await S2.page.locator('#weekGrid .week-grid th').nth(1).textContent();
  ok('일요일에 열면 바로 다음 주(10/26 주) 시간표 — 2주 뒤가 아님', sel === '1' && th.includes('10/26'), JSON.stringify({ sel, th }));
  await S2.ctx.close();
}

// 9z) 승인된 선생님인데 학교 시간표가 저장소에 없음(수집 방식이 바뀌기 전 가입 등) → 앱이 스스로 등록을 요청하고, 받아지면 시간표가 나옴
{
  const O = await open('oldschool@gmail.com', { width: 390, height: 844 });
  // 로그인이 끝나야 uid 가 생긴다(바로 읽으면 가끔 비어 있어 엉뚱한 문서에 쓰고 시간 초과)
  await O.page.waitForFunction(async () => !!(await import('./firebase-config.js')).auth.currentUser?.uid);
  const uid = await O.page.evaluate(async () => (await import('./firebase-config.js')).auth.currentUser?.uid);
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc('classlog_users/' + uid).set({ email: 'oldschool@gmail.com', name: '옛선생', schoolCode: 66666, schoolName: '옛학교중학교', region: '경기',
      teacherId: 10, teacherName: '교사10*', status: 'approved', privacyVersion: '2026-11-04' });
  });
  await O.page.waitForSelector('#app:not(.hidden)');
  let got = false;
  for (let i = 0; i < 60 && !got; i++) { got = (await O.page.locator('#weekGrid .slot').count()) > 0; if (!got) await O.page.waitForTimeout(250); }
  ok('학교가 저장소에 없는 승인된 선생님: 앱이 프로필의 학교 코드·이름으로 등록을 요청하고, 받아지면 시간표가 나옴',
    dispatched.some((x) => x.code === '66666' && x.name === '옛학교중학교') && got, JSON.stringify(dispatched));
  await O.ctx.close();
}

// 9b) kaká 차시 = 진도 계획(만든 사람 계정만, §8.25): 단원-차시 번호, 그 반에 kaká 에서 마지막으로 연 차시를 '다음'으로 권함
{
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await db.doc('courses/KC').set({ name: '정보', schoolName: '관산중학교', grade: '3', classes: ['1', '2'], year: 2026, semester: 2, status: 'active', units: [{ id: 'u1', name: '알고리즘' }, { id: 'u2', name: '자료' }] });
    await db.doc('courses/KX').set({ name: '남의 학교', schoolName: '다른중', grade: '3', classes: ['1'], year: 2026, semester: 2, status: 'active', units: [{ id: 'x', name: 'x' }] });
    await db.doc('course_lessons/K1').set({ courseId: 'KC', unitId: 'u1', order: 1, name: '순차', openTo: ['1'] });
    await db.doc('course_lessons/K2').set({ courseId: 'KC', unitId: 'u1', order: 2, name: '반복', openTo: [] });
    await db.doc('course_lessons/K3').set({ courseId: 'KC', unitId: 'u2', order: 1, name: '리스트', openTo: [] });
    await db.doc('course_lessons/KX1').set({ courseId: 'KX', unitId: 'x', order: 1, name: '남의 차시', openTo: ['1'] });
  });
  await P.click('.side-item[data-go="week"]');
  await P.selectOption('#weekSel', '1');
  const slot = P.locator('#weekGrid .slot', { hasText: /^3-1/ }).first();
  await slot.waitFor();
  await slot.click();
  await P.waitForSelector('#logModal.show');
  await P.waitForFunction(() => document.querySelector('#lmSuggest .suggest')?.textContent.includes('1-1 순차'));
  ok('kaká: 비어 있는 일지에 그 반에서 마지막으로 연 kaká 차시를 다음 차시로 권함', true);
  await P.click('#lmUnitBtn');
  await P.waitForSelector('#lmUnitMenu .combo-opt');
  const opts = await P.locator('#lmUnitMenu .combo-opt .tx').allTextContents();
  const secs = await P.locator('#lmUnitMenu .combo-sec').allTextContents();
  ok('kaká: 진도 목록에 우리 학교 kaká 차시가 단원-차시 번호로(남의 학교 과목은 없음)', ['1-1 순차', '1-2 반복', '2-1 리스트'].every((t) => opts.includes(t)) && !opts.some((t) => t.includes('남의')) && secs.some((t) => t.includes('kaká 차시에서 고르기')), JSON.stringify({ opts, secs }));
  await P.click('#lmUnitMenu .combo-opt[data-plan="k:K2"]');
  await P.click('#lmSave');
  await P.waitForFunction(() => !document.querySelector('#logModal').classList.contains('show'));
  let saved = null;
  for (let i = 0; i < 30 && !saved; i++) {
    await env.withSecurityRulesDisabled(async (c) => { saved = (await c.firestore().collectionGroup('logs').get()).docs.map((d) => d.data()).find((d) => d.planItem === 'k:K2'); });
    if (!saved) await new Promise((r) => setTimeout(r, 200));
  }
  ok('kaká: 고른 차시가 일지 진도로 저장(planItem=k:차시ID, 진도 글 = "1-2 반복")', saved?.unit === '1-2 반복' && saved.grade === 3 && saved.cls === 1, JSON.stringify(saved));
  // §8.48: 그 반(3-1) 학생에게 그 kaká 차시를 공개(다른 차시·다른 반은 그대로)
  let kl = {};
  for (let i = 0; i < 30 && !(kl.K2?.openTo || []).includes('1'); i++) {
    await env.withSecurityRulesDisabled(async (c) => { for (const id of ['K2', 'K3']) kl[id] = (await c.firestore().doc('course_lessons/' + id).get()).data(); });
    if (!(kl.K2?.openTo || []).includes('1')) await new Promise((r) => setTimeout(r, 200));
  }
  ok('kaká: 일지 저장 → 그 반에 그 차시 공개(openTo 에 1), 다른 차시는 그대로', JSON.stringify(kl.K2?.openTo) === '["1"]' && JSON.stringify(kl.K3?.openTo) === '[]', JSON.stringify(kl));
  ok('kaká: 일지 저장 → 그 반 첫 화면 표시(logAt.1 = 날짜|교시|…, 그 일지 날짜)', new RegExp(`^${saved.date}\\|0?\\d+\\|\\d+$`).test(kl.K2?.logAt?.['1'] || '') && !kl.K3?.logAt, JSON.stringify(kl.K2?.logAt));
  // 다른 선생님(관리자 아님)은 kaká 를 못 읽고, 목록에도 없다
  await p.click('.side-item[data-go="week"]');
  await p.selectOption('#weekSel', '1');
  await p.locator('#weekGrid .slot', { hasText: /^3-/ }).first().click();
  await p.waitForSelector('#logModal.show');
  await p.click('#lmUnitBtn');
  await p.waitForFunction(() => !document.querySelector('#lmUnitMenu').classList.contains('hidden'));
  ok('kaká: 다른 선생님 일지 창에는 kaká 차시가 없음', !(await p.textContent('#lmUnitMenu')).includes('kaká'));
  await p.click('#lmCancel');
}

// 10) 해상도별 화면(SHOTS 를 줄 때만): 휴대폰·태블릿·노트북·큰 모니터
if (SHOTS) {
  for (const [w, h] of [[390, 844], [1024, 768], [1440, 900], [1920, 1080]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const v of ['today', 'week', 'class', 'progress', 'plan', 'export', 'settings']) {
      await p.evaluate((v) => { location.hash = v; }, v);
      await p.waitForTimeout(250);
      await p.screenshot({ path: path.join(SHOTS, `res-${w}-${v}.png`) });
    }
  }
}

await browser.close(); server.close(); await env.cleanup();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과');
process.exit(fails ? 1 : 0);

// kaká 전수 점검(§10 1단계) — 에뮬레이터(운영 복사본, tools/audit/copy-prod.mjs)에 붙여 선생님·학생 화면을 링크 따라 돌며
// 오류·가로 넘침·번역 빠짐·§7.2 위반 의심·작은 단추를 모으고 스크린샷을 남긴다. 단추는 누르지 않는다(읽기 위주).
// 사용: 에뮬레이터를 켜 둔 채(firebase emulators:start --only firestore,auth) AUDIT_OUT=폴더 node kaka-audit.mjs
//   AUDIT_ONLY=teacher|student  AUDIT_MAX=숫자(쪽 수 한도)
import { chromium } from 'playwright-core';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT = process.env.AUDIT_OUT || path.resolve('audit-out');
const ONLY = process.env.AUDIT_ONLY || '';
const MAX = +(process.env.AUDIT_MAX || 160);
mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const ROOTS = { 'admin.kakainfo.com': new URL('../ohweb/public', import.meta.url).pathname, 'kakainfo.com': new URL('../ohinfo/public', import.meta.url).pathname };
const FN = { 'admin.kakainfo.com': new URL('../ohweb/functions/api/', import.meta.url).pathname, 'kakainfo.com': new URL('../ohinfo/functions/api/', import.meta.url).pathname };
const FB = new URL('./.fbcdn', import.meta.url).pathname;
const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
const PROJ = 'ohweb-93062';
const apiEnv = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8181', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_PROJECT_ID: PROJ };

// ── 계정(에뮬레이터 auth) ──
const AUTH = 'http://127.0.0.1:9099';
async function ensureUser(email, password) {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  const j = await r.json();
  if (j.localId) await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts:update`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: j.localId, emailVerified: true }) });
}
const getStudent = async id => {
  const j = await (await fetch(`http://127.0.0.1:8181/v1/projects/${PROJ}/databases/(default)/documents/students/${id}`, { headers: { authorization: 'Bearer owner' } })).json();
  const f = j.fields || {}, v = x => x?.stringValue ?? (x?.integerValue != null ? +x.integerValue : undefined);
  return { id, name: v(f.name), schoolName: v(f.schoolName), grade: String(v(f.grade) ?? ''), class: String(v(f.class) ?? ''), number: v(f.number), isTester: true };
};
const confFor = (email, pw) => `import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const app = initializeApp({ apiKey: 'fake', projectId: '${PROJ}', authDomain: 'localhost' });
export const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8181);
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
if (!auth.currentUser) await signInWithEmailAndPassword(auth, '${email}', '${pw}');`;

const type = p => /\.m?js$/.test(p) ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.json') ? 'application/json'
  : /\.(png)$/.test(p) ? 'image/png' : /\.(jpe?g)$/.test(p) ? 'image/jpeg' : p.endsWith('.woff2') ? 'font/woff2' : p.endsWith('.wasm') ? 'application/wasm' : 'text/html; charset=utf-8';
function localFile(host, p) {
  const root = ROOTS[host]; if (!root) return null;
  let f = path.join(root, p);
  if (!f.startsWith(root)) return null;
  if (existsSync(f) && statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!existsSync(f) && existsSync(f + '.html')) f += '.html';
  return existsSync(f) ? f : null;
}
const fnCache = {};
async function apiFn(host, name) {
  const file = path.join(FN[host] || '', name + '.js');
  if (!existsSync(file)) return null;
  return fnCache[file] ||= await import(file);
}
const STUB = {
  translate: body => { const { texts = [], targetLang } = JSON.parse(body || '{}'); return { translations: texts.map(t => ({ text: `[${targetLang}] ${t}` })) }; },
  'translate-ai': () => ({ ok: true, translations: [] }), survey: () => ({ ok: true }), embed: () => ({ ok: true }), 'run-python': () => ({ stdout: '', stderr: '' }),
  comci: () => ({ times: [], lessons: [] }), import: () => ({ error: 'audit' }),
};

// ── 점검 함수(브라우저 안) ──
function auditInPage(lang) {
  const W = innerWidth, out = { overflow: [], brokenImg: [], clipped: [], hangul: [], emoji: [], blue: [], bigBox: [], smallTap: 0, smallTapEx: [], zeroPad: [], upper: [], skeleton: 0, title: document.title, h1: document.querySelector('h1')?.textContent?.trim().slice(0, 60) || '' };
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  const sel = el => { const p = []; for (let e = el; e && e !== document.body && p.length < 4; e = e.parentElement) p.unshift(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '')); return p.join(' > '); };
  const USER = '.kd, .kd-board, .ced-ink, [contenteditable], textarea, input, select, code, pre, .post, .k-post, .msg, .bubble, .answer, .ans, td.name, .name, .k-name, .student-name, svg, canvas, iframe';
  const inUser = el => !!el.closest(USER);
  const scroller = el => { for (let e = el.parentElement; e; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
  if (document.documentElement.scrollWidth > W + 2) {
    for (const el of document.querySelectorAll('body *')) { if (out.overflow.length >= 6) break; const r = el.getBoundingClientRect(); if (r.right > W + 2 && r.width > 0 && vis(el) && !scroller(el) && !(el.parentElement && el.parentElement.getBoundingClientRect().right > W + 2)) out.overflow.push(`${sel(el)} (오른쪽 ${Math.round(r.right - W)}px)`); }
    out.overflowPx = document.documentElement.scrollWidth - W;
  }
  for (const img of document.images) if (img.complete && img.naturalWidth === 0 && img.src && !img.src.startsWith('data:')) out.brokenImg.push(img.src.slice(0, 120));
  for (const el of document.querySelectorAll('button, a, .k-chip, .chip, label, th, h1, h2, h3, .k-tab, [role=tab]')) {
    if (!vis(el) || inUser(el)) continue; const s = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 2 && s.overflow !== 'visible' && s.textOverflow !== 'ellipsis' && out.clipped.length < 8) out.clipped.push(`${sel(el)}: ${el.textContent.trim().slice(0, 40)}`);
    if (W < 500 && /^(BUTTON|A)$/.test(el.tagName) && !el.closest('p, li > span')) { const r = el.getBoundingClientRect(); if ((r.height < 28 || r.width < 28) && el.textContent.trim().length < 20) { out.smallTap++; if (out.smallTapEx.length < 5) out.smallTapEx.push(`${sel(el)} ${Math.round(r.width)}×${Math.round(r.height)}`); } }
  }
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n; (n = tw.nextNode());) {
    const t = n.nodeValue.trim(), el = n.parentElement; if (!t || !el || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName) || !vis(el) || inUser(el)) continue;
    if (lang !== 'ko' && /[가-힣]/.test(t) && !seen.has(t) && out.hangul.length < 25) { seen.add(t); out.hangul.push(`${t.slice(0, 50)}  ← ${sel(el)}`); }
    if (/\p{Extended_Pictographic}/u.test(t) && out.emoji.length < 8) out.emoji.push(`${t.slice(0, 40)}  ← ${sel(el)}`);
    if (/^0\d(\b|[.)])/.test(t) && out.zeroPad.length < 5) out.zeroPad.push(`${t.slice(0, 30)}  ← ${sel(el)}`);
    if (/^[A-Z]{3,}( [A-Z]{2,})*$/.test(t) && !/^(OK|URL|CSV|PDF|AI|ID|PC|QR|HTML|JSON|API|AIA|ZIP|OFF|ON|FAQ|PNG|JPG|EBS)$/.test(t) && out.upper.length < 5) out.upper.push(`${t}  ← ${sel(el)}`);
  }
  const blueSeen = new Set();
  const isBlue = c => { const m = c.match(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/); if (!m || (m[4] && +m[4] < 0.3)) return false; const [r, g, b] = [+m[1], +m[2], +m[3]]; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx - mn < 60 || mx !== b) return false; let h = mx === mn ? 0 : (r - g) / (mx - mn) + 4; h *= 60; return h > 195 && h < 255; };
  for (const el of document.querySelectorAll('body *')) {
    if (blueSeen.size >= 6) break; if (!vis(el) || inUser(el)) continue; const s = getComputedStyle(el);
    for (const c of [s.color, s.backgroundColor, s.borderTopColor]) if (isBlue(c) && (c !== s.borderTopColor || parseFloat(s.borderTopWidth) > 0)) { const k = c + ' ' + sel(el); if (!blueSeen.has(c)) { blueSeen.add(c); out.blue.push(k.slice(0, 140)); } }
    if (W > 1000 && out.bigBox.length < 4) { const r = el.getBoundingClientRect(); const bw = ['Top', 'Right', 'Bottom', 'Left'].filter(d => parseFloat(s['border' + d + 'Width']) > 0 && !/rgba\(0, 0, 0, 0\)/.test(s['border' + d + 'Color'])).length; if (bw >= 3 && r.width > Math.min(W * 0.85, 1000) && r.height > 40) out.bigBox.push(`${sel(el)} ${Math.round(r.width)}px`); }
  }
  out.skeleton = [...document.querySelectorAll('.sk, .skeleton, .k-skel')].filter(vis).length;
  out.links = [...document.querySelectorAll('a[href]')].map(a => a.href).filter(h => /^https:\/\/(admin\.)?kakainfo\.com\//.test(h));
  out.height = document.documentElement.scrollHeight;
  return out;
}

// https 가짜 주소 → http 에뮬레이터(127.0.0.1)는 크롬 사설망 접근 차단에 걸린다 → 끈다
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--disable-features=BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,LocalNetworkAccessChecks'] });
const results = [];
const external = {};

async function makeCtx({ who, student, lang, mobile, dark }) {
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 860 }, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light', isMobile: !!mobile, hasTouch: !!mobile, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const conf = who === 'teacher' ? confFor(ADMIN_EMAIL, 'auditpw1') : confFor(`${student.id}@ohinfo.local`, 'auditpw1');
  await ctx.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    const g = req.url().match(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/([A-Za-z0-9_-]+\.js)$/);
    if (g) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(FB, g[1])) });
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return route.continue();
    const host = u.hostname === 'www.kakainfo.com' ? 'kakainfo.com' : u.hostname;
    if (ROOTS[host]) {
      const hdr = { 'access-control-allow-origin': '*' };
      if (u.pathname === '/firebase-config.js') return route.fulfill({ status: 200, contentType: 'text/javascript', headers: hdr, body: conf });
      const m = u.pathname.match(/^\/api\/([a-z-]+)$/);
      if (m) {
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...hdr, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
        if (STUB[m[1]]) return route.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify(STUB[m[1]](req.postData())) });
        const mod = await apiFn(host, m[1]);
        if (mod?.onRequest) {
          try { const res = await mod.onRequest({ request: new Request(req.url(), { method: req.method(), headers: { 'content-type': 'application/json', origin: `https://${host}` }, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData() }), env: apiEnv });
            return route.fulfill({ status: res.status, contentType: res.headers.get('content-type') || 'application/json', headers: hdr, body: Buffer.from(await res.arrayBuffer()) });
          } catch (e) { return route.fulfill({ status: 500, contentType: 'text/plain', headers: hdr, body: 'audit-fn ' + e.message }); }
        }
        return route.fulfill({ status: 404, headers: hdr, body: '' });
      }
      const f = localFile(host, decodeURIComponent(u.pathname));
      if (f) return route.fulfill({ status: 200, contentType: type(f), headers: hdr, body: readFileSync(f) });
      return route.fulfill({ status: 404, headers: hdr, body: 'not found' });
    }
    if (req.method() === 'GET' && /^(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh|cdn\.skypack\.dev)$/.test(u.hostname)) return route.continue();
    external[u.hostname] = (external[u.hostname] || 0) + 1;
    return route.abort();
  });
  await ctx.addInitScript(([s, l]) => {
    if (l) localStorage.setItem('ohinfo_lang', l);
    if (s && !localStorage.getItem('ohinfo_student')) localStorage.setItem('ohinfo_student', JSON.stringify({ ...s, _loginAt: Date.now(), _exp: Date.now() + 6 * 3600000 }));
  }, [student || null, lang || '']);
  return ctx;
}

const keyOf = url => { const u = new URL(url); return u.host + u.pathname.replace(/\.html$/, '').replace(/\/index$/, '/') + '?' + [...u.searchParams.keys()].sort().join('&') + '#' + u.hash.replace(/=.*/, ''); };
const SKIP_URL = /logout|signout|\/vibe\/|\.(pdf|zip|aia|sb3|ipynb|csv|png|jpe?g)(\?|$)|\/lab\/|download|export/i;

async function visit(ctx, url, variant) {
  const page = await ctx.newPage(); const errors = [], bad = [];
  page.on('pageerror', e => errors.push('JS: ' + e.message.slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource: net::ERR_FAILED|ERR_BLOCKED|net::ERR_ABORTED/.test(m.text())) errors.push('콘솔: ' + m.text().slice(0, 200)); });
  page.on('response', r => { const u = r.url(); if (r.status() >= 400 && /kakainfo\.com/.test(u)) bad.push(`${r.status()} ${u.replace(/^https:\/\//, '').slice(0, 120)}`); });
  page.on('dialog', d => { errors.push('대화창: ' + d.message().slice(0, 100)); d.dismiss().catch(() => {}); });
  const t0 = Date.now(); let finalUrl = url, a = null;
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 20000 });
    await page.waitForTimeout(2200);
    await page.waitForFunction(() => ![...document.querySelectorAll('.sk, .skeleton, .k-skel')].some(e => e.getBoundingClientRect().height > 0), null, { timeout: 5000 }).catch(() => {});
    finalUrl = page.url();
    a = await page.evaluate(auditInPage, variant.lang || 'ko');
  } catch (e) { errors.push('열기 실패: ' + e.message.slice(0, 160)); }
  const ms = Date.now() - t0;
  const shot = `${results.length}.jpg`;
  try { const h = Math.min(a?.height || 900, 2600); await page.screenshot({ path: path.join(OUT, 'shots', shot), type: 'jpeg', quality: 55, clip: { x: 0, y: 0, width: page.viewportSize().width, height: h }, fullPage: true }); } catch {}
  await page.close();
  const r = { url, finalUrl, variant, ms, errors: [...new Set(errors)], bad: [...new Set(bad)], ...(a || {}), shot };
  delete r.links; results.push(r);
  return a?.links || [];
}

async function crawl(baseVariant, seeds) {
  const ctx = await makeCtx(baseVariant); const count = {}, queue = [...seeds], done = [];
  while (queue.length && done.length < MAX) {
    const url = queue.shift(); const k = keyOf(url); if ((count[k] || 0) >= 2 || SKIP_URL.test(url)) continue; count[k] = (count[k] || 0) + 1;
    if (baseVariant.who === 'teacher' && !url.startsWith('https://admin.kakainfo.com/')) continue;
    if (baseVariant.who === 'student' && !url.startsWith('https://kakainfo.com/')) continue;
    const links = await visit(ctx, url, baseVariant); done.push(url);
    process.stdout.write(`\r${baseVariant.who} ${done.length} 쪽 `);
    for (const l of links) { const kk = keyOf(l); if ((count[kk] || 0) < 2 && !queue.includes(l)) queue.push(l); }
  }
  await ctx.close(); console.log(''); return done;
}
async function replay(variant, urls) {
  const ctx = await makeCtx(variant); const seenKey = new Set();
  for (const u of urls) { const k = keyOf(u); if (seenKey.has(k)) continue; seenKey.add(k); await visit(ctx, u, variant); }
  await ctx.close();
}

await ensureUser(ADMIN_EMAIL, 'auditpw1');
const TESTERS = (process.env.AUDIT_STUDENTS || 'tester-gs-1-1,tester-gs-2-1,tester-ai-1-1').split(',');
const students = [];
for (const id of TESTERS) { await ensureUser(`${id}@ohinfo.local`, 'auditpw1'); students.push(await getStudent(id)); }

if (ONLY !== 'student') {
  const A = 'https://admin.kakainfo.com';
  const base = { who: 'teacher', lang: 'ko' };
  const urls = await crawl(base, [`${A}/k/`, `${A}/k/tools.html`, `${A}/k/manage.html`, `${A}/k/qna.html`, `${A}/admin.html`, `${A}/seats.html`, `${A}/score.html`, `${A}/k/timer.html`, `${A}/k/notice.html`, `${A}/k/caption.html`]);
  await replay({ ...base, dark: true }, urls);
  await replay({ ...base, mobile: true }, urls);
}
if (ONLY !== 'teacher') {
  const K = 'https://kakainfo.com';
  for (const s of students) {
    const base = { who: 'student', student: s, lang: 'ko' };
    const urls = await crawl(base, [`${K}/k/`, `${K}/k/me.html`, `${K}/k/forms.html`, `${K}/k/qna.html`, `${K}/k/score.html`, `${K}/exam.html`, `${K}/ohdlet.html`, `${K}/ailab.html`, `${K}/home.html?stay`]);
    for (const lang of ['zh', 'ru', 'en']) await replay({ ...base, lang }, urls);
    await replay({ ...base, mobile: true }, urls);
    await replay({ ...base, lang: 'ru', mobile: true }, urls);
    await replay({ ...base, dark: true }, urls);
  }
}
await browser.close();

for (const r of results) if (r.variant.student) r.variant = { ...r.variant, student: r.variant.student.id };
writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), external, results }, null, 1));
// 한눈에 보는 갤러리
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const issues = r => [...r.errors, ...r.bad.map(b => '요청 ' + b), ...(r.overflow || []).map(o => '가로 넘침 ' + o), ...(r.brokenImg || []).map(b => '깨진 그림 ' + b), ...(r.clipped || []).map(c => '잘린 글 ' + c),
  ...(r.hangul || []).map(h => '번역 빠짐 ' + h), ...(r.emoji || []).map(e => '이모지 ' + e), ...(r.blue || []).map(b => '파랑 ' + b), ...(r.bigBox || []).map(b => '넓은 상자 ' + b), ...(r.zeroPad || []).map(z => '0 채운 번호 ' + z), ...(r.upper || []).map(u => '영어 대문자 ' + u),
  ...(r.smallTap ? [`작은 단추 ${r.smallTap}개: ${r.smallTapEx.join(' · ')}`] : []), ...(r.skeleton ? [`안 사라진 스켈레톤 ${r.skeleton}`] : []), ...(r.ms > 6000 ? [`느림 ${r.ms}ms`] : [])];
const vname = v => [v.who === 'teacher' ? '선생님' : v.student, v.lang, v.mobile ? '폰' : 'PC', v.dark ? '어둡게' : ''].filter(Boolean).join(' · ');
writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><meta charset=utf-8><title>kaká 점검</title><style>body{font:14px system-ui;margin:24px;max-width:1400px}figure{display:grid;grid-template-columns:260px 1fr;gap:16px;margin:0 0 20px;padding-bottom:16px;border-bottom:1px solid #ddd}img{width:260px;border:1px solid #ccc}ul{margin:4px 0;padding-left:18px}li{margin:2px 0}code{font-size:12px}.ok{color:#2f6a4f}</style>
<h1>kaká 점검 ${esc(new Date().toLocaleString('ko-KR'))} — ${results.length}회</h1>` + results.map(r => { const is = issues(r); return `<figure><a href="shots/${r.shot}"><img loading=lazy src="shots/${r.shot}"></a><div><b>${esc(r.h1 || r.title || '')}</b> <small>${esc(vname(r.variant))} · ${r.ms}ms</small><br><code>${esc(r.url)}</code>${r.finalUrl !== r.url ? `<br><small>→ ${esc(r.finalUrl)}</small>` : ''}${is.length ? `<ul>${is.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p class=ok>문제 없음</p>'}</div></figure>`; }).join(''));
console.log(`끝: ${results.length}회, 문제 있는 회 ${results.filter(r => issues(r).length).length}, 바깥 주소 막음 ${JSON.stringify(external)}`);

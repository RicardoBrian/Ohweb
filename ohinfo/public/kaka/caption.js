// 실시간 자막 — 선생님 말 → 한국어 글(크롬 음성 인식) → 번역 → 학생 화면 아래 자막(PLATFORM-DESIGN §8.45).
//
// 상태(appSettings 규칙 그대로 — 누구나 읽기, 관리자만 쓰기):
//   appSettings/kaka_caption_{학교}_{학년}_{반} = { on, sid, label, line: { id, ko, en, zh, ru, ai }, at }
//   - 반 단위: 선생님이 과목·반을 고르면 그 반 학생이 kaká 어느 화면에 있든 받는다(시간표 안 봄).
//     학교 이름은 띄어쓰기·끝 "학교"를 뺀 것(학생 세션과 과목의 schoolName 이 조금 달라도 맞게).
//   - 번역은 선생님 화면 한 곳에서만 한다(학생 30명이 각자 부르지 않음). 한 줄에 두 번 쓴다:
//     구글 번역(약 0.5초)을 먼저, AI 번역(Claude Haiku, 문맥·용어집, 약 1.5초)이 오면 같은 줄을 덮어쓴다.
//     AI 글자가 올 때마다 쓰지 않는다 — 같은 문서를 1초에 여러 번 쓰면 Firestore 가 밀린다.
//   - 선생님: kaká 선생님 화면 어디서나 왼쪽 아래 [자막] 단추(captionHub, k.js 가 띄움), 발표 화면은 막대의 CC 단추.
//     켜 두면 화면을 옮겨도 이어 간다(sessionStorage kaka-cc = 과목 ID, 새 화면에서 저절로 다시 듣기).
//     켤 때마다 과목·반을 고른다(지난번 고른 반이 맨 위).
//   - 학생: 한국어가 아닌 언어로 보는 학생만 듣는다(읽기 비용). 자기 언어 한 줄 + 한국어 원문 작게.
//     처음 받은 줄은 띄우지 않는다(들어오기 전에 한 말) — 그 뒤로 바뀐 줄만. 말이 끝나면 몇 초 뒤 사라진다.
//   - 화면을 덜 가리게: 발표 화면은 슬라이드 아래 검은 띠에 들어가면 거기에, 아니면 맨 아래 얇게.
//     글 쓰는 칸(코드·답)이 아래쪽에 있으면 위로 옮긴다. 학생이 [자막 접기]로 접을 수 있다(탭마다 기억).
import { doc, onSnapshot, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const LANGS = ['en', 'zh', 'ru'];
const API = 'https://kakainfo.com';
const norm = v => String(v ?? '').replace(/\s+/g, '').replace(/학교$/, '').replace(/학년|반/g, '').replace(/[\/.#$[\]]/g, '');
export const capId = ({ school, grade, cls }) => `kaka_caption_${norm(school)}_${norm(grade)}_${norm(cls)}`;
const capRef = (db, id) => doc(db, 'appSettings', id);

// ── 선생님 ──────────────────────────────────────────────
export const CAPTION_BUTTON = `<button type="button" data-a="cc" aria-pressed="false" aria-label="실시간 자막" title="실시간 자막 — 내 말을 번역해 학생 화면에"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/></svg></button>`;
export const CAPTION_CSS = `
.kdeck__ui [data-a="cc"][aria-pressed="true"] { background: rgba(47,106,79,.95); }
.kcc-t { position: absolute; left: 12px; top: 12px; z-index: 7; max-width: min(520px, 46vw); padding: 6px 10px; border-radius: 10px; background: rgba(20,22,21,.82); color: #fff; font: 13px/1.45 var(--font-sans, system-ui); }
.kcc-t__st { display: flex; align-items: center; gap: 6px; opacity: .85; }
.kcc-t__st::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: #e03131; animation: kccBlink 1s infinite; }
.kcc-t.is-err .kcc-t__st::before { animation: none; background: #ffa94d; }
.kcc-t__ko { margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kcc-t__ko i { opacity: .6; font-style: normal; }
.kcc-t input { width: 100%; box-sizing: border-box; margin-top: 4px; padding: 3px 6px; border: 1px solid rgba(255,255,255,.25); border-radius: 6px; background: rgba(255,255,255,.08); color: #fff; font: inherit; }
@keyframes kccBlink { 50% { opacity: .25; } }
.kcc-t.kcc-t--fix { position: fixed; left: 16px; top: auto; bottom: 64px; z-index: 60; max-width: min(460px, calc(100vw - 32px)); }
.kcc-fab { position: fixed; left: 16px; bottom: 16px; z-index: 60; display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line-strong, #ccc); background: var(--surface, #fff); color: var(--ink, #222); font: 500 14px/1 var(--font-sans, system-ui); cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,.08); }
.kcc-fab svg { width: 18px; height: 18px; }
.kcc-fab[aria-pressed="true"] { background: #2f6a4f; border-color: #2f6a4f; color: #fff; }
.kcc-fab[aria-pressed="true"]::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: #ff8787; animation: kccBlink 1s infinite; }
html:has(.kdeck) .kcc-fab { display: none; }
.kdeck .kcc-menu { bottom: 70px; z-index: 8; }
.kcc-menu { position: fixed; left: 16px; bottom: 62px; z-index: 61; min-width: 240px; max-width: calc(100vw - 32px); max-height: 60vh; overflow: auto; padding: 6px; border-radius: 12px; border: 1px solid var(--line, #ddd); background: var(--surface, #fff); box-shadow: 0 8px 24px rgba(0,0,0,.14); font: 14px/1.4 var(--font-sans, system-ui); }
.kcc-menu p { margin: 4px 8px 6px; color: var(--ink-2, #666); font-size: 13px; }
.kcc-menu button { display: block; width: 100%; text-align: left; padding: 8px 10px; border: 0; border-radius: 8px; background: none; color: var(--ink, #222); font: inherit; cursor: pointer; }
.kcc-menu button:hover { background: var(--surface-2, #f2f2f2); }
.kcc-menu small { color: var(--ink-2, #666); }
`;

// 조각난 JSON({"en":"Fir...)에서 언어별로 지금까지 온 글자를 꺼낸다(실험 화면 lab/live-translate 에서 옮김 — §8.44).
function partialJSON(acc, keys) {
  const o = {};
  for (const k of keys) {
    const m = acc.match(new RegExp('"' + k + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)'));
    if (!m) continue;
    const v = m[1].replace(/\\u[0-9a-fA-F]{0,3}$/, '').replace(/(^|[^\\])\\$/, '$1');
    try { o[k] = JSON.parse('"' + v + '"'); } catch { o[k] = v; }
  }
  return o;
}

/**
 * 선생님 발표 화면. host() = 지금 발표 요소(표시를 그 안에 — 전체 화면에서도 보이게).
 * idToken() = 관리자 Firebase idToken(AI 번역 서버가 확인). 돌려주는 것: toggle(), opened(), stop().
 */
export function teacherCaption({ db, docId, label = '', idToken, host, onChange }) {
  const ref = capRef(db, docId), sid = Math.random().toString(36).slice(2, 10);
  const CUT_PAUSE_MS = 700, CUT_MIN = 20, CUT_MAX = 60;
  let on = false, rec = null, cutTimer = 0, cutting = false, pending = '', box = null, n = 0, err = '';
  const recent = [];
  let chain = Promise.resolve(); // 쓰기 순서 지키기

  const write = data => { chain = chain.then(() => setDoc(ref, { ...data, sid, label, at: serverTimestamp() })).catch(e => console.warn('자막 쓰기 실패', e?.message || e)); return chain; };

  function paint(ko = null, interim = '') {
    const h = host() || document.documentElement; // 화면이 body 를 통째로 다시 그려도 남게 html 밑에
    h?.querySelector('[data-a="cc"]')?.setAttribute('aria-pressed', String(on));
    if (!on) { box?.remove(); box = null; return; }
    if (!box || !h?.contains(box)) {
      box?.remove();
      box = document.createElement('div'); box.className = 'kcc-t';
      box.innerHTML = '<div class="kcc-t__st"></div><div class="kcc-t__ko"></div><input type="text" placeholder="말 대신 글로 넣기 (Enter)" aria-label="자막 글로 넣기">';
      box.querySelector('input').addEventListener('keydown', e => {
        e.stopPropagation(); // 발표 단축키(→, B…)가 가로채지 않게
        if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) { say(e.target.value.trim()); e.target.value = ''; }
      });
      box.addEventListener('click', e => e.stopPropagation()); // 장이 넘어가지 않게
      h?.appendChild(box);
    }
    box.classList.toggle('kcc-t--fix', h === document.documentElement);
    box.classList.toggle('is-err', !!err);
    box.querySelector('.kcc-t__st').textContent = err || `자막 켜짐 · ${label || '학생'} 화면(영·중·러)에 보내는 중`;
    if (ko != null || interim) box.querySelector('.kcc-t__ko').innerHTML = `${esc(ko || '')}${interim ? ` <i>${esc(interim)}</i>` : ''}`;
  }

  async function google(text, to) {
    const r = await fetch(`${API}/api/translate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texts: [text], targetLang: to, sourceLang: 'ko' }) });
    const d = await r.json().catch(() => ({}));
    if (d.error) throw new Error(d.error);
    return d.translations?.[0]?.text || '';
  }
  async function ai(text, context) {
    const r = await fetch(`${API}/api/translate-ai`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: await idToken(), text, sourceLang: 'ko', targets: LANGS, context, stream: true }) });
    if ((r.headers.get('content-type') || '').includes('application/json')) { const d = await r.json().catch(() => ({})); if (d.error) throw new Error(d.error); return d.translations || {}; }
    const rd = r.body.getReader(), dec = new TextDecoder(); let acc = '';
    for (;;) { const { done, value } = await rd.read(); if (done) break; acc += dec.decode(value, { stream: true }); }
    const bad = acc.indexOf('\u0000'); if (bad >= 0) throw new Error(acc.slice(bad + 1));
    try { return JSON.parse(acc); } catch { return partialJSON(acc, LANGS); }
  }

  // 확정된 한 줄: 구글 먼저 쓰고, AI가 오면 덮어쓴다(AI가 먼저 오면 구글은 버림).
  async function say(ko) {
    if (!on || !ko) return;
    const id = `${sid}-${++n}`, context = recent.slice(-2);
    recent.push(ko); if (recent.length > 5) recent.shift();
    paint(ko);
    let aiDone = false;
    const g = Promise.all(LANGS.map(l => google(ko, l).catch(() => ''))).then(tr => {
      if (aiDone || !on) return;
      const line = { id, ko, ai: false }; LANGS.forEach((l, i) => { line[l] = tr[i]; });
      if (LANGS.some(l => line[l])) return write({ on: true, line });
    });
    const a = ai(ko, context).then(tr => {
      if (!on || !LANGS.some(l => tr[l])) return;
      aiDone = true;
      return write({ on: true, line: { id, ko, ai: true, ...Object.fromEntries(LANGS.map(l => [l, tr[l] || ''])) } });
    }).catch(e => console.warn('AI 번역 실패(구글 번역은 그대로)', e?.message || e));
    await Promise.all([g, a]);
  }

  function cutNow() {
    clearTimeout(cutTimer);
    if (!on || !rec || cutting || !pending) return;
    cutting = true; try { rec.stop(); } catch { cutting = false; }
  }
  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { err = '이 브라우저는 음성 인식이 안 돼요(크롬에서 여세요). 글로 넣기는 돼요.'; paint(); return; }
    rec = new SR(); rec.lang = 'ko-KR'; rec.continuous = true; rec.interimResults = true;
    rec.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { const t = r[0].transcript.trim(); pending = ''; if (t) say(t); }
        else interim += r[0].transcript;
      }
      pending = interim.trim();
      paint(null, pending);
      clearTimeout(cutTimer);
      if (pending.length >= CUT_MAX) cutNow(); else if (pending.length >= CUT_MIN) cutTimer = setTimeout(cutNow, CUT_PAUSE_MS);
    };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { err = '마이크가 막혀 있어요(주소창 왼쪽에서 허용). 글로 넣기는 돼요.'; rec = null; paint(); } };
    rec.onend = () => {
      if (cutting && pending) { const t = pending; pending = ''; say(t); } // 끊었는데 확정 결과 없이 끝났으면 들은 그대로
      cutting = false;
      if (on && rec) try { rec.start(); } catch {}
    };
    try { rec.start(); } catch {}
  }

  // resume = 다른 화면에서 켜 두고 넘어옴 → 문서는 그대로, 듣기만 다시
  function setOn(v, resume = false) {
    on = v; err = '';
    if (on) { if (!resume) write({ on: true, line: null }); listen(); }
    else { clearTimeout(cutTimer); const r = rec; rec = null; try { r?.stop(); } catch {} write({ on: false, line: null }); }
    paint(); onChange?.(on);
  }
  return {
    toggle: () => setOn(!on),
    start: (resume = false) => { if (!on) setOn(true, resume); },
    opened: () => paint(), // 표시를 지금 host() 안으로(발표를 열고 닫을 때)
    stop: () => { if (on) setOn(false); },
    isOn: () => on,
    say, // 시험·글로 넣기
  };
}

// ── 선생님: 어느 화면에서나(왼쪽 아래 단추) ──────────────────
const CC_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/></svg>';
const CC_KEY = 'kaka-cc';
let hub = null;
/**
 * 하나만 만든다(k.js requireAdmin 뒤). courses() = 과목 목록.
 * 돌려주는 것: toggle(courseId?)(발표에서 부르면 그 과목 반만 보여 줌), setHost(fn)(발표가 열리면 그 안에 표시).
 */
export function captionHub({ db, idToken, courses }) {
  if (hub) return hub;
  let eng = null, cur = null, hostFn = null, list = null, menu = null, fab = null;
  const css = () => { if (!document.getElementById('kcc-css')) { const s = document.createElement('style'); s.id = 'kcc-css'; s.textContent = CAPTION_CSS; document.head.appendChild(s); } };
  const getList = async () => (list ||= (await courses()).filter(c => c.status !== 'archived'));
  const LAST = 'kaka-cc-last';
  // 고를 수 있는 것 = 과목 × 반
  const targets = cs => cs.flatMap(c => (c.classes || []).map(cl => {
    const g = norm(c.grade), k = norm(cl);
    return { id: capId({ school: c.schoolName, grade: c.grade, cls: cl }), courseId: c.id, label: `${g}학년 ${k}반`, name: c.name, school: c.schoolName || '' };
  }));
  function paintFab() {
    css();
    if (!fab) {
      fab = document.createElement('button'); fab.type = 'button'; fab.className = 'kcc-fab';
      fab.addEventListener('click', e => { e.stopPropagation(); api.toggle(); });
      document.documentElement.appendChild(fab);
    }
    const on = !!eng?.isOn();
    fab.setAttribute('aria-pressed', String(on));
    fab.title = on ? '자막 끄기' : '실시간 자막 — 고른 반 학생 화면(영·중·러)에 내 말을 번역해서';
    fab.innerHTML = on ? `<span>자막 · ${esc(cur ? `${cur.label} ${cur.name}` : '켜짐')}</span>` : `${CC_ICON}<span>자막</span>`;
  }
  function closeMenu() { menu?.remove(); menu = null; }
  async function choose(courseId) {
    let ts = targets(await getList());
    if (courseId) ts = ts.filter(t => t.courseId === courseId);
    if (courseId && ts.length === 1) return begin(ts[0]);
    let last = null; try { last = sessionStorage.getItem(LAST) || localStorage.getItem(LAST); } catch {}
    ts.sort((a, b) => (b.id === last) - (a.id === last));
    closeMenu(); css();
    menu = document.createElement('div'); menu.className = 'kcc-menu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = `<p>자막을 보낼 반을 고르세요. 그 반 학생 중 영어·중국어·러시아어로 보는 학생 화면에 떠요.</p>${ts.map((t, i) => `<button type="button" role="menuitem" data-t="${i}">${esc(t.label)} · ${esc(t.name)} <small>${esc(t.school)}${t.id === last ? ' · 지난번' : ''}</small></button>`).join('') || '<p>반이 있는 과목이 없어요.</p>'}`;
    menu.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('[data-t]'); if (b) { closeMenu(); begin(ts[Number(b.dataset.t)]); } });
    (hostFn?.() || document.documentElement).appendChild(menu); // 발표 중이면 발표 안(전체 화면에서도 보이게)
  }
  document.addEventListener('click', e => { if (menu && !e.target.closest('.kcc-menu')) closeMenu(); });
  function begin(t, resume = false) {
    if (eng && cur?.id !== t.id) { eng.stop(); eng = null; }
    cur = t;
    try { localStorage.setItem(LAST, t.id); } catch {}
    eng ||= teacherCaption({ db, docId: t.id, label: `${t.label}`, idToken, host: () => hostFn?.() || document.documentElement,
      onChange: on => { try { on ? sessionStorage.setItem(CC_KEY, JSON.stringify(t)) : sessionStorage.removeItem(CC_KEY); } catch {} paintFab(); } });
    eng.start(resume);
    paintFab();
  }
  const api = {
    toggle(courseId) {
      if (eng?.isOn()) return eng.stop();
      return choose(courseId);
    },
    setHost(fn) { hostFn = fn; eng?.opened(); },
    target: () => (eng?.isOn() ? cur : null),
    say: t => eng?.say(t),
  };
  hub = api;
  paintFab();
  let keep = null; try { keep = JSON.parse(sessionStorage.getItem(CC_KEY) || 'null'); } catch {}
  if (keep?.id) begin(keep, true); // 다른 화면에서 켜 두고 넘어옴
  return api;
}

// ── 학생 ────────────────────────────────────────────────
const STU_CSS = `
.kcap { position: fixed; left: 50%; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 2147483000;
  width: max-content; max-width: min(860px, calc(100vw - 150px)); box-sizing: border-box; padding: 6px 12px 7px; border-radius: 10px;
  background: rgba(16,18,17,.78); color: #fff; font-family: var(--font-sans, system-ui, sans-serif); pointer-events: none;
  opacity: 0; transition: opacity .25s, top .2s, bottom .2s; text-align: center; }
.kcap.is-on { opacity: 1; }
.kcap.is-top { bottom: auto; top: calc(10px + env(safe-area-inset-top, 0px)); }
.kcap__tr { font-size: clamp(15px, 1.6vw + 6px, 23px); line-height: 1.35; font-weight: 500; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.kcap__tr.is-g { opacity: .72; }
.kcap__ko { font-size: clamp(10px, .5vw + 5px, 12px); line-height: 1.35; opacity: .55; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kcap__prev { opacity: .62; margin-bottom: 4px; padding-bottom: 4px; border-bottom: 1px solid rgba(255,255,255,.16); }
.kcap__prev:empty { display: none; }
.kcap__ptr { font-size: clamp(13px, 1.1vw + 5px, 18px); line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.kcap__pko { font-size: clamp(9px, .45vw + 5px, 11px); line-height: 1.3; opacity: .7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kcap__x { position: absolute; right: -8px; top: -8px; width: 22px; height: 22px; border-radius: 50%; border: 0; padding: 0; background: rgba(16,18,17,.9); color: #fff; font-size: 13px; line-height: 22px; cursor: pointer; pointer-events: auto; opacity: .75; }
.kcap__x:hover { opacity: 1; }
.kcap-pill { position: fixed; left: 10px; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); z-index: 2147483000; padding: 3px 8px; border-radius: 999px; border: 0; background: rgba(16,18,17,.7); color: #fff; font: 600 12px/18px var(--font-sans, system-ui); cursor: pointer; }
.kcap-pill.is-new { background: rgba(47,106,79,.95); }
@media (max-width: 640px) { .kcap { max-width: calc(100vw - 84px); padding: 5px 10px 6px; } }
@media (max-height: 480px) { .kcap__ko, .kcap__pko { display: none; } }
`;
const CC_TXT = { en: { hide: 'Hide captions', show: 'CC' }, zh: { hide: '隐藏字幕', show: '字幕' }, ru: { hide: 'Скрыть субтитры', show: 'Субт.' } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * 학생 kaká 화면(k/stu.js 가 부름). getLang() = 지금 고른 언어, me = { school, grade, cls }(로그인 세션).
 * 한국어로 보는 동안은 아무것도 듣지 않는다.
 */
export function studentCaption({ db, getLang, me }) {
  let subs = [], lang = 'ko', el = null, pill = null, hideT = 0, last = null, prev = null, seen = {};
  const OFF_KEY = 'kaka_cc_off';
  const isOff = () => { try { return sessionStorage.getItem(OFF_KEY) === '1'; } catch { return false; } };
  const setOff = v => { try { v ? sessionStorage.setItem(OFF_KEY, '1') : sessionStorage.removeItem(OFF_KEY); } catch {} };

  function ensureCss() { if (!document.getElementById('kcap-css')) { const s = document.createElement('style'); s.id = 'kcap-css'; s.textContent = STU_CSS; document.head.appendChild(s); } }
  // 전체 화면(발표)에서도 보이게 전체 화면 요소 안에 둔다
  const parent = () => document.fullscreenElement || document.documentElement;
  function mount(node) { if (node.parentNode !== parent()) parent().appendChild(node); }

  // 자리 잡기: 발표면 슬라이드 아래 띠 / 아래쪽 글 칸을 쓰는 중이면 위로
  function place() {
    if (!el) return;
    mount(el); if (pill) mount(pill);
    el.classList.remove('is-top'); el.style.bottom = '';
    const H = innerHeight, h = el.offsetHeight || 56;
    const a = document.activeElement;
    const editing = a && a !== document.body && (a.isContentEditable || /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) || a.closest?.('.cm-editor'));
    if (editing) { const r = a.getBoundingClientRect(); if (r.bottom > H - h - 32 && r.top > h + 24) { el.classList.add('is-top'); return; } }
    if (document.querySelector('.qna-pop')) { el.classList.add('is-top'); return; }
    const cv = document.querySelector('.kdeck .kdeck__canvas');
    if (cv) {
      const band = H - cv.getBoundingClientRect().bottom;
      if (band >= h + 8) el.style.bottom = `${Math.max(4, (band - h) / 2)}px`; // 슬라이드 아래 검은 띠 가운데
      else el.style.bottom = '6px';
    }
  }

  function show(line) {
    if (!line || lang === 'ko' || !line[lang]) return;
    if (last && last.id !== line.id) prev = last; // 같은 줄(구글 → AI 덮어쓰기)이면 앞 줄은 그대로
    last = line;
    if (isOff()) { pill?.classList.add('is-new'); return; }
    ensureCss();
    if (!el) {
      el = document.createElement('div'); el.className = 'kcap'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
      el.innerHTML = '<div class="kcap__prev"></div><div class="kcap__tr"></div><div class="kcap__ko"></div><button type="button" class="kcap__x">×</button>';
      el.querySelector('.kcap__x').addEventListener('click', e => { e.stopPropagation(); setOff(true); hide(); paintPill(); });
    }
    el.querySelector('.kcap__x').title = el.querySelector('.kcap__x').ariaLabel = CC_TXT[lang].hide;
    const tr = el.querySelector('.kcap__tr'); tr.textContent = line[lang]; tr.classList.toggle('is-g', !line.ai);
    el.querySelector('.kcap__ko').textContent = line.ko || '';
    el.querySelector('.kcap__prev').innerHTML = prev?.[lang] ? `<div class="kcap__ptr">${esc(prev[lang])}</div><div class="kcap__pko">${esc(prev.ko || '')}</div>` : '';
    place(); el.classList.add('is-on');
    clearTimeout(hideT);
    hideT = setTimeout(hide, Math.min(15000, Math.max(6000, 4000 + 90 * (line[lang] || '').length)));
  }
  function hide() { clearTimeout(hideT); el?.classList.remove('is-on'); }
  function paintPill() {
    if (!subs.length || !isOff()) { pill?.remove(); pill = null; return; }
    ensureCss();
    if (!pill) {
      pill = document.createElement('button'); pill.type = 'button'; pill.className = 'kcap-pill';
      pill.addEventListener('click', e => { e.stopPropagation(); setOff(false); paintPill(); if (last) show(last); });
    }
    pill.textContent = CC_TXT[lang]?.show || 'CC'; pill.title = 'Captions';
    mount(pill);
  }

  function stopAll() { subs.forEach(u => u()); subs = []; hide(); paintPill(); }
  async function sync() {
    const l = getLang();
    if (l === lang && (l === 'ko' || subs.length)) { if (el?.classList.contains('is-on')) place(); return; }
    lang = l;
    if (!LANGS.includes(lang)) { stopAll(); return; }
    if (subs.length) { paintPill(); if (last && el?.classList.contains('is-on')) show(last); return; }
    if (!me?.cls) return;
    for (const id of [capId(me)]) {
      subs.push(onSnapshot(capRef(db, id), snap => {
        const d = snap.exists() ? snap.data() : null;
        const key = d?.line ? `${d.line.id}:${d.line.ai ? 1 : 0}` : '';
        if (!(id in seen)) { seen[id] = key; return; } // 처음 받은 것 = 들어오기 전에 한 말
        if (!d?.on) { seen[id] = ''; prev = null; if (last && el?.classList.contains('is-on')) hide(); return; }
        if (!key || key === seen[id]) return;
        seen[id] = key; show(d.line);
      }, () => {}));
    }
    paintPill();
  }
  sync();
  setInterval(sync, 3000); // 언어를 바꾸면 3초 안에 켜고 끈다
  addEventListener('storage', e => { if (e.key === 'ohinfo_lang') sync(); });
  addEventListener('resize', () => { if (el?.classList.contains('is-on')) place(); });
  document.addEventListener('fullscreenchange', () => { if (el) place(); if (pill) mount(pill); });
  document.addEventListener('focusin', () => { if (el?.classList.contains('is-on')) place(); });
  document.addEventListener('focusout', () => setTimeout(() => { if (el?.classList.contains('is-on')) place(); }));
}

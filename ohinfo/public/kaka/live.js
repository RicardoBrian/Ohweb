// 발표 따라가기 · 필기 · 스크롤 맞추기 — ohnotion follow.js·ink.js 를 kaká 로 옮긴 것(PLATFORM-DESIGN §3.4).
//
// 상태(appSettings 규칙 그대로 — 누구나 읽기, 관리자만 쓰기):
//   appSettings/kaka_follow_{과목} = { on, lessonId, slide, total, blank, sid, at }
//   appSettings/kaka_ink_{과목}    = { lessonId, slides: { 장번호: [획…] }, scroll: { s, b, n, f, r }, at }
//   - 과목 하나에 하나: 선생님이 [학생 고정]을 켜면 그 과목 학생 중 kaká 를 열어 둔 학생 화면이 그 차시 발표로 바뀌고
//     선생님이 넘기는 장만 본다(못 넘기고 못 끔). 고정을 풀거나 발표를 끝내면 학생은 그 차시 화면으로 돌아간다.
//   - 선생님 탭이 그냥 닫혀도 학생이 묶이지 않게: 켜 둔 동안 2분마다 at 을 새로 쓰고, 학생은 5분 넘게 소식이 없으면 저절로 풀림
//     (학교 PC 시계가 틀려도 되게 "5분"은 학생 PC가 소식을 받은 시각으로 잰다).
//   - 다른 창에서 고정을 켜면 이 창은 물러난다(마지막에 쓴 창이 이김).
//   - 획 = { i, c: 색, b: 블록 번호, n: 그 장의 블록 수, p: "x,y …" } — 좌표는 그 장 몇 번째 블록 안의 위치(폭·높이 1000).
//     그래서 다른 언어 학생도 같은 블록 위에 그려지고, 장 안에서 스크롤해도 내용과 같이 움직인다. 손을 뗄 때 한 번 저장.
//   - 발표를 끝내면 필기는 다 지운다. 같은 탭 새로고침은 이어 간다.
// 선생님 조작: L = 학생 고정, D = 필기, 1~6 색, Z 마지막 획 지우기, Esc 필기 끄기. 태블릿: 펜·한 손가락 쓰기, 두 손가락 위아래 스크롤,
//   세 손가락 옆으로 쓸기 = 장 넘기기, 두 손가락 두 번 탭 = 되돌리기.
import { doc, onSnapshot, setDoc, getDocFromServer, arrayUnion, arrayRemove, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const HEARTBEAT_MS = 2 * 60 * 1000, STALE_MS = 5 * 60 * 1000, OLD_MS = 30 * 60 * 1000;
export const INK_COLORS = [
  { name: '검정', color: '#1f1f1f', width: 4 }, { name: '빨강', color: '#e03131', width: 4 }, { name: '파랑', color: '#1c6fd1', width: 4 },
  { name: '형광 노랑', color: '#ffe600', width: 24, alpha: 0.45 }, { name: '형광 분홍', color: '#ff5fa2', width: 24, alpha: 0.4 }, { name: '형광 하늘', color: '#4dabf7', width: 24, alpha: 0.4 },
];
export const LIVE_CSS = `
.kdeck svg.kink { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; z-index: 5; }
.kdeck .kslide__in { position: absolute; }
.kdeck.is-inking .kdeck__stage, .kdeck.is-inking .kdeck__stage * { cursor: crosshair; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.kdeck__ui [data-a="follow"][aria-pressed="true"] { background: rgba(212,76,71,.9); }
.kdeck__ui [data-a="pen"][aria-pressed="true"] { background: rgba(28,111,209,.9); }
.kdeck__teacher { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); padding: 6px 14px; border-radius: 999px; background: rgba(212,76,71,.9); color: #fff; font: 500 14px/20px var(--font-sans); z-index: 4; pointer-events: none; }
.kink-bar { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); display: flex; align-items: center; gap: 4px; padding: 6px 8px; border-radius: 10px; background: rgba(20,22,21,.86); z-index: 6; }
.kink-bar[hidden] { display: none; }
.kink-bar button { display: grid; place-items: center; min-width: 32px; height: 32px; padding: 0 6px; border: 0; border-radius: 6px; background: none; color: #fff; font: 500 14px/1 var(--font-sans); cursor: pointer; }
.kink-bar button:hover { background: rgba(255,255,255,.14); }
.kink-bar .kink-c { width: 26px; min-width: 26px; height: 26px; border-radius: 50%; background: var(--c); border: 2px solid transparent; }
.kink-bar .kink-c.is-hl { border-radius: 6px; opacity: .75; }
.kink-bar .kink-c[aria-pressed="true"] { border-color: #fff; box-shadow: 0 0 0 2px rgba(255,255,255,.35); }
.kink-bar .kink-sep { width: 1px; height: 20px; background: rgba(255,255,255,.2); margin: 0 4px; }
.kink-bar svg { width: 18px; height: 18px; }
`;
const SVGNS = 'http://www.w3.org/2000/svg';
const ss = { get: k => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* 무시 */ } }, del: k => { try { sessionStorage.removeItem(k); } catch { /* 무시 */ } } };
const IC = {
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  clear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
};
export const LIVE_BUTTONS = `<button type="button" data-a="follow" aria-pressed="false" aria-label="학생 화면 고정 (L)" title="학생 화면 고정 — 내 화면을 따라오게 (L)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></button><button type="button" data-a="pen" aria-pressed="false" aria-label="필기 (D)" title="필기 (D)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>`;

// ── 장·블록 ──
const innerOf = (D, k) => D()?.slide(k)?.querySelector(':scope > .kslide__in') || null;
const blocksOf = inner => [...inner.children].filter(el => !el.classList.contains('kink'));
function layerOf(inner) {
  let svg = inner.querySelector(':scope > svg.kink');
  if (!svg) { svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('class', 'kink'); svg.setAttribute('aria-hidden', 'true'); inner.append(svg); }
  return svg;
}
function lineEl(c) {
  const col = INK_COLORS[c] || INK_COLORS[0], el = document.createElementNS(SVGNS, 'polyline');
  for (const [k, v] of Object.entries({ fill: 'none', stroke: col.color, 'stroke-width': col.width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) el.setAttribute(k, String(v));
  if (col.alpha) el.setAttribute('stroke-opacity', String(col.alpha));
  return el;
}
const toPx = (bl, x, y) => [bl.offsetLeft + x / 1000 * Math.max(bl.offsetWidth, 1), bl.offsetTop + y / 1000 * Math.max(bl.offsetHeight, 1)];
function blockAt(blocks, y) {
  let best = 0, dist = Infinity;
  blocks.forEach((bl, i) => { const t = bl.offsetTop, d = y < t ? t - y : y > t + bl.offsetHeight ? y - t - bl.offsetHeight : 0; if (d < dist) { dist = d; best = i; } });
  return best;
}
function drawSlides(D, ink, show) {
  const d = D(); if (!d) return;
  for (let k = 1; k < d.total(); k++) { // 0 = 표지
    const inner = innerOf(D, k); if (!inner) continue;
    const strokes = show ? ink?.slides?.[k] || [] : [];
    const old = inner.querySelector(':scope > svg.kink');
    if (!strokes.length && !old) continue;
    const svg = layerOf(inner);
    svg.querySelectorAll('.kink-s').forEach(el => el.remove());
    const blocks = blocksOf(inner);
    for (const st of strokes) {
      if (st.n !== blocks.length) continue; // 블록 구성이 다른 장 — 엉뚱한 곳에 안 붙게
      const bl = blocks[st.b]; if (!bl) continue;
      const el = lineEl(st.c); el.classList.add('kink-s');
      el.setAttribute('points', String(st.p || '').split(' ').map(xy => { const [x, y] = xy.split(',').map(Number); return toPx(bl, x, y).map(v => v.toFixed(1)).join(','); }).join(' '));
      svg.append(el);
    }
  }
}
function scrollAnchor(inner) {
  const blocks = blocksOf(inner), y = inner.scrollTop, b = blockAt(blocks, y), bl = blocks[b];
  const f = bl ? Math.min(Math.max((y - bl.offsetTop) / Math.max(bl.offsetHeight, 1), 0), 1) : 0;
  const max = inner.scrollHeight - inner.clientHeight;
  return { b, n: blocks.length, f: Math.round(f * 1000) / 1000, r: max > 0 ? Math.round(y / max * 1000) / 1000 : 0 };
}
function applyScroll(inner, sc) {
  const blocks = blocksOf(inner), max = inner.scrollHeight - inner.clientHeight;
  if (max <= 0) return;
  const bl = sc.n === blocks.length ? blocks[sc.b] : null;
  inner.scrollTop = bl ? bl.offsetTop + sc.f * bl.offsetHeight : sc.r * max;
}

/**
 * 선생님(발표 화면). D() = 지금 발표 화면(openDeck 이 돌려준 것, 언어를 바꾸면 새것). 돌려주는 것: 발표 화면 쪽 알림을 받을 함수들.
 */
export function teacherLive({ db, courseId, lessonId, D }) {
  const fRef = doc(db, 'appSettings', `kaka_follow_${courseId}`), iRef = doc(db, 'appSettings', `kaka_ink_${courseId}`);
  const sid = Math.random().toString(36).slice(2, 10), resumeKey = `kaka-follow-on:${courseId}`, keepKey = `kaka-ink:${courseId}`;
  let tm = null, on = false, beat = null, pending = null, remote = null, myAt = 0, ink = null, inking = false, color = 0, bar = null;
  const write = data => setDoc(fRef, { ...data, sid, at: serverTimestamp() }, { merge: true }).catch(e => alert('학생 고정을 바꾸지 못했습니다: ' + e.message));
  const saveInk = (data, merge = true) => setDoc(iRef, { ...data, at: serverTimestamp() }, { merge }).catch(e => alert('필기를 저장하지 못했습니다: ' + e.message));
  const state = () => ({ on: true, lessonId, slide: D()?.index() || 0, total: D()?.total() || 0, blank: !D()?.el.querySelector('.kdeck__blank')?.hidden, timer: tm });
  const takenOver = d => { const at = d?.at?.toMillis?.(); return !!d && d.sid !== sid && !!at && !!myAt && at > myAt; };
  function paint() {
    const d = D(); if (!d) return;
    const other = !on && !!remote?.on && remote.sid !== sid && remote.lessonId === lessonId;
    d.el.querySelector('[data-a="follow"]')?.setAttribute('aria-pressed', String(on));
    let badge = d.el.querySelector('.kdeck__teacher');
    if (!badge) { badge = document.createElement('div'); badge.className = 'kdeck__teacher'; d.el.append(badge); }
    badge.hidden = !on && !other;
    badge.textContent = on ? '학생 화면 고정 중' : '다른 창에서 켠 학생 고정이 있습니다 — L 을 누르면 이 화면으로';
  }
  function stepDown() { on = false; clearInterval(beat); clearTimeout(pending); ss.del(resumeKey); paint(); }
  function setOn(v) {
    on = !!v; clearInterval(beat);
    let w = null;
    if (on) { write(state()); beat = setInterval(async () => { let d; try { d = (await getDocFromServer(fRef)).data(); } catch { return; } if (!on) return; if (takenOver(d)) return stepDown(); write(state()); }, HEARTBEAT_MS); ss.set(resumeKey, '1'); }
    else { clearTimeout(pending); ss.del(resumeKey); w = write({ on: false }); }
    paint();
    return w;
  }
  onSnapshot(fRef, snap => {
    remote = snap.exists() ? snap.data() : null;
    const at = remote?.at?.toMillis?.();
    if (remote?.sid === sid && at) myAt = Math.max(myAt, at);
    if (on && takenOver(remote)) stepDown();
    paint();
  }, e => console.warn('따라가기 듣기 실패', e?.message || e));

  // ── 필기 ──
  const mine = () => ink && ink.lessonId === lessonId;
  const render = () => drawSlides(D, ink, mine());
  let loadedInk; const inkReady = new Promise(r => { loadedInk = r; });
  onSnapshot(iRef, snap => { ink = snap.exists() ? snap.data() : null; loadedInk(); render(); }, () => loadedInk());
  inkReady.then(() => {
    if (ss.get(keepKey) !== lessonId || !mine()) { if (!mine() || Object.keys(ink?.slides || {}).length || ink?.scroll) saveInk({ lessonId, slides: {}, scroll: null }, false); }
    ss.set(keepKey, lessonId);
  });
  function addBar() {
    const d = D(); if (!d || d.el.querySelector('.kink-bar')) return;
    bar = document.createElement('div'); bar.className = 'kink-bar'; bar.hidden = !inking;
    bar.innerHTML = `${INK_COLORS.map((c, i) => `<button type="button" class="kink-c${c.alpha ? ' is-hl' : ''}" data-c="${i}" aria-pressed="${i === color}" aria-label="${c.name} (${i + 1})" title="${c.name} (${i + 1})" style="--c:${c.color}"></button>`).join('')}<span class="kink-sep"></span>
      <button type="button" data-k="undo" aria-label="이 장 마지막 획 지우기 (Z)" title="이 장 마지막 획 지우기 (Z)">${IC.undo}</button><button type="button" data-k="clear" aria-label="이 장 필기 다 지우기" title="이 장 필기 다 지우기">${IC.clear}</button><button type="button" data-k="done" aria-label="필기 끝 (D·Esc)" title="필기 끝 (D·Esc)">${IC.x}</button>`;
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.c) setColor(Number(b.dataset.c)); else if (b.dataset.k === 'undo') undo(); else if (b.dataset.k === 'clear') clearSlide(); else if (b.dataset.k === 'done') setInking(false); });
    d.el.append(bar);
  }
  function setColor(i) { color = i; bar?.querySelectorAll('.kink-c').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.c) === i))); }
  function setInking(v) {
    inking = !!v && !!D();
    D()?.el.classList.toggle('is-inking', inking);
    D()?.el.querySelector('[data-a="pen"]')?.setAttribute('aria-pressed', String(inking));
    if (bar) bar.hidden = !inking;
    if (!inking) { drawing?.el.remove(); drawing = null; pan = null; touches.clear(); }
  }
  const current = () => (mine() ? ink.slides?.[D()?.index()] || [] : []);
  const undo = () => { const l = current(); if (l.length) saveInk({ slides: { [D().index()]: arrayRemove(l[l.length - 1]) } }); };
  const clearSlide = () => { if (current().length) saveInk({ slides: { [D().index()]: [] } }); };

  let drawing = null, pan = null, lastPenAt = 0, lastTapAt = 0;
  const touches = new Map();
  const inStage = e => !!D() && e.target.closest?.('.kdeck__stage') && D().el.contains(e.target);
  const contentPoint = (inner, e) => { const r = inner.getBoundingClientRect(), sc = r.width / Math.max(inner.offsetWidth, 1); return [(e.clientX - r.left) / sc + inner.scrollLeft, (e.clientY - r.top) / sc + inner.scrollTop]; };
  const avg = () => { const v = [...touches.values()]; return [v.reduce((a, p) => a + p[0], 0) / v.length, v.reduce((a, p) => a + p[1], 0) / v.length]; };
  function startPan(inner) {
    const [x, y] = avg(), r = inner?.getBoundingClientRect();
    pan = { inner, x0: x, y0: y, x, y, dx: pan ? pan.dx + (pan.x - pan.x0) : 0, maxN: Math.max(pan?.maxN || 0, touches.size), t0: pan?.t0 || Date.now(), moved: !!pan?.moved, top: inner?.scrollTop || 0, scale: inner ? r.width / Math.max(inner.offsetWidth, 1) : 1 };
  }
  document.addEventListener('pointerdown', e => {
    if (!inking || e.button !== 0 || !inStage(e)) return;
    const k = D().index(), inner = k ? innerOf(D, k) : null;
    if (e.pointerType === 'touch') {
      e.preventDefault();
      if (drawing?.pen || Date.now() - lastPenAt < 400) return; // 펜 쓰는 중 손바닥
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size >= 2) { if (drawing) { drawing.el.remove(); drawing = null; } startPan(inner); return; }
      if (pan) return;
    }
    if (!inner || drawing) return; // 표지에는 안 씀
    e.preventDefault();
    const el = lineEl(color); layerOf(inner).append(el);
    drawing = { id: e.pointerId, pen: e.pointerType === 'pen', k, inner, el, pts: [contentPoint(inner, e)] };
    el.setAttribute('points', drawing.pts.map(p => p.join(',')).join(' '));
    try { e.target.setPointerCapture?.(e.pointerId); } catch { /* 무시 */ }
  }, true);
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (pan) { [pan.x, pan.y] = avg(); if (Math.hypot(pan.x - pan.x0, pan.y - pan.y0) > 15) pan.moved = true; if (pan.inner && pan.maxN < 3) pan.inner.scrollTop = pan.top - (pan.y - pan.y0) / pan.scale; return; }
    }
    if (!drawing || e.pointerId !== drawing.id) return;
    const p = contentPoint(drawing.inner, e), last = drawing.pts.at(-1);
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 2) return;
    drawing.pts.push(p); drawing.el.setAttribute('points', drawing.pts.map(q => q.join(',')).join(' '));
  }, true);
  function liftTouch(e) {
    if (!touches.delete(e.pointerId) || !pan) return false;
    if (touches.size) { startPan(pan.inner); return true; }
    const dx = pan.dx + (pan.x - pan.x0), dy = pan.y - pan.y0, p0 = pan; pan = null;
    if (e.type === 'pointerup' && p0.maxN === 2 && !p0.moved && Date.now() - p0.t0 < 350) { if (Date.now() - lastTapAt < 450) { lastTapAt = 0; undo(); } else lastTapAt = Date.now(); return true; }
    if (e.type === 'pointerup' && p0.maxN >= 3 && Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 2) D().go(D().index() + (dx < 0 ? 1 : -1));
    return true;
  }
  const finish = e => {
    if (e.pointerType === 'touch' && liftTouch(e)) return;
    if (!drawing || e.pointerId !== drawing.id) return;
    const { k, inner, pts, el, pen } = drawing; drawing = null;
    if (pen) lastPenAt = Date.now();
    if (pts.length === 1) pts.push([pts[0][0] + 0.5, pts[0][1] + 0.5]);
    const blocks = blocksOf(inner); if (!blocks.length) return el.remove();
    const b = blockAt(blocks, pts[0][1]), bl = blocks[b], w = Math.max(bl.offsetWidth, 1), h = Math.max(bl.offsetHeight, 1);
    const st = { i: Math.random().toString(36).slice(2, 9), c: color, b, n: blocks.length, p: pts.map(([x, y]) => `${Math.round((x - bl.offsetLeft) / w * 1000)},${Math.round((y - bl.offsetTop) / h * 1000)}`).join(' ') };
    saveInk({ lessonId, slides: { [k]: arrayUnion(st) } }).finally(() => setTimeout(() => el.remove(), 50));
  };
  document.addEventListener('pointerup', finish, true);
  document.addEventListener('pointercancel', finish, true);
  const swallow = e => { if (inking && inStage(e)) { e.preventDefault(); e.stopPropagation(); } };
  addEventListener('click', swallow, true);
  addEventListener('touchstart', e => { if (inking && inStage(e)) e.stopPropagation(); }, true);
  addEventListener('touchend', e => { if (inking && inStage(e)) e.stopPropagation(); }, true);
  addEventListener('keydown', e => {
    if (!D() || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const k = e.key; let used = true;
    if (k === 'l' || k === 'L') setOn(!on);
    else if (k === 'd' || k === 'D') setInking(!inking);
    else if (inking && k === 'Escape') setInking(false);
    else if (inking && /^[1-6]$/.test(k)) setColor(Number(k) - 1);
    else if (inking && (k === 'z' || k === 'Z')) undo();
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // 긴 장 스크롤 보내기(0.4초에 한 번까지)
  let scrollT = null;
  document.addEventListener('scroll', e => {
    const inner = e.target;
    if (!(inner instanceof Element) || !inner.matches('.kdeck .kslide.is-on > .kslide__in')) return;
    clearTimeout(scrollT);
    scrollT = setTimeout(() => { if (D() && innerOf(D, D().index()) === inner) saveInk({ lessonId, scroll: { s: D().index(), ...scrollAnchor(inner) } }); }, 400);
  }, true);
  let relay = null;
  const later = () => { clearTimeout(relay); relay = setTimeout(render, 80); };
  addEventListener('resize', later);
  // 같은 탭에서 고정 중에 새로고침했으면 다시 켠다
  if (ss.get(resumeKey)) setTimeout(() => setOn(true), 0);
  addEventListener('pagehide', () => { if (on) { ss.set(resumeKey, '1'); write({ on: false }); } });

  return {
    // 발표 화면을 새로 열 때마다(언어 바꾸기 포함) 부른다
    opened() { addBar(); setInking(inking); paint(); render(); const d = D(); d.el.addEventListener('load', later, true); d.el.addEventListener('toggle', later, true); },
    slide() { if (!on) return; clearTimeout(pending); pending = setTimeout(() => { if (on) write(state()); }, 250); },
    blank() { if (on) write(state()); },
    timer(t) { tm = t; if (on) write(state()); },
    action(a) { if (a === 'follow') setOn(!on); else if (a === 'pen') setInking(!inking); },
    // 발표를 끝낼 때: 고정 풀기·필기 지우기를 다 쓴 뒤에 돌아온다(바로 페이지를 떠나면 못 씀)
    closed(final) {
      if (!final) { bar = null; return Promise.resolve(); }
      setInking(false); bar = null; ss.del(keepKey);
      return Promise.all([on ? setOn(false) : null, ink && (ink.lessonId || Object.keys(ink.slides || {}).length) ? saveInk({ lessonId: '', slides: {}, scroll: null }, false) : null]);
    },
    isOn: () => on,
  };
}

/**
 * 학생(kakainfo.com /k/). courseIds 마다 고정 소식을 듣는다. 켜지면 open(lessonId, slide) 가 발표 화면(잠금)을 열어 돌려주고,
 * 꺼지면 close(lessonId).
 */
export function studentLive({ db, courseIds, open, close }) {
  let cur = null; // { courseId, lessonId, D, data, heardAt }
  const inks = {};
  let lastScroll = '';
  const active = d => !!d?.on && !!d.lessonId && Date.now() - (d._heard || 0) < STALE_MS;
  function drawInk() {
    if (!cur?.D) return;
    const ink = inks[cur.courseId], show = !!ink && ink.lessonId === cur.lessonId;
    drawSlides(() => cur.D, ink, show);
    const sc = show ? ink.scroll : null, key = sc ? JSON.stringify(sc) : '';
    if (sc && sc.s === cur.D.index() && key !== lastScroll) { const inner = innerOf(() => cur.D, sc.s); if (inner) { applyScroll(inner, sc); lastScroll = key; } }
  }
  let busy = Promise.resolve();
  const apply = (courseId, d) => { busy = busy.then(() => step(courseId, d)).catch(e => console.warn('따라가기 실패', e?.message || e)); };
  async function step(courseId, d) {
    if (!active(d)) {
      if (cur?.courseId === courseId) { const l = cur.lessonId; cur.D?.close(); cur = null; close?.(l); }
      return;
    }
    if (cur && cur.courseId !== courseId) return; // 다른 과목 고정이 이미 있음
    if (!cur || cur.lessonId !== d.lessonId || !cur.D?.el.isConnected) {
      cur?.D?.close();
      cur = { courseId, lessonId: d.lessonId, D: null };
      cur.D = await open(d.lessonId, d.slide || 0);
      if (!cur.D) { cur = null; return; } // 열 수 없는 차시(이 반에 안 열림 등)
      cur.D.setLocked(true);
      cur.D.el.addEventListener('load', () => drawInk(), true);
    }
    if (cur.D.index() !== d.slide) { lastScroll = ''; cur.D.go(d.slide || 0); }
    cur.D.setBlank(!!d.blank);
    cur.D.setTimer?.(d.timer);
    drawInk();
  }
  const last = {};
  for (const id of courseIds) {
    const fRef = doc(db, 'appSettings', `kaka_follow_${id}`);
    const take = snap => {
      const d = snap.exists() ? snap.data() : null;
      const at = d?.at?.toMillis?.() ?? 0;
      if (d) d._heard = d.on && Math.abs(Date.now() - at) < OLD_MS ? Date.now() : 0;
      last[id] = d; apply(id, d);
    };
    onSnapshot(fRef, take, e => console.warn('따라가기 듣기 실패', e?.message || e));
    const recheck = () => { if (document.visibilityState === 'visible') getDocFromServer(fRef).then(take).catch(() => {}); };
    document.addEventListener('visibilitychange', recheck); addEventListener('focus', recheck); addEventListener('online', recheck);
    onSnapshot(doc(db, 'appSettings', `kaka_ink_${id}`), snap => { inks[id] = snap.exists() ? snap.data() : null; if (cur?.courseId === id) drawInk(); }, () => {});
  }
  setInterval(() => { if (cur) apply(cur.courseId, last[cur.courseId]); }, 30 * 1000); // 소식이 끊기면 5분 뒤 저절로 풀림
  let relay = null;
  addEventListener('resize', () => { clearTimeout(relay); relay = setTimeout(drawInk, 80); });
  // 같은 고정을 지금 화면 설정(언어 등)으로 다시 연다
  const reload = () => { if (!cur) return; const id = cur.courseId; cur.D?.close(); cur.D = null; apply(id, last[id]); };
  return { redraw: drawInk, current: () => cur, reload };
}

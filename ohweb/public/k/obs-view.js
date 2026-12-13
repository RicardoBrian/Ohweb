// 관찰 기록 화면 본체 — 과목 [기록] › 관찰 기록(course.html 안), 폰의 obs.html, PC 따로 된 obs.html 이 같이 쓴다. PLATFORM-DESIGN §5.3·§8.21.
import { header, requireAdmin, esc, toast, db, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where, serverTimestamp,
  loadCourses, loadLessons, orderLessons, lastOpenFor, newId, loadNowClass, hm } from './k.js?v=1203';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1136';
import { classKey, classLabel, nv } from '../score-core.js';
import { DEFAULT_TAGS, termOf, dayOf, dayLabel, periodNow, seatLayout, obsText } from './obs-core.js?v=1';

const CSS = `.ob-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-4); }
  .ob-bar .k-select { height: var(--control); font-size: 14px; }
  .ob-sub { font: 400 13px/20px var(--font-sans); color: var(--ink-2); }
  .ob-band { margin: 0 0 var(--space-4); padding: 8px 12px; border-radius: var(--radius-md); background: var(--warn-soft); font: 500 14px/20px var(--font-sans); max-width: 560px; }
  .ob-band b { color: var(--warn); font-weight: 600; }
  .ob-cols { display: grid; grid-template-columns: minmax(0, 520px) minmax(0, 640px); gap: var(--space-6); align-items: start; }
  .ob-board .k-seats { --cols: 6; }
  .ob-board .k-seat { min-height: 52px; padding: 6px 8px; }
  .ob-board .k-seat__name { font-size: 13px; }
  .ob-board .k-seat__note { color: var(--ink-3); }
  .ob-board .k-seat.ob-none { border-color: var(--warn); }
  .ob-board .k-seat.ob-none .k-seat__note { color: var(--warn); }
  .ob-board .k-seat.ob-today .k-seat__note { color: var(--accent-ink); }
  .ob-rest { margin: var(--space-4) 0 var(--space-2); font: 500 13px/20px var(--font-sans); color: var(--ink-2); }
  .ob-foot { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: var(--space-3) 0 0; font: 400 13px/20px var(--font-sans); color: var(--ink-2); }
  .ob-panel { position: sticky; top: var(--space-4); }
  .ob-panel h2 { font: 600 18px/26px var(--font-sans); margin: 0 0 var(--space-3); display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .ob-tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 var(--space-3); }
  .ob-tags .k-btn[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent-ink); border-color: var(--accent); }
  .ob-panel .k-textarea { min-height: 72px; font: 400 16px/24px var(--font-sans); width: 100%; box-sizing: border-box; }
  .ob-auto { margin: var(--space-2) 0 var(--space-3); font: 400 13px/20px var(--font-sans); color: var(--ink-2); }
  .ob-auto label { display: inline-flex; align-items: center; gap: 6px; }
  .ob-acts { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin: 0 0 var(--space-5); }
  .ob-list { list-style: none; margin: 0; padding: 0; }
  .ob-list li { padding: var(--space-2) 0 var(--space-3); border-bottom: 1px solid var(--line); }
  .ob-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font: 400 13px/20px var(--font-sans); color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .ob-meta a { color: var(--ink); font-weight: 600; text-decoration: none; cursor: pointer; }
  .ob-meta .k-ibtn { width: 28px; height: 28px; }
  .ob-txt { margin: 2px 0 0; font: 400 15px/23px var(--font-sans); }
  .ob-txt .k-tag { margin-right: 4px; }
  .ob-day { margin: var(--space-4) 0 0; font: 600 14px/20px var(--font-sans); color: var(--ink-2); }
  .ob-day:first-child { margin-top: 0; }
  /* 폰: 머리글 없이 자리판이 바로. 학생을 누르면 아래에서 올라오는 판 */
  body.phone .ob-wrap { padding: calc(10px + env(safe-area-inset-top, 0px)) 12px calc(24px + env(safe-area-inset-bottom, 0px)); }
  body.phone .ob-top { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-3); }
  body.phone .ob-top .k-select { border: 0; background: transparent; font: 600 17px/24px var(--font-sans); padding-left: 0; height: 36px; max-width: 64vw; }
  body.phone .ob-top .sp { flex: 1; }
  body.phone .ob-cols { display: block; }
  body.phone .ob-band { max-width: none; }
  body.phone .ob-panel { position: fixed; top: auto; left: 0; right: 0; bottom: 0; z-index: 30; max-height: 82vh; overflow-y: auto; background: var(--surface); border-top: 1px solid var(--line);
    border-radius: 16px 16px 0 0; box-shadow: var(--shadow-pop); padding: 16px 16px calc(16px + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; }
  body.phone .ob-panel[hidden] { display: none; }
  @media (max-width: 1100px) { body:not(.phone) .ob-cols { grid-template-columns: minmax(0, 1fr); } body:not(.phone) .ob-panel { position: static; } }`;
let styled = false;
export async function mountObs(root, { params: P = new URLSearchParams(location.search), embedded = false, onUrl = null } = {}) {
  if (!styled) { document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`); styled = true; }
  const cleanups = [];
  const $ = sel => root.querySelector(sel) || document.createElement('div'); // 화면을 떠난 뒤 늦게 오는 그리기는 버린다
  const PHONE = !embedded && matchMedia('(max-width: 760px)').matches;
  const urlSync = o => { if (embedded) onUrl?.(o); else history.replaceState(null, '', '?' + new URLSearchParams({ ...(P.get('course') ? { course: P.get('course') } : {}), ...o })); };
  const hl = (sub, o) => embedded ? `course.html?id=${encodeURIComponent(P.get('course'))}#${sub}&${new URLSearchParams(o)}` : `${{ setuk: 'setuk', obs: 'obs', rec: 'record' }[sub]}.html?${new URLSearchParams(o)}`;
// 관찰 기록 — PLATFORM-DESIGN §5.3·§8.21. 폰이 주(머리글 없이 지금 반 자리판), PC가 보조(반별·학생별 목록, 고치기·지우기, 관찰 설정).
// 자리판은 저장한 자리 배치(seat_plans — 읽기만)의 마지막 것. 없으면 번호 순.
// 저장은 이 기기(localStorage obs_queue)에 먼저 두고 올린다 — 교실 와이파이가 약해도 잃지 않게. 다 올라가면 줄에서 지운다.
// 데이터: observations/{id}, 설정 observation_settings/main {tags, periods:[{id,name,start,end,classKeys}]} — 모두 선생님만.

const numOf = v => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const S = { key: '', classes: {}, order: [], settings: { tags: DEFAULT_TAGS, periods: [] }, plan: null, obs: [], lesson: null, course: null, period: null, sel: null, list: !PHONE, filter: null, editing: null, offline: false,
  flip: LS.get('obs_flip', LS.get('seats_flip', false)) };

// ── 기본 자료: 학생 명단·설정·과목. 못 불러오면 이 기기에 둔 마지막 것으로 ──
let courses = [];
try {
  const [stSnap, cfg, cs] = await Promise.all([getDocs(collection(db, 'students')), getDoc(doc(db, 'observation_settings', 'main')), loadCourses()]);
  stSnap.docs.forEach(d => {
    const x = d.data(); if (x.isTester || !x.schoolName || !nv(x.grade) || !nv(x.class)) return;
    const k = classKey(x.schoolName, x.grade, x.class);
    (S.classes[k] ||= { key: k, label: classLabel(x.schoolName, x.grade, x.class), school: x.schoolName.trim(), grade: numOf(x.grade), cls: numOf(x.class), students: [] }).students.push({ id: d.id, number: x.number ?? '', name: x.name || '' });
  });
  if (cfg.exists()) S.settings = { tags: cfg.data().tags?.length ? cfg.data().tags : DEFAULT_TAGS, periods: cfg.data().periods || [] };
  courses = cs.filter(c => c.status !== 'archived');
} catch (e) {
  const c = LS.get('obs_cache', null);
  if (!c) { root.innerHTML = `<p class="k-muted">불러오지 못했습니다: ${esc(e.message)}</p>`; throw e; }
  S.offline = true; S.classes = c.classes; S.settings = c.settings; courses = c.courses || [];
}
Object.values(S.classes).forEach(c => c.students.sort((a, b) => numOf(a.number) - numOf(b.number) || a.name.localeCompare(b.name)));
// 수업하는 반(진행 중인 과목의 반)을 먼저
const mine = new Set(courses.flatMap(c => (c.classes || []).map(x => classKey(c.schoolName, c.grade, x))));
S.order = Object.values(S.classes).sort((a, b) => (mine.has(b.key) - mine.has(a.key)) || a.school.localeCompare(b.school) || a.grade - b.grade || a.cls - b.cls).map(c => c.key);
// 지금 반(§8.26): 주소 ?class=(세특 링크) → 시간표의 지금 교시 반(수업일지) → 이 기기에서 마지막으로 연 반.
// 이 교시에 손으로 다른 반을 골랐으면(obs_pick) 그 반. 주소에는 반을 남기지 않는다(다시 열면 시간표대로).
const NOW = S.offline ? null : await loadNowClass(courses);
const nowKey = NOW ? classKey(NOW.course.schoolName, NOW.course.grade, NOW.cls) : '';
const slotId = NOW ? `${NOW.date}|${NOW.period}` : '';
const pick = LS.get('obs_pick', null);
// 과목 안(?course=, 과목 [기록] › 관찰 기록 §8.51, 넓은 화면): 과목 머리를 달고 그 과목 반 중에서 고른다
const crs = P.get('course') ? courses.find(c => c.id === P.get('course')) || null : null;
const crsKeys = crs ? (crs.classes || []).map(x => classKey(crs.schoolName, crs.grade, x)) : null;
const keyCands = [P.get('class'), pick && pick.slot === slotId ? pick.key : '', nowKey, LS.get('obs_class', ''), ...(crsKeys || []), S.order[0]];
S.key = (crsKeys && keyCands.find(k => k && S.classes[k] && crsKeys.includes(k))) || keyCands.find(k => k && S.classes[k]) || '';

const stu = id => S.classes[S.key]?.students.find(s => s.id === id);
const queue = () => LS.get('obs_queue', []);
const allObs = () => { const q = queue().filter(x => x.data.classKey === S.key).map(x => ({ id: x.id, ...x.data, pending: true })); const ids = new Set(q.map(x => x.id)); return [...q, ...S.obs.filter(o => !ids.has(o.id))].sort((a, b) => (b.at || 0) - (a.at || 0)); };
const timeOf = ms => new Date(ms).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });

async function loadClass() {
  const key = S.key; S.sel = null; S.filter = null; S.editing = null; S.plan = null; S.obs = []; S.lesson = null; S.course = null;
  LS.set('obs_class', key);
  S.period = periodNow(S.settings.periods, key);
  const cache = LS.get('obs_cache', {});
  try {
    const [plans, obs] = await Promise.all([getDocs(query(collection(db, 'seat_plans'), where('classKey', '==', key))), getDocs(query(collection(db, 'observations'), where('classKey', '==', key)))]);
    const ms = v => v?.toMillis?.() ?? (typeof v === 'number' ? v : 0);
    const p = plans.docs.map(d => d.data()).sort((a, b) => ms(b.createdAt) - ms(a.createdAt))[0];
    S.plan = p ? { room: p.room, seats: (p.seats || []).map(s => ({ no: s.no, sid: s.sid })), title: p.title || '' } : null;
    S.obs = obs.docs.map(d => ({ id: d.id, ...d.data() }));
    // 오늘 차시: 이 반을 듣는 과목에서 마지막으로 공개한 차시 → 차시·성취기준이 저절로 붙는다
    const c = (key === nowKey && NOW.course) || courses.find(c => (c.classes || []).some(x => classKey(c.schoolName, c.grade, x) === key));
    if (c) {
      const cls = c.classes.find(x => classKey(c.schoolName, c.grade, x) === key);
      const l = lastOpenFor(orderLessons(c, await loadLessons(c.id)), cls);
      S.course = { id: c.id, name: c.name };
      if (l) S.lesson = { id: l.id, no: l.no, name: l.name, standards: l.standards || [] };
    }
    S.offline = false;
    LS.set('obs_cache', { classes: S.classes, settings: S.settings, courses: courses.map(c => ({ id: c.id, name: c.name, schoolName: c.schoolName, grade: c.grade, classes: c.classes, status: c.status })),
      key, plan: S.plan, obs: S.obs.map(o => ({ ...o, createdAt: null, updatedAt: null })), lesson: S.lesson, course: S.course });
  } catch (e) {
    if (cache.key !== key) { toast('불러오지 못했습니다: ' + e.message); }
    else { S.offline = true; S.plan = cache.plan; S.obs = cache.obs || []; S.lesson = cache.lesson; S.course = cache.course; }
  }
  paint();
}

// ── 그리기 ──
if (!embedded) document.body.className = PHONE ? 'phone' : '';
root.innerHTML = PHONE
  ? `<main class="ob-wrap"><div class="ob-top"><select class="k-select" id="cls" aria-label="반"></select><span class="sp"></span><span id="q"></span>
      <button class="k-ibtn" id="list" data-tip="이 반 기록" aria-label="이 반 기록">${icon('history', 20)}</button></div>
      <div id="band"></div><div class="ob-sub" id="sub" style="margin:-6px 0 12px"></div><div class="ob-cols"><div class="ob-board" id="board"></div><section class="ob-panel" id="panel" hidden></section></div></main>`
  : `${crs ? '' : `<div class="k-page__head"><h1 class="t-display">관찰 기록</h1>
      <p class="k-muted" style="margin:0;max-width:640px">학생을 누르고 한 줄로 남깁니다. 폰에서 이 주소를 열면 머리글 없이 자리판만 나옵니다(홈 화면에 추가). 남긴 관찰은 세특 근거로 들어갑니다.</p></div>`}
      <div class="ob-bar"><select class="k-select" id="cls" aria-label="반"></select><span class="ob-sub" id="sub"></span><span id="q"></span><button class="k-btn k-btn--ghost" id="cfg">관찰 설정</button></div>
      <div id="band"></div><div class="ob-cols"><div class="ob-board" id="board"></div><section class="ob-panel" id="panel"></section></div>`;

function paintPicker() {
  const groups = {};
  S.order.forEach(k => { const c = S.classes[k], g = mine.has(k) ? '수업하는 반' : c.school; (groups[g] ||= []).push(c); });
  $('#cls').innerHTML = Object.entries(groups).map(([g, cs]) => `<optgroup label="${esc(g)}">${cs.map(c => `<option value="${esc(c.key)}" ${c.key === S.key ? 'selected' : ''}>${esc(g === '수업하는 반' ? c.label : `${c.grade}학년 ${c.cls}반`)}</option>`).join('')}</optgroup>`).join('') || '<option value="">학생 명단 없음</option>';
}
const inPeriod = o => S.period && o.periodId === S.period.id;
function paint() {
  const list = allObs(), today = dayOf(), studs = S.classes[S.key]?.students || [];
  const q = queue().length;
  $('#q').innerHTML = q ? `<span class="k-chip k-chip--warn">보낼 기록 ${q}</span>` : S.offline ? '<span class="k-chip k-chip--warn">연결 안 됨</span>' : '';
  $('#sub').textContent = [S.key === nowKey ? `${NOW.period}교시 ${hm(NOW.start)}~${hm(NOW.end)}` : '', S.lesson ? `${S.lesson.no} ${S.lesson.name}` : ''].filter(Boolean).join(' · ');
  const none = S.period ? studs.filter(s => !list.some(o => o.studentId === s.id && inPeriod(o))) : [];
  $('#band').innerHTML = S.period ? `<div class="ob-band" id="period"><b>${esc(S.period.name)} 관찰 기간</b> · ${esc(dayLabel(S.period.end))}까지 · ${none.length ? `아직 기록 없는 학생 ${none.length}명` : '모두 기록함'}</div>` : '';
  // 자리판
  const lay = seatLayout(S.plan, studs.map(s => s.id));
  const seat = sid => {
    const s = stu(sid); if (!s) return '<div class="k-seat is-empty"></div>';
    const mineObs = list.filter(o => o.studentId === sid), t = mineObs.filter(o => o.day === today).length;
    const miss = S.period && !mineObs.some(inPeriod);
    const note = miss ? '기록 없음' : t ? `오늘 ${t}` : mineObs.length ? `${mineObs.length}개` : '';
    return `<button class="k-seat ${miss ? 'ob-none' : t ? 'ob-today' : ''} ${S.sel === sid ? 'is-noted' : ''}" data-sid="${esc(sid)}"><span class="k-seat__no">${esc(s.number)}</span><span class="k-seat__name">${esc(s.name)}</span><span class="k-seat__note">${note}</span></button>`;
  };
  let html = '';
  if (lay.cols) {
    const rows = lay.cells.length / lay.cols, cells = [];
    for (let dr = 0; dr < rows; dr++) for (let dc = 0; dc < lay.cols; dc++) {
      const r = S.flip ? rows - 1 - dr : dr, c = S.flip ? lay.cols - 1 - dc : dc, x = lay.cells[r * lay.cols + c];
      cells.push(!x ? '<div class="k-seat is-empty" aria-hidden="true"></div>' : x.sid ? seat(x.sid) : '<div class="k-seat is-absent" aria-hidden="true"></div>');
    }
    const desk = '<div class="k-seats__desk">교탁</div>';
    html = `<div class="k-seats" style="--cols:${lay.cols}">${S.flip ? '' : desk}${cells.join('')}${S.flip ? `<div class="k-seats__desk" style="margin:8px 0 0">교탁</div>` : ''}</div>`;
    if (lay.rest.length) html += `<p class="ob-rest">자리 배치에 없는 학생</p><div class="k-seats" style="--cols:6">${lay.rest.map(seat).join('')}</div>`;
  } else html = studs.length ? `<div class="k-seats" style="--cols:6">${studs.map(s => seat(s.id)).join('')}</div>` : '<p class="k-muted">이 반 학생이 없습니다.</p>';
  const nToday = list.filter(o => o.day === today).length;
  html += `<div class="ob-foot"><span>오늘 남긴 관찰 ${nToday}개${S.plan ? '' : ' · 자리 배치를 저장하면 그 모양으로 보입니다'}</span>${lay.cols ? `<button class="k-btn k-btn--ghost k-btn--sm" id="flip">${S.flip ? '학생 시점으로' : '교사 시점으로'}</button>` : ''}</div>`;
  $('#board').innerHTML = html;
  paintPanel();
}

// 오른쪽(PC)·아래 판(폰): 학생을 골랐으면 한 줄 기록 + 그 학생 기록, 아니면 반 전체 기록
function row(o, withName) {
  const s = stu(o.studentId);
  if (S.editing === o.id) return `<li data-id="${esc(o.id)}"><div class="ob-tags">${tagBtns(o.tags || [])}</div><textarea class="k-textarea" data-edit aria-label="고칠 내용">${esc(o.text || '')}</textarea>
    <div class="ob-acts" style="margin:8px 0 0"><button class="k-btn k-btn--primary k-btn--sm" data-act="esave">저장</button><button class="k-btn k-btn--ghost k-btn--sm" data-act="ecancel">취소</button></div></li>`;
  return `<li data-id="${esc(o.id)}"><div class="ob-meta">${withName && s ? `<a data-act="pick" data-sid="${esc(s.id)}">${esc(s.number)}번 ${esc(s.name)}</a>` : ''}<span>${withName ? '' : esc(dayLabel(o.day)) + ' '}${esc(timeOf(o.at))}</span>
    ${o.lessonNo ? `<span>${esc(o.lessonNo)}차시</span>` : ''}${o.affective ? `<span class="k-chip k-chip--warn">${esc(o.affective)}</span>` : ''}${o.pending ? '<span class="k-chip k-chip--warn">보내는 중</span>' : ''}
    <button class="k-ibtn" data-act="edit" data-tip="고치기" aria-label="고치기">${icon('pencil', 16)}</button><button class="k-ibtn" data-act="del" data-tip="지우기" aria-label="지우기">${icon('trash', 16)}</button></div>
    <p class="ob-txt">${(o.tags || []).map(t => `<span class="k-tag">${esc(t)}</span>`).join('')}${esc(o.text || '')}</p></li>`;
}
const tagBtns = on => S.settings.tags.map(t => `<button type="button" class="k-btn k-btn--sm" data-tag="${esc(t)}" aria-pressed="${on.includes(t)}">${esc(t)}</button>`).join('');
function paintPanel() {
  const el = $('#panel'), list = allObs();
  if (PHONE) el.hidden = !S.sel && !S.list;
  if (S.sel) {
    const s = stu(S.sel), mineObs = list.filter(o => o.studentId === S.sel);
    const auto = [S.lesson && `${S.lesson.no} ${S.lesson.name}`, ...(S.lesson?.standards || []).map(x => `[${x}]`)].filter(Boolean).join(' · ');
    el.innerHTML = `<h2>${esc(s?.number)}번 ${esc(s?.name)} ${S.period && !mineObs.some(inPeriod) ? '<span class="k-chip k-chip--warn">기간 기록 없음</span>' : ''}
        <button class="k-ibtn" data-act="close" data-tip="닫기" aria-label="닫기" style="margin-left:auto">${icon('x', 18)}</button></h2>
      <div class="ob-tags" id="tags">${tagBtns([])}</div>
      <textarea class="k-textarea" id="txt" rows="2" placeholder="짧게 쓰거나 키보드의 마이크로 말하기" aria-label="관찰 한 줄"></textarea>
      <div class="ob-auto">${auto ? `저절로 붙음: ${esc(auto)}` : ''}${S.period ? `${auto ? '<br>' : ''}<label><input type="checkbox" id="aff" checked> ${esc(S.period.name)} 관찰로 묶기</label>` : ''}</div>
      <div class="ob-acts"><button class="k-btn k-btn--primary" data-act="save">저장</button><button class="k-btn k-btn--ghost k-btn--sm" data-act="next">다음 학생 →</button></div>
      <ul class="ob-list">${mineObs.map(o => row(o, false)).join('') || '<li class="k-muted" style="border:0">아직 기록이 없습니다.</li>'}</ul>`;
    return;
  }
  if (!S.list) { el.innerHTML = ''; return; }
  const days = {}; list.forEach(o => (days[o.day] ||= []).push(o));
  el.innerHTML = `<h2>${esc(S.classes[S.key]?.label || '')} 기록 ${list.length}개${PHONE ? `<button class="k-ibtn" data-act="close" data-tip="닫기" aria-label="닫기" style="margin-left:auto">${icon('x', 18)}</button>` : ''}</h2>
    ${Object.entries(days).map(([d, os]) => `<p class="ob-day">${esc(dayLabel(d))}${d === dayOf() ? ' · 오늘' : ''}</p><ul class="ob-list">${os.map(o => row(o, true)).join('')}</ul>`).join('') || '<p class="k-muted">아직 기록이 없습니다. 자리판에서 학생을 누르세요.</p>'}`;
}

// ── 저장: 이 기기 줄에 넣고 올린다 ──
let flushing = false;
async function flush() {
  if (flushing) return; flushing = true;
  try {
    for (const item of queue()) {
      await setDoc(doc(db, 'observations', item.id), { ...item.data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      LS.set('obs_queue', queue().filter(x => x.id !== item.id));
      if (item.data.classKey === S.key && !S.obs.some(o => o.id === item.id)) S.obs.push({ id: item.id, ...item.data });
      S.offline = false;
    }
  } catch (e) { console.warn('관찰 올리기 실패 — 나중에 다시', e); }
  finally { flushing = false; paint(); }
}
addEventListener('online', flush);
const flushTimer = setInterval(() => { if (queue().length) flush(); }, 20000);
cleanups.push(() => removeEventListener('online', flush), () => clearInterval(flushTimer));

function saveNew() {
  const tags = [...document.querySelectorAll('#tags [aria-pressed="true"]')].map(b => b.dataset.tag), text = $('#txt').value.trim();
  if (!tags.length && !text) { toast('빠른 문구를 고르거나 한 줄 쓰세요'); return false; }
  const at = Date.now(), aff = S.period && $('#aff')?.checked;
  const data = { studentId: S.sel, classKey: S.key, term: termOf(at), day: dayOf(at), at, tags, text, by: PHONE ? 'phone' : 'pc',
    courseId: S.course?.id || null, subject: S.course?.name || null, lessonId: S.lesson?.id || null, lessonNo: S.lesson?.no || null, lessonName: S.lesson?.name || null,
    standards: S.lesson?.standards || [], periodId: aff ? S.period.id : null, affective: aff ? S.period.name : null };
  const id = doc(collection(db, 'observations')).id;
  LS.set('obs_queue', [...queue(), { id, data }]);
  toast(`${stu(S.sel)?.name || ''} 관찰을 남겼습니다`);
  flush();
  return true;
}

const onClick = async e => {
  const t = e.target;
  if (t.closest('#flip')) { S.flip = !S.flip; LS.set('obs_flip', S.flip); paint(); return; }
  if (t.closest('#list')) { S.list = !S.list; S.sel = null; paint(); return; }
  if (t.closest('#cfg')) { settings(); return; }
  const seatB = t.closest('.k-seat[data-sid]');
  if (seatB) { S.sel = S.sel === seatB.dataset.sid && !PHONE ? null : seatB.dataset.sid; S.editing = null; paint(); if (S.sel && !PHONE) $('#txt')?.focus(); return; }
  const tag = t.closest('[data-tag]'); if (tag) { tag.setAttribute('aria-pressed', tag.getAttribute('aria-pressed') !== 'true'); return; }
  const b = t.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, li = b.closest('li[data-id]'), o = li && allObs().find(x => x.id === li.dataset.id);
  if (act === 'close') { S.sel = null; if (PHONE) S.list = false; paint(); }
  if (act === 'pick') { S.sel = b.dataset.sid; paint(); }
  if (act === 'save' || act === 'next') {
    const typed = [...document.querySelectorAll('#tags [aria-pressed="true"]')].length || $('#txt').value.trim();
    if (act === 'save' && !saveNew()) return;
    if (act === 'next' && typed && !saveNew()) return;
    if (act === 'next') { const l = S.classes[S.key].students, i = l.findIndex(s => s.id === S.sel); S.sel = l[i + 1]?.id || null; }
    else if (PHONE) S.sel = null;
    paint();
  }
  if (act === 'edit') { S.editing = o.id; paintPanel(); }
  if (act === 'ecancel') { S.editing = null; paintPanel(); }
  if (act === 'esave') {
    const tags = [...li.querySelectorAll('[aria-pressed="true"]')].map(x => x.dataset.tag), text = li.querySelector('[data-edit]').value.trim();
    if (!tags.length && !text) { toast('비우려면 지우기를 누르세요'); return; }
    try {
      if (o.pending) LS.set('obs_queue', queue().map(x => x.id === o.id ? { ...x, data: { ...x.data, tags, text } } : x));
      else { await updateDoc(doc(db, 'observations', o.id), { tags, text, updatedAt: serverTimestamp() }); Object.assign(S.obs.find(x => x.id === o.id), { tags, text }); }
      S.editing = null; toast('고쳤습니다'); paint();
    } catch (err) { toast('고치지 못했습니다: ' + err.message); }
  }
  if (act === 'del') {
    if (!confirm(`이 관찰을 지울까요?\n${obsText(o)}`)) return;
    try {
      if (o.pending) LS.set('obs_queue', queue().filter(x => x.id !== o.id));
      else { await deleteDoc(doc(db, 'observations', o.id)); S.obs = S.obs.filter(x => x.id !== o.id); }
      toast('지웠습니다'); paint();
    } catch (err) { toast('지우지 못했습니다: ' + err.message); }
  }
};
document.addEventListener('click', onClick);
const onChange = e => { if (e.target.id === 'cls') { S.key = e.target.value; if (slotId) LS.set('obs_pick', { slot: slotId, key: S.key }); loadClass(); } };
document.addEventListener('change', onChange);
cleanups.push(() => document.removeEventListener('click', onClick), () => document.removeEventListener('change', onChange));

// ── 관찰 설정: 빠른 문구, 관찰 기간(정의적 능력 평가 시기) ──
function settings() {
  const opts = S.order.filter(k => mine.has(k)).length ? S.order.filter(k => mine.has(k)) : S.order;
  const pRow = p => `<fieldset class="ob-p" data-id="${esc(p.id)}" style="border:0;border-top:1px solid var(--line);margin:0;padding:12px 0;display:grid;gap:8px">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input class="k-input" name="name" value="${esc(p.name)}" placeholder="예: 인공지능 윤리" style="flex:1;min-width:160px" aria-label="평가 요소">
        <input class="k-input" type="date" name="start" value="${esc(p.start)}" aria-label="시작"> ~ <input class="k-input" type="date" name="end" value="${esc(p.end)}" aria-label="끝">
        <button type="button" class="k-ibtn" data-x-p data-tip="이 기간 지우기" aria-label="이 기간 지우기">${icon('trash', 16)}</button></div>
      <div style="display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13px"><span class="k-muted">반(안 고르면 모든 반)</span>${opts.map(k => `<label><input type="checkbox" name="ck" value="${esc(k)}" ${(p.classKeys || []).includes(k) ? 'checked' : ''}> ${esc(S.classes[k].label)}</label>`).join('')}</div></fieldset>`;
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:16px;background:rgba(20,24,22,.32)';
  wrap.innerHTML = `<form class="k-dialog" role="dialog" aria-modal="true" style="max-width:640px;width:100%;max-height:90vh;overflow:auto"><h2 class="k-dialog__title">관찰 설정</h2>
    <label class="k-field"><span class="k-label">빠른 문구</span><textarea class="k-textarea" name="tags" rows="4">${esc(S.settings.tags.join('\n'))}</textarea><span class="k-hint">한 줄에 하나. 학생을 누르면 이 순서로 나옵니다.</span></label>
    <p class="k-label" style="margin:16px 0 4px">관찰 기간(정의적 능력 평가)</p><p class="k-hint" style="margin:0 0 4px">이 기간에는 자리판 맨 위에 띠가 붙고, 아직 기록 없는 학생이 표시됩니다. 그때 남긴 관찰은 이 평가 요소로 묶입니다.</p>
    <div id="ps">${S.settings.periods.map(pRow).join('')}</div><button type="button" class="k-btn k-btn--ghost k-btn--sm" id="padd">${icon('plus', 14)} 기간 더하기</button>
    <div class="k-dialog__actions"><button type="button" class="k-btn k-btn--ghost" data-x>닫기</button><button class="k-btn k-btn--primary">저장</button></div></form>`;
  document.body.append(wrap);
  wrap.addEventListener('click', e => {
    if (e.target === wrap || e.target.closest('[data-x]')) wrap.remove();
    if (e.target.closest('#padd')) wrap.querySelector('#ps').insertAdjacentHTML('beforeend', pRow({ id: newId(), name: '', start: dayOf(), end: dayOf(Date.now() + 14 * 864e5), classKeys: [] }));
    if (e.target.closest('[data-x-p]')) e.target.closest('.ob-p').remove();
  });
  wrap.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const tags = [...new Set(e.target.tags.value.split('\n').map(x => x.trim()).filter(Boolean))];
    const periods = [...wrap.querySelectorAll('.ob-p')].map(f => ({ id: f.dataset.id, name: f.querySelector('[name=name]').value.trim(), start: f.querySelector('[name=start]').value, end: f.querySelector('[name=end]').value,
      classKeys: [...f.querySelectorAll('[name=ck]:checked')].map(x => x.value) })).filter(p => p.name && p.start && p.end);
    if (periods.some(p => p.start > p.end)) { toast('끝 날짜가 시작보다 앞입니다'); return; }
    try {
      await setDoc(doc(db, 'observation_settings', 'main'), { tags: tags.length ? tags : DEFAULT_TAGS, periods, updatedAt: serverTimestamp() });
      S.settings = { tags: tags.length ? tags : DEFAULT_TAGS, periods }; S.period = periodNow(periods, S.key);
      wrap.remove(); toast('저장했습니다'); paint();
    } catch (err) { toast('저장 실패: ' + err.message); }
  };
}

paintPicker();
if (S.key) await loadClass(); else paint();
if (P.get('stu') && stu(P.get('stu'))) { S.sel = P.get('stu'); paint(); }
flush();
  return () => cleanups.forEach(f => f());
}

// kaká 선생님 화면 공통 — 로그인 확인, 머리글, 알림, 대화창, 과목 자료 읽기·쓰기.
// 자료 구조: PLATFORM-DESIGN.md §8 (courses, course_lessons). 스타일: kakainfo.com/kaka/kaka.css
import { db, auth } from '../firebase-config.js';
import { googleSignIn } from '../login.js';
import {
  collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc, query, where, serverTimestamp, writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

export { db, collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc, query, where, serverTimestamp, writeBatch };

const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
export const $ = (s, el = document) => el.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const nv = v => String(v ?? '').replace(/학년|반/g, '').trim();
// 화면 안에서 불러올 때 쓰는 스켈레톤 줄
export const skel = (n = 4) => `<div class="sk-list" aria-busy="true">${'<div class="sk-item"><span class="sk" style="height:14px;margin-top:4px"></span><div><span class="sk" style="width:55%;height:18px"></span><span class="sk" style="width:35%;height:12px;margin-top:8px"></span></div></div>'.repeat(n)}</div>`;
export const chip = (cls, text) => `<span class="k-chip ${cls ? 'k-chip--' + cls : ''}">${esc(text)}</span>`;
import { LOGO_SVG } from 'https://kakainfo.com/kaka/logo.js?v=1128';
import { initDb } from 'https://kakainfo.com/kaka/db.js?v=1'; // 데이터 통로(§9.3) — 이 origin 의 로그인으로 연결
initDb({ db, auth });
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1202';
import { COMCI, nowSlot, courseFor, periodTimes } from './now-class.js?v=1';
export { nowSlot, courseFor, periodTimes, hm } from './now-class.js?v=1';

// 로그인: 선생님 계정이 아니면 로그인 버튼만 보여 주고 멈춘다.
export function requireAdmin() {
  return new Promise(resolve => {
    onAuthStateChanged(auth, user => {
      if (user && user.email === ADMIN_EMAIL && user.emailVerified) { resolve(user); return; }
      document.body.innerHTML = header('') + `<main class="k-page"><div class="k-page__head"><h1 class="t-display">선생님 로그인</h1>
        <p class="k-muted" style="margin:0">${user ? esc(user.email) + ' 계정은 선생님 계정이 아닙니다.' : '구글 계정으로 로그인하세요.'}</p></div>
        <button class="k-btn k-btn--primary" id="login">구글로 로그인</button></main>`;
      $('#login').onclick = () => googleSignIn().catch(e => toast('로그인하지 못했습니다: ' + e.code));
    });
  });
}

// 머리글(PLATFORM-DESIGN §7.3, 2026-12-02 다시 짬): 오늘 · [쓰는 과목마다 탭] · 도구 | 질문(받은 편지함) · 관리(톱니).
// 과목에 딸린 화면(차시·평가·채점·학생·기록장·세특·관찰)은 그 과목 탭에, 과목을 가로지르는 것만 맨 위에.
// 과목 탭은 지난번 목록(localStorage)으로 바로 그리고, 화면이 뜬 뒤 한 번 새로 읽어 고친다. 질문은 안 읽은 게 있으면 겨자 점.
const NAV_KEY = 'k_nav_courses', NAV_MAX = 5;
const nav = { cur: '', cid: '', courses: (() => { try { return JSON.parse(localStorage.getItem(NAV_KEY)) || []; } catch { return []; } })(), qna: 0, fetched: false, asked: false, base: '' };
export function rememberCourses(list) {
  // 탭 이름 = 과목 이름만(학년마다 과목이 달라서, 사용자 2026-12-02). 같은 이름이 둘 이상일 때만 학년을 붙인다.
  const act = list.filter(c => c.status !== 'archived'), dup = n => act.filter(c => c.name === n).length > 1;
  nav.courses = act.map(c => ({ id: c.id, label: dup(c.name) ? courseLabel(c) : c.name }));
  try { localStorage.setItem(NAV_KEY, JSON.stringify(nav.courses)); } catch {}
  paintNav();
}
function navInner() {
  const a = (h, n, on) => `<a href="${nav.base}${h}" style="white-space:nowrap"${on ? ' aria-current="page"' : ''}>${esc(n)}</a>`;
  const cs = nav.courses, many = cs.length > NAV_MAX;
  const shown = many ? cs.slice(0, NAV_MAX - 1) : cs;
  const curC = nav.cur === 'course' && nav.cid;
  // 넘치면 마지막 자리 = 고른 과목(안 보이는 과목일 때) 또는 [과목 더] → 관리의 과목 목록
  const extra = many ? (curC && !shown.some(c => c.id === curC) && cs.find(c => c.id === curC)
    ? a(`course.html?id=${encodeURIComponent(curC)}`, cs.find(c => c.id === curC).label, true) : a('manage.html#courses', '과목 더', false)) : '';
  return a('index.html', '오늘', nav.cur === 'today')
    + shown.map(c => a(`course.html?id=${encodeURIComponent(c.id)}`, c.label, curC === c.id)).join('') + extra
    + a('tools.html', '도구', nav.cur === 'tools');
}
function navEnd() {
  const ib = (h, ic, tip, on, dot = '') => `<a class="k-ibtn" href="${nav.base}${h}" data-tip="${tip}" aria-label="${tip}"${on ? ' aria-current="page" style="background:var(--surface-2);color:var(--ink)"' : ''}>${icon(ic, 20)}${dot}</a>`;
  const dot = nav.qna ? '<span style="position:absolute;top:6px;right:6px;width:8px;height:8px;border-radius:50%;background:var(--warn)"></span>' : '';
  return ib('qna.html', 'message', nav.qna ? `질문 ${nav.qna}` : '질문', nav.cur === 'qna', dot)
    + ib('manage.html', 'gear', '관리', nav.cur === 'manage')
    + '<span class="k-avatar" aria-label="오범석">오</span>';
}
function paintNav() {
  const n = document.querySelector('.k-header .k-nav'), e = document.querySelector('.k-header .k-header__end');
  if (n) n.innerHTML = navInner();
  if (e) e.innerHTML = navEnd();
}
async function fetchNav() {
  if (nav.asked) return; nav.asked = true;
  const [cs, q] = await Promise.all([
    nav.fetched ? null : getDocs(collection(db, 'courses')).then(s => s.docs.map(d => ({ id: d.id, ...d.data() }))).catch(() => null),
    getDocs(query(collection(db, 'qna_threads'), where('unreadByAdmin', '==', true))).then(s => s.size).catch(() => 0),
  ]);
  nav.qna = q;
  if (cs && !nav.fetched) { nav.fetched = true; rememberCourses(sortCourses(cs)); } else paintNav();
}
// 과목 안 화면이 과목을 늦게 알게 되면(차시·평가에서 과목을 읽은 뒤) 그 과목 탭에 불을 켠다.
export function markCourse(id) { nav.cur = 'course'; nav.cid = id || ''; paintNav(); }
// base: k/ 밖 화면(시험 관리 admin.html·자리 배치 seats.html)은 'k/'를 붙여 부른다.
export function header(current, courseId = '', base = '') {
  nav.cur = current; if (courseId) nav.cid = courseId; nav.base = base;
  setTimeout(fetchNav, 0);
  return `<header class="k-header"><a class="k-logo" href="${base}index.html" aria-label="kaká 오늘">${LOGO_SVG}</a>
  <nav class="k-nav" style="min-width:0;overflow-x:auto;scrollbar-width:none">${navInner()}</nav><div class="k-header__end" style="flex-shrink:0">${navEnd()}</div></header>`;
}

export function toast(msg) {
  let t = $('#k-toast');
  if (!t) { t = document.createElement('div'); t.id = 'k-toast'; t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:50'; document.body.append(t); }
  t.innerHTML = `<div class="k-toast" role="status">${esc(msg)}</div>`; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2800);
}

// 대화창: fields = [{key, label, value, hint, type}] → 저장 누르면 값 객체, 닫으면 null
export function dialog({ title, body = '', fields = [], ok = '저장', danger = false, extra = '' }) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:16px;background:rgba(20,24,22,.32)';
    wrap.innerHTML = `<form class="k-dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 class="k-dialog__title" id="dlg-t">${esc(title)}</h2>
      ${body ? `<p class="k-dialog__body">${body}</p>` : ''}
      ${fields.map(f => `<label class="k-field"><span class="k-label">${esc(f.label)}</span>
        <input class="k-input" name="${f.key}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} autocomplete="off">
        ${f.hint ? `<span class="k-hint">${esc(f.hint)}</span>` : ''}</label>`).join('')}${extra}
      <div class="k-dialog__actions"><button type="button" class="k-btn k-btn--ghost" data-x>닫기</button><button class="k-btn ${danger ? 'k-btn--danger' : 'k-btn--primary'}">${esc(ok)}</button></div></form>`;
    const close = v => { wrap.remove(); resolve(v); };
    wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-x]')) close(null); });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(null); });
    wrap.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      close(Object.fromEntries(new FormData(e.target).entries()));
    });
    document.body.append(wrap);
    (wrap.querySelector('input') || wrap.querySelector('button:last-child')).focus();
  });
}

// 이름 번역: 한국어 → 중국어·러시아어·영어. 실패한 언어는 비워 둔다(나중에 다시 저장하면 채워진다).
export async function translateName(ko) {
  const out = { zh: '', ru: '', en: '' };
  if (!ko) return out;
  await Promise.allSettled([['zh', 'zh-cn'], ['ru', 'ru'], ['en', 'en']].map(async ([k, code]) => {
    const res = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [ko], targetLang: code, sourceLang: 'ko' }) });
    const d = await res.json();
    if (d.translations?.[0]?.text) out[k] = d.translations[0].text;
  }));
  return out;
}

// ── 과목 자료 ──
export const newId = () => Math.random().toString(36).slice(2, 10);
export const classLabel = c => `${nv(c)}반`;
export const courseLabel = c => `${c.grade ? nv(c.grade) + '학년 ' : ''}${c.name}`;
export const termLabel = c => `${c.year}학년도 ${c.semester}학기`;

const sortCourses = list => list.sort((a, b) => (b.year - a.year) || (b.semester - a.semester) || nv(a.grade).localeCompare(nv(b.grade)) || a.name.localeCompare(b.name));
export async function loadCourses() {
  const snap = await getDocs(collection(db, 'courses'));
  const list = sortCourses(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  nav.fetched = true; rememberCourses(list); // 머리글 과목 탭도 같이 고친다(한 번 더 읽지 않게)
  return list;
}
export async function loadLessons(courseId) {
  const snap = await getDocs(query(collection(db, 'course_lessons'), where('courseId', '==', courseId)));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
// 단원 순서 → 단원 안 순서로 줄 세우고 차시 번호(no)를 '단원-차시'(예: 2-1)로 붙인다(§8.25). 단원이 지워진 차시는 맨 뒤, 번호는 '-N'.
// 수업일지(ohlog/public/app.js kakaPlan)·학생 서버(ohinfo/functions/api/lesson.js)도 같은 방식으로 센다.
export function orderLessons(course, lessons) {
  const uIdx = Object.fromEntries((course.units || []).map((u, i) => [u.id, i]));
  const list = [...lessons].sort((a, b) => ((uIdx[a.unitId] ?? 1e9) - (uIdx[b.unitId] ?? 1e9)) || (a.order - b.order));
  const seen = {};
  list.forEach(l => { const u = uIdx[l.unitId]; seen[u] = (seen[u] || 0) + 1; l.no = `${u == null ? '' : u + 1}-${seen[u]}`; });
  return list;
}
// 차시 이름 앞에 손으로 붙인 번호(1. / 3) / 2차시 / ① / (4))를 떼어 낸 이름. 날짜(11/4)는 뜻이 있어 그대로 둔다.
export const stripLessonNo = name => String(name || '').replace(/^\s*(?:\d+\s*차시\s*[:.)\-]?|\(\d+\)|\d+\s*[.)](?!\d)|[①-⑳⓪])\s*/, '').trim() || String(name || '');
// 수업일지(classnote.gwansan.com, ohlog) — 같은 Google 계정이라 같은 uid 로 내 일지를 읽는다(§8.25). 일지 앱을 안 쓰면 null.
export async function loadClassLogs() {
  try {
    const uid = auth.currentUser?.uid; if (!uid) return null;
    const p = await getDoc(doc(db, 'classlog_users', uid));
    if (!p.exists()) return null;
    const logs = (await getDocs(collection(db, 'classlog_users', uid, 'logs'))).docs.map(d => ({ id: d.id, ...d.data() }));
    return { school: p.data().schoolName || '', logs };
  } catch { return null; }
}
// 지금 수업하는 반(§8.26): 수업일지 계정(classlog_users)의 학교·컴시간 교사 번호로 이번 주 시간표를 받아(2시간 이 기기에 둠)
// 지금 교시 수업 → kaká 과목·반. 수업일지를 안 쓰거나, 쉬는 시간·수업 없음·못 받으면 null(그때는 화면마다 지금처럼).
// 시간표(이 기기에 2시간 둠). 수업일지를 안 쓰거나 못 받으면 null.
async function loadTimetable(ms = Date.now()) {
  const uid = auth.currentUser?.uid; if (!uid) return null;
  const p = await getDoc(doc(db, 'classlog_users', uid));
  const { schoolCode, teacherId, schoolName } = p.exists() ? p.data() : {};
  if (!schoolCode || !teacherId) return null;
  const KEY = 'kaka_tt', id = `${schoolCode}:${teacherId}`, today = new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
  let tt = null; try { tt = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
  if (!tt || tt.id !== id || ms - tt.at > 2 * 3600000 || !tt.lessons.some(l => l.date >= today)) {
    try {
      const r = await fetch(`${COMCI}?code=${encodeURIComponent(schoolCode)}&teacher=${encodeURIComponent(teacherId)}`, { signal: AbortSignal.timeout(4000) });
      const d = await r.json();
      if (r.ok && d.lessons) {
        tt = { id, at: ms, times: d.times || [], lessons: d.lessons.map(l => ({ date: l.date, period: l.period, grade: l.grade, class: l.class, subjectName: l.subjectName })) };
        try { localStorage.setItem(KEY, JSON.stringify(tt)); } catch {}
      }
    } catch {}
  }
  return tt && tt.id === id ? { tt, schoolName, today } : null;
}
export async function loadNowClass(courses, ms = Date.now()) {
  try {
    const t = await loadTimetable(ms); if (!t) return null;
    const slot = nowSlot(t.tt.lessons, t.tt.times, ms);
    const m = courseFor(courses, t.schoolName, slot);
    return m ? { ...slot, ...m } : null;
  } catch { return null; }
}
// 오늘 내 수업 전부(교시 순) — 오늘 화면 왼쪽 단. { period, start, end, grade, class, subjectName, course?, cls?, now, past }.
// 시간표를 못 받으면 null, 오늘 수업이 없으면 [].
export async function loadToday(courses, ms = Date.now()) {
  try {
    const t = await loadTimetable(ms); if (!t) return null;
    const pt = periodTimes(t.tt.times), d = new Date(ms + 9 * 3600000), min = d.getUTCHours() * 60 + d.getUTCMinutes();
    return t.tt.lessons.filter(l => l.date === t.today).sort((a, b) => a.period - b.period).map(l => {
      const tm = pt.find(x => x.p === l.period);
      const slot = { grade: l.grade, class: l.class, period: l.period, subjectName: l.subjectName || '', start: tm?.start, end: tm?.end };
      return { ...slot, ...(courseFor(courses, t.schoolName, slot) || {}), now: !!tm && min >= tm.start - 5 && min < tm.end, past: !!tm && min >= tm.end };
    });
  } catch { return null; }
}
// 그 과목 반의 가장 최근(오늘까지) 일지. 학교·학년·반이 같은 것만.
export function lastLogFor(cl, course, cls, today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })) {
  if (!cl || (cl.school && course.schoolName !== cl.school)) return null;
  return cl.logs.filter(l => String(l.grade) === nv(course.grade) && String(l.cls) === nv(cls) && l.date <= today && l.status !== 'cancel' && (l.unit || l.content))
    .sort((a, b) => (b.date + String(b.period).padStart(2, '0')).localeCompare(a.date + String(a.period).padStart(2, '0')))[0] || null;
}
// 반마다 다음에 공개할 차시 = 순서대로 봤을 때 그 반에 아직 안 연 첫 차시
export function nextFor(ordered, cls) {
  return ordered.find(l => !(l.openTo || []).includes(cls)) || null;
}
export function lastOpenFor(ordered, cls) {
  return [...ordered].reverse().find(l => (l.openTo || []).includes(cls)) || null;
}

// 실시간 자막은 따로 연 화면 k/caption.html 에서만(2026-12-01: 화면을 옮기면 끊겨서 화면마다 띄우던 [자막] 단추를 뺌).

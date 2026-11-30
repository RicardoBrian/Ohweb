// 학생 수업 화면(k/)이 같이 쓰는 것: 세션, /api/lesson 부르기, 언어, 글자 이스케이프.
import { loadSession, verifyStudentAuth, authReady, clearSession } from '/session.js';
import '/exam-lock.js'; // 시험 시간이면 시험 화면으로(§8.32)
import '/k/back.js'; // 도구 화면 왼쪽 아래 [돌아가기](§8.36)

export const LOGIN = '/index.html';
export let session = loadSession();
// 로그인 뒤 이 주소로 돌아온다(노션 링크·즐겨찾기의 #lesson= 차시) — index.html takeRedirect
if (!session) { try { sessionStorage.setItem('ohinfo_redirect', location.href); } catch {} location.replace(LOGIN); throw new Error('no session'); }
verifyStudentAuth(session, { redirectTo: LOGIN }).then(s => { if (s) session = s; });

const LANG_KEY = 'ohinfo_lang';
export const getLang = dict => { try { const l = localStorage.getItem(LANG_KEY); return dict[l] ? l : 'ko'; } catch { return 'ko'; } };
export const setLang = l => { try { localStorage.setItem(LANG_KEY, l); } catch {} };

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const nameIn = (o, lang) => (lang !== 'ko' && o?.i18n?.[lang]) || o?.name || '';
export const stuNo = s => s.isMaster ? 'T' : `${s.grade || ''}${String(s.class || '').padStart(2, '0')}${String(s.number || '').padStart(2, '0')}`;

export async function api(action, extra = {}) {
  await authReady();
  const { auth } = await import('/firebase-config.js');
  if (!auth.currentUser) { clearSession(); location.replace(LOGIN); throw new Error('logout'); }
  const res = await fetch('/api/lesson', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, idToken: await auth.currentUser.getIdToken(), studentDocId: session.id, ...extra }) });
  const d = await res.json().catch(() => ({ error: 'HTTP ' + res.status }));
  if (d.relogin) { clearSession(); location.replace(LOGIN); throw new Error('relogin'); }
  return d;
}

export function logout() {
  clearSession();
  import('/firebase-config.js').then(({ auth }) => auth.signOut()).finally(() => location.replace(LOGIN));
}

// ── 머리글 오른쪽 프로필(§8.33) ──
// 화면마다 머리글을 따로 그리므로, 그려진 .k-avatar(학번)를 여기서 프로필 단추로 바꾼다:
// 사진이 있으면 사진, 없으면 학번. 누르면 [내 정보]·[로그아웃]. 언어 고르기에는 언어만 둔다.
// 질문하기는 오른쪽 아래 단추 → 작은 창(/k/qna.html?pop=1). 수업 안에 끼워 넣은 화면(iframe)에는 안 띄운다.
const UM = {
  ko: { me: '내 정보', logout: '로그아웃', qna: '선생님께 질문', close: '닫기' },
  zh: { me: '我的信息', logout: '退出登录', qna: '向老师提问', close: '关闭' },
  ru: { me: 'Мой профиль', logout: 'Выйти', qna: 'Вопрос учителю', close: 'Закрыть' },
  en: { me: 'My info', logout: 'Log out', qna: 'Ask your teacher', close: 'Close' },
};
const um = () => UM[getLang(UM)];
const inFrame = (() => { try { return window.top !== window; } catch { return true; } })();
const isPop = new URLSearchParams(location.search).has('pop');
if (isPop) document.documentElement.classList.add('k-pop');
const photoOk = u => /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(u || '') || /^https:\/\//i.test(u || '');
const UM_CSS = `.k-avatar[data-um] { cursor: pointer; border: 0; padding: 0; overflow: hidden; }
.k-avatar[data-um].has-photo { width: 32px !important; min-width: 0 !important; height: 32px; padding: 0 !important; border-radius: 50% !important; }
.k-avatar[data-um] img { width: 100%; height: 100%; object-fit: cover; display: block; }
.um-menu { position: fixed; z-index: 60; min-width: 160px; }
.qna-fab { position: fixed; right: 20px; bottom: 20px; z-index: 55; width: 52px; height: 52px; border-radius: 50%; border: 0; cursor: pointer;
  background: var(--accent); color: #fff; display: grid; place-items: center; box-shadow: var(--shadow-pop); }
.qna-fab:hover { filter: brightness(1.05); }
.qna-pop { position: fixed; right: 20px; bottom: 84px; z-index: 56; width: min(400px, calc(100vw - 24px)); height: min(600px, calc(100vh - 110px));
  background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-md); box-shadow: var(--shadow-pop); overflow: hidden; display: flex; flex-direction: column; }
.qna-pop__head { flex: none; display: flex; align-items: center; justify-content: space-between; padding: 8px 8px 8px 14px; border-bottom: 1px solid var(--line); font: 600 14px/20px var(--font-sans); }
.qna-pop__head button { border: 0; background: none; cursor: pointer; font: 400 20px/1 var(--font-sans); color: var(--ink-2); padding: 4px 8px; }
.qna-pop iframe { flex: 1; border: 0; width: 100%; }
@media (max-width: 600px) { .qna-fab { right: 14px; bottom: 14px; } .qna-pop { right: 12px; bottom: 76px; } }
@media print { .qna-fab, .qna-pop { display: none; } }`;
function upgradeAvatars() {
  document.querySelectorAll('.k-header .k-avatar:not([data-um])').forEach(a => {
    a.dataset.um = '1';
    a.setAttribute('role', 'button'); a.setAttribute('tabindex', '0'); a.setAttribute('aria-haspopup', 'menu');
    a.setAttribute('aria-label', `${um().me} · ${session.name || ''}`); a.title = session.name || '';
    if (photoOk(session.photoUrl)) {
      a.classList.add('has-photo');
      a.innerHTML = `<img src="${esc(session.photoUrl)}" alt="">`;
      a.querySelector('img').onerror = () => { a.classList.remove('has-photo'); a.textContent = stuNo(session); };
    }
  });
}
function closeUm() { document.querySelector('.um-menu')?.remove(); }
function openUm(a) {
  closeUm();
  const r = a.getBoundingClientRect();
  const m = document.createElement('div');
  m.className = 'k-menu um-menu'; m.setAttribute('role', 'menu');
  m.style.top = (r.bottom + 6) + 'px'; m.style.right = Math.max(8, innerWidth - r.right) + 'px';
  m.innerHTML = `<button role="menuitem" data-um-go="me"><span>${esc(um().me)}</span></button><button role="menuitem" data-um-go="out"><span>${esc(um().logout)}</span></button>`;
  document.body.appendChild(m);
}
function toggleQna() {
  const p = document.querySelector('.qna-pop');
  if (p) { p.remove(); return; }
  const d = document.createElement('div');
  d.className = 'qna-pop'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', um().qna);
  d.innerHTML = `<div class="qna-pop__head"><span>${esc(um().qna)}</span><button type="button" data-qna-close aria-label="${esc(um().close)}">×</button></div><iframe src="/k/qna.html?pop=1" title="${esc(um().qna)}"></iframe>`;
  document.documentElement.appendChild(d); // 화면이 body를 다시 그려도 대화창이 안 닫히게
}
function mountUm() {
  if (!document.getElementById('um-css')) { const s = document.createElement('style'); s.id = 'um-css'; s.textContent = UM_CSS; document.head.appendChild(s); }
  upgradeAvatars();
  new MutationObserver(upgradeAvatars).observe(document.body, { childList: true, subtree: true });
  if (!inFrame && !isPop && !/^\/k\/qna(\.html)?$/.test(location.pathname) && !document.querySelector('.qna-fab')) {
    const f = document.createElement('button');
    f.type = 'button'; f.className = 'qna-fab'; f.setAttribute('aria-label', um().qna); f.title = um().qna;
    f.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
    // 화면이 body를 통째로 다시 그려도 남도록 html 밑에 둔다
    document.documentElement.appendChild(f);
  }
}
document.addEventListener('click', e => {
  const a = e.target.closest('.k-avatar[data-um]');
  if (a) { e.preventDefault(); e.stopPropagation(); document.querySelector('.um-menu') ? closeUm() : openUm(a); return; }
  const g = e.target.closest('[data-um-go]');
  if (g) { e.stopPropagation(); closeUm(); if (g.dataset.umGo === 'me') location.href = '/k/me.html'; else logout(); return; }
  if (e.target.closest('.qna-fab')) { toggleQna(); return; }
  if (e.target.closest('[data-qna-close]')) { document.querySelector('.qna-pop')?.remove(); return; }
  if (!e.target.closest('.um-menu')) closeUm();
}, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeUm(); document.querySelector('.qna-pop')?.remove(); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.k-avatar[data-um]')) { e.preventDefault(); openUm(e.target); }
});
addEventListener('resize', closeUm);
if (!window.__kUm) { window.__kUm = 1; if (document.body) mountUm(); else addEventListener("DOMContentLoaded", mountUm); }

// 실시간 자막(kaka/caption.js): 한국어가 아닌 언어로 보는 학생 화면 아래에 선생님 말 번역. 과목 ID 는 첫 화면이 남겨 둔 것을 쓰고,
// 없으면(다른 화면으로 바로 들어옴) 한 번 물어 본다.
export const COURSES_KEY = 'kaka_courses';
export function rememberCourses(ids) { try { localStorage.setItem(COURSES_KEY, JSON.stringify({ ids, sid: session?.id, at: Date.now() })); } catch {} }
async function courseIds() {
  try { const c = JSON.parse(localStorage.getItem(COURSES_KEY) || 'null'); if (c && c.sid === session?.id && Date.now() - c.at < 12 * 3600 * 1000) return c.ids; } catch {}
  const t = await api('today'); const ids = (t?.courses || []).map(c => c.id); if (!t?.error) rememberCourses(ids); return ids;
}
if (!inFrame && !isPop && !window.__kCap) {
  window.__kCap = 1;
  Promise.all([import('/firebase-config.js'), import('/kaka/caption.js?v=1')]).then(([{ db }, { studentCaption }]) => studentCaption({
    db, getCourseIds: courseIds,
    getLang: () => { try { return localStorage.getItem(LANG_KEY) || 'ko'; } catch { return 'ko'; } },
  })).catch(e => console.warn('자막 준비 실패', e?.message || e));
}

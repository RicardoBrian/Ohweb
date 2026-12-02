// 발표 중 반 응답 보기(확인 문제) — PLATFORM-DESIGN §8.23.
// 학생 고정 화면에서 푼 답(work/{학생_차시_블록}, tool 'quiz')을 실시간으로 모아 지금 장의 문제마다 보여 준다.
// 객관식 = 보기별 막대, 단답형 = 같은 답끼리 묶어 개수, 코드 = 통과 수. 오늘(한국 시간) 답한 것만, 반 하나씩. 이름은 [이름]을 눌러야 보인다.
import { db, collection, query, where, getDocs, esc, nv } from './k.js?v=1202';
import { onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { splitSlides, localized } from 'https://kakainfo.com/kaka/render.js?v=1201';

export const ANS_BUTTON = `<button type="button" data-a="ans" aria-pressed="false" aria-label="반 응답 보기 (R)" title="반 응답 보기 (R)" style="display:none"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 16v-3"/><path d="M12 16V8"/><path d="M17 16v-6"/></svg><span class="kans-n"></span></button>`;
export const ANS_CSS = `
.kdeck__ui [data-a="ans"] { display: flex; align-items: center; gap: 6px; }
.kdeck__ui [data-a="ans"][aria-pressed="true"] { background: rgba(255,255,255,.18); }
.kans-n { font: 600 13px/1 var(--font-sans); }
.kans { position: absolute; top: 16px; right: 16px; bottom: 72px; width: min(520px, 46vw); overflow: auto; z-index: 5; box-sizing: border-box;
  padding: 18px 22px 22px; border-radius: 12px; background: var(--surface, #fff); color: var(--ink, #1c1e1d); box-shadow: 0 12px 40px rgba(0,0,0,.35); font: 400 16px/24px var(--font-sans); }
.kans[hidden] { display: none; }
.kans__head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 14px; }
.kans__head b { font: 600 18px/26px var(--font-sans); margin-right: 6px; }
.kans__head .k-btn[aria-pressed="true"] { background: var(--accent-soft); border-color: var(--accent-soft); color: var(--accent-ink); }
.kans__x { margin-left: auto; }
.kans__q { padding: 12px 0; border-top: 1px solid var(--line); }
.kans__qt { font-weight: 600; margin-bottom: 8px; }
.kans__row { display: grid; grid-template-columns: minmax(0, 1fr) 120px 40px; gap: 10px; align-items: center; padding: 3px 0; }
.kans__row.is-right .kans__label { color: var(--accent-ink); font-weight: 600; }
.kans__bar { height: 8px; border-radius: 4px; background: var(--surface-2); overflow: hidden; }
.kans__bar span { display: block; height: 100%; background: var(--ink-3); }
.kans__row.is-right .kans__bar span { background: var(--accent); }
.kans__num { text-align: right; font-variant-numeric: tabular-nums; color: var(--ink-2); }
.kans__who { grid-column: 1 / -1; font-size: 13px; line-height: 18px; color: var(--ink-2); margin: -2px 0 4px; }
.kans__none { color: var(--ink-3); }
`;

const kstDay = v => new Date(new Date(v).getTime() + 9 * 3600000).toISOString().slice(0, 10);
const norm = s => String(s ?? '').toLowerCase().replace(/[\s.,!?'"`·~:;()\[\]{}-]/g, '');
const strip = h => String(h ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
// 장 안 확인 문제 블록(2단 안 것도)
const quizzes = blocks => blocks.flatMap(b => b.type === 'tool' && b.data?.tool === 'quiz' ? [b] : b.type === 'columns' ? quizzes((b.data?.cols || []).flat()) : b.type === 'toggle' ? quizzes(b.data?.blocks || []) : []);

/** data = 차시 문서(선생님 것 — 정답 있음), D() = 지금 발표 */
export function answersPanel({ data, course, D }) {
  const slides = splitSlides(localized(data, 'ko')).map(quizzes);
  let works = [], open = false, showNames = false, cls = '', names = null, panel = null;
  const today = () => kstDay(Date.now());
  const cur = () => slides[(D()?.index() ?? 0) - 1] || []; // 0 = 표지
  // 오늘 이 장 문제에 답한 학생 작업
  const todays = () => {
    const ids = new Set(cur().map(b => b.id));
    return works.filter(w => ids.has(w.blockId) && Object.values(w.answers || {}).some(a => a.at && kstDay(a.at) === today()));
  };
  async function loadNames() {
    if (names || !course?.schoolName) return;
    names = {};
    const s = await getDocs(query(collection(db, 'students'), where('schoolName', '==', course.schoolName))).catch(() => null);
    s?.docs.forEach(d => { names[d.id] = d.data().name || ''; });
  }
  const who = list => showNames ? `<div class="kans__who">${list.map(w => esc(`${w.number || ''} ${names?.[w.studentId] || ''}`.trim())).join(', ')}</div>` : '';
  function body() {
    const ws = todays();
    const classes = [...new Set(ws.map(w => nv(w.class)))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
    if (!classes.includes(cls)) { // 처음엔 가장 최근에 답이 들어온 반
      const last = ws.slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
      cls = last ? nv(last.class) : '';
    }
    const mine = ws.filter(w => nv(w.class) === cls);
    const head = `<div class="kans__head"><b>반 응답</b>${classes.map(c => `<button type="button" class="k-btn k-btn--sm" data-kans-cls="${esc(c)}" aria-pressed="${c === cls}">${esc(c)}반</button>`).join('')}
      <button type="button" class="k-btn k-btn--sm" data-kans-names aria-pressed="${showNames}">이름</button>
      <button type="button" class="k-ibtn kans__x" data-kans-x aria-label="닫기 (R)" data-tip="닫기 (R)">✕</button></div>`;
    if (!mine.length) return head + '<p class="kans__none">오늘 이 장 문제에 답한 학생이 아직 없습니다. 학생 고정을 켜 두면 학생이 발표 화면에서 바로 풉니다.</p>';
    const qs = cur().flatMap(b => (b.data.questions || []).map(q => ({ b, q })));
    return head + qs.map(({ b, q }, i) => {
      const got = mine.map(w => ({ w, a: w.answers?.[q.id] })).filter(x => x.a && kstDay(x.a.at) === today());
      const n = got.length;
      let rows = '';
      if (q.type === 'mc') {
        rows = (q.options || []).map((o, oi) => {
          const hit = got.filter(x => Number(x.a.value) === oi), right = oi === Number(q.answer);
          return `<div class="kans__row${right ? ' is-right' : ''}"><span class="kans__label">${right ? '✓ ' : ''}${esc(strip(o))}</span><span class="kans__bar"><span style="width:${n ? Math.round(100 * hit.length / n) : 0}%"></span></span><span class="kans__num">${hit.length}</span>${hit.length ? who(hit.map(x => x.w)) : ''}</div>`;
        }).join('');
      } else if (q.type === 'code') {
        const pass = got.filter(x => x.a.correct);
        rows = `<div class="kans__row is-right"><span class="kans__label">테스트 모두 통과</span><span class="kans__bar"><span style="width:${n ? Math.round(100 * pass.length / n) : 0}%"></span></span><span class="kans__num">${pass.length}</span>${pass.length ? who(pass.map(x => x.w)) : ''}</div>`
          + `<div class="kans__row"><span class="kans__label">아직</span><span class="kans__bar"><span style="width:${n ? Math.round(100 * (n - pass.length) / n) : 0}%"></span></span><span class="kans__num">${n - pass.length}</span>${n - pass.length ? who(got.filter(x => !x.a.correct).map(x => x.w)) : ''}</div>`;
      } else {
        const groups = {};
        got.forEach(x => { const k = norm(x.a.value); (groups[k] ||= { text: String(x.a.value), right: !!x.a.correct, ws: [] }).ws.push(x.w); });
        rows = Object.values(groups).sort((a, b) => b.ws.length - a.ws.length || b.right - a.right).map(g => `<div class="kans__row${g.right ? ' is-right' : ''}"><span class="kans__label">${g.right ? '✓ ' : ''}${esc(g.text)}</span><span class="kans__bar"><span style="width:${n ? Math.round(100 * g.ws.length / n) : 0}%"></span></span><span class="kans__num">${g.ws.length}</span>${who(g.ws)}</div>`).join('');
      }
      return `<div class="kans__q"><div class="kans__qt">${i + 1}. ${esc(strip(q.q))} <span class="kans__num">· ${n}명</span></div>${rows || '<p class="kans__none">아직 없음</p>'}</div>`;
    }).join('');
  }
  function paint() {
    const d = D(); if (!d) return;
    const btn = d.el.querySelector('[data-a="ans"]'), has = cur().length > 0;
    if (btn) { btn.style.display = has ? '' : 'none'; btn.setAttribute('aria-pressed', String(open && has)); btn.querySelector('.kans-n').textContent = has ? String(new Set(todays().map(w => w.studentId)).size) : ''; }
    if (!panel || !panel.isConnected) {
      panel = document.createElement('div'); panel.className = 'kans'; panel.hidden = true;
      panel.addEventListener('click', e => {
        const c = e.target.closest('[data-kans-cls]'); if (c) { cls = c.dataset.kansCls; return paint(); }
        if (e.target.closest('[data-kans-names]')) { showNames = !showNames; return (showNames ? loadNames() : Promise.resolve()).then(paint); }
        if (e.target.closest('[data-kans-x]')) { open = false; return paint(); }
      });
      d.el.append(panel);
    }
    panel.hidden = !(open && has);
    if (!panel.hidden) panel.innerHTML = body();
  }
  onSnapshot(query(collection(db, 'work'), where('lessonId', '==', data.lessonId)), s => { works = s.docs.map(x => x.data()).filter(w => w.tool === 'quiz'); paint(); },
    e => console.warn('반 응답을 듣지 못함', e.code || e.message));
  document.addEventListener('keydown', e => {
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === 'r' || e.key === 'R') && cur().length) { open = !open; paint(); }
  });
  return { slide: paint, opened: () => { panel = null; paint(); }, toggle: () => { open = !open; paint(); } };
}

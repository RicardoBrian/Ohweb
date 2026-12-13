// 학습지 보기 — 학생 차시 화면(k/index.html)이 쓴다. 같은 차시 문서를 '혼자 읽고 푸는 학습지'로 그린다.
// · 장(슬라이드) 단위로 번호 매긴 구역 1·2·3… (장을 나누는 규칙은 render.js slideRanges 하나 — 발표와 같다)
// · 맨 위 진행 줄: 구역으로 가기 + 도구·답 칸·체크리스트 완료 표시(progress.js 의 TRACKED 재사용)
// · 답 쓰는 칸(answer)·체크리스트(check) 저장: /api/lesson sheet-save (work/{학생_차시_블록})
// 발표(present.html)는 그대로 — 여기엔 [학습지/발표] 전환이 없다.
import { splitSlides, renderBlocks, clean, audShows } from './render.js?v=1230';
import { TRACKED } from './progress.js?v=1129';
import { icon } from './icons.js?v=1230';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = {
  ko: { nav: '구역으로 이동', sec: n => `${n}번 구역`, left: (a, b) => `${a}/${b} 완료`, saving: '저장 중…', saved: '저장됨', fail: '저장하지 못했습니다', print: '인쇄', allDone: '모두 마쳤어요' },
  zh: { nav: '跳转到部分', sec: n => `第${n}部分`, left: (a, b) => `已完成 ${a}/${b}`, saving: '保存中…', saved: '已保存', fail: '保存失败', print: '打印', allDone: '全部完成' },
  ru: { nav: 'Перейти к разделу', sec: n => `Раздел ${n}`, left: (a, b) => `Готово ${a}/${b}`, saving: 'Сохранение…', saved: 'Сохранено', fail: 'Не удалось сохранить', print: 'Печать', allDone: 'Всё готово' },
  en: { nav: 'Jump to section', sec: n => `Section ${n}`, left: (a, b) => `${a}/${b} done`, saving: 'Saving…', saved: 'Saved', fail: 'Could not save', print: 'Print', allDone: 'All done' },
};
const L = lang => T[lang] || T.ko;
const plain = h => String(h ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// 한 장 → { kicker(단계 알약), title(그 장 첫 제목), rest(나머지 블록) }
const lv = b => (b?.type === 'header' ? (b.data?.level || 2) : 0);
function parts(blocks) {
  let i = 0, kicker = '', title = '';
  if (lv(blocks[0]) === 3 && lv(blocks[1])) { kicker = blocks[0].data.text; i = 1; }
  if (lv(blocks[i])) { title = blocks[i].data.text; i++; }
  return { kicker, title, rest: blocks.slice(i) };
}
// 장 안에서 끝냈는지 셀 수 있는 것: 도구(선택 연습 제외) · 답 칸 · 체크리스트
const doable = b => (b.type === 'tool' && TRACKED.includes(b.data?.tool) && !b.data?.optional) ? 'tool' : (b.type === 'answer' || b.type === 'check') ? b.type : '';

/** 학습지: { multi, html, secs } — 장이 하나뿐이면 구역 머리 없이 그대로(multi:false). opt = { lang, preview, marks } */
export function sheetView(blocks, opt = {}) {
  const lang = opt.lang || 'ko', ropt = { mode: 'read', ...opt };
  const groups = splitSlides(blocks, 'read');
  if (groups.length < 2) return { multi: false, html: renderBlocks(blocks, ropt), secs: [] };
  const secs = groups.map((g, i) => {
    const { kicker, title, rest } = parts(g), n = i + 1;
    const track = g.filter(b => audShows(b, 'read')).map(b => [b.id, doable(b)]).filter(x => x[1]);
    return { n, title: plain(title), track, html: `<section class="ks-sec" id="ks-${n}" data-ks="${n}" data-track="${esc(JSON.stringify(track))}">
      <header class="ks-sec__h"><span class="ks-sec__no" aria-label="${esc(L(lang).sec(n))}">${n}</span><div class="ks-sec__tt">${kicker ? `<span class="ks-sec__kick">${clean(kicker)}</span>` : ''}${title ? `<h2 class="ks-sec__t">${clean(title)}</h2>` : ''}</div></header>
      <div class="ks-sec__body">${renderBlocks(rest, ropt)}</div></section>` };
  });
  return { multi: true, html: secs.map(s => s.html).join(''), secs };
}

/** 진행 줄(구역 이동 · 완료 표시 · 인쇄). 구역이 하나뿐이면 인쇄 단추만. */
export function sheetBar(view, lang) {
  const t = L(lang);
  return `<div class="ks-bar" role="navigation" aria-label="${esc(t.nav)}">${view.multi ? `<ol class="ks-bar__list">${view.secs.map(s => `<li><button type="button" class="ks-bar__i" data-ks-go="${s.n}" aria-label="${esc(t.sec(s.n) + (s.title ? ' · ' + s.title : ''))}"${s.title ? ` data-tip="${esc(s.title)}"` : ''}><span class="ks-bar__n">${s.n}</span>${s.title ? `<span class="ks-bar__t">${esc(s.title)}</span>` : ''}<span class="ks-bar__ok" aria-hidden="true">${icon('check', 14)}</span></button></li>`).join('')}</ol>
    <span class="ks-bar__sum" aria-live="polite"></span>` : '<span class="ks-bar__sum" aria-live="polite"></span>'}<button type="button" class="k-ibtn ks-bar__print" data-ks-print aria-label="${esc(t.print)}" data-tip="${esc(t.print)}">${icon('printer', 18)}</button></div>`;
}

// ── 화면에 붙은 뒤 ──
let io = null;
/** 저장된 값(st.sheet)·진행(st.progress)을 칸에 넣고 진행 줄을 새로 그린다. */
export function paintSheet(root, st, lang) {
  const sheet = st?.sheet || {}, prog = st?.progress || {};
  root.querySelectorAll('[data-ans]').forEach(el => { if (document.activeElement !== el && !el.dataset.dirty) el.value = sheet[el.dataset.ans]?.text || ''; });
  root.querySelectorAll('input[data-chk]').forEach(el => { const c = sheet[el.dataset.chk]?.checked; if (Array.isArray(c) && !el.dataset.dirty) el.checked = c.includes(el.dataset.item); });
  refreshBar(root, st, lang);
  io?.disconnect();
  const secs = [...root.querySelectorAll('.ks-sec')];
  if (secs.length && 'IntersectionObserver' in window) {
    io = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) root.querySelectorAll('.ks-bar__i').forEach(b => b.classList.toggle('is-on', b.dataset.ksGo === e.target.dataset.ks)); }); }, { rootMargin: '-20% 0px -70% 0px' });
    secs.forEach(s => io.observe(s));
  }
  void prog;
}
// 구역마다 끝낸 것/전체 → 칩에 표시, 줄 끝에 전체 합계
export function refreshSheet(root, st, lang) { refreshBar(root, st, lang); }
function refreshBar(root, st, lang) {
  const sheet = st?.sheet || {}, prog = st?.progress || {}, t = L(lang);
  const isDone = ([id, kind]) => kind === 'tool' ? prog[id] === 'done'
    : kind === 'answer' ? !!String(sheet[id]?.text || '').trim()
      : (() => { const items = [...root.querySelectorAll(`input[data-chk="${CSS.escape(id)}"]`)]; return items.length > 0 && items.every(i => i.checked); })();
  let all = 0, done = 0;
  root.querySelectorAll('.ks-sec').forEach(sec => {
    let track = []; try { track = JSON.parse(sec.dataset.track || '[]'); } catch { /* 없음 */ }
    const d = track.filter(isDone).length; all += track.length; done += d;
    const chip = root.querySelector(`.ks-bar__i[data-ks-go="${sec.dataset.ks}"]`);
    if (chip) { chip.classList.toggle('is-done', !!track.length && d === track.length); chip.classList.toggle('has-work', track.length > 0); }
  });
  // 구역이 하나뿐인 학습지도 합계는 센다
  if (!root.querySelector('.ks-sec')) {
    const track = [...root.querySelectorAll('.kd-tool[data-block]')].map(el => el.dataset.block).filter(id => id in prog).map(id => [id, 'tool']);
    root.querySelectorAll('[data-ans]').forEach(el => track.push([el.dataset.ans, 'answer']));
    new Set([...root.querySelectorAll('input[data-chk]')].map(el => el.dataset.chk)).forEach(id => track.push([id, 'check']));
    all = track.length; done = track.filter(isDone).length;
  }
  const sum = root.querySelector('.ks-bar__sum');
  if (sum) { sum.textContent = all ? (done === all ? t.allDone : t.left(done, all)) : ''; sum.classList.toggle('is-done', !!all && done === all); }
}

/** 한 번만: 구역 이동·인쇄 단추, 답 칸·체크리스트 저장. cx() = { id: 차시, st: 그 차시 자료(docCache), api, lang } */
export function initSheet(cx) {
  const q = new Map(); // blockId → { timer, send }
  const statusOf = el => el.closest('.kd-ans, .kd-chk')?.querySelector('.kd-ans__st') || null;
  const mark = (el, text, bad) => { const s = statusOf(el); if (s) { s.textContent = text; s.classList.toggle('is-err', !!bad); } };
  const schedule = (key, wait, send) => { const o = q.get(key); if (o) clearTimeout(o.timer); q.set(key, { send, timer: setTimeout(() => run(key), wait) }); };
  async function run(key) {
    const o = q.get(key); if (!o) return; q.delete(key); clearTimeout(o.timer);
    await o.send();
  }
  const flush = () => Promise.all([...q.keys()].map(run));
  // lessonId·자료는 '쓴 순간'의 것을 쥔다(1.2초 안에 다른 차시로 넘어가도 쓴 차시에 저장)
  async function save(el, value, blockId, c) {
    const { id, st, api, lang } = c, t = L(lang);
    mark(el, t.saving);
    try {
      const r = await api('sheet-save', { lessonId: id, blockId, value });
      if (r.error) throw new Error(r.error);
      (st.sheet ||= {})[blockId] = typeof value === 'string' ? { text: value, updatedAt: r.updatedAt } : { checked: value, updatedAt: r.updatedAt };
      mark(el, t.saved);
      if (!q.has(id + '/' + blockId)) delete el.dataset.dirty;
    } catch (e) { if (!/logout|relogin/.test(e.message)) mark(el, t.fail, true); }
    if (cx().id === id) refreshBar(document, st, lang);
  }
  document.addEventListener('input', e => {
    const el = e.target.closest?.('[data-ans]'); if (!el || el.disabled) return;
    const c = cx(), { st, lang } = c, id = el.dataset.ans; el.dataset.dirty = '1';
    (st.sheet ||= {})[id] = { ...st.sheet[id], text: el.value };
    refreshBar(document, st, lang);
    schedule(c.id + '/' + id, 1200, () => save(el, el.value, id, c));
  });
  document.addEventListener('change', e => {
    const el = e.target.closest?.('input[data-chk]'); if (!el || el.disabled) return;
    const c = cx(), { st, lang } = c, id = el.dataset.chk, box = el.closest('.kd-chk');
    const pick = () => [...box.querySelectorAll('input[data-chk]')].filter(i => i.checked).map(i => i.dataset.item);
    el.dataset.dirty = '1';
    (st.sheet ||= {})[id] = { ...st.sheet[id], checked: pick() };
    refreshBar(document, st, lang);
    schedule(c.id + '/' + id, 350, () => { box.querySelectorAll('input[data-chk]').forEach(i => delete i.dataset.dirty); return save(el, pick(), id, c); });
  });
  document.addEventListener('click', e => {
    const go = e.target.closest?.('[data-ks-go]');
    if (go) { document.getElementById('ks-' + go.dataset.ksGo)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return; }
    if (e.target.closest?.('[data-ks-print]')) print();
  });
  addEventListener('beforeunload', e => { if (q.size) { flush(); e.preventDefault(); } });
  addEventListener('hashchange', () => { flush(); }, true);
  return { flush };
}

export const SHEET_CSS = `
.ks-bar { position: sticky; top: var(--ks-top, var(--header-h)); z-index: 5; display: flex; align-items: center; gap: var(--space-3); min-height: 44px; margin: 0 0 var(--space-5); padding: 4px 0; background: var(--bg); border-bottom: 1px solid var(--line); }
.ks-bar__list { flex: 1; min-width: 0; display: flex; gap: 2px; margin: 0; padding: 0; list-style: none; overflow-x: auto; scrollbar-width: none; }
.ks-bar__list::-webkit-scrollbar { display: none; }
.ks-bar__i { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 10px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--ink-2); font: 500 14px/20px var(--font-sans); cursor: pointer; white-space: nowrap; }
.ks-bar__i:hover { color: var(--ink); }
.ks-bar__i.is-on { color: var(--ink); border-bottom-color: var(--accent); }
.ks-bar__n { font-variant-numeric: tabular-nums; font-weight: 600; }
.ks-bar__t { max-width: 11em; overflow: hidden; text-overflow: ellipsis; }
.ks-bar__ok { display: none; color: var(--success, #1a7f37); } .ks-bar__i.is-done .ks-bar__ok { display: inline-flex; }
.ks-bar__sum { flex: none; margin-left: auto; font: 500 13px/20px var(--font-sans); color: var(--ink-3); white-space: nowrap; } .ks-bar__sum.is-done { color: var(--success, #1a7f37); }
.ks-bar__print { flex: none; }
@media (max-width: 640px) { .ks-bar__t { display: none; } .ks-bar__i { padding: 0 12px; min-width: 36px; justify-content: center; } }
@media (max-width: 1099px) { .layout.has-rail .ks-bar { --ks-top: calc(var(--header-h) + 46px); } }
.ks-sec { scroll-margin-top: calc(var(--ks-top, var(--header-h)) + 52px); padding-top: var(--space-6); margin-top: var(--space-6); border-top: 1px solid var(--line); }
.ks-sec:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
.ks-sec__h { display: flex; align-items: baseline; gap: var(--space-4); margin: 0 0 var(--space-4); }
.ks-sec__no { flex: none; min-width: 1.2em; font: 600 32px/1 var(--font-sans); color: var(--ink-3); font-variant-numeric: tabular-nums; }
.ks-sec__tt { display: grid; gap: 2px; min-width: 0; }
.ks-sec__kick { font: 500 13px/20px var(--font-sans); color: var(--ink-3); }
.ks-sec__t { margin: 0; font: 600 26px/34px var(--font-sans); overflow-wrap: anywhere; }
.ks-sec__body > * { margin: 0 0 16px; }
.ks-sec__body > .kd-h:first-child { margin-top: 0; }
.kd-ans { display: grid; gap: 6px; max-width: 640px; }
.kd-ans__q { font-weight: 500; }
.kd-ans__in { width: 100%; box-sizing: border-box; font: 400 17px/28px var(--font-sans); }
textarea.kd-ans__in { min-height: 112px; resize: vertical; }
.kd-ans__st { min-height: 18px; font: 400 13px/18px var(--font-sans); color: var(--ink-3); } .kd-ans__st.is-err { color: var(--danger); }
.kd-chk { display: grid; gap: 4px; max-width: 640px; }
.kd-chk__t { margin: 0 0 2px; font-weight: 500; }
.kd-chk__list { list-style: none; margin: 0; padding: 0; }
.kd-chk__i { display: flex; align-items: flex-start; gap: 10px; padding: 6px 0; cursor: pointer; }
.kd-chk__i input { flex: none; width: 20px; height: 20px; margin: 4px 0 0; accent-color: var(--accent); }
.kd-chk__i input:checked + span { color: var(--ink-3); }
@media print {
  .k-header, .side, .rail, .ntabs, .ks-bar, .pn, .help, .todo, .kd-tool__slot, .kd-assess, .kd-ans__st, .kd-code__copy, .kd-run__bar, .sk-head { display: none !important; }
  .layout { display: block !important; } .page { max-width: none !important; padding: 0 !important; }
  .kd { font-size: 12pt; line-height: 1.7; max-width: none; color: #000; }
  .ks-sec { break-inside: auto; border-top-color: #999; } .ks-sec__h, .kd-h { break-after: avoid; } .kd-ans, .kd-chk__i, .kd-fig { break-inside: avoid; }
  textarea.kd-ans__in, input.kd-ans__in { border: 0; border-bottom: 1px solid #666; border-radius: 0; background: none; resize: none; box-shadow: none; }
  a { color: inherit !important; text-decoration: none; }
}
`;

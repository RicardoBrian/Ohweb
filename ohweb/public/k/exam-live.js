// 과목 [평가] › 시험 › 실시간 현황판(PLATFORM-DESIGN §8.54 조각 8): 한 반의 학생 카드(미입장·푸는 중·제출·제출 실패)·자리판·현재 답 보기를 과목 화면 안에서.
// 계산·카드 HTML은 admin.html 현황판과 같은 k/exam-live-core.js. exam_progress(asId)를 onSnapshot 으로 구독하고, 화면을 떠나면 끊는다.
import { esc, db, collection, query, where, toast } from './k.js?v=1203';
import { onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { newLive, loadLiveContext, applyProgSnapshot, stopLiveState, liveRows, liveCardHtml, liveLegendHtml, liveBodyHtml, peekBodyHtml, peekMeta } from './exam-live-core.js?v=1222';

let flip = true; try { const v = localStorage.getItem('live_flip'); if (v != null) flip = v === '1'; } catch (e) {}

export function newLiveState(examId, asId) { return { examId, asId, title: '', live: newLive(), started: false, error: '', peekId: '' }; }

function boardHtml(st) {
  const live = st.live;
  if (st.error) return `<p class="k-muted">${esc(st.error)}</p>`;
  if (!live.assignment) return '<p class="k-muted">불러오는 중…</p>';
  const now = Date.now(), { rows, cnt } = liveRows(live);
  const card = r => liveCardHtml(r, live, now, r2 => ` data-el-peek="${esc(r2.id)}" role="button" tabindex="0"`);
  const body = rows.length ? liveBodyHtml(rows, live, flip, card, f => `<button type="button" class="k-btn k-btn--sm k-btn--ghost" data-el-flip>${f ? '학생 시점으로' : '교사 시점으로'}</button>`) : '<p class="k-muted">이 반에 대상 학생이 없어요.</p>';
  live.blinkUntil.forEach((t, id) => { if (t <= now) live.blinkUntil.delete(id); });
  return liveLegendHtml(cnt) + body;
}
function peekHtml(st) {
  if (!st.peekId) return '';
  const p = st.live.progs.get(st.peekId) || {};
  return `<section class="el-peek"><div class="el-peek__h"><b>${esc(p.num ? p.num + '. ' : '')}${esc(p.name || '')} — 현재 답 (읽기 전용)</b><button type="button" class="k-btn k-btn--sm k-btn--ghost" data-el-close>닫기</button></div>
    <p class="k-muted t-small" style="margin:0 0 var(--space-2)">${peekMeta(p)}</p><div class="el-peek__b">${peekBodyHtml(st.live, p)}</div></section>`;
}
export function paintLive(st) {
  const b = document.getElementById('elBoard'), p = document.getElementById('elPeek');
  if (b) b.innerHTML = boardHtml(st);
  if (p) { const sc = p.querySelector('.el-peek__b')?.scrollTop || 0; p.innerHTML = peekHtml(st); const n = p.querySelector('.el-peek__b'); if (n) n.scrollTop = sc; }
}
export function liveView(st, course) {
  const a = st.live.assignment || {};
  return `<button type="button" class="k-btn k-btn--sm k-btn--ghost" data-el-back>← 시험 목록</button>
    <h2 class="t-h2" style="margin:var(--space-3) 0 var(--space-1)">${esc(st.title || '시험')} — ${esc(a.grade ? a.grade + '학년 ' : '')}${esc(a.class || '')}${a.class ? '반 ' : ''}실시간 현황</h2>
    <div id="elPeek">${peekHtml(st)}</div><div id="elBoard">${boardHtml(st)}</div>`;
}

// 구독 시작(한 번만). isCurrent 가 거짓이 되면(화면을 떠남) 스스로 끊는다.
export async function startLive(st, { isCurrent }) {
  if (st.started) return; st.started = true;
  const live = st.live, asId = st.asId; live.asId = asId;
  try {
    const ctx = await loadLiveContext(db, asId);
    if (!isCurrent()) return stopLiveState(live);
    Object.assign(live, ctx);
    const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js');
    const e = ctx.assignment?.examId ? await getDoc(doc(db, 'exams', ctx.assignment.examId)) : null; st.title = e?.exists() ? e.data().title || '' : '';
    document.querySelector('h2.t-h2') && (document.querySelector('h2.t-h2').textContent = `${st.title || '시험'} — ${ctx.assignment.grade ? ctx.assignment.grade + '학년 ' : ''}${ctx.assignment.class || ''}반 실시간 현황`);
  } catch (e) { st.error = '불러오지 못했어요: ' + (e.code || e.message); paintLive(st); return; }
  paintLive(st);
  let first = true;
  live.unsub = onSnapshot(query(collection(db, 'exam_progress'), where('asId', '==', asId)), snap => {
    applyProgSnapshot(live, asId, snap, first); first = false; paintLive(st);
  }, e => { st.error = '실시간 연결이 끊겼어요: ' + (e.code || e.message); paintLive(st); });
  live.ticker = setInterval(() => { if (!isCurrent() || !document.getElementById('elBoard')) { stopLiveState(live); return; } paintLive(st); }, 5000);
}
export function stopLive(st) { if (st) stopLiveState(st.live); }

export function onLiveClick(b, { st, back }) {
  const d = b.dataset;
  if ('elBack' in d) { back(); return true; }
  if ('elFlip' in d) { flip = !flip; try { localStorage.setItem('live_flip', flip ? '1' : '0'); } catch (e) {} paintLive(st); return true; }
  if (d.elPeek) { st.peekId = d.elPeek; paintLive(st); return true; }
  if ('elClose' in d) { st.peekId = ''; paintLive(st); return true; }
  return false;
}
export const LIVE_CSS = `.live-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  .live-card { border-radius: 8px; padding: 10px 12px; border: 2px solid transparent; cursor: pointer; font-size: 13px; line-height: 1.5; }
  .live-card .lc-name { font-weight: 700; font-size: 14px; } .live-card .lc-sub { color: var(--muted); font-size: 12px; }
  .live-card.st-none { background: rgba(148,163,184,.15); border-color: rgba(148,163,184,.4); cursor: default; opacity: .75; }
  .live-card.st-doing { background: rgba(59,130,246,.12); border-color: rgba(59,130,246,.55); }
  .live-card.st-done { background: rgba(34,197,94,.12); border-color: rgba(34,197,94,.55); }
  .live-card.st-fail { background: rgba(239,68,68,.12); border-color: rgba(239,68,68,.7); }
  .live-card .lc-off { display: inline-block; padding: 1px 7px; border-radius: 50px; font-size: 11px; font-weight: 700; background: rgba(239,68,68,.15); color: #ef4444; }
  .live-card .lc-warn { color: #ef4444; font-weight: 600; } .live-card.blink { animation: liveBlink 1s ease-in-out infinite; }
  .live-seatwrap { overflow-x: auto; padding-bottom: 4px; }
  .live-grid.is-seats { grid-template-columns: repeat(var(--cols), minmax(108px, 1fr)); gap: 8px; min-width: calc(var(--cols) * 116px); }
  .live-grid.is-seats .live-card { padding: 8px 9px; font-size: 12px; } .live-gap { min-height: 1px; }
  .live-seat-empty { border: 2px dashed rgba(148,163,184,.35); border-radius: 8px; min-height: 60px; }
  .live-front { text-align: center; font-size: 13px; font-weight: 600; color: var(--muted); padding: 6px; margin: 6px 0; border-radius: 6px; background: rgba(148,163,184,.15); }
  .live-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; margin: 6px 0 10px; font-size: 13px; color: var(--muted); }
  @keyframes liveBlink { 50% { box-shadow: 0 0 0 4px rgba(239,68,68,.7); background: rgba(239,68,68,.3); } }
  .live-legend { display: flex; gap: 12px; flex-wrap: wrap; font-size: 13px; color: var(--muted); margin-bottom: 10px; }
  .live-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
  .el-peek { max-width: 720px; border: 1px solid var(--line); border-radius: 8px; padding: var(--space-3); margin: 0 0 var(--space-4); }
  .el-peek__h { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; } .el-peek__b { max-height: 50vh; overflow-y: auto; }`;

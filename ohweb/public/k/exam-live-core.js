// 시험 실시간 현황판의 계산·카드 HTML(DOM·전역 없음). admin.html 현황판(admin-live.js)과 과목 화면 현황판(k/exam-live.js)이 같이 쓴다.
// 학생 카드·자리판·현재 답 보기는 exam_progress(asId) 구독 결과(live.progs)를 그린다.
import { collection, getDocs, doc, query, where, getDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { seatLayout } from './obs-core.js';
import { normGC } from './exam-assign-core.js?v=1217';
import { tsMs, fmtTs } from './exam-result-core.js?v=1218';
import { examFormsOf } from './exam-question-core.js?v=1221';

export const LIVE_OFFLINE_MS = 90 * 1000;
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nvG = v => String(v || '').replace(/학년|년급|학|반|班|кл\./g, '').trim();
const appKey = (school, grade, cls) => `${String(school || '').replace(/\//g, '_')}__g${nvG(grade)}__c${nvG(cls)}`;
export const newLive = () => ({ asId: '', unsub: null, ticker: null, progs: new Map(), targets: [], assignment: null, qTitles: {}, qOrder: [], qForm: {}, forms: [], plan: null, prevAlert: new Map(), blinkUntil: new Map(), peekId: '' });

// 배정·대상 학생·문항·시험지 유형·자리판을 한꺼번에 읽어 live 에 채울 값을 돌려준다
export async function loadLiveContext(db, asId) {
  const aSnap = await getDoc(doc(db, 'exam_assignments', asId));
  const a = aSnap.exists() ? aSnap.data() : {};
  const key = a.schoolName && a.grade && a.class ? appKey(a.schoolName, a.grade, a.class) : '';
  const [stSnap, qSnap, eSnap, pSnap] = await Promise.all([
    getDocs(collection(db, 'students')),
    a.examId ? getDocs(query(collection(db, 'exam_questions'), where('examId', '==', a.examId))) : Promise.resolve({ docs: [] }),
    a.examId ? getDoc(doc(db, 'exams', a.examId)) : Promise.resolve(null),
    key ? getDocs(query(collection(db, 'seat_plans'), where('classKey', '==', key))).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
  ]);
  const targets = stSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(st => !st.isMaster
    && (!a.grade || normGC(a.grade) === normGC(st.grade))
    && (!a.class || normGC(a.class) === normGC(st.class))
    && (!a.schoolName || a.schoolName === (st.schoolName || '')));
  const qs = qSnap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((x, y) => (x.order || 0) - (y.order || 0) || String(x.createdAt || '').localeCompare(String(y.createdAt || '')));
  const ms = v => v?.toMillis?.() ?? (typeof v === 'number' ? v : 0);
  // 자리판: 그 반의 마지막 컴퓨터실 자리 배치(교실 이름·제목에 '컴'), 없으면 마지막 자리 배치, 없으면 번호 순
  const plans = pSnap.docs.map(d => d.data()).filter(x => x.room?.cells).sort((x, y) => ms(y.createdAt) - ms(x.createdAt));
  return {
    assignment: a, targets,
    qOrder: qs.map(q => q.id), qForm: Object.fromEntries(qs.map(q => [q.id, q.form || ''])),
    forms: examFormsOf(eSnap?.exists?.() ? eSnap.data() : null),
    plan: plans.find(x => /컴/.test(`${x.room?.name || ''} ${x.title || ''}`)) || plans[0] || null,
    qTitles: Object.fromEntries(qs.map((q, i) => [q.id, `Q${i + 1}. ${q.title || ''}`])),
  };
}
// onSnapshot 결과를 live.progs 에 반영(깜박임 기준인 이탈 횟수 증가도 여기서)
export function applyProgSnapshot(live, asId, snap, first) {
  snap.docs.forEach(d => {
    const p = { id: d.id, ...d.data() };
    p._studentId = p.studentId || d.id.slice(asId.length + 1);
    const prev = live.prevAlert.get(p._studentId);
    if (!first && prev !== undefined && (p.alertCount || 0) > prev) live.blinkUntil.set(p._studentId, Date.now() + 6000);
    live.prevAlert.set(p._studentId, p.alertCount || 0);
    live.progs.set(p._studentId, p);
  });
  snap.docChanges().forEach(c => { if (c.type === 'removed') live.progs.delete(c.doc.data().studentId || c.doc.id.slice(asId.length + 1)); });
}
export function stopLiveState(live) {
  if (live.unsub) { try { live.unsub(); } catch (e) {} }
  clearInterval(live.ticker);
  live.unsub = null; live.ticker = null; live.asId = '';
  live.progs = new Map(); live.prevAlert = new Map(); live.blinkUntil = new Map(); live.peekId = '';
}
// 이 학생 시험지(A·B·C형)의 문항 수 — 형이 있는 시험은 공통 문항 + 그 형 문항만 센다
export function liveTotal(live, sid, p) {
  if (!live.forms.length) return live.qOrder.length;
  const a = live.assignment || {};
  const f = [p?.form, a.formMode, a.formByStudent?.[sid]].find(x => live.forms.includes(x));
  if (!f) return live.qOrder.filter(id => !live.qForm[id]).length || live.qOrder.length;
  return live.qOrder.filter(id => !live.qForm[id] || live.qForm[id] === f).length;
}

export function liveState(p) {
  if (!p || (!p.startTime && p.status !== 'submitted')) return 'none';
  if (p.status === 'submitted') return 'done';
  if (p.pendingAnswers) return 'fail';
  return 'doing';
}

// 현황판 줄(대상 학생 + 대상 밖이지만 기록이 있는 학생)과 상태별 수
export function liveRows(live) {
  const ids = new Set(live.targets.map(t => t.id));
  const rows = live.targets.map(t => ({ id: t.id, t, p: live.progs.get(t.id) }));
  live.progs.forEach((p, id) => { if (!ids.has(id)) rows.push({ id, t: null, p }); });
  rows.forEach(r => {
    const src = r.p || r.t || {};
    r.name = src.name || r.t?.name || '-';
    r.num = src.num ?? r.t?.num ?? r.t?.number ?? ''; // 미입장 학생은 학생 문서(number)에서
    r.cls = src.class ?? r.t?.class ?? '';
    r.state = liveState(r.p);
  });
  rows.sort((x, y) => String(x.cls).localeCompare(String(y.cls), 'ko', { numeric: true }) || (parseInt(x.num) || 0) - (parseInt(y.num) || 0));
  const cnt = { none: 0, doing: 0, done: 0, fail: 0 };
  rows.forEach(r => cnt[r.state]++);
  return { rows, cnt };
}
// clickAttr(r) → 카드에 붙일 클릭 속성 문자열(안 보이는 학생은 빈 문자열)
export function liveCardHtml(r, live, now, clickAttr) {
  const a = live.assignment || {}, dur = Number(a.duration) || 0, p = r.p || {};
  const label = { none: '미입장', doing: '푸는 중', done: '제출', fail: '제출 실패' }[r.state];
  let lines = '';
  if (r.state !== 'none') {
    const answered = typeof p.answeredCount === 'number' ? p.answeredCount : null;
    const total = liveTotal(live, r.id, p);
    lines += `<div>답 ${answered == null ? '-' : answered}${total ? '/' + total : ''}문항${p.form ? ` · ${escHtml(p.form)}형` : ''}</div>`;
    if (r.state === 'doing' || r.state === 'fail') {
      if (dur > 0) {
        const st = tsMs(p.startTime);
        const left = Number.isNaN(st) ? null : Math.max(0, Math.round((st + dur * 60000 - now) / 1000));
        lines += `<div>남은 시간 ${left == null ? '-' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</div>`;
      }
      const seen = tsMs(p.lastSeenAt);
      if (!Number.isNaN(seen) && now - seen > LIVE_OFFLINE_MS) lines += `<div><span class="lc-off">연결 끊김</span></div>`;
    }
    lines += `<div class="${(p.alertCount || 0) > 0 ? 'lc-warn' : ''}">이탈 ${p.alertCount || 0} · <span class="${(p.pasteBlockCount || 0) > 0 ? 'lc-warn' : ''}">붙여넣기 ${p.pasteBlockCount || 0}</span></div>`;
  }
  const blink = (live.blinkUntil.get(r.id) || 0) > now;
  return `<div class="live-card st-${r.state}${blink ? ' blink' : ''}" data-sid="${escHtml(r.id)}"${r.state === 'none' ? '' : clickAttr(r)}>
    <div class="lc-name">${escHtml(r.num !== '' ? r.num + '. ' : '')}${escHtml(r.name)}</div>
    <div class="lc-sub">${label}</div>${lines}</div>`;
}
export const liveLegendHtml = cnt => `<div class="live-legend">
    <span><i style="background:rgba(148,163,184,0.6)"></i>미입장 ${cnt.none}</span>
    <span><i style="background:#3b82f6"></i>푸는 중 ${cnt.doing}</span>
    <span><i style="background:#22c55e"></i>제출 ${cnt.done}</span>
    <span><i style="background:#ef4444"></i>제출 실패 ${cnt.fail}</span>
    <span>· 카드를 누르면 현재 답을 봅니다 · ${Math.round(LIVE_OFFLINE_MS / 1000)}초 넘게 소식이 없으면 '연결 끊김'</span>
  </div>`;
// 자리판 모양으로(자리 배치가 있으면) — 자리에 없는 학생은 아래에 번호 순. flipAttr: 시점 바꾸기 단추에 붙일 속성
export function liveBodyHtml(rows, live, flip, card, flipBtn) {
  const byId = new Map(rows.map(r => [r.id, r]));
  const lay = live.plan ? seatLayout(live.plan, rows.map(r => r.id)) : { cols: 0 };
  if (!lay.cols || lay.cells.every(x => !x?.sid)) return `<div class="live-grid">${rows.map(card).join('')}</div>`;
  const nRows = lay.cells.length / lay.cols, cells = [];
  for (let dr = 0; dr < nRows; dr++) for (let dc = 0; dc < lay.cols; dc++) {
    const r = flip ? nRows - 1 - dr : dr, c = flip ? lay.cols - 1 - dc : dc, x = lay.cells[r * lay.cols + c];
    cells.push(!x ? '<div class="live-gap"></div>' : x.sid ? card(byId.get(x.sid)) : '<div class="live-seat-empty"></div>');
  }
  const front = '<div class="live-front">칠판 · 교탁</div>';
  const rest = rows.filter(r => lay.rest.includes(r.id));
  return `<div class="live-bar"><span>자리: ${escHtml(live.plan.title || '자리 배치')} · ${flip ? '교사 시점' : '학생 시점'}</span>${flipBtn(flip)}</div>`
    + `<div class="live-seatwrap">${flip ? '' : front}<div class="live-grid is-seats" style="--cols:${lay.cols}">${cells.join('')}</div>${flip ? front : ''}</div>`
    + (rest.length ? `<div class="live-bar"><span>자리 배치에 없는 학생</span></div><div class="live-grid">${rest.map(card).join('')}</div>` : '');
}
// 현재 답 보기 본문(읽기 전용)
export function peekBodyHtml(live, p) {
  const la = p.liveAnswers || {};
  const keys = [...live.qOrder.filter(k => k in la), ...Object.keys(la).filter(k => !live.qOrder.includes(k))];
  return keys.length ? keys.map((k, i) => `<div style="margin-bottom:12px;">
      <div style="font-weight:700;font-size:0.82rem;margin-bottom:4px;">${escHtml(live.qTitles[k] || `Q${i + 1}`)}</div>
      <pre style="white-space:pre-wrap;word-break:break-word;margin:0;padding:8px 10px;border-radius:8px;background:rgba(148,163,184,0.12);font-size:0.8rem;min-height:1.6em;">${la[k] ? escHtml(la[k]) : '<span style="color:var(--sub)">(아직 답 없음)</span>'}</pre></div>`).join('')
    : '<div class="empty-state">아직 받은 답이 없습니다. (학생 화면이 30초마다 보냅니다)</div>';
}
export const peekMeta = p => `마지막 수신 ${escHtml(fmtTs(p.lastSeenAt) || '-')}${p.status === 'submitted' ? ' · 제출함' : ''}`;

// 시험 관리(admin.html) — 실시간 현황판·결과 PDF. admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { collection, getDocs, doc, query, where, orderBy, getDoc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { seatLayout } from './k/obs-core.js';
import { ST } from './admin-state.js?v=20261212a';
import { appKey, showLoading, toast } from './admin-core.js?v=20261212a';
import { attachAnswers, examFormsOf } from './admin-exam.js?v=20261212a';
import { elapsedOf, fmtElapsed, fmtTs, normGC, tsMs } from './admin-assign.js?v=20261212a';
import { ensureAnswerKo, escHtml, jsArg, loadQGrade } from './admin-grade.js?v=20261212a';

  // ── 실시간 현황판 ──
  // exam_progress(asId==선택 배정)를 onSnapshot으로 구독해 학생 카드로 보여준다.
  // 배정 대상 학생 중 기록이 없으면 미입장. 현황판이 화면에서 사라지면
  // (다른 탭·메뉴로 이동, 결과 표로 전환, 배정 변경) 구독을 끊는다.
  const LIVE_OFFLINE_MS = 90 * 1000;
    export const live = { asId: '', unsub: null, ticker: null, progs: new Map(), targets: [], assignment: null, qTitles: {}, qOrder: [], qForm: {}, forms: [], plan: null, prevAlert: new Map(), blinkUntil: new Map(), peekId: '' };
  // 자리판 보는 방향: 기본 = 교사 시점(교탁이 아래, 좌우 반대 — 앞에 서서 보는 모양). 자리 배치 화면의 flip 과 같은 뜻
  let liveFlip = true; try { const v = localStorage.getItem('live_flip'); if (v != null) liveFlip = v === '1'; } catch (e) {}
  window.toggleLiveFlip = () => { liveFlip = !liveFlip; try { localStorage.setItem('live_flip', liveFlip ? '1' : '0'); } catch (e) {} renderLive(); };
  // 이 학생 시험지(A·B·C형)의 문항 수 — 형이 있는 시험은 공통 문항 + 그 형 문항만 센다
  function liveTotal(sid, p) {
    if (!live.forms.length) return live.qOrder.length;
    const a = live.assignment || {};
    const f = [p?.form, a.formMode, a.formByStudent?.[sid]].find(x => live.forms.includes(x));
    if (!f) return live.qOrder.filter(id => !live.qForm[id]).length || live.qOrder.length;
    return live.qOrder.filter(id => !live.qForm[id] || live.qForm[id] === f).length;
  }
  function stopLive() {
    if (live.unsub) { try { live.unsub(); } catch (e) {} }
    clearInterval(live.ticker);
    live.unsub = null; live.ticker = null; live.asId = '';
    live.progs = new Map(); live.prevAlert = new Map(); live.blinkUntil = new Map();
    document.getElementById('livePeekModal')?.remove();
    live.peekId = '';
  }
  window.setResultMode = (mode) => {
    ST._resultMode = mode === 'live' || mode === 'grade' ? mode : 'table';
    document.getElementById('resModeTable').className = 'btn sm' + (ST._resultMode === 'table' ? '' : ' ghost');
    document.getElementById('resModeLive').className = 'btn sm' + (ST._resultMode === 'live' ? '' : ' ghost');
    document.getElementById('resModeGrade').className = 'btn sm' + (ST._resultMode === 'grade' ? '' : ' ghost');
    document.getElementById('resultTable').classList.toggle('hidden', ST._resultMode !== 'table');
    document.getElementById('liveBoard').classList.toggle('hidden', ST._resultMode !== 'live');
    document.getElementById('qGradeBoard').classList.toggle('hidden', ST._resultMode !== 'grade');
    window.loadResults();
  };
  async function startLive(asId) {
    stopLive();
    const el = document.getElementById('liveBoard');
    if (!asId) { el.innerHTML = '<div class="empty-state">배정을 선택하세요.</div>'; return; }
    if (asId.startsWith('exam:')) { el.innerHTML = '<div class="empty-state">실시간 현황은 반(배정)을 하나 고르면 보입니다.</div>'; return; }
    live.asId = asId;
    el.innerHTML = '<div class="empty-state">불러오는 중…</div>';
    try {
      const aSnap = await getDoc(doc(db, 'exam_assignments', asId));
      const a = aSnap.exists() ? aSnap.data() : {};
      const key = a.schoolName && a.grade && a.class ? appKey(a.schoolName, a.grade, a.class) : '';
      const [stSnap, qSnap, eSnap, pSnap] = await Promise.all([
        getDocs(collection(db, 'students')),
        a.examId ? getDocs(query(collection(db, 'exam_questions'), where('examId', '==', a.examId))) : Promise.resolve({ docs: [] }),
        a.examId ? getDoc(doc(db, 'exams', a.examId)) : Promise.resolve(null),
        key ? getDocs(query(collection(db, 'seat_plans'), where('classKey', '==', key))).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
      ]);
      if (live.asId !== asId) return;
      live.assignment = a;
      live.targets = stSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(st => !st.isMaster
        && (!a.grade || normGC(a.grade) === normGC(st.grade))
        && (!a.class || normGC(a.class) === normGC(st.class))
        && (!a.schoolName || a.schoolName === (st.schoolName || '')));
      const qs = qSnap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((x, y) => (x.order || 0) - (y.order || 0) || String(x.createdAt || '').localeCompare(String(y.createdAt || '')));
      live.qOrder = qs.map(q => q.id);
      live.qForm = Object.fromEntries(qs.map(q => [q.id, q.form || '']));
      live.forms = examFormsOf(eSnap?.exists?.() ? eSnap.data() : null);
      // 자리판: 그 반의 마지막 컴퓨터실 자리 배치(교실 이름·제목에 '컴'), 없으면 마지막 자리 배치, 없으면 번호 순
      const ms = v => v?.toMillis?.() ?? (typeof v === 'number' ? v : 0);
      const plans = pSnap.docs.map(d => d.data()).filter(x => x.room?.cells).sort((x, y) => ms(y.createdAt) - ms(x.createdAt));
      live.plan = plans.find(x => /컴/.test(`${x.room?.name || ''} ${x.title || ''}`)) || plans[0] || null;
      live.qTitles = Object.fromEntries(qs.map((q, i) => [q.id, `Q${i + 1}. ${q.title || ''}`]));
    } catch (e) {
      if (live.asId === asId) el.innerHTML = '<div style="color:#ef4444;padding:20px;">오류: ' + escHtml(e.message) + '</div>';
      return;
    }
    let first = true;
    live.unsub = onSnapshot(query(collection(db, 'exam_progress'), where('asId', '==', asId)), snap => {
      snap.docs.forEach(d => {
        const p = { id: d.id, ...d.data() };
        p._studentId = p.studentId || d.id.slice(asId.length + 1);
        const prev = live.prevAlert.get(p._studentId);
        if (!first && prev !== undefined && (p.alertCount || 0) > prev) live.blinkUntil.set(p._studentId, Date.now() + 6000);
        live.prevAlert.set(p._studentId, p.alertCount || 0);
        live.progs.set(p._studentId, p);
      });
      snap.docChanges().forEach(c => { if (c.type === 'removed') live.progs.delete(c.doc.data().studentId || c.doc.id.slice(asId.length + 1)); });
      first = false;
      renderLive();
      if (live.peekId) renderPeek();
    }, e => { el.innerHTML = '<div style="color:#ef4444;padding:20px;">실시간 연결 오류: ' + escHtml(e.message) + '</div>'; });
    live.ticker = setInterval(() => {
      // 현황판이 화면에서 사라졌으면 구독을 끊는다.
      if (!el.offsetParent) { stopLive(); return; }
      renderLive();
    }, 5000);
  }
  function liveState(p) {
    if (!p || (!p.startTime && p.status !== 'submitted')) return 'none';
    if (p.status === 'submitted') return 'done';
    if (p.pendingAnswers) return 'fail';
    return 'doing';
  }
  function renderLive() {
    const el = document.getElementById('liveBoard');
    if (!live.asId) return;
    const a = live.assignment || {};
    const now = Date.now();
    // 대상 학생 + 대상 밖이지만 기록이 있는 학생(마스터 등)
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
    const dur = Number(a.duration) || 0;
    const card = r => {
      const p = r.p || {};
      const label = { none: '미입장', doing: '푸는 중', done: '제출', fail: '제출 실패' }[r.state];
      let lines = '';
      if (r.state !== 'none') {
        const answered = typeof p.answeredCount === 'number' ? p.answeredCount : null;
        const total = liveTotal(r.id, p);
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
      const click = r.state === 'none' ? '' : ` onclick="openLivePeek(${jsArg(r.id)})"`;
      return `<div class="live-card st-${r.state}${blink ? ' blink' : ''}" data-sid="${escHtml(r.id)}"${click}>
        <div class="lc-name">${escHtml(r.num !== '' ? r.num + '. ' : '')}${escHtml(r.name)}</div>
        <div class="lc-sub">${label}</div>${lines}</div>`;
    };
    el.innerHTML = `<div class="live-legend">
        <span><i style="background:rgba(148,163,184,0.6)"></i>미입장 ${cnt.none}</span>
        <span><i style="background:#3b82f6"></i>푸는 중 ${cnt.doing}</span>
        <span><i style="background:#22c55e"></i>제출 ${cnt.done}</span>
        <span><i style="background:#ef4444"></i>제출 실패 ${cnt.fail}</span>
        <span>· 카드를 누르면 현재 답을 봅니다 · ${Math.round(LIVE_OFFLINE_MS / 1000)}초 넘게 소식이 없으면 '연결 끊김'</span>
      </div>
      ${rows.length ? liveBody(rows, card) : '<div class="empty-state">대상 학생이 없습니다.</div>'}`;
    live.blinkUntil.forEach((t, id) => { if (t <= now) live.blinkUntil.delete(id); });
  }
  // 자리판 모양으로(자리 배치가 있으면) — 자리에 없는 학생은 아래에 번호 순
  function liveBody(rows, card) {
    const byId = new Map(rows.map(r => [r.id, r]));
    const lay = live.plan ? seatLayout(live.plan, rows.map(r => r.id)) : { cols: 0 };
    if (!lay.cols || lay.cells.every(x => !x?.sid)) return `<div class="live-grid">${rows.map(card).join('')}</div>`;
    const nRows = lay.cells.length / lay.cols, cells = [];
    for (let dr = 0; dr < nRows; dr++) for (let dc = 0; dc < lay.cols; dc++) {
      const r = liveFlip ? nRows - 1 - dr : dr, c = liveFlip ? lay.cols - 1 - dc : dc, x = lay.cells[r * lay.cols + c];
      cells.push(!x ? '<div class="live-gap"></div>' : x.sid ? card(byId.get(x.sid)) : '<div class="live-seat-empty"></div>');
    }
    const front = '<div class="live-front">칠판 · 교탁</div>';
    const rest = rows.filter(r => lay.rest.includes(r.id));
    return `<div class="live-bar"><span>자리: ${escHtml(live.plan.title || '자리 배치')} · ${liveFlip ? '교사 시점' : '학생 시점'}</span><button class="btn ghost sm" onclick="toggleLiveFlip()">${liveFlip ? '학생 시점으로' : '교사 시점으로'}</button></div>`
      + `<div class="live-seatwrap">${liveFlip ? '' : front}<div class="live-grid is-seats" style="--cols:${lay.cols}">${cells.join('')}</div>${liveFlip ? front : ''}</div>`
      + (rest.length ? `<div class="live-bar"><span>자리 배치에 없는 학생</span></div><div class="live-grid">${rest.map(card).join('')}</div>` : '');
  }
  // 다른 화면에 갔다가 돌아와 현황판이 다시 보이면 구독을 다시 연다.
  new IntersectionObserver(ents => {
    if (ents.some(e => e.isIntersecting) && ST._resultMode === 'live' && !live.unsub) {
      const v = document.getElementById('res_asId').value;
      if (v) startLive(v);
    }
  }).observe(document.getElementById('liveBoard'));
  window.openLivePeek = (sid) => {
    live.peekId = sid;
    document.getElementById('livePeekModal')?.remove();
    const m = document.createElement('div');
    m.id = 'livePeekModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;align-items:flex-start;justify-content:center;background:rgba(0,0,0,0.5);padding:20px;overflow-y:auto;';
    m.onclick = e => { if (e.target === m) closeLivePeek(); };
    document.body.appendChild(m);
    renderPeek();
  };
  window.closeLivePeek = () => { live.peekId = ''; document.getElementById('livePeekModal')?.remove(); };
  function renderPeek() {
    const m = document.getElementById('livePeekModal');
    if (!m) return;
    const p = live.progs.get(live.peekId) || {};
    const la = p.liveAnswers || {};
    const keys = [...live.qOrder.filter(k => k in la), ...Object.keys(la).filter(k => !live.qOrder.includes(k))];
    const body = keys.length ? keys.map((k, i) => `<div style="margin-bottom:12px;">
        <div style="font-weight:700;font-size:0.82rem;margin-bottom:4px;">${escHtml(live.qTitles[k] || `Q${i + 1}`)}</div>
        <pre style="white-space:pre-wrap;word-break:break-word;margin:0;padding:8px 10px;border-radius:8px;background:rgba(148,163,184,0.12);font-size:0.8rem;min-height:1.6em;">${la[k] ? escHtml(la[k]) : '<span style="color:var(--sub)">(아직 답 없음)</span>'}</pre></div>`).join('')
      : '<div class="empty-state">아직 받은 답이 없습니다. (학생 화면이 30초마다 보냅니다)</div>';
    const scroll = m.querySelector('.lp-body')?.scrollTop || 0;
    m.innerHTML = `<div class="card" style="max-width:720px;width:100%;margin:auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;">
        <b>${escHtml(p.num ? p.num + '. ' : '')}${escHtml(p.name || '')} — 현재 답 (읽기 전용, 실시간)</b>
        <button class="btn ghost sm" onclick="closeLivePeek()">닫기</button>
      </div>
      <div style="font-size:0.75rem;color:var(--sub);margin-bottom:10px;">마지막 수신 ${escHtml(fmtTs(p.lastSeenAt) || '-')}${p.status === 'submitted' ? ' · 제출함' : ''}</div>
      <div class="lp-body" style="max-height:70vh;overflow-y:auto;">${body}</div>
    </div>`;
    const b = m.querySelector('.lp-body'); if (b) b.scrollTop = scroll;
  }

  window.loadResults = async () => {
    const asId = document.getElementById('res_asId').value;
    if (ST._resultMode === 'live') { if (asId !== live.asId || !live.unsub) startLive(asId); return; }
    stopLive();
    if (ST._resultMode === 'grade') { loadQGrade(asId); return; }
    const el = document.getElementById('resultTable');
    if (!asId) { el.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-chart"/></svg></div>배정을 선택하세요.</div>'; return; }
    showLoading(true);
    try {
      // "exam:<시험ID>" = 그 시험의 모든 배정(반) 결과를 한 표로
      const examAll = asId.startsWith('exam:');
      let progSnap = await getDocs(query(collection(db,'exam_progress'), examAll ? where('examId','==',asId.slice(5)) : where('asId','==',asId)));
      let progs = progSnap.docs.map(d=>({id:d.id,...d.data()}));
      // fallback: doc ID prefix (migrated/old docs that lack asId field)
      if (!progs.length && !examAll) {
        const allSnap = await getDocs(collection(db,'exam_progress'));
        progs = allSnap.docs.filter(d=>d.id.startsWith(asId+'_')).map(d=>({id:d.id,...d.data()}));
      }
      if (!progs.length) { el.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-chart"/></svg></div>결과가 없습니다.</div>'; showLoading(false); return; }
      // 정렬: 학년→반→번호
      progs.sort((a,b) => {
        if (a.grade!==b.grade) return String(a.grade).localeCompare(String(b.grade));
        if (a.class!==b.class) return String(a.class).localeCompare(String(b.class));
        return parseInt(a.num||0) - parseInt(b.num||0);
      });
      progs.forEach(p => { p._studentId = p.studentId||p.id.split('_').slice(1).join('_')||''; });
      window._resultsAsId = asId;
      window._resultsProgs = progs;
      const html = `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:0.85rem;">
        <thead><tr style="border-bottom:2px solid var(--border-card);">
          <th style="padding:8px 12px;"><input type="checkbox" onchange="document.querySelectorAll('.res-chk').forEach(c=>c.checked=this.checked)"></th>
          <th style="text-align:left;padding:8px 12px;color:var(--sub);">학년/반/번호</th>
          <th style="text-align:left;padding:8px 12px;color:var(--sub);">이름</th>
          <th style="text-align:center;padding:8px 12px;color:var(--sub);">유형</th>
          <th style="text-align:right;padding:8px 12px;color:var(--sub);">점수</th>
          <th style="text-align:left;padding:8px 12px;color:var(--sub);white-space:nowrap;">시작</th>
          <th style="text-align:left;padding:8px 12px;color:var(--sub);white-space:nowrap;">제출</th>
          <th style="text-align:right;padding:8px 12px;color:var(--sub);white-space:nowrap;">소요</th>
          <th style="text-align:right;padding:8px 12px;color:var(--sub);">이탈</th>
          <th style="text-align:right;padding:8px 12px;color:var(--sub);">붙여넣기</th>
          <th style="text-align:right;padding:8px 12px;color:var(--sub);" title="새로고침·다른 기기에서 다시 들어온 것까지 센 입장 횟수">입장</th>
          <th style="text-align:left;padding:8px 12px;color:var(--sub);">상태</th>
          <th style="text-align:center;padding:8px 12px;color:var(--sub);">채점</th>
        </tr></thead>
        <tbody>${progs.map(p=>`<tr style="border-bottom:1px solid var(--border-card);">
          <td style="padding:8px 12px;"><input type="checkbox" class="res-chk" value="${escHtml(p.id)}"></td>
          <td style="padding:8px 12px;">${escHtml(p.grade||'-')}학년 ${escHtml(p.class||'-')}반 ${escHtml(p.num||'-')}번</td>
          <td style="padding:8px 12px;font-weight:700;">${escHtml(p.name||'-')}</td>
          <td style="padding:8px 12px;text-align:center;font-weight:800;color:#7c4dff;">${p.form ? escHtml(p.form)+'형' : '-'}</td>
          <td style="padding:8px 12px;text-align:right;font-weight:800;color:var(--accent);">${p.status==='submitted'&&p.needsManual ? '<span style="color:#f59e0b;font-weight:700;">채점 전</span>' : escHtml(p.totalScore!==undefined?p.totalScore:'-')+(p.totalPoints?'/'+escHtml(p.totalPoints):'')}</td>
          <td style="padding:8px 12px;white-space:nowrap;color:var(--sub);">${escHtml(fmtTs(p.startTime))}</td>
          <td style="padding:8px 12px;white-space:nowrap;">${escHtml(fmtTs(p.submitTime))}</td>
          <td style="padding:8px 12px;text-align:right;white-space:nowrap;">${escHtml(fmtElapsed(elapsedOf(p)))}${p.late ? ' <span style="padding:2px 7px;border-radius:50px;font-size:0.7rem;font-weight:800;background:rgba(239,68,68,0.15);color:#ef4444;">시간초과</span>' : ''}</td>
          <td style="padding:8px 12px;text-align:right;color:${(p.alertCount||0)>3?'#ef4444':'var(--sub)'};">${escHtml(p.alertCount||0)}</td>
          <td style="padding:8px 12px;text-align:right;color:${(p.pasteBlockCount||0)>0?'#ef4444':'var(--sub)'};">${escHtml(p.pasteBlockCount||0)}</td>
          <td style="padding:8px 12px;text-align:right;color:${(p.enterCount||0)>2?'#ef4444':'var(--sub)'};">${escHtml(p.enterCount||0)}</td>
          <td style="padding:8px 12px;"${p.enterError&&!p.startTime?` title="${escHtml(fmtTs(p.enterErrorAt)+' '+p.enterError)}"`:''}><span style="padding:3px 10px;border-radius:50px;font-size:0.75rem;font-weight:700;background:${p.status==='submitted'?'rgba(34,197,94,0.15)':p.enterError&&!p.startTime?'rgba(239,68,68,0.15)':'rgba(245,158,11,0.15)'};color:${p.status==='submitted'?'#22c55e':p.enterError&&!p.startTime?'#ef4444':'#f59e0b'}">${p.status==='submitted'?'제출':(p.pendingAnswers?'답안 보관됨':(p.enterError&&!p.startTime?'입장 오류':'진행중'))}</span></td>
          <td style="padding:8px 12px;text-align:center;white-space:nowrap;">${p.status!=='submitted'&&p.pendingAnswers?`<button class="btn sm" title="${escHtml(p.submitError||'')}" onclick="adoptPendingAnswers(${jsArg(p.id)})">보관 답안 반영</button> `:''}<button class="btn ghost sm" onclick="gradeStudent(${jsArg(p.asId || asId)},${jsArg(p._studentId)},${jsArg(p.id)})">채점</button></td>
        </tr>`).join('')}</tbody>
      </table></div>`;
      el.innerHTML = html;
    } catch(e) { el.innerHTML = '<div style="color:#ef4444;padding:20px;">오류: '+e.message+'</div>'; }
    showLoading(false);
  };

  window.exportResults = async () => {
    const asId = document.getElementById('res_asId').value;
    if (!asId) { toast('배정을 선택하세요.', 'error'); return; }
    showLoading(true);
    const examAll = asId.startsWith('exam:');
    const progSnap = await getDocs(query(collection(db,'exam_progress'), examAll ? where('examId','==',asId.slice(5)) : where('asId','==',asId)));
    const progs = progSnap.docs.map(d=>d.data());
    progs.sort((a,b) => String(a.grade).localeCompare(String(b.grade)) || String(a.class).localeCompare(String(b.class)) || parseInt(a.num||0)-parseInt(b.num||0));
    const rows = [['학년','반','번호','이름','유형','점수','만점','시작','제출','소요','시간초과','이탈횟수','붙여넣기차단횟수','입장횟수','상태']];
    progs.forEach(p => rows.push([p.grade,p.class,p.num,p.name,p.form||'',p.totalScore??'',p.totalPoints??'',fmtTs(p.startTime),fmtTs(p.submitTime),fmtElapsed(elapsedOf(p)),p.late?'O':'',p.alertCount||0,p.pasteBlockCount||0,p.enterCount||0,p.status]));
    // 0점이 빈칸이 되지 않게 ?? 사용. =,+,-,@로 시작하는 값은 엑셀이 수식으로
    // 실행하므로(진행 기록의 이름은 학생 쪽에서 쓴다) 앞에 '를 붙인다.
    const cell = c => { let v = String(c ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g,'""')}"`; };
    const csv = rows.map(r=>r.map(cell).join(',')).join('\n');
    const blob = new Blob(['﻿'+csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `exam_results_${asId.replace(':', '_')}.csv`;
    a.click();
    showLoading(false);
  };

  // ── 결과 PDF 내보내기 (선택 학생 일괄, 브라우저 인쇄로 PDF 저장) ──
  window.exportResultsPDF = async () => {
    const progs = window._resultsProgs || [];
    if (!progs.length) { toast('먼저 배정을 선택해 결과를 불러오세요.', 'error'); return; }
    const checked = [...document.querySelectorAll('.res-chk:checked')].map(c => c.value);
    if (!checked.length) { toast('내보낼 학생을 선택하세요.', 'error'); return; }
    const selected = progs.filter(p => checked.includes(p.id));
    const asId = window._resultsAsId;
    showLoading(true);
    try {
      const examId = selected[0].examId;
      const examSnap = await getDoc(doc(db,'exams', examId));
      const examTitle = examSnap.exists() ? (examSnap.data().title||'') : '';
      let qSnap;
      try { qSnap = await getDocs(query(collection(db,'exam_questions'), where('examId','==',examId), orderBy('order','asc'))); }
      catch(e) { qSnap = await getDocs(query(collection(db,'exam_questions'), where('examId','==',examId))); }
      // 채점/검토 화면은 정답을 보여줘야 하므로 exam_answers를 다시 합친다.
      const questions = await attachAnswers(
        qSnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.order||0)-(b.order||0))
      );
      const typeLabel = { mc:'객관식', sa:'주관식', essay:'서술형', code:'코딩' };

      const pages = [];
      for (const p of selected) {
        const resSnap = await getDocs(query(collection(db,'exam_results'), where('asId','==',p.asId || asId), where('studentId','==',p._studentId)));
        const items = resSnap.docs.map(d=>({docId:d.id,...d.data()})).sort((a,b)=>(a.qIdx||0)-(b.qIdx||0));
        await ensureAnswerKo(items);
        const rows = items.map((r,ri) => {
          // questionId가 있으면 그걸로 찾는다 — 제출 뒤에 문항 순서를 바꿨으면 번호(qIdx)는 어긋난다.
          const q = (r.questionId && questions.find(qq=>qq.id===r.questionId)) || questions[r.qIdx] || {};
          let correctAnswerHtml;
          if (q.type === 'mc') {
            correctAnswerHtml = escHtml(q.options && q.options[parseInt(q.answer)] !== undefined ? `${parseInt(q.answer)+1}번. ${q.options[parseInt(q.answer)]}` : (q.answer??''));
          } else if (q.type === 'code') {
            correctAnswerHtml = (q.testCases && q.testCases.length)
              ? q.testCases.map((tc,ti)=>`<div style="margin-top:2px;">#${ti+1} 입력: <code>${escHtml(tc.input||'')}</code> → 출력: <code>${escHtml(tc.expected||'')}</code></div>`).join('')
              : '(테스트케이스 없음 — 코드 채점은 실행 결과로 판단)';
          } else {
            correctAnswerHtml = escHtml(q.answer||'');
          }
          const isCode = (r.type||q.type) === 'code';
          const rType = r.type||q.type;
          const typeColor = isCode ? '#7c4dff' : rType==='sa' ? '#22c55e' : rType==='essay' ? '#f59e0b' : '#2a5ce6';
          const answerBlock = isCode
            ? `<div style="background:#1a1f2e;color:#dde2f0;border-radius:10px;padding:14px 16px;margin-bottom:12px;overflow-x:auto;"><b style="color:#9aa4c0;font-size:0.82rem;">학생 답:</b><pre style="margin:8px 0 0;white-space:pre;font-family:'SF Mono',Consolas,monospace;font-size:0.86rem;line-height:1.6;">${escHtml(r.value||'(미답)')}</pre></div>`
            : `<div style="font-size:0.92rem;background:#f7f8fb;border-radius:10px;padding:12px 14px;margin-bottom:12px;white-space:pre-wrap;word-break:break-word;line-height:1.6;"><b>학생 답:</b> ${escHtml(r.value||'(미답)')}${r.valueKo ? `<br><span style="color:#555;"><b>한국어 번역:</b> ${escHtml(r.valueKo)}</span>` : ''}</div>`;
          return `
            <div style="border:1px solid #eaeaf0;border-radius:14px;padding:20px 22px;margin-bottom:16px;box-shadow:0 1px 3px rgba(0,0,0,0.04);break-inside:avoid;">
              <div style="font-size:0.8rem;font-weight:800;color:${typeColor};margin-bottom:8px;letter-spacing:-0.01em;">Q${(r.qIdx??ri)+1}. ${escHtml(typeLabel[r.type||q.type]||'')} · 배점 ${r.maxScore??q.points??0}점</div>
              <div style="font-weight:800;font-size:1.02rem;margin-bottom:6px;letter-spacing:-0.01em;">${escHtml(q.title||r.title||'')}</div>
              ${(r.content||q.content) ? `<div style="font-size:0.92rem;color:#444;margin-bottom:14px;white-space:pre-wrap;line-height:1.6;">${escHtml(r.content||q.content)}</div>` : ''}
              ${answerBlock}
              <div style="font-size:0.86rem;color:#555;margin-bottom:10px;line-height:1.7;"><b style="color:#333;">정답:</b> ${correctAnswerHtml}</div>
              <div style="font-size:0.9rem;font-weight:800;color:${(r.score||0)>=(r.maxScore||0)&&(r.maxScore||0)>0?'#1a8a3f':'#c0392b'};">획득 점수: ${r.score??0} / ${r.maxScore??0}</div>
              ${r.feedback ? `<div style="font-size:0.8rem;color:#999;margin-top:6px;">피드백: ${escHtml(r.feedback)}</div>` : ''}
            </div>`;
        }).join('');
        pages.push(`
          <div style="page-break-after:always;padding:40px 0;font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#1a1a1a;">
            <div style="max-width:760px;margin:0 auto;padding:0 24px;">
              <h1 style="font-size:1.5rem;font-weight:900;margin:0 0 6px;letter-spacing:-0.02em;">${escHtml(examTitle)}</h1>
              <div style="font-size:0.92rem;color:#666;margin-bottom:26px;">${escHtml(p.grade||'-')}학년 ${escHtml(p.class||'-')}반 ${escHtml(p.num||'-')}번 ${escHtml(p.name||'')} · 총점 ${p.totalScore??'-'} / ${p.totalPoints??'-'}</div>
              ${rows || '<div style="color:#999;">채점 결과가 없습니다.</div>'}
            </div>
          </div>`);
      }
      const win = window.open('', '_blank');
      win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escHtml(examTitle)} 결과</title>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
        <style>
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; color-adjust: exact; }
          @media print { body { margin:0; } }
          body { margin:0; background:#fff; }
        </style>
        </head><body>${pages.join('')}</body></html>`);
      win.document.close();
      win.onload = () => win.print();
    } catch(e) { toast('PDF 생성 오류: '+e.message, 'error'); }
    showLoading(false);
  };


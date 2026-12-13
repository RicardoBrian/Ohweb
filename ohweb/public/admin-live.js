// 시험 관리(admin.html) — 실시간 현황판·결과 PDF. admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { collection, getDocs, doc, query, where, orderBy, getDoc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { seatLayout } from './k/obs-core.js';
import { ST } from './admin-state.js?v=20261213a';
import { appKey, showLoading, toast } from './admin-core.js?v=20261213a';
import { attachAnswers, examFormsOf } from './admin-exam.js?v=20261213a';
import { elapsedOf, fmtElapsed, fmtTs, normGC, tsMs } from './admin-assign.js?v=20261213a';
import { csvText, sortProgs } from './k/exam-result-core.js?v=1218';
import { LIVE_OFFLINE_MS, newLive, loadLiveContext, applyProgSnapshot, stopLiveState, liveRows, liveCardHtml, liveLegendHtml, liveBodyHtml, peekBodyHtml, peekMeta } from './k/exam-live-core.js?v=1222';
import { ensureAnswerKo, escHtml, jsArg, loadQGrade } from './admin-grade.js?v=20261213a';

  // ── 실시간 현황판 ──
  // exam_progress(asId==선택 배정)를 onSnapshot으로 구독해 학생 카드로 보여준다.
  // 배정 대상 학생 중 기록이 없으면 미입장. 현황판이 화면에서 사라지면
  // (다른 탭·메뉴로 이동, 결과 표로 전환, 배정 변경) 구독을 끊는다.
  export const live = newLive();
  // 자리판 보는 방향: 기본 = 교사 시점(교탁이 아래, 좌우 반대 — 앞에 서서 보는 모양). 자리 배치 화면의 flip 과 같은 뜻
  let liveFlip = true; try { const v = localStorage.getItem('live_flip'); if (v != null) liveFlip = v === '1'; } catch (e) {}
  window.toggleLiveFlip = () => { liveFlip = !liveFlip; try { localStorage.setItem('live_flip', liveFlip ? '1' : '0'); } catch (e) {} renderLive(); };
  function stopLive() { stopLiveState(live); document.getElementById('livePeekModal')?.remove(); }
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
      const ctx = await loadLiveContext(db, asId);
      if (live.asId !== asId) return;
      Object.assign(live, ctx);
    } catch (e) {
      if (live.asId === asId) el.innerHTML = '<div style="color:#ef4444;padding:20px;">오류: ' + escHtml(e.message) + '</div>';
      return;
    }
    let first = true;
    live.unsub = onSnapshot(query(collection(db, 'exam_progress'), where('asId', '==', asId)), snap => {
      applyProgSnapshot(live, asId, snap, first);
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
  function renderLive() {
    const el = document.getElementById('liveBoard');
    if (!live.asId) return;
    const now = Date.now();
    const { rows, cnt } = liveRows(live);
    const card = r => liveCardHtml(r, live, now, r => ` onclick="openLivePeek(${jsArg(r.id)})"`);
    el.innerHTML = liveLegendHtml(cnt)
      + (rows.length ? liveBodyHtml(rows, live, liveFlip, card, f => `<button class="btn ghost sm" onclick="toggleLiveFlip()">${f ? '학생 시점으로' : '교사 시점으로'}</button>`) : '<div class="empty-state">대상 학생이 없습니다.</div>');
    live.blinkUntil.forEach((t, id) => { if (t <= now) live.blinkUntil.delete(id); });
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
    const body = peekBodyHtml(live, p);
    const scroll = m.querySelector('.lp-body')?.scrollTop || 0;
    m.innerHTML = `<div class="card" style="max-width:720px;width:100%;margin:auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;">
        <b>${escHtml(p.num ? p.num + '. ' : '')}${escHtml(p.name || '')} — 현재 답 (읽기 전용, 실시간)</b>
        <button class="btn ghost sm" onclick="closeLivePeek()">닫기</button>
      </div>
      <div style="font-size:0.75rem;color:var(--sub);margin-bottom:10px;">${peekMeta(p)}</div>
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
    sortProgs(progs);
    const csv = csvText(progs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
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


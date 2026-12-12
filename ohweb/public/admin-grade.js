// 시험 관리(admin.html) — 문항별 채점·AI 채점·채점 모달. admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { collection, getDocs, doc, query, where, setDoc, getDoc, serverTimestamp, writeBatch, updateDoc, deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { syncExamToScore, examWarn } from './exam-score-sync.js?v=20261127a';
import { ST } from './admin-state.js?v=20261212b';
import { showLoading, toast } from './admin-core.js?v=20261212b';
import { gtranslate } from './admin-legacy.js?v=20261212b';
import { attachAnswers } from './admin-exam.js?v=20261212b';

  // ── 학생 답 한국어 번역 ──
  // 영어·중국어·러시아어로 시험을 본 학생의 단답형·서술형 답을 채점 화면(문항별 채점,
  // 학생별 채점 창, 결과 PDF)에서 한국어 번역과 함께 보여준다. 번역은 /api/translate
  // (원문 언어 자동 판별)로 한 번만 하고 exam_results.valueKo 에 저장해 다시 쓴다.
  // 채점은 원문 기준 — 번역은 읽기 돕는 용도.
  const ansNeedsKo = r => (r.type === 'sa' || r.type === 'essay') && String(r.value ?? '').trim() !== ''
    && ((r.lang && r.lang !== 'ko') || /[\u0400-\u04FF\u4E00-\u9FFF]/.test(String(r.value)));
  export async function ensureAnswerKo(rs) {
    const need = rs.filter(r => ansNeedsKo(r) && !r.valueKo && r.docId);
    for (let i = 0; i < need.length; i += 50) {
      const chunk = need.slice(i, i + 50);
      try {
        const out = await gtranslate(chunk.map(r => String(r.value)), 'ko', 'auto');
        await Promise.all(chunk.map(async (r, k) => {
          if (!out[k]) return;
          r.valueKo = out[k];
          try { await updateDoc(doc(db, 'exam_results', r.docId), { valueKo: out[k] }); } catch (e) { /* 저장 못 해도 화면엔 보인다 */ }
        }));
      } catch (e) { console.error('답 번역 실패', e); toast('학생 답 번역 실패: ' + e.message, 'error'); return; }
    }
  }
  const koBox = (r, color) => r.valueKo ? `<div style="white-space:pre-wrap;word-break:break-word;font-size:0.85rem;line-height:1.55;margin-top:6px;padding:8px 12px;border-left:3px solid var(--accent, #2a5ce6);color:${color || 'inherit'};"><b style="font-size:0.75rem;">한국어 번역</b><br>${escHtml(r.valueKo)}</div>` : '';

  // ── 문항별 채점 ──
  // 결과 조회의 [문항별 채점]. 문항 하나를 고르면 그 문항을 받은 학생 답이 차례로
  // 나오고, 점수·사유를 넣으면 바로 exam_results 에 "임시"로 저장한다(teacherGradedAt).
  // 진행 기록의 needsManual 은 그대로 두므로 학생에게는 아직 "채점 대기"로 보인다
  // (학생 결과는 needsManual 이 풀려야 나온다 — ohinfo /api/exam). 반마다 [공개]를
  // 누르면 그 반에서 채점이 다 끝난 학생만 총점을 계산해 needsManual 을 푼다.
  // 객관식은 서버가 남긴 맞음/틀림(check)으로 공개할 때 점수를 채운다.
  const qg = { sel: '', examId: '', exam: {}, worker: null, questions: [], results: [], progs: [], qId: '', onlyTodo: false };
  const QG_TYPE = { mc: '객관식', sa: '단답형', essay: '서술형', code: '코딩' };
  const qgAuto = fb => typeof fb === 'string' && (fb === 'correct' || fb.startsWith('wrong:') || fb.startsWith('cases:'));
  // 선생님이 점수를 매겨야 하는 결과인가(객관식은 공개할 때 자동으로 채운다)
  const qgNeeds = r => r.type !== 'mc' && r.feedback === 'manual';
  const qgProgOf = r => qg.progs.find(p => p.asId === r.asId && p._studentId === r.studentId);
  const qgDone = r => !!r.teacherGradedAt || !qgNeeds(r) || qgProgOf(r)?.needsManual === false;
  const qgClassKey = p => `${p.grade || '-'}학년 ${p.class || '-'}반`;

  export async function loadQGrade(sel) {
    const el = document.getElementById('qGradeBoard');
    if (!sel) { el.innerHTML = '<div class="empty-state">배정을 선택하세요.</div>'; return; }
    el.innerHTML = '<div class="empty-state">불러오는 중…</div>';
    try {
      const examAll = sel.startsWith('exam:');
      let examId = examAll ? sel.slice(5) : (ST._assignCache[sel]?.examId || '');
      if (!examId) { const a = await getDoc(doc(db, 'exam_assignments', sel)); examId = a.exists() ? a.data().examId : ''; }
      const by = examAll ? where('examId', '==', examId) : where('asId', '==', sel);
      const [pSnap, rSnap, qSnap, eSnap, wSnap] = await Promise.all([
        getDocs(query(collection(db, 'exam_progress'), by)),
        getDocs(query(collection(db, 'exam_results'), by)),
        getDocs(query(collection(db, 'exam_questions'), where('examId', '==', examId))),
        getDoc(doc(db, 'exams', examId)),
        getDoc(doc(db, 'appSettings', 'aiGradingWorker')).catch(() => null),
      ]);
      qg.sel = sel; qg.examId = examId;
      qg.exam = eSnap.exists() ? eSnap.data() : {};
      qg.worker = wSnap?.exists() ? wSnap.data() : null;
      qg.progs = pSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.status === 'submitted')
        .map(p => ({ ...p, _studentId: p.studentId || p.id.split('_').slice(1).join('_') }));
      qg.results = rSnap.docs.map(d => ({ docId: d.id, ...d.data() }));
      qg.questions = await attachAnswers(qSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0)));
      if (qg.qId !== AI_REVIEW && !qg.questions.some(q => q.id === qg.qId)) {
        // 처음엔 채점할 게 남은 첫 문항
        qg.qId = (qg.questions.find(q => qg.results.some(r => r.questionId === q.id && !qgDone(r))) || qg.questions[0] || {}).id || '';
      }
      renderQGrade();
      aiWatchJob();
      if (qg.results.some(r => ansNeedsKo(r) && !r.valueKo)) { await ensureAnswerKo(qg.results); if (qg.sel === sel) renderQGrade(); }
    } catch (e) { el.innerHTML = '<div style="color:#ef4444;padding:20px;">오류: ' + escHtml(e.message) + '</div>'; }
  }

  // 학생 답 카드 하나(문항 화면·AI 검토 화면 같이 씀)
  const qgPill = (t, bg, fg) => `<span style="padding:2px 9px;border-radius:50px;font-size:0.75rem;font-weight:800;background:${bg};color:${fg || 'inherit'};">${t}</span>`;
  function qgCard(q, r) {
      const max = Number(q.points) || 0;
      const quick = max <= 10;
      const pill = qgPill;
        const p = qgProgOf(r), done = qgDone(r), published = p?.needsManual === false;
        const val = q.type === 'mc' ? (r.value === '' || r.value == null ? '(미답)' : `${parseInt(r.value) + 1}번. ${q.options?.[parseInt(r.value)] ?? ''}`) : String(r.value ?? '');
        const cur = r.teacherGradedAt || published || !qgNeeds(r) ? (r.type === 'mc' && r.feedback === 'manual' && !r.teacherGradedAt ? (r.check === 'correct' ? max : 0) : (r.score ?? 0)) : '';
        const reason = qgAuto(r.feedback) || r.feedback === 'manual' ? '' : (r.feedback || '');
        const btns = quick ? Array.from({ length: max + 1 }, (_, s) => `<button type="button" class="btn sm ${String(cur) === String(s) ? 'accent' : 'ghost'}" style="min-width:34px;padding:4px 0;" onclick="qgScore(${jsArg(r.docId)},${s})">${s}</button>`).join('') : '';
        return `<div class="qg-card" id="qg_${escHtml(r.docId)}" style="border-bottom:1px solid var(--border-card);padding:14px 2px;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:0.82rem;margin-bottom:6px;">
            <span><b>${escHtml(r.grade || '-')}-${escHtml(r.class || '-')} ${escHtml(r.num || '')}번 ${escHtml(r.name || '')}</b>${p?.form ? ` · ${escHtml(p.form)}형` : ''}${examWarn(p) ? ` <span style="color:#b45309;font-weight:700;"><svg width="13" height="13" style="vertical-align:-2px;margin-right:3px;"><use href="#ic-alert"/></svg>${escHtml(examWarn(p).split(' — ')[0].replace(/^⚠\s*/, ''))}</span>` : ''}</span>
            <span>${published ? pill('공개됨', 'rgba(34,197,94,0.15)', '#16a34a') : done ? pill('채점함', 'rgba(120,120,120,0.14)', 'var(--sub)') : pill('채점 전', 'rgba(245,158,11,0.18)', '#b45309')}</span>
          </div>
          <div style="white-space:pre-wrap;word-break:break-word;font-size:0.92rem;line-height:1.55;padding:10px 12px;border-radius:10px;background:var(--glass-strong);">${val.trim() ? escHtml(val) : '<span style="color:var(--sub);">(빈 답)</span>'}</div>${koBox(r)}
          ${q.type === 'essay' || q.type === 'sa' ? `<div style="font-size:0.75rem;color:var(--sub);margin-top:4px;">${val.replace(/\s/g, '').length}자 (공백 빼고) · ${val.length}자</div>` : ''}
          ${r.feedback && qgAuto(r.feedback) ? `<div style="font-size:0.75rem;color:var(--sub);margin-top:4px;">자동 판정: ${escHtml(r.feedback)}</div>` : ''}
          ${aiBox(r, done)}
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px;">
            <div style="display:flex;gap:4px;flex-wrap:wrap;">${btns}</div>
            <input class="inp qg-score" type="number" min="0" max="${max}" value="${escHtml(cur)}" style="width:72px;padding:6px 8px;" data-docid="${escHtml(r.docId)}" onchange="qgScore(${jsArg(r.docId)},this.value)" title="점수 (0~${max})">
            <span style="font-size:0.8rem;color:var(--sub);">/ ${max}</span>
            <input class="inp qg-reason" value="${escHtml(reason)}" placeholder="사유 (학생에게 보임, 비워도 됨)" style="flex:1;min-width:200px;padding:6px 10px;" onchange="qgReason(${jsArg(r.docId)},this.value)">
          </div>
        </div>`;
  }

  function renderQGrade(focusDocId) {
    const el = document.getElementById('qGradeBoard');
    if (!qg.progs.length) { el.innerHTML = '<div class="empty-state">제출한 학생이 없습니다.</div>'; return; }
    const pill = (t, bg, fg) => `<span style="padding:2px 9px;border-radius:50px;font-size:0.75rem;font-weight:800;background:${bg};color:${fg || 'inherit'};">${t}</span>`;
    // 반별 공개
    const classes = AG.groupBy(qg.progs.slice().sort((a, b) => String(a.grade).localeCompare(String(b.grade)) || String(a.class).localeCompare(String(b.class), 'ko', { numeric: true })), qgClassKey);
    const classRow = classes.map(g => {
      const pub = g.items.filter(p => p.needsManual === false).length;
      const ready = g.items.filter(p => p.needsManual !== false && qg.results.filter(r => r.asId === p.asId && r.studentId === p._studentId).every(qgDone)).length;
      const left = g.items.length - pub - ready;
      return `<div style="display:flex;align-items:center;gap:8px;padding:8px 12px;border:1px solid var(--border-card);border-radius:12px;background:var(--glass);">
        <b>${escHtml(g.key)}</b>
        <span style="font-size:0.78rem;color:var(--sub);">공개 ${pub} · 공개 가능 ${ready}${left ? ` · 채점 중 ${left}` : ''} / ${g.items.length}명</span>
        <button class="btn ${ready ? 'accent' : 'ghost'} sm" ${ready ? '' : 'disabled'} onclick="qgPublish(${jsArg(g.key)})">공개</button>
      </div>`;
    }).join('');
    // 문항 고르기
    const chips = qg.questions.map((q, i) => {
      const rs = qg.results.filter(r => r.questionId === q.id);
      const done = rs.filter(qgDone).length;
      const on = q.id === qg.qId;
      const ai = rs.filter(r => !qgDone(r) && r.aiScore != null && qgProgOf(r)).length;
      return `<button class="btn sm ${on ? '' : 'ghost'}" style="white-space:nowrap;" onclick="qgPick(${jsArg(q.id)})">${q.form ? escHtml(q.form) + '형 ' : ''}Q${i + 1} ${escHtml(QG_TYPE[q.type] || q.type)} ${Number(q.points) || 0}점
        <span style="opacity:0.75;font-weight:600;">${done}/${rs.length}</span>${ai ? ` <span style="opacity:0.85;"><svg width="12" height="12" style="vertical-align:-2px;"><use href="#ic-ai"/></svg>${ai}</span>` : ''}</button>`;
    }).join('');
    const aiLeft = aiPending().length;
    const reviewChip = aiLeft || qg.qId === AI_REVIEW ? `<button class="btn sm ${qg.qId === AI_REVIEW ? 'accent' : 'ghost'}" style="white-space:nowrap;font-weight:800;" onclick="qgPick(${jsArg(AI_REVIEW)})"><svg width="13" height="13" style="vertical-align:-2px;"><use href="#ic-ai"/></svg> AI 제안 검토 ${aiLeft}</button>` : '';
    const q = qg.questions.find(x => x.id === qg.qId);
    let body = '<div class="empty-state">문항을 고르세요.</div>';
    if (qg.qId === AI_REVIEW) body = aiReviewBody();
    else if (q) {
      const max = Number(q.points) || 0;
      const order = (a, b) => String(a.grade).localeCompare(String(b.grade)) || String(a.class).localeCompare(String(b.class), 'ko', { numeric: true }) || (parseInt(a.num) || 0) - (parseInt(b.num) || 0);
      let rs = qg.results.filter(r => r.questionId === q.id && qgProgOf(r)).sort(order);
      const total = rs.length, todo = rs.filter(r => !qgDone(r)).length;
      if (qg.onlyTodo) rs = rs.filter(r => !qgDone(r));
      const content = q.content ? `<div style="white-space:pre-wrap;font-size:0.85rem;color:var(--sub);margin-top:6px;">${escHtml(q.content)}</div>` : '';
      const key = q.type === 'mc' ? (Array.isArray(q.options) && q.answer !== undefined ? `${parseInt(q.answer) + 1}번. ${q.options[parseInt(q.answer)] ?? ''}` : '') : (q.answer || '');
      const card = r => qgCard(q, r);
      body = `<div style="padding:12px 14px;border-radius:12px;background:var(--glass-strong);margin-bottom:12px;">
          <div style="font-weight:800;">${q.form ? escHtml(q.form) + '형 · ' : ''}${escHtml(q.title || '')}</div>
          ${content ? `<details style="margin-top:4px;"><summary style="cursor:pointer;font-size:0.8rem;color:var(--sub);">문항 내용 보기</summary>${content}</details>` : ''}
          ${key ? `<div style="font-size:0.82rem;margin-top:6px;"><b>정답·기준:</b> ${escHtml(key)}</div>` : ''}
        </div>
        ${aiPanel(q, rs)}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
          <span style="font-size:0.85rem;"><b>${total - todo}</b> / ${total}명 채점${todo ? ` · 남은 ${todo}명` : ' · 다 했습니다'}</span>
          <label style="font-size:0.82rem;display:flex;gap:6px;align-items:center;cursor:pointer;"><input type="checkbox" ${qg.onlyTodo ? 'checked' : ''} onchange="qgOnlyTodo(this.checked)"> 채점 전만 보기</label>
        </div>
        ${rs.length ? rs.map(card).join('') : '<div class="empty-state">보일 답이 없습니다.</div>'}`;
    }
    el.innerHTML = `<div style="font-size:0.8rem;color:var(--sub);margin-bottom:8px;">점수·사유는 바로 저장되지만 학생에게는 [공개]를 누른 반만 보입니다. [공개]하면 <b>시험 점수 확인</b>에 이 시험 평가(문항별 점수·사유)가 만들어지고 그 반이 공개됩니다 — 기본점수·감점·이의신청·학기 성적은 거기서. 공개한 뒤 여기서 점수를 고치면 점수 확인에도 바로 반영됩니다.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">${classRow}</div>
      ${aiExamBar()}
      <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;margin-bottom:12px;">${reviewChip}${chips}</div>
      ${body}`;
    if (focusDocId) {
      const next = document.getElementById('qg_' + focusDocId);
      next?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  window.qgPick = (id) => { qg.qId = id; renderQGrade(); window.scrollTo({ top: document.getElementById('qGradeBoard').offsetTop - 80, behavior: 'smooth' }); };
  window.qgOnlyTodo = (on) => { qg.onlyTodo = !!on; renderQGrade(); };
  async function qgSave(docId, data) {
    const r = qg.results.find(x => x.docId === docId);
    if (!r) return false;
    try {
      await updateDoc(doc(db, 'exam_results', docId), { ...data, teacherGradedAt: serverTimestamp() });
      Object.assign(r, data, { teacherGradedAt: new Date() });
      // 이미 공개한 학생이면 총점과 시험 점수 확인도 맞춘다
      const p = qgProgOf(r);
      if (p?.needsManual === false) {
        const rs = qg.results.filter(x => x.asId === p.asId && x.studentId === p._studentId);
        const total = rs.reduce((n, x) => n + (Number(x.score) || 0), 0);
        await updateDoc(doc(db, 'exam_progress', p.id), { totalScore: total });
        p.totalScore = total;
        syncExamToScore(db, { examId: qg.examId, studentIds: [p._studentId] })
          .then(sr => { if (sr.skipped.length) toast('점수 확인에서 직접 고친 학생이라 거기 점수는 그대로 둡니다', 'info'); })
          .catch(e => toast('점수 확인 반영 오류: ' + e.message, 'error'));
      }
      return true;
    } catch (e) { toast('저장 오류: ' + e.message, 'error'); return false; }
  }
  window.qgScore = async (docId, v) => {
    const r = qg.results.find(x => x.docId === docId);
    const q = qg.questions.find(x => x.id === r?.questionId);
    const max = Number(q?.points) || Number(r?.maxScore) || 0;
    const score = Math.max(0, Math.min(max, parseInt(v, 10) || 0));
    // 사유 칸에 쓰다 만 글이 있으면 같이 저장
    const reasonInp = document.querySelector(`#qg_${CSS.escape(docId)} .qg-reason`);
    const reason = reasonInp ? reasonInp.value.trim() : undefined;
    // aiApplied: AI 제안을 그대로 [적용]했는지 — 워커는 선생님이 직접 매긴 답(false)만 채점 예시로 쓴다
    const data = { score, aiApplied: !!r._applyAi };
    delete r._applyAi;
    if (reason !== undefined) data.feedback = reason || (qgAuto(r.feedback) ? r.feedback : '');
    if (!(await qgSave(docId, data))) return;
    // 다음 채점 전 학생으로
    const q2 = qg.results.filter(x => x.questionId === r.questionId && qgProgOf(x))
      .sort((a, b) => String(a.grade).localeCompare(String(b.grade)) || String(a.class).localeCompare(String(b.class), 'ko', { numeric: true }) || (parseInt(a.num) || 0) - (parseInt(b.num) || 0));
    const i = q2.findIndex(x => x.docId === docId);
    const next = q2.slice(i + 1).find(x => !qgDone(x));
    renderQGrade(next?.docId);
  };
  window.qgReason = async (docId, v) => {
    const r = qg.results.find(x => x.docId === docId);
    if (!r) return;
    const reason = String(v || '').trim();
    // 점수를 아직 안 매겼으면 사유만 남기고 채점함으로 치지 않는다
    if (!qgDone(r)) { r._pendingReason = reason; return; }
    await qgSave(docId, { feedback: reason || (qgAuto(r.feedback) ? r.feedback : '') });
  };
  // 반 하나 공개: 채점이 다 끝난 학생만 총점 계산 → needsManual 해제
  window.qgPublish = async (classKey) => {
    const targets = qg.progs.filter(p => qgClassKey(p) === classKey && p.needsManual !== false)
      .filter(p => qg.results.filter(r => r.asId === p.asId && r.studentId === p._studentId).every(qgDone));
    if (!targets.length) return;
    const warns = targets.filter(p => examWarn(p));
    if (!confirm(`${classKey} 학생 ${targets.length}명의 점수를 공개할까요?\n시험 점수 확인에 문항별 점수·사유가 올라가고 그 반이 공개됩니다.`
      + (warns.length ? `\n\n※ 이탈 2회 이상·제출 시간 초과 ${warns.length}명: ${warns.map(p => `${p.num || ''}번 ${p.name || ''}`).join(', ')}\n점수는 그대로 올리고 점수 확인의 비고에 표시합니다. 기본점수 처리는 점수 확인에서 하세요.` : ''))) return;
    showLoading(true);
    try {
      let batch = writeBatch(db), n = 0;
      const flush = async () => { if (n) { await batch.commit(); batch = writeBatch(db); n = 0; } };
      for (const p of targets) {
        const rs = qg.results.filter(r => r.asId === p.asId && r.studentId === p._studentId);
        let total = 0, totalPoints = 0;
        for (const r of rs) {
          let score = Number(r.score) || 0;
          // 객관식은 선생님이 손대지 않았으면 맞음/틀림으로 점수를 채운다
          if (r.type === 'mc' && r.feedback === 'manual' && !r.teacherGradedAt) {
            score = r.check === 'correct' ? (Number(r.maxScore) || 0) : 0;
            batch.update(doc(db, 'exam_results', r.docId), { score }); n++;
            r.score = score;
          }
          total += score; totalPoints += Number(r.maxScore) || 0;
        }
        batch.update(doc(db, 'exam_progress', p.id), { totalScore: total, totalPoints, needsManual: false, gradedAt: serverTimestamp() }); n++;
        p.needsManual = false; p.totalScore = total; p.totalPoints = totalPoints;
        if (n > 400) await flush();
      }
      await flush();
      const sr = await syncExamToScore(db, { examId: qg.examId, studentIds: targets.map(p => p._studentId), publish: true });
      toast(`${classKey} ${targets.length}명 공개 — 시험 점수 확인 "${sr.title}"${sr.created ? '(새로 만듦)' : ''}${sr.skipped.length ? ` · 점수 확인에서 직접 고친 ${sr.skipped.length}명은 그대로 둠` : ''}`, 'success');
    } catch (e) { toast('공개 오류: ' + e.message, 'error'); }
    showLoading(false);
    renderQGrade();
  };

  // ── AI 채점 제안 ──
  // 맥에서 도는 워커(tools/ai-grading/worker.mjs, launchd)가 exams/{시험}.aiJob 을 보고
  // 단답형·서술형 답에 aiScore·aiReason·aiFlag 를 단다. 여기선 기준을 쓰고 요청하고, 제안을 [적용]한다.
  // 적용해야 점수(임시 저장)가 된다 — 제안만으로는 아무것도 바뀌지 않는다.
  // 기준: 시험 공통 exams.aiRubric, 문항별 exam_answers.rubric (둘 다 관리자만 읽기).
  const aiTs = v => v?.toDate ? v.toDate() : (v ? new Date(v) : null);
  const aiCanGrade = q => q && (q.type === 'sa' || q.type === 'essay');
  function aiWorkerLine() {
    const t = aiTs(qg.worker?.lastSeen);
    if (!t) return '<span style="color:#b45309;">맥 채점기가 아직 한 번도 연결되지 않았습니다</span>';
    const min = Math.round((Date.now() - t.getTime()) / 60000);
    return min <= 2 ? `<span style="color:#16a34a;">● 맥 채점기 연결됨</span>`
      : `<span style="color:#b45309;">● 맥 채점기 ${min < 60 ? min + '분' : Math.round(min / 60) + '시간'} 전 마지막 연결 — 맥이 꺼져 있으면 요청은 켜질 때 처리됩니다</span>`;
  }
  function aiJobLine() {
    const j = qg.exam.aiJob;
    if (!j) return '';
    const p = j.progress ? ` ${j.progress.done}/${j.progress.total}` : '';
    if (j.status === 'queued') return '<svg width="13" height="13" style="vertical-align:-2px;"><use href="#ic-timer"/></svg> 요청함 — 맥 채점기를 기다리는 중';
    if (j.status === 'running') return `<svg width="13" height="13" style="vertical-align:-2px;"><use href="#ic-timer"/></svg> AI 채점 중${p}`;
    if (j.status === 'error') return `<span style="color:#ef4444;">AI 채점 실패: ${escHtml(j.message || '')}</span>`;
    if (j.status === 'done') { const t = aiTs(j.finishedAt); return `<svg width="13" height="13" style="vertical-align:-2px;"><use href="#ic-check"/></svg> AI 채점 끝 (${escHtml(j.message || '')}${t ? ' · ' + t.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''})`; }
    return '';
  }
  function aiPanel(q, rs) {
    if (!aiCanGrade(q)) return '';
    const busy = ['queued', 'running'].includes(qg.exam.aiJob?.status);
    const sugg = rs.filter(r => !qgDone(r) && r.aiScore != null);
    const safe = sugg.filter(r => !r.aiFlag);
    return `<details id="aiPanel" ${qg._aiOpen ? 'open' : ''} ontoggle="aiToggle(this.open)" style="padding:10px 0;border-top:1px solid var(--border-card);border-bottom:1px solid var(--border-card);margin-bottom:12px;">
      <summary style="cursor:pointer;font-weight:800;font-size:0.9rem;"><svg width="14" height="14" style="vertical-align:-2px;"><use href="#ic-ai"/></svg> 이 문항 AI 채점 기준 ${String(q.rubric || '').trim() ? '<span style="font-weight:600;font-size:0.78rem;color:#16a34a;"><svg width="12" height="12" style="vertical-align:-2px;"><use href="#ic-check"/></svg> 입력됨</span>' : '<span style="font-weight:600;font-size:0.78rem;color:#b45309;">없음</span>'}</summary>
      <div style="display:grid;gap:8px;margin-top:10px;">
        <label style="font-size:0.8rem;font-weight:700;">이 문항 채점 기준 <span style="font-weight:500;color:var(--sub);">(점수 구간별로 — 예: 사례를 들고 해결 방안 2가지 5점, 1가지 3점 …)</span>
          <textarea class="inp" rows="4" style="width:100%;margin-top:4px;font-size:0.85rem;" placeholder="비우면 정답과 공통 기준으로만 판단하고, 애매한 답은 '확인 필요'로 표시합니다." onchange="aiSaveRubric(${jsArg(q.id)},this.value)">${escHtml(q.rubric || '')}</textarea></label>
        <label style="font-size:0.8rem;font-weight:700;display:flex;align-items:center;gap:8px;">빈 답·의미 없는 답 점수
          <input class="inp" type="number" min="0" max="${Number(q.points) || 0}" value="${escHtml(q.minScore ?? '')}" placeholder="0" style="width:80px;padding:6px 8px;" onchange="aiSaveMin(${jsArg(q.id)},this.value)">
          <span style="font-weight:500;color:var(--sub);">("1."만 쓴 답, "모름" 등은 AI 없이 이 점수로 제안 — 확인 필요 없이 [모두 적용]에 들어감)</span></label>
        <label style="font-size:0.8rem;font-weight:700;">시험 공통 기준 <span style="font-weight:500;color:var(--sub);">(모든 문항에 — 예: 맞춤법은 감점하지 않는다)</span>
          <textarea class="inp" rows="2" style="width:100%;margin-top:4px;font-size:0.85rem;" onchange="aiSaveExamRubric(this.value)">${escHtml(qg.exam.aiRubric || '')}</textarea></label>
        <div style="font-size:0.75rem;color:var(--sub);">학생 이름·학번은 보내지 않습니다. 이미 직접 매긴 답은 점수 감각을 맞추는 예시로 같이 보냅니다.</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <button class="btn ghost sm" ${busy ? 'disabled' : ''} onclick="aiRequest(false)">이 문항만 AI 채점</button>
          <span style="font-size:0.78rem;color:var(--sub);">시험 전체는 위의 [시험 전체 AI 채점]</span>
        </div>
        ${sugg.length ? `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <button class="btn accent sm" ${safe.length ? '' : 'disabled'} onclick="aiApplyAll()">AI 제안 모두 적용 (${safe.length}명)</button>
          <span style="font-size:0.78rem;color:var(--sub);">'확인 필요' ${sugg.length - safe.length}명은 빼고 적용합니다. 적용해도 [공개] 전까지 학생에게 안 보입니다.</span></div>` : ''}
      </div>
    </details>`;
  }
  function aiBox(r, done) {
    if (r.aiScore == null && !r.aiFlag) return '';
    const flag = r.aiFlag ? `<div style="color:#b45309;font-weight:700;margin-top:2px;"><svg width="13" height="13" style="vertical-align:-2px;"><use href="#ic-alert"/></svg> 확인 필요${r.aiFlagReason ? ': ' + escHtml(r.aiFlagReason) : ''}</div>` : '';
    const same = done && Number(r.score) === Number(r.aiScore);
    return `<div style="display:flex;gap:8px;align-items:flex-start;margin-top:8px;padding:8px 10px;border-radius:10px;font-size:0.82rem;background:${r.aiFlag ? 'rgba(245,158,11,0.12)' : 'transparent;border-left:2px solid var(--border-card)'};">
      <div style="flex:1;"><b>AI 제안 ${r.aiScore ?? '-'}점</b>${r.aiReason ? ' · ' + escHtml(r.aiReason) : ''}${flag}</div>
      ${r.aiScore != null && !same ? `<button class="btn ${done ? 'ghost' : 'accent'} sm" onclick="aiApply(${jsArg(r.docId)})">적용</button>` : same ? '<span style="color:var(--sub);">적용됨</span>' : ''}
    </div>`;
  }
  window.aiToggle = (on) => { qg._aiOpen = !!on; };
  const AI_REVIEW = '__ai';
  // 아직 적용 안 한 AI 제안(채점 전 답)
  // 다시 채점한 제안이 이미 매긴 점수와 다르면(공개 전) 그것도 검토 대상
  const aiChanged = r => !!r.teacherGradedAt && qgProgOf(r)?.needsManual !== false && Number(r.score) !== Number(r.aiScore) && (aiTs(r.aiAt)?.getTime() || 0) > (aiTs(r.teacherGradedAt)?.getTime() || 0);
  const aiPending = () => qg.results.filter(r => r.aiScore != null && qgProgOf(r) && (!qgDone(r) || aiChanged(r)) && qg.questions.some(q => q.id === r.questionId));
  function aiExamBar() {
    const gradable = qg.questions.filter(aiCanGrade);
    if (!gradable.length) return '';
    const busy = ['queued', 'running'].includes(qg.exam.aiJob?.status);
    const noRubric = gradable.filter(q => !String(q.rubric || '').trim()).length;
    return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--border-card);border-bottom:1px solid var(--border-card);margin-bottom:12px;">
      <button class="btn sm" ${busy ? 'disabled' : ''} onclick="aiRequest(true)"><svg width="13" height="13" style="vertical-align:-2px;"><use href="#ic-ai"/></svg> 시험 전체 AI 채점</button>
      <label style="font-size:0.78rem;display:flex;gap:4px;align-items:center;" title="기준을 고쳤을 때: 이미 점수를 매긴 답도 새 기준으로 다시 제안합니다. 점수는 [적용]해야 바뀝니다."><input type="checkbox" id="aiRedo"> 다시 채점(이미 매긴 답 포함)</label>
      <span style="font-size:0.8rem;">${aiJobLine() || `단답·서술 ${gradable.length}문항${noRubric ? ` · 기준 없는 문항 ${noRubric}개` : ''}`}</span>
      <span style="margin-left:auto;font-size:0.75rem;">${aiWorkerLine()}</span>
    </div>`;
  }
  // AI 제안 검토: 시험 전체에서 아직 적용 안 한 제안을 문항별로, '확인 필요'를 먼저
  function aiReviewBody() {
    const pend = aiPending();
    if (!pend.length) return `<div class="empty-state">검토할 AI 제안이 없습니다.${['queued', 'running'].includes(qg.exam.aiJob?.status) ? ' AI 채점이 끝나면 여기에 모입니다.' : ''}</div>`;
    const order = (a, b) => (b.aiFlag ? 1 : 0) - (a.aiFlag ? 1 : 0) || String(a.grade).localeCompare(String(b.grade)) || String(a.class).localeCompare(String(b.class), 'ko', { numeric: true }) || (parseInt(a.num) || 0) - (parseInt(b.num) || 0);
    const flagged = pend.filter(r => r.aiFlag).length;
    const head = `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px;">
      <span style="font-size:0.85rem;">검토할 제안 <b>${pend.length}</b>개${flagged ? ` · <span style="color:#b45309;font-weight:700;">확인 필요 ${flagged}개</span>` : ''}</span>
      <button class="btn accent sm" ${pend.length > flagged ? '' : 'disabled'} onclick="aiApplyAll(true)">확인 필요 빼고 모두 적용 (${pend.length - flagged}개)</button>
      <span style="font-size:0.75rem;color:var(--sub);">적용한 답은 이 목록에서 빠집니다. '채점함' 표시가 있는 답은 이미 매긴 점수와 새 제안이 다른 답입니다.</span>
    </div>`;
    const groups = qg.questions.map((q, i) => ({ q, i, rs: pend.filter(r => r.questionId === q.id).sort(order) })).filter(g => g.rs.length);
    return head + groups.map(({ q, i, rs }) => `<details open style="margin-bottom:14px;">
      <summary style="cursor:pointer;padding:10px 14px;border-radius:12px;background:var(--glass-strong);font-weight:800;">${q.form ? escHtml(q.form) + '형 ' : ''}Q${i + 1} · ${escHtml(q.title || '')} <span style="font-weight:600;font-size:0.8rem;color:var(--sub);">${Number(q.points) || 0}점 · ${rs.length}개${rs.some(r => r.aiFlag) ? ` · 확인 필요 ${rs.filter(r => r.aiFlag).length}` : ''}</span>
        ${q.answer ? `<div style="font-weight:500;font-size:0.8rem;margin-top:4px;"><b>정답·기준:</b> ${escHtml(q.answer)}${q.rubric ? ' / ' + escHtml(q.rubric) : ''}</div>` : ''}</summary>
      <div style="margin-top:8px;">${rs.map(r => qgCard(q, r)).join('')}</div>
    </details>`).join('');
  }
  window.aiSaveRubric = async (qId, v) => {
    try {
      await setDoc(doc(db, 'exam_answers', qId), { rubric: String(v || '').trim() }, { merge: true });
      const q = qg.questions.find(x => x.id === qId); if (q) q.rubric = String(v || '').trim();
      toast('채점 기준 저장', 'success');
    } catch (e) { toast('저장 오류: ' + e.message, 'error'); }
  };
  window.aiSaveMin = async (qId, v) => {
    const n = String(v).trim() === '' ? null : Math.max(0, parseInt(v, 10) || 0);
    try {
      await setDoc(doc(db, 'exam_answers', qId), { minScore: n === null ? deleteField() : n }, { merge: true });
      const q = qg.questions.find(x => x.id === qId); if (q) q.minScore = n ?? undefined;
      toast('빈 답 점수 저장', 'success');
    } catch (e) { toast('저장 오류: ' + e.message, 'error'); }
  };
  window.aiSaveExamRubric = async (v) => {
    try {
      await updateDoc(doc(db, 'exams', qg.examId), { aiRubric: String(v || '').trim() });
      qg.exam.aiRubric = String(v || '').trim();
      toast('공통 기준 저장', 'success');
    } catch (e) { toast('저장 오류: ' + e.message, 'error'); }
  };
  window.aiRequest = async (all) => {
    const q = qg.questions.find(x => x.id === qg.qId);
    const questionIds = all ? qg.questions.filter(aiCanGrade).map(x => x.id) : [q?.id].filter(Boolean);
    if (!questionIds.length) return;
    const noRubric = qg.questions.filter(x => questionIds.includes(x.id) && !String(x.rubric || '').trim());
    if (noRubric.length && !confirm(`채점 기준이 없는 문항이 ${noRubric.length}개 있습니다. 정답만 보고 채점할까요?`)) return;
    const job = { status: 'queued', sel: qg.sel, questionIds, redo: !!document.getElementById('aiRedo')?.checked, requestedAt: new Date().toISOString(), progress: { done: 0, total: 0 }, message: '' };
    try {
      await updateDoc(doc(db, 'exams', qg.examId), { aiJob: job });
      qg.exam.aiJob = job; renderQGrade(); aiWatchJob();
    } catch (e) { toast('요청 오류: ' + e.message, 'error'); }
  };
  // 작업이 도는 동안 몇 초마다 확인, 끝나면 결과를 다시 읽는다
  let _aiTimer = null;
  function aiWatchJob() {
    clearTimeout(_aiTimer);
    if (!['queued', 'running'].includes(qg.exam.aiJob?.status)) return;
    const sel = qg.sel;
    _aiTimer = setTimeout(async () => {
      if (qg.sel !== sel || ST._resultMode !== 'grade') return;
      try {
        const [e, w] = await Promise.all([getDoc(doc(db, 'exams', qg.examId)), getDoc(doc(db, 'appSettings', 'aiGradingWorker')).catch(() => null)]);
        const before = JSON.stringify(qg.exam.aiJob || {});
        qg.exam = e.exists() ? e.data() : {}; qg.worker = w?.exists() ? w.data() : qg.worker;
        const st = qg.exam.aiJob?.status;
        if (st === 'done' || st === 'error') {
          if (st === 'done' && (qg.exam.aiJob.questionIds || []).length > 1) qg.qId = AI_REVIEW;
          await loadQGrade(sel);
          if (st === 'done') toast(`AI 채점 끝 — ${qg.exam.aiJob.message || ''}`, 'success');
          return;
        }
        if (JSON.stringify(qg.exam.aiJob || {}) !== before) renderQGrade();
      } catch (err) { /* 다음 번에 다시 */ }
      aiWatchJob();
    }, 4000);
  }
  window.aiApply = async (docId) => {
    const r = qg.results.find(x => x.docId === docId);
    if (!r || r.aiScore == null) return;
    const inp = document.querySelector(`#qg_${CSS.escape(docId)} .qg-reason`);
    if (inp) inp.value = r.aiReason || '';
    r._applyAi = true;
    await window.qgScore(docId, r.aiScore);
  };
  window.aiApplyAll = async (wholeExam) => {
    const list = (wholeExam ? aiPending() : qg.results.filter(r => r.questionId === qg.qId && qgProgOf(r) && (!qgDone(r) || aiChanged(r)) && r.aiScore != null)).filter(r => !r.aiFlag);
    const over = list.filter(aiChanged).length;
    if (!list.length || !confirm(`AI 제안 ${list.length}개를 그대로 점수로 저장할까요?${over ? `\n이미 매긴 점수를 새 제안으로 바꾸는 답 ${over}개 포함.` : ''}\n('확인 필요' 표시된 답은 빼고, 학생에게는 [공개] 전까지 안 보입니다)`)) return;
    showLoading(true);
    let n = 0;
    for (const r of list) if (await qgSave(r.docId, { score: r.aiScore, feedback: r.aiReason || '', aiApplied: true })) n++;
    showLoading(false);
    toast(`${n}명 적용`, 'success');
    renderQGrade();
  };

  // ── 채점 모달 ──
  // 따옴표까지 막는다 — 속성 값(title="…", value="…") 자리에서 따옴표로 빠져나가
  // onerror= 같은 걸 주입할 수 있다. 학생이 쓸 수 있는 데이터(게시글, 시험
  // 진행 기록의 이름 등)가 이 관리자 화면에 그대로 뜨므로, 여기서 스크립트가
  // 돌면 관리자 권한으로 DB 전체를 건드릴 수 있다.
  export function escHtml(s) { return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  // onclick="fn(…)" 안에 넣는 문자열 인자 — JS 문자열 리터럴로 만든 뒤 HTML 이스케이프.
  export function jsArg(s) { return escHtml(JSON.stringify(String(s ?? ''))); }

  window.gradeStudent = async (asId, studentId, progDocId) => {
    showLoading(true);
    try {
      let resultsSnap = await getDocs(query(collection(db,'exam_results'),
        where('asId','==',asId), where('studentId','==',studentId)));
      let items = resultsSnap.docs.map(d=>({docId:d.id,...d.data()}))
        .sort((a,b)=>(a.qIdx||0)-(b.qIdx||0));
      await ensureAnswerKo(items);
      // 객관식을 채점하려면 학생이 고른 보기와 정답이 보여야 한다 — 결과엔 보기
      // 번호만 있으니 문항(+정답)을 불러와 붙인다. 문항은 ID로 찾고, ID가 없는
      // 예전 결과만 번호로 찾는다.
      let qById = {}, qByIdx = [];
      const examIdForQ = items.find(r => r.examId)?.examId;
      if (examIdForQ) {
        try {
          const qs = await attachAnswers((await getDocs(query(collection(db,'exam_questions'), where('examId','==',examIdForQ))))
            .docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.order||0)-(b.order||0)));
          qs.forEach(q => { qById[q.id] = q; }); qByIdx = qs;
        } catch(e) { console.error('채점: 문항 불러오기 실패', e); }
      }
      const qOf = r => (r.questionId && qById[r.questionId]) || qByIdx[r.qIdx] || null;
      const optText = (q, v) => { const n = parseInt(v, 10); if (v === '' || v == null || Number.isNaN(n)) return '(미답)'; return `${n+1}번${q?.options?.[n] !== undefined ? '. '+q.options[n] : ''}`; };
      showLoading(false);

      const isDark = document.body.classList.contains('dark');
      const bg = isDark ? '#1a1f2e' : '#ffffff';
      const fg = isDark ? '#dde2f0' : '#1a1f2e';
      const sub = isDark ? '#7a849a' : '#7a849a';
      const border = isDark ? '#2a3050' : '#e2e8f0';
      const answerBg = isDark ? '#0d1020' : '#f8faff';
      const inputBg = isDark ? '#13172a' : '#f1f5ff';

      const modal = document.createElement('div');
      modal.id = 'gradeModal';
      modal.style.cssText = `position:fixed;inset:0;z-index:9000;display:flex;align-items:flex-start;justify-content:center;background:rgba(0,0,0,0.6);backdrop-filter:blur(6px);padding:20px;overflow-y:auto;`;
      const inner = document.createElement('div');
      inner.style.cssText = `background:${bg};border-radius:20px;padding:28px;max-width:640px;width:100%;margin:auto;box-shadow:0 20px 60px rgba(0,0,0,0.3);color:${fg};font-family:inherit;`;

      const progData = items[0] || {};
      const name = progData.name || progDocId.split('_')[1] || progDocId;

      const typeLabel = { mc:'객관식', sa:'주관식', essay:'서술형', code:'코딩' };
      // 자동 채점은 코딩만 한다. 객관식은 서버가 맞았는지(check)만 남겨두고,
      // 아직 채점 안 한 문항(feedback 'manual')이면 맞은 답에 만점을 미리 채워
      // 둔다 — 선생님은 확인 후 저장만 하면 된다.
      // 서버가 남긴 피드백 코드(manual/correct/wrong:/cases:)는 선생님 피드백
      // 칸에 넣지 않는다. 그대로 저장하면 학생 화면에 "수동 채점 필요"가 남았다.
      const isCodeFb = fb => typeof fb === 'string' && (fb === 'manual' || fb === 'correct' || fb.startsWith('wrong:') || fb.startsWith('cases:'));
      const prefill = r => (r.type === 'mc' && r.feedback === 'manual' && r.check === 'correct') ? (r.maxScore || 0) : (r.score || 0);

      inner.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px;">
          <div>
            <div style="font-size:1.05rem;font-weight:900;color:${fg};">${escHtml(name)} 채점</div>
            <div style="font-size:0.78rem;color:${sub};margin-top:2px;">${escHtml(progData.grade||'-')}학년 ${escHtml(progData.class||'-')}반 ${escHtml(progData.num||'-')}번</div>
          </div>
          <button onclick="document.getElementById('gradeModal').remove()" style="background:none;border:1px solid ${border};border-radius:50px;padding:6px 14px;cursor:pointer;font-size:0.82rem;color:${fg};">닫기</button>
        </div>
        ${items.length === 0
          ? `<div style="text-align:center;padding:40px;color:${sub};">제출 데이터가 없습니다.</div>`
          : items.map((r,ri) => {
            const q = qOf(r);
            const mcInfo = r.type === 'mc' ? (() => {
              const hasKey = q && q.answer !== undefined && q.answer !== null && q.answer !== '';
              const ok = r.check === 'correct' || (r.check == null && hasKey && String(r.value) === String(q.answer));
              return `<div style="font-size:0.82rem;margin-bottom:10px;color:${fg};">학생 답: <b>${escHtml(optText(q, r.value))}</b>
                · 정답: <b>${hasKey ? escHtml(optText(q, q.answer)) : '(정답 미등록)'}</b>
                ${hasKey ? `<strong style="margin-left:6px;color:${ok?'#22c55e':'#ef4444'}">${ok?'맞음':'틀림'}</strong>` : ''}</div>`;
            })() : '';
            const codeInfo = (r.type === 'code' && typeof r.feedback === 'string' && r.feedback.startsWith('cases:'))
              ? `<div style="font-size:0.78rem;color:${sub};margin-bottom:10px;">자동채점: 테스트케이스 <strong>${escHtml(r.feedback.slice(6))}</strong> 통과</div>` : '';
            return `
              <div style="border:1px solid ${border};border-radius:14px;padding:16px;margin-bottom:14px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                  <span style="font-size:0.72rem;font-weight:800;background:${r.type==='code'?'rgba(124,77,255,0.15)':r.type==='sa'?'rgba(34,197,94,0.12)':r.type==='essay'?'rgba(245,158,11,0.15)':'rgba(42,92,230,0.12)'};color:${r.type==='code'?'#7c4dff':r.type==='sa'?'#22c55e':r.type==='essay'?'#f59e0b':'#2a5ce6'};padding:2px 10px;border-radius:50px;">${typeLabel[r.type]||r.type}</span>
                  <span style="font-size:0.82rem;font-weight:700;color:${fg};">Q${(r.qIdx||ri)+1}. ${escHtml(q?.title||r.title||'')}</span>
                </div>
                ${r.type === 'mc' ? mcInfo : `<div style="background:${answerBg};border-radius:10px;padding:10px 14px;font-size:0.85rem;margin-bottom:10px;white-space:pre-wrap;word-break:break-all;border:1px solid ${border};min-height:36px;color:${fg};">${escHtml(r.value||'(미답)')}</div>${koBox(r, fg)}`}
                ${codeInfo}
                <div style="display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:start;">
                  <div style="display:flex;align-items:center;gap:6px;white-space:nowrap;">
                    <label style="font-size:0.78rem;font-weight:700;color:${sub};">점수</label>
                    <input type="number" value="${prefill(r)}" min="0" max="${r.maxScore||0}" data-docid="${escHtml(r.docId)}" data-max="${r.maxScore||0}"
                      id="gscore_${ri}" style="width:64px;padding:5px 8px;border:1px solid ${border};border-radius:8px;background:${inputBg};color:${fg};font-size:0.88rem;font-weight:700;text-align:center;">
                    <span style="font-size:0.78rem;color:${sub};">/ ${escHtml(r.maxScore||0)}점</span>
                  </div>
                  <div>
                    <textarea id="gfeedback_${ri}" data-docid="${escHtml(r.docId)}" data-orig="${escHtml(isCodeFb(r.feedback) && r.feedback !== 'manual' ? r.feedback : '')}" rows="2"
                      placeholder="피드백 입력 (선택사항)"
                      style="width:100%;padding:6px 10px;border:1px solid ${border};border-radius:8px;background:${inputBg};color:${fg};font-size:0.82rem;resize:vertical;">${escHtml(r.feedback && !isCodeFb(r.feedback) ? r.feedback : '')}</textarea>
                  </div>
                </div>
              </div>`;
          }).join('')}
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:8px;">
          <button onclick="document.getElementById('gradeModal').remove()" style="background:none;border:1px solid ${border};border-radius:50px;padding:8px 20px;cursor:pointer;font-size:0.85rem;font-weight:600;color:${fg};">취소</button>
          <button onclick="saveGrades(${jsArg(progDocId)},${items.length})" style="background:#2a5ce6;border:none;border-radius:50px;padding:8px 20px;cursor:pointer;font-size:0.85rem;font-weight:700;color:#fff;">저장</button>
        </div>`;
      modal.appendChild(inner);
      document.body.appendChild(modal);
    } catch(e) { toast('오류: '+e.message, 'error'); showLoading(false); }
  };

  window.saveGrades = async (progDocId, count) => {
    showLoading(true);
    try {
      const batch = writeBatch(db);
      let total = 0, totalPoints = 0;
      for (let i = 0; i < count; i++) {
        const scoreInp = document.getElementById('gscore_'+i);
        const fbInp = document.getElementById('gfeedback_'+i);
        if (!scoreInp) continue;
        const docId = scoreInp.dataset.docid;
        const score = parseInt(scoreInp.value) || 0;
        const max = parseInt(scoreInp.dataset.max) || 0;
        // 선생님이 피드백을 비워두면 자동 채점 결과(예: cases:3/5)는 남긴다.
        const feedback = fbInp?.value?.trim() || fbInp?.dataset.orig || '';
        total += score; totalPoints += max;
        if (docId) batch.update(doc(db,'exam_results',docId), { score, feedback });
      }
      // 채점을 저장하면 학생 화면에 점수가 공개된다(needsManual 해제).
      batch.update(doc(db,'exam_progress',progDocId), { totalScore: total, totalPoints, needsManual: false, gradedAt: serverTimestamp() });
      await batch.commit();
      toast('채점 저장 완료', 'success');
      // 시험 점수 확인에도 보낸다(그 반이 거기서 공개돼 있으면 바로 보임)
      try {
        const asId = progDocId.split('_')[0], sid = progDocId.split('_').slice(1).join('_');
        const examId = ST._assignCache[asId]?.examId || (await getDoc(doc(db, 'exam_assignments', asId))).data()?.examId;
        if (examId) await syncExamToScore(db, { examId, studentIds: [sid] });
      } catch (e) { toast('시험 점수 확인 반영 오류: ' + e.message, 'error'); }
      document.getElementById('gradeModal')?.remove();
      await loadResults();
    } catch(e) { toast('저장 오류: '+e.message, 'error'); }
    showLoading(false);
  };


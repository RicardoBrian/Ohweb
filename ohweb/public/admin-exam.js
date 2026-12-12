// 시험 관리(admin.html) — 시험 목록·유형·문제·CSV·이미지. admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { collection, addDoc, getDocs, deleteDoc, doc, query, where, orderBy, setDoc, getDoc, serverTimestamp, writeBatch, updateDoc, deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import * as QCSV from './exam-qcsv.js?v=20261104a';
import { ST } from './admin-state.js?v=20261213a';
import { confirmDialog, showLoading, toast, translateTexts } from './admin-core.js?v=20261213a';
import { isGarbled } from './admin-people.js?v=20261213a';
import { asOpen } from './admin-legacy.js?v=20261213a';
import { fillAsPeriods, loadAssignList, loadAssignSelect, renderAssignList } from './admin-assign.js?v=20261213a';
import { escHtml, jsArg } from './admin-grade.js?v=20261213a';

  // ── 시험 관리 ──
    let activeExamSubTab = 'list';

  window.showExamTab = (tab) => {
    activeExamSubTab = tab;
    ['list','questions','assign','results','legacy'].forEach(t => {
      document.getElementById('examTab-'+t).classList.toggle('hidden', t !== tab);
      const btn = document.getElementById('examSubTab-'+t);
      if (btn) { btn.classList.toggle('accent', t === tab); btn.classList.toggle('ghost', t !== tab); }
    });
    // 문제·배정·결과·도구는 위쪽 "시험" 한 곳에서 고른 시험으로 움직인다(탭마다 다시 고르지 않게).
    document.getElementById('examCtxBar').classList.toggle('hidden', tab === 'list' || tab === 'legacy');
    renderExamCtx();
    if (tab === 'questions') populateExamSelects().then(applyExamCtx);
    if (tab === 'assign') { populateExamSelects().then(applyExamCtx); loadAssignList(); onAsGradeChange(); fillAsPeriods(); }
    if (tab === 'results') { loadAssignSelect().then(() => window.loadResults()); }
  };

  // ── 지금 다루는 시험 ──
  // 시험 목록에서 [문제]·[배정]·[결과]를 누르거나 위쪽 칸에서 고르면 정해지고,
  // 문제 목록·새 문항의 대상 시험·배정 추가·결과 조회가 모두 이 시험을 쓴다.
  // 편집 중인 문항의 대상 시험은 바꾸지 않는다(저장하면 문항이 옮겨가므로).
    try { ST.examCtx = sessionStorage.getItem('_examCtx') || ''; } catch (e) {}
  let _pendingByExam = {};
  export function renderExamCtx() {
    if (ST.examCtx && !ST.exams.some(e => e.id === ST.examCtx)) ST.examCtx = '';
    const opts = '<option value="">시험을 고르세요</option>' + ST.exams.map(e => `<option value="${escHtml(e.id)}" ${e.id === ST.examCtx ? 'selected' : ''}>${escHtml(e.title)}</option>`).join('');
    ['exam_ctx', 'tool_examId'].forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = opts; });
    const info = document.getElementById('examCtxInfo');
    if (!info) return;
    if (!ST.examCtx) { info.innerHTML = ''; return; }
    const e = examById(ST.examCtx), l = ST._assignList.filter(a => a.examId === ST.examCtx), on = l.filter(asOpen).length;
    const forms = examFormsOf(e), wait = _pendingByExam[ST.examCtx] || 0;
    const pill = (t, c) => `<span style="padding:2px 9px;border-radius:50px;font-weight:700;background:${c || 'var(--glass-strong)'};">${t}</span>`;
    info.innerHTML = [forms.length ? pill(forms.join('·') + '형') : '', pill(`배정 ${l.length}개`), on ? pill(`열림 ${on}`, 'rgba(34,197,94,0.18)') : '',
      wait ? pill(`채점 대기 ${wait}명`, 'rgba(245,158,11,0.2)') : ''].join('');
  }
  function applyExamCtx() {
    const ql = document.getElementById('qlist_examId'); if (ql) ql.value = ST.examCtx;
    if (!document.getElementById('q_docId')?.value) { const q = document.getElementById('q_examId'); if (q) q.value = ST.examCtx; renderQFormSelect(); }
    const as = document.getElementById('as_examId'); if (as && as.value !== ST.examCtx) { as.value = ST.examCtx; renderAsFormSelect(); }
    if (activeExamSubTab === 'questions') {
      if (ST.examCtx) window.loadQList(ST.examCtx);
      else document.getElementById('qList').innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-help"/></svg></div>위에서 시험을 고르세요.</div>';
    }
    if (activeExamSubTab === 'assign') renderAssignList();
  }
  window.setExamCtx = (id) => {
    ST.examCtx = id || '';
    try { sessionStorage.setItem('_examCtx', ST.examCtx); } catch (e) {}
    renderExamCtx();
    applyExamCtx();
    if (activeExamSubTab === 'results') loadAssignSelect().then(() => window.loadResults());
  };
  // 시험 목록의 [문제]·[배정]·[결과]
  window.openExam = (id, tab) => {
    ST.examCtx = id; try { sessionStorage.setItem('_examCtx', id); } catch (e) {}
    window.showExamTab(tab);
    if (tab === 'assign') window.prefillAssign(id, '');
  };

  export async function initExamSection() {
    await loadExamList();
    if (!openGradeFromHash() && !openExamFromHash()) window.showExamTab('list');
  }

  // kaká 과목 [평가] › 시험 관리의 문제·배정·결과 단추 → admin.html?course=<과목>#open=<시험ID>&tab=questions|assign|results
  function openExamFromHash() {
    const m = location.hash.match(/^#open=([^&]+)&tab=(questions|assign|results)/);
    if (!m) return false;
    const ex = decodeURIComponent(m[1]);
    if (!ST.exams.some(e => e.id === ex)) return false;
    history.replaceState(null, '', location.pathname + location.search + '#exam');
    window.openExam(ex, m[2]);
    return true;
  }

  // kaká 과목 [평가] 탭의 [채점] → admin.html#grade=<시험ID>&as=<배정ID>: 결과 → 문항별 채점을 그 배정으로 바로 연다(화면 이동만, 채점은 그대로).
    function openGradeFromHash() {
    const m = location.hash.match(/^#grade=([^&]+)(?:&as=([^&]+))?/);
    if (!m) return false;
    const ex = decodeURIComponent(m[1]);
    ST._gradeAs = m[2] ? decodeURIComponent(m[2]) : '';
    ST.examCtx = ex; try { sessionStorage.setItem('_examCtx', ex); } catch (e) {}
    ST._resultMode = 'grade';
    document.getElementById('resModeTable').className = 'btn sm ghost';
    document.getElementById('resModeLive').className = 'btn sm ghost';
    document.getElementById('resModeGrade').className = 'btn sm';
    document.getElementById('resultTable').classList.add('hidden');
    document.getElementById('qGradeBoard').classList.remove('hidden');
    history.replaceState(null, '', location.pathname + location.search + '#exam');
    window.showExamTab('results');
    return true;
  }

  // ?course=과목 → 그 과목(courseId)의 시험만, 미지정 시험은 접힌 구역(PLATFORM-DESIGN §8.51). 과목 밖에서는 전부 + 과목 표시.
  const COURSE = new URLSearchParams(location.search).get('course') || '';
  let _courses = [];
  const courseLabel = c => `${c.name || c.id}${c.schoolName ? ' · ' + c.schoolName : ''}${c.grade ? ' ' + c.grade + '학년' : ''}`;
  window.setExamCourse = async (id, cid) => {
    const e = ST.exams.find(x => x.id === id); if (!e) return;
    try {
      await updateDoc(doc(db, 'exams', id), { courseId: cid || deleteField() });
      if (cid) e.courseId = cid; else delete e.courseId;
      toast(cid ? '과목에 지정했습니다.' : '과목 지정을 풀었습니다.', 'success');
    } catch (err) { toast('오류: ' + err.message, 'error'); }
    renderExamList();
  };
  const courseSel = e => `<select class="inp" style="width:auto;max-width:210px;padding:4px 8px;font-size:0.8rem;" aria-label="과목 지정" onchange="setExamCourse(${jsArg(e.id)},this.value)">
    <option value="">${COURSE ? '과목 지정 풀기' : '과목 미지정'}</option>${_courses.map(c => `<option value="${escHtml(c.id)}"${c.id === e.courseId ? ' selected' : ''}>${escHtml(courseLabel(c))}</option>`).join('')}</select>`;

  export async function loadExamList() {
    try { _courses = (await getDocs(collection(db, 'courses'))).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.year || 0) - (a.year || 0) || String(a.name).localeCompare(String(b.name), 'ko')); } catch (e) { /* 과목을 못 읽어도 시험 목록은 보인다 */ }
    const snap = await getDocs(query(collection(db, 'exams'), orderBy('createdAt', 'desc')));
    ST.exams = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    // 시험마다 배정 수·열린 수를 보여 주려고 배정도 같이 읽는다
    try {
      const as = await getDocs(query(collection(db,'exam_assignments'), orderBy('createdAt','desc')));
      ST._assignList = as.docs.map(d=>({id:d.id,...d.data()}));
    } catch (e) { /* 배정을 못 읽어도 시험 목록은 보인다 */ }
    // 시험마다 채점 대기(제출했는데 아직 채점 안 한) 인원
    try {
      const pend = await getDocs(query(collection(db,'exam_progress'), where('needsManual','==',true)));
      _pendingByExam = {};
      pend.docs.forEach(d => { const x = d.data(); if (x.status === 'submitted' && x.examId) _pendingByExam[x.examId] = (_pendingByExam[x.examId] || 0) + 1; });
    } catch (e) { /* 못 읽으면 표시만 빠진다 */ }
    renderExamList();
    renderExamCtx();
  }

  AG.on('exam', () => renderExamList());
  function examRow(e, fold) {
    const stat = id => { const l = ST._assignList.filter(a => a.examId === id); return { n: l.length, on: l.filter(asOpen).length, schools: [...new Set(l.map(a => a.schoolName).filter(Boolean))] }; };
    const st = stat(e.id), forms = examFormsOf(e), cr = _courses.find(c => c.id === e.courseId);
    const meta = [e.desc ? escHtml(e.desc) : '', forms.length ? `${forms.join('·')}형${e.shuffleForms ? ' (순서 섞기)' : ''}` : '',
      st.n ? `배정 ${st.n}개${st.schools.length ? ' · ' + escHtml(st.schools.join(', ')) : ''}` : '배정 없음'].filter(Boolean).map(x => `<span>${x}</span>`).join('');
    const pick = fold ? `<button class="btn ghost sm" onclick="setExamCourse(${jsArg(e.id)},${jsArg(COURSE)})">이 과목에 지정</button>` : courseSel(e);
    return `<div class="ag-g single${st.on ? ' live' : ''}">
        <div class="ag-r row-open" data-open="editExam" data-arg="${escHtml(e.id)}" title="눌러서 수정">
          <div class="ag-rl"><div class="ag-name">${escHtml(e.title)}</div>
            <div class="ag-meta">${meta}${!COURSE && e.courseId ? `<span>${escHtml(cr ? courseLabel(cr) : '(없는 과목)')}</span>` : ''}${st.on ? `<span class="ag-pill on">열림 ${st.on}</span>` : ''}${_pendingByExam[e.id] ? `<span class="ag-pill" style="background:rgba(245,158,11,0.2);color:#b45309;">채점 대기 ${_pendingByExam[e.id]}</span>` : ''}</div></div>
          <div class="ag-ra" onclick="event.stopPropagation()">
            ${pick}
            <button class="btn ghost sm" onclick="openExam(${jsArg(e.id)},'questions')">문제</button>
            <button class="btn ghost sm" onclick="openExam(${jsArg(e.id)},'assign')">배정</button>
            <button class="btn ghost sm" onclick="openExam(${jsArg(e.id)},'results')">결과</button>
            <button class="icon-action danger" title="삭제" onclick="deleteExam(${jsArg(e.id)},${jsArg(e.title)})"><svg width="16" height="16"><use href="#ic-trash"/></svg></button>
          </div>
        </div></div>`;
  }
  function renderExamList() {
    const el = document.getElementById('examList');
    if (!ST.exams.length) { el.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-clipboard"/></svg></div>등록된 시험이 없습니다.</div>'; return; }
    const on = id => ST._assignList.filter(a => a.examId === id && asOpen(a)).length;
    const bar = ST.exams.length > 5 ? AG.bar('exam', { status: ['열린 배정 있음', '닫힘'], search: '시험 제목 검색…' }) : '';
    const pass = e => AG.pass('exam', { on: on(e.id) > 0, text: (e.title || '') + ' ' + (e.desc || '') });
    const list = COURSE ? ST.exams.filter(e => e.courseId === COURSE) : ST.exams;
    const shown = list.filter(pass);
    const rest = COURSE ? ST.exams.filter(e => !e.courseId && pass(e)) : [];
    const fold = rest.length ? `<details id="examUnassigned" style="margin-top:14px;"><summary style="cursor:pointer;font-weight:700;font-size:0.85rem;color:var(--sub);">과목 미지정 시험 ${rest.length}개</summary><div class="ag-list">${rest.map(e => examRow(e, true)).join('')}</div></details>` : '';
    if (!shown.length) { el.innerHTML = bar + (list.length ? AG.empty('exam') : '<div class="empty-state">이 과목에 지정된 시험이 없습니다. 새 시험을 만들거나 아래 미지정 시험에서 지정하세요.</div>') + fold; return; }
    el.innerHTML = bar + '<div class="ag-list">' + shown.map(e => examRow(e, false)).join('') + '</div>' + fold;
  }

  // ── 시험지 유형(A/B/C/D형) ──
  // 시험의 forms에 쓰는 유형, 문항의 form에 그 문항을 받는 유형(비우면 공통)을
  // 둔다. 학생에게 어떤 유형을 줄지는 배정에서 정한다 — 반 전체 한 유형(formMode
  // 'A' 등) 또는 학생별(formMode 'student', formByStudent에 학생별 유형). 실제
  // 시험지를 만들고 채점하는 건 ohinfo의 /api/exam(paperFor·pickForm)이다.
  const FORM_LETTERS = ['A','B','C','D'];
  export const examFormsOf = e => (Array.isArray(e?.forms) ? e.forms : []).filter(f => FORM_LETTERS.includes(f));
  export const examById = id => ST.exams.find(e => e.id === id);

  async function populateExamSelects() {
    ['q_examId','qlist_examId','as_examId'].forEach(id => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const cur = sel.value;
      sel.innerHTML = '<option value="">시험 선택</option>' + ST.exams.map(e => `<option value="${e.id}" ${e.id===cur?'selected':''}>${e.title}</option>`).join('');
    });
    const asSch = document.getElementById('as_schoolName');
    if (asSch) {
      let schools = ST._appStudents.map(s=>s.schoolName).filter(Boolean);
      if (!schools.length) {
        // sessionStorage 캐시 먼저 확인
        const cached = sessionStorage.getItem('_ohStudentSchools');
        if (cached) {
          schools = JSON.parse(cached);
        } else {
          try {
            const snap = await getDocs(collection(db, 'students'));
            ST._appStudents = snap.docs.map(d=>d.data());
            schools = ST._appStudents.map(s=>s.schoolName).filter(Boolean);
            sessionStorage.setItem('_ohStudentSchools', JSON.stringify([...new Set(schools)].sort()));
          } catch(e) {}
        }
      }
      const uniqueSchools = [...new Set(schools)].sort();
      asSch.innerHTML = '<option value="">전체 학교</option>' + uniqueSchools.map(s=>`<option value="${s}">${s}</option>`).join('');
    }
  }

  window.saveExam = async () => {
    const docId = document.getElementById('exam_docId').value;
    const title = document.getElementById('exam_title').value.trim();
    if (!title) { toast('시험 제목을 입력하세요.', 'error'); return; }
    const data = {
      title, desc: document.getElementById('exam_desc').value.trim(),
      forms: (document.getElementById('exam_forms').value || '').split('').filter(Boolean),
      shuffleForms: document.getElementById('exam_shuffle').checked,
    };
    showLoading(true);
    try {
      if (docId) await updateDoc(doc(db,'exams',docId), data);
      else await addDoc(collection(db,'exams'), { ...data, ...(COURSE ? { courseId: COURSE } : {}), createdAt: serverTimestamp() });
      toast('저장되었습니다.', 'success');
      resetExamForm();
      await loadExamList();
    } catch(e) { toast('오류: '+e.message, 'error'); }
    showLoading(false);
  };

  window.editExam = (id) => {
    const e = ST.exams.find(x => x.id === id);
    if (!e) return;
    document.getElementById('exam_docId').value = e.id;
    document.getElementById('exam_title').value = e.title;
    document.getElementById('exam_desc').value = e.desc || '';
    document.getElementById('exam_forms').value = examFormsOf(e).join('');
    document.getElementById('exam_shuffle').checked = !!e.shuffleForms;
    document.getElementById('exam_cancel_btn').classList.remove('hidden');
  };

  window.deleteExam = (id, title) => {
    confirmDialog('시험 삭제', `"${title}"을(를) 삭제하시겠습니까?`, async () => {
      showLoading(true);
      await deleteDoc(doc(db,'exams',id));
      await loadExamList();
      showLoading(false);
    });
  };

  window.resetExamForm = () => {
    document.getElementById('exam_docId').value = '';
    document.getElementById('exam_title').value = '';
    document.getElementById('exam_desc').value = '';
    document.getElementById('exam_forms').value = '';
    document.getElementById('exam_shuffle').checked = false;
    document.getElementById('exam_cancel_btn').classList.add('hidden');
  };

  // ── 문제 관리 ──
  let _testCases = [];
  let _qCache = {};

  // ── 정답 분리 ──
  // 정답(answer)과 테스트케이스(testCases)는 exam_questions가 아니라
  // exam_answers/{문항ID}에 따로 둔다. exam_questions는 예전에 학생도 읽는
  // 공개 컬렉션이었고, 거기에 정답이 같이 들어있으면 학생이 브라우저 콘솔에서
  // Firestore를 직접 읽어 시험 전에 정답을 전부 볼 수 있었다. 채점은
  // ohinfo의 /api/exam이 서비스 계정으로 정답을 읽어서 한다.
  // 관리자는 규칙상 exam_answers를 읽을 수 있으므로, 편집 화면에서는
  // attachAnswers()로 다시 합쳐서 예전과 똑같이 보여준다.
  const ANSWER_KEYS = ['answer', 'testCases', 'rubric', 'minScore'];

  export async function saveQuestionDoc(docId, data, extraOnCreate) {
    const qFields = { ...data };
    const key = {};
    ANSWER_KEYS.forEach(k => { if (k in qFields) { key[k] = qFields[k]; delete qFields[k]; } });

    let id = docId;
    if (id) {
      // 예전 문항에 남아있는 평문 정답 필드도 이 참에 지운다.
      const strip = {};
      ANSWER_KEYS.forEach(k => { strip[k] = deleteField(); });
      await updateDoc(doc(db, 'exam_questions', id), { ...qFields, ...strip });
    } else {
      id = (await addDoc(collection(db, 'exam_questions'), { ...qFields, ...(extraOnCreate || {}) })).id;
    }
    // merge를 쓰지 않는다 — 문항 유형을 바꿨을 때(예: 코딩→객관식) 이전
    // 유형의 testCases가 남아 채점에 끼어드는 걸 막으려면 매번 통째로 덮어써야 한다.
    // 채점 기준(rubric, AI 채점용): 넘어오면 그 값, 안 넘어오면(예전 CSV 등) 있던 값을 남긴다.
    // minScore: 빈 답·의미 없는 답에 주는 점수(AI 채점이 AI 없이 바로 제안)
    let rubric = 'rubric' in key ? String(key.rubric || '').trim() : '';
    let minScore = 'minScore' in key ? key.minScore : null;
    if (!('rubric' in key) || !('minScore' in key)) {
      try {
        const old = await getDoc(doc(db, 'exam_answers', id));
        const o = old.exists() ? old.data() : {};
        if (!('rubric' in key)) rubric = o.rubric || '';
        if (!('minScore' in key)) minScore = o.minScore ?? null;
      } catch (e) { /* 새 문항 */ }
    }
    await setDoc(doc(db, 'exam_answers', id), {
      examId: data.examId || '',
      answer: key.answer ?? '',
      testCases: key.testCases ?? [],
      ...(rubric ? { rubric } : {}),
      ...(Number.isFinite(Number(minScore)) && minScore !== null && minScore !== '' ? { minScore: Number(minScore) } : {}),
    });
    return id;
  }

  export async function deleteQuestionDoc(id) {
    await deleteDoc(doc(db, 'exam_questions', id));
    try { await deleteDoc(doc(db, 'exam_answers', id)); } catch (e) { /* 정답 문서가 없을 수도 있다 */ }
  }

  export async function attachAnswers(questions) {
    const keys = await Promise.all(questions.map(async q => {
      try { return await getDoc(doc(db, 'exam_answers', q.id)); } catch (e) { return null; }
    }));
    return questions.map((q, i) => (keys[i] && keys[i].exists()) ? { ...q, ...keys[i].data() } : q);
  }

  const renderTestCases = (tcs) => {
    _testCases = tcs || [];
    const el = document.getElementById('q_tcList');
    if (!el) return;
    if (!_testCases.length) { el.innerHTML = '<div style="color:var(--sub);font-size:0.82rem;">테스트케이스 없음</div>'; return; }
    el.innerHTML = _testCases.map((tc, i) => `
      <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:center;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:8px;">
        <div style="font-size:0.8rem;"><span style="color:var(--sub);">입력</span><br><pre style="margin:2px 0;font-size:0.82rem;white-space:pre-wrap;">${escHtml(tc.input||'(없음)')}</pre></div>
        <div style="font-size:0.8rem;"><span style="color:var(--sub);">출력</span><br><pre style="margin:2px 0;font-size:0.82rem;white-space:pre-wrap;">${escHtml(tc.expected||'')}</pre></div>
        <button class="btn ghost sm" onclick="removeTestCase(${i})" style="color:#e74c3c;"><svg width="12" height="12"><use href="#ic-close"/></svg></button>
      </div>`).join('');
  };

  window.addTestCase = () => {
    const inp = document.getElementById('q_tcInput').value;
    const exp = document.getElementById('q_tcExpected').value;
    if (!exp) { toast('예상 출력을 입력하세요.', 'error'); return; }
    _testCases.push({ input: inp, expected: exp });
    renderTestCases(_testCases);
    document.getElementById('q_tcInput').value = '';
    document.getElementById('q_tcExpected').value = '';
  };

  window.removeTestCase = (i) => {
    _testCases.splice(i, 1);
    renderTestCases(_testCases);
  };

  window.toggleQTypeFields = () => {
    const type = document.getElementById('q_type').value;
    document.getElementById('qf_mc').classList.toggle('hidden', type !== 'mc');
    document.getElementById('qf_sa').classList.toggle('hidden', type !== 'sa');
    document.getElementById('qf_essay').classList.toggle('hidden', type !== 'essay');
    document.getElementById('qf_rubric').classList.toggle('hidden', type !== 'sa' && type !== 'essay');
    document.getElementById('qf_code').classList.toggle('hidden', type !== 'code');
  };

  // 편집 폼의 "대상 시험"(q_examId)을 바꿨을 때. 기존 문항을 편집하는
  // 중이라면 목록은 건드리지 않는다 — 그 문항을 다른 시험으로 옮기려는
  // 중일 뿐, 목록 필터까지 따라갈 이유가 없다.
  window.onQFormExamChange = (value) => {
    renderQFormSelect();
    if (document.getElementById('q_docId')?.value) return;
    loadQList(value);
  };
  // 대상 시험이 유형을 쓰면 "공통 / A형 / B형…"을 고르게 한다.
  function renderQFormSelect(selected) {
    const forms = examFormsOf(examById(document.getElementById('q_examId').value));
    const sel = document.getElementById('q_form');
    const cur = selected ?? sel.value;
    sel.innerHTML = '<option value="">공통 (모든 유형)</option>' + forms.map(f => `<option value="${f}">${f}형만</option>`).join('');
    sel.value = forms.includes(cur) ? cur : '';
    document.getElementById('q_form_wrap').classList.toggle('hidden', !forms.length);
  }

  window.loadQList = async (forceId) => {
    // forceId 우선, 없으면 qlist_examId, 없으면 q_examId
    const examId = forceId || document.getElementById('qlist_examId')?.value || document.getElementById('q_examId')?.value;
    if (!examId) return;
    const b = document.getElementById('qlist_examId'); if (b) b.value = examId;
    // 폼의 대상 시험은 새 문항을 만들 때만 목록에 맞춰준다. 예전엔 무조건
    // 덮어써서 두 가지가 망가져 있었다 — 폼에서 대상 시험을 고르면 목록
    // 필터의 옛 값으로 즉시 되돌아가서 새로고침 전에는 바꿀 수가 없었고,
    // 반대로 편집 중에 목록 필터를 바꾸면 폼의 대상 시험까지 같이 바뀌어
    // 저장할 때 문항이 엉뚱한 시험으로 옮겨갔다.
    const editingId = document.getElementById('q_docId')?.value;
    if (!editingId) { const a = document.getElementById('q_examId'); if (a) a.value = examId; renderQFormSelect(); }
    const el = document.getElementById('qList');
    try {
    let snap;
    try {
      snap = await getDocs(query(collection(db,'exam_questions'), where('examId','==',examId), orderBy('order','asc')));
    } catch(e) {
      // composite index 없을 때 fallback
      snap = await getDocs(query(collection(db,'exam_questions'), where('examId','==',examId)));
    }
    const qsRaw = snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.order||0)-(b.order||0));
    const qs = await attachAnswers(qsRaw);
    _qCache = {};
    qs.forEach(q => { _qCache[q.id] = q; });
    if (!qs.length) { el.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-help"/></svg></div>문제가 없습니다.</div>'; return; }
    const typeLabels = { mc:'객관식', sa:'단답형', essay:'서술형', code:'코딩' };
    el.innerHTML = qs.map((q,i) => `
      <div class="list-item row-open" draggable="true" data-qid="${escHtml(q.id)}" data-open="editQuestionById" data-arg="${escHtml(q.id)}" title="눌러서 수정 · 끌어서 순서 바꾸기">
        <span class="q-drag-handle" title="끌어서 순서 바꾸기">⠿</span>
        <div class="list-item-info" style="flex:1;">
          <div class="list-item-name">Q${i+1}. [${escHtml(typeLabels[q.type]||q.type)}] ${q.form ? `<span style="font-size:0.72rem;font-weight:800;padding:1px 7px;border-radius:50px;background:rgba(124,77,255,0.15);color:#7c4dff;">${escHtml(q.form)}형</span> ` : ''}${escHtml(q.title||'')}</div>
          <div class="list-item-sub">${Number(q.points)||0}점</div>
        </div>
        <div class="list-item-actions">
          <button class="icon-action danger" title="삭제" onclick="deleteQuestion('${q.id}')"><svg width="16" height="16"><use href="#ic-trash"/></svg></button>
        </div>
      </div>`).join('');
    initQDragDrop();
    } catch(e) { el.innerHTML = `<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-alert"/></svg></div>${escHtml(e.message)}</div>`; }
  };

  // ── 문항 순서: 끌어다 놓기 ──
  // 놓는 순간 목록 순서대로 order를 1, 2, 3…으로 다시 매겨 저장한다(바뀐 문항만).
  // 학생 화면과 채점 서버(ohinfo /api/exam)는 둘 다 이 order로 정렬한다.
  // 마우스 끌어다 놓기(HTML5 드래그)라 PC 브라우저에서 쓴다.
  let _dragQ = null;
  function initQDragDrop() {
    const list = document.getElementById('qList');
    if (list.dataset.dnd) return;
    list.dataset.dnd = '1';
    list.addEventListener('dragstart', e => {
      const it = e.target.closest?.('[data-qid]');
      if (!it) return;
      _dragQ = it;
      it.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', it.dataset.qid);
    });
    list.addEventListener('dragover', e => {
      if (!_dragQ) return;
      e.preventDefault();
      const over = e.target.closest?.('[data-qid]');
      if (!over || over === _dragQ) return;
      const r = over.getBoundingClientRect();
      over.parentNode.insertBefore(_dragQ, e.clientY > r.top + r.height / 2 ? over.nextSibling : over);
    });
    list.addEventListener('drop', e => { if (_dragQ) e.preventDefault(); });
    list.addEventListener('dragend', () => {
      if (!_dragQ) return;
      _dragQ.classList.remove('dragging');
      _dragQ = null;
      saveQOrder();
    });
  }
  async function saveQOrder() {
    const ids = [...document.querySelectorAll('#qList [data-qid]')].map(el => el.dataset.qid);
    const changed = ids.map((id, i) => ({ id, order: i + 1 })).filter(x => _qCache[x.id]?.order !== x.order);
    if (!changed.length) return;
    showLoading(true);
    try {
      const b = writeBatch(db);
      changed.forEach(x => b.update(doc(db, 'exam_questions', x.id), { order: x.order }));
      await b.commit();
      toast('문항 순서를 저장했습니다.', 'success');
    } catch(e) { toast('순서 저장 오류: '+e.message, 'error'); }
    await loadQList();
    showLoading(false);
  }

  window.saveQuestion = async () => {
    const examId = document.getElementById('q_examId').value;
    if (!examId) { toast('시험을 선택하세요.', 'error'); return; }
    const docId = document.getElementById('q_docId').value;
    const type = document.getElementById('q_type').value;
    const title = document.getElementById('q_title').value.trim();
    if (!title) { toast('문제 제목을 입력하세요.', 'error'); return; }
    // 순서: 새 문항은 맨 뒤에 붙이고, 순서는 문제 목록에서 끌어다 놓아 바꾼다.
    // 예전엔 숫자를 직접 넣었는데, 같은 숫자가 겹치거나 비면 학생 화면과 채점의
    // 문항 순서가 어긋날 수 있었다. 기존 문항을 고칠 때는 순서를 건드리지 않는다.
    // (문항 수+1이 아니라 최댓값+1 — 중간 문항을 지운 뒤 추가하면 겹치기 때문)
    let orderVal = 0;
    if (!docId) {
      try {
        const sameExam = await getDocs(query(collection(db,'exam_questions'), where('examId','==',examId)));
        orderVal = sameExam.docs.reduce((m, d) => Math.max(m, Number(d.data().order) || 0), 0) + 1;
      } catch(e) { orderVal = Date.now(); }
    }
    const data = {
      examId, type,
      title,
      content: document.getElementById('q_content').value.trim(),
      imageUrl: document.getElementById('q_imageUrl').value.trim(),
      points: parseInt(document.getElementById('q_points').value) || 10,
      form: examFormsOf(examById(examId)).includes(document.getElementById('q_form').value) ? document.getElementById('q_form').value : '',
      ...(docId ? {} : { order: orderVal }),
    };
    if (type === 'mc') {
      data.options = document.getElementById('q_options').value.split('\n').map(s=>s.trim()).filter(Boolean);
      data.answer = String(parseInt(document.getElementById('q_answer_mc').value) || 0);
    } else if (type === 'sa') {
      data.answer = document.getElementById('q_answer_sa').value.trim();
    }
    if (type === 'sa' || type === 'essay') {
      data.rubric = document.getElementById('q_rubric').value.trim();
      const ms = document.getElementById('q_minScore').value.trim();
      data.minScore = ms === '' ? null : Math.max(0, parseInt(ms, 10) || 0);
    }
    if (type === 'essay') {
      const minLen = parseInt(document.getElementById('q_essayMin').value);
      const maxLen = parseInt(document.getElementById('q_essayMax').value);
      // 수정 중 글자수 제한을 지웠을 수도 있으니(예: 50자 이상 → 제한없음),
      // 기존 문제 수정일 땐 deleteField()로 실제로 지운다 — 그냥 안 보내면
      // updateDoc은 병합만 하므로 예전 값이 그대로 남는다. 새 문제 생성 시엔
      // deleteField()를 쓸 수 없어서(생성 문서엔 무효) 아예 필드를 안 넣는다.
      if (minLen > 0) data.minLen = minLen;
      else if (docId) data.minLen = deleteField();
      if (maxLen > 0) data.maxLen = maxLen;
      else if (docId) data.maxLen = deleteField();
    } else if (type === 'code') {
      data.inDesc = document.getElementById('q_inDesc').value.trim();
      data.outDesc = document.getElementById('q_outDesc').value.trim();
      data.inEx = document.getElementById('q_inEx').value.trim();
      data.outEx = document.getElementById('q_outEx').value.trim();
      data.boilerplate = document.getElementById('q_boilerplate').value;
      data.testCases = _testCases.slice();
    }
    // 자동번역
    if (!data.titleZh) {
      try {
        const toTr = [data.title, data.content].filter(Boolean);
        const optsKo = type === 'mc' ? (data.options || []) : [];
        const allTexts = [...toTr, ...optsKo];
        if (allTexts.length) {
          const langCodes = [['zh-cn','Zh'],['ru','Ru'],['en','En']];
          await Promise.all(langCodes.map(async ([code, cap]) => {
            const res = await translateTexts(allTexts, code);
            let i = 0;
            if (data.title) data['title'+cap] = res[i++] || '';
            if (data.content) data['content'+cap] = res[i++] || '';
            if (optsKo.length) data['options'+cap] = res.slice(i);
          }));
        }
      } catch(e) { console.error('auto-translate question:', e); }
    }
    showLoading(true);
    try {
      await saveQuestionDoc(docId, data, { createdAt: serverTimestamp() });
      toast('저장되었습니다.', 'success');
      const savedExamId = examId;
      resetQForm();
      await loadQList(savedExamId);
    } catch(e) { toast('오류: '+e.message, 'error'); }
    showLoading(false);
  };

  window.editQuestionById = (id) => {
    const q = _qCache[id];
    if (!q) { toast('문제를 찾을 수 없습니다.', 'error'); return; }
    window.editQuestion(q);
  };

  window.editQuestion = (q) => {
    document.getElementById('q_docId').value = q.id;
    document.getElementById('q_examId').value = q.examId;
    document.getElementById('q_type').value = q.type;
    document.getElementById('q_title').value = q.title||'';
    document.getElementById('q_content').value = q.content||'';
    document.getElementById('q_imageUrl').value = q.imageUrl||'';
    renderQImgPreview();
    document.getElementById('q_points').value = q.points||10;
    renderQFormSelect(q.form || '');
    if (q.type === 'mc') {
      document.getElementById('q_options').value = (q.options||[]).join('\n');
      updateMcAnswerSelect();
      document.getElementById('q_answer_mc').value = q.answer||'0';
    } else if (q.type === 'sa') {
      document.getElementById('q_answer_sa').value = q.answer||'';
    }
    document.getElementById('q_rubric').value = q.rubric || '';
    document.getElementById('q_minScore').value = q.minScore ?? '';
    if (q.type === 'essay') {
      document.getElementById('q_essayMin').value = q.minLen||'';
      document.getElementById('q_essayMax').value = q.maxLen||'';
    } else if (q.type === 'code') {
      document.getElementById('q_inDesc').value = q.inDesc||'';
      document.getElementById('q_outDesc').value = q.outDesc||'';
      document.getElementById('q_inEx').value = q.inEx||'';
      document.getElementById('q_outEx').value = q.outEx||'';
      document.getElementById('q_boilerplate').value = q.boilerplate||'';
      renderTestCases(q.testCases||[]);
    }
    window.toggleQTypeFields();
    document.getElementById('q_cancel_btn').classList.remove('hidden');
    window.showExamTab('questions');
    document.getElementById('q_title').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  window.deleteQuestion = (id) => {
    confirmDialog('문제 삭제', '이 문제를 삭제하시겠습니까?', async () => {
      showLoading(true);
      await deleteQuestionDoc(id);
      await loadQList();
      showLoading(false);
    });
  };

  // ── 문항 CSV 받기/올리기 ──
  // 고른 시험의 문항만 다룬다(시험 자체는 위 '시험 관리'에서만 만든다). 형식과 규칙은
  // exam-qcsv.js — 올린 CSV가 곧 그 시험의 문항 목록이 된다(ID 있는 행 수정, ID 없는
  // 행 추가, CSV에 없는 문항 삭제, 행 순서 = 문항 순서). 저장은 saveQuestionDoc을 거쳐
  // 정답이 exam_answers로 분리된다.
  const QCSV_TYPE_FIELDS = {
    mc: ['options', 'optionsEn', 'optionsZh', 'optionsRu'],
    essay: ['minLen', 'maxLen'],
    code: ['inDesc', 'outDesc', 'inEx', 'outEx', 'boilerplate'],
  };
  let _qcsvPlan = null;

  async function loadExamQuestionsFull(examId) {
    const snap = await getDocs(query(collection(db,'exam_questions'), where('examId','==',examId)));
    const qs = snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.order||0)-(b.order||0));
    return attachAnswers(qs);
  }

  function readFileText(file) {
    const read = enc => new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(r.error || new Error('파일을 읽지 못했습니다.'));
      r.readAsText(file, enc);
    });
    // 엑셀에서 "CSV(쉼표로 분리)"로 저장하면 EUC-KR이라 UTF-8로 읽으면 한글이 깨진다.
    return read('UTF-8').then(t => isGarbled(t) ? read('EUC-KR') : t);
  }

  window.downloadQCsv = async () => {
    const examId = document.getElementById('qlist_examId').value;
    if (!examId) { toast('시험을 먼저 선택하세요.', 'error'); return; }
    showLoading(true);
    try {
      const qs = await loadExamQuestionsFull(examId);
      const blob = new Blob([QCSV.buildCsv(qs)], { type: 'text/csv;charset=utf-8;' });
      const title = String(examById(examId)?.title || examId).replace(/[\\/:*?"<>|]/g, '_');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `문항_${title}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      toast(qs.length ? `문항 ${qs.length}개를 받았습니다. 정답이 들어 있으니 학생에게 보내지 마세요.` : '문항이 없어 예시 4문항이 든 양식을 받았습니다. 예시 줄은 지우고 쓰세요.', 'success');
    } catch(e) { toast('오류: ' + e.message, 'error'); }
    showLoading(false);
  };

  window.pickQCsv = () => {
    if (!document.getElementById('qlist_examId').value) { toast('시험을 먼저 선택하세요.', 'error'); return; }
    document.getElementById('qcsvFile').click();
  };

  window.onQCsvFile = async (input) => {
    const file = input.files[0];
    input.value = ''; // 같은 파일을 고쳐서 다시 올려도 onchange가 불리게
    if (!file) return;
    const examId = document.getElementById('qlist_examId').value;
    if (!examId) { toast('시험을 먼저 선택하세요.', 'error'); return; }
    showLoading(true);
    try {
      const [text, existing] = await Promise.all([readFileText(file), loadExamQuestionsFull(examId)]);
      const plan = QCSV.planImport(text, existing, examFormsOf(examById(examId)));
      if (plan.error) { toast(plan.error, 'error'); }
      else { _qcsvPlan = { ...plan, examId, fileName: file.name }; renderQCsvPreview(); }
    } catch(e) { toast('오류: ' + e.message, 'error'); }
    showLoading(false);
  };

  function qcsvCounts(p) {
    const n = s => p.items.filter(x => x.status === s).length;
    return { add: n('add'), update: n('update'), error: p.errorCount, del: p.deletions.length,
      moved: p.items.filter(x => x.status === 'same' && x.orderChanged).length,
      same: p.items.filter(x => x.status === 'same' && !x.orderChanged).length };
  }

  function renderQCsvPreview() {
    const p = _qcsvPlan;
    const el = document.getElementById('qcsvPreview');
    if (!p) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    const c = qcsvCounts(p);
    const nothing = !c.add && !c.update && !c.del && !c.moved;
    const tag = (txt, color) => `<span style="padding:2px 9px;border-radius:50px;font-size:0.72rem;font-weight:800;background:${color}22;color:${color};white-space:nowrap;">${txt}</span>`;
    const ST = { add: tag('추가', '#22c55e'), update: tag('수정', '#3b82f6'), error: tag('오류', '#ef4444') };
    const typeLabels = QCSV.QCSV_TYPE_LABEL;
    const rows = p.items.map(it => {
      const st = it.status === 'same' ? (it.orderChanged ? tag('순서만', '#f59e0b') : tag('그대로', '#94a3b8')) : ST[it.status];
      const note = it.errors.length ? `<span style="color:#ef4444;">${it.errors.map(escHtml).join('<br>')}</span>`
        : (it.fromOtherId ? '<span style="color:var(--sub);">이 시험에 없는 문항ID → 새 문항으로 추가</span>' : '');
      return `<tr>
        <td style="padding:6px 8px;color:var(--sub);white-space:nowrap;">${it.line}줄</td>
        <td style="padding:6px 8px;">${st}</td>
        <td style="padding:6px 8px;white-space:nowrap;">${escHtml(typeLabels[it.data.type] || '')}</td>
        <td style="padding:6px 8px;">${escHtml(it.data.title || '')}${note ? '<br>' + note : ''}</td>
      </tr>`;
    }).join('');
    const delRows = p.deletions.map(q => `<tr>
        <td style="padding:6px 8px;color:var(--sub);">-</td>
        <td style="padding:6px 8px;">${tag('삭제', '#ef4444')}</td>
        <td style="padding:6px 8px;white-space:nowrap;">${escHtml(typeLabels[q.type] || q.type || '')}</td>
        <td style="padding:6px 8px;">${escHtml(q.title || '')}</td>
      </tr>`).join('');
    el.innerHTML = `<div style="border:1px solid var(--border-card);border-radius:12px;padding:12px;background:var(--glass);">
      <div style="font-weight:800;margin-bottom:6px;">CSV 미리보기 · ${escHtml(p.fileName)}</div>
      <div style="font-size:0.85rem;margin-bottom:8px;">추가 ${c.add} · 수정 ${c.update} · 삭제 <b style="color:${c.del ? '#ef4444' : 'inherit'}">${c.del}</b> · 순서만 ${c.moved} · 그대로 ${c.same}${c.error ? ` · <b style="color:#ef4444;">오류 ${c.error}</b>` : ''}</div>
      ${c.error ? '<div style="font-size:0.82rem;color:#ef4444;margin-bottom:8px;">오류가 있는 줄을 고쳐서 다시 올리세요. 오류가 하나라도 있으면 아무것도 반영하지 않습니다.</div>' : ''}
      <div class="table-wrap" style="max-height:340px;overflow:auto;"><table style="width:100%;font-size:0.82rem;">
        <thead><tr><th style="padding:6px 8px;text-align:left;">줄</th><th style="padding:6px 8px;text-align:left;">상태</th><th style="padding:6px 8px;text-align:left;">유형</th><th style="padding:6px 8px;text-align:left;">제목</th></tr></thead>
        <tbody>${rows}${delRows}</tbody>
      </table></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;">
        <button class="btn ghost sm" onclick="cancelQCsv()">취소</button>
        <button class="btn accent sm" onclick="applyQCsv()" ${c.error || nothing ? 'disabled' : ''}>${nothing ? '바뀐 것 없음' : '반영'}</button>
      </div>
    </div>`;
    el.classList.remove('hidden');
  }

  window.cancelQCsv = () => { _qcsvPlan = null; renderQCsvPreview(); };

  window.applyQCsv = async () => {
    const p = _qcsvPlan;
    if (!p || p.errorCount) return;
    const c = qcsvCounts(p);
    let taken = 0;
    try { taken = (await getDocs(query(collection(db,'exam_progress'), where('examId','==',p.examId)))).size; } catch(e) {}
    const lines = [`추가 ${c.add}개, 수정 ${c.update}개, 삭제 ${c.del}개${c.moved ? `, 순서 변경 ${c.moved}개` : ''}를 반영합니다.`];
    if (c.del) lines.push('', '삭제할 문항:', ...p.deletions.slice(0, 10).map(q => '· ' + (q.title || q.id)), ...(c.del > 10 ? [`· …외 ${c.del - 10}개`] : []));
    if (taken) lines.push('', `※ 이 시험은 이미 ${taken}명이 응시(입장)했습니다. 문항을 바꾸거나 지우면 결과·채점이 맞지 않을 수 있습니다.`);
    confirmDialog('문항 CSV 반영', lines.join('\n'), () => runQCsvApply(p), (c.del || taken) ? null : '반영');
    if (c.del || taken) document.getElementById('confirmOkBtn').innerText = c.del ? '삭제 포함 반영' : '반영';
  };

  // 제목·내용·보기를 zh/ru/en으로 번역한 필드. 실패한 언어는 수정일 때 지워서
  // (옛 문장의 번역이 남지 않게) '번역 보완' 버튼이 다시 잡게 한다.
  async function qcsvTranslate(data, isUpdate) {
    const opts = data.type === 'mc' ? (data.options || []) : [];
    const texts = [data.title, ...(data.content ? [data.content] : []), ...opts];
    const langs = [['zh-cn','Zh'],['ru','Ru'],['en','En']];
    const settled = await Promise.allSettled(langs.map(([code]) => translateTexts(texts, code)));
    const out = {}; let failed = false;
    langs.forEach(([, cap], i) => {
      if (settled[i].status === 'fulfilled') {
        const r = settled[i].value; let j = 0;
        out['title'+cap] = r[j++] || '';
        if (data.content) out['content'+cap] = r[j++] || '';
        else if (isUpdate) out['content'+cap] = deleteField();
        if (opts.length) out['options'+cap] = r.slice(j);
      } else {
        failed = true;
        if (isUpdate) {
          out['title'+cap] = deleteField(); out['content'+cap] = deleteField();
          if (opts.length) out['options'+cap] = deleteField();
        }
      }
    });
    return { out, failed };
  }

  async function runQCsvApply(p) {
    showLoading(true);
    const failed = []; let done = 0, trFailed = 0;
    for (const it of p.items) {
      if (it.status === 'same' && !it.orderChanged) continue;
      try {
        if (it.status === 'same') {
          await updateDoc(doc(db, 'exam_questions', it.id), { order: it.order });
          done++; continue;
        }
        const isUpdate = it.status === 'update';
        const data = { ...it.data, examId: p.examId, order: it.order };
        if (isUpdate) {
          // 유형을 바꿨거나 칸을 비운 경우 예전 값이 남지 않게 지운다.
          Object.entries(QCSV_TYPE_FIELDS).forEach(([type, keys]) => {
            if (type !== data.type) keys.forEach(k => { data[k] = deleteField(); });
          });
          if (data.type === 'essay') ['minLen','maxLen'].forEach(k => { if (!data[k]) data[k] = deleteField(); });
        }
        if (it.textChanged) {
          const tr = await qcsvTranslate(data, isUpdate);
          Object.assign(data, tr.out);
          if (tr.failed) trFailed++;
        }
        await saveQuestionDoc(isUpdate ? it.id : null, data, { createdAt: serverTimestamp() });
        done++;
      } catch(e) { failed.push(`${it.line}줄 「${it.data.title}」: ${e.message}`); }
    }
    for (const q of p.deletions) {
      try { await deleteQuestionDoc(q.id); done++; }
      catch(e) { failed.push(`삭제 「${q.title || q.id}」: ${e.message}`); }
    }
    const editing = document.getElementById('q_docId').value;
    if (editing && (p.deletions.some(q => q.id === editing) || p.items.some(x => x.id === editing && x.status === 'update'))) resetQForm();
    _qcsvPlan = null;
    renderQCsvPreview();
    await loadQList(p.examId);
    showLoading(false);
    if (failed.length) {
      const el = document.getElementById('qcsvPreview');
      el.innerHTML = `<div style="border:1px solid #ef4444;border-radius:12px;padding:12px;font-size:0.84rem;">
        <b style="color:#ef4444;">${failed.length}건을 저장하지 못했습니다</b> (나머지 ${done}건은 반영됨). 다시 [CSV 받기]로 지금 상태를 받아 확인하세요.
        <div style="margin-top:6px;color:var(--sub);">${failed.map(escHtml).join('<br>')}</div>
        <div style="text-align:right;margin-top:8px;"><button class="btn ghost sm" onclick="cancelQCsv()">닫기</button></div></div>`;
      el.classList.remove('hidden');
      toast(`${failed.length}건 실패`, 'error');
    } else {
      toast(`문항 ${done}건을 반영했습니다.` + (trFailed ? ` (번역 실패 ${trFailed}개 — '번역 보완' 버튼으로 다시 하세요)` : ''), trFailed ? 'error' : 'success');
    }
  }

  // ── 문항 이미지: 끌어다 놓기 → 구글 드라이브 ──
  // 질문방(ohinfo qna.html)·수업일지와 같은 Apps Script 업로드 창구를 쓴다. 문항에는
  // 드라이브 링크를 그대로 저장하고(CSV에도 그 링크가 나간다), 학생 시험 화면
  // (ohinfo exam.html)이 드라이브 링크를 썸네일 주소로 바꿔 보여준다.
  const QIMG_UPLOAD_URL = 'https://script.google.com/macros/s/AKfycbzepbMXVCYAwoBcmFbmWQWRes1bSGfvhVHKGFNX6VHanVy-1mirxLkyHlROp0-agBX2/exec';
  const QIMG_UPLOAD_SECRET = 'ohweb-upload-2026';
  const driveFileId = url => {
    const s = String(url || '');
    if (!/^https:\/\/(drive|docs)\.google\.com\//.test(s)) return '';
    const m = s.match(/\/d\/([\w-]{10,})|[?&]id=([\w-]{10,})/);
    return m ? (m[1] || m[2]) : '';
  };
  const qImgSrc = url => { const id = driveFileId(url); return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w800` : String(url || ''); };

  window.renderQImgPreview = () => {
    const url = document.getElementById('q_imageUrl').value.trim();
    const box = document.getElementById('q_imgPreview');
    box.classList.toggle('hidden', !url);
    if (url) document.getElementById('q_imgPreviewImg').src = qImgSrc(url);
  };

  window.onQImgFile = async (file) => {
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast('이미지 파일만 올릴 수 있습니다.', 'error'); return; }
    if (file.size > 20 * 1024 * 1024) { toast('20MB 이하 이미지만 올릴 수 있습니다.', 'error'); return; }
    const examTitle = examById(document.getElementById('q_examId').value)?.title || '미분류';
    const safe = s => String(s || '').replace(/[\\/:*?"<>|]/g, '_').trim();
    const drop = document.getElementById('q_imgDrop');
    const label = drop.textContent;
    drop.textContent = '드라이브에 올리는 중…';
    try {
      const base64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const resp = await fetch(QIMG_UPLOAD_URL, { method: 'POST', body: JSON.stringify({
        secret: QIMG_UPLOAD_SECRET, folder: `시험문항/${safe(examTitle)}`, filename: safe(`${stamp}_${file.name}`),
        mimeType: file.type, base64 }) });
      const data = await resp.json().catch(() => null);
      if (!data || data.error || !data.url) throw new Error(data?.error || `HTTP ${resp.status}`);
      document.getElementById('q_imageUrl').value = data.url;
      renderQImgPreview();
      toast('이미지를 올렸습니다. [저장]을 눌러야 문항에 반영됩니다.', 'success');
    } catch (e) { toast('이미지 업로드 실패: ' + e.message, 'error'); }
    drop.textContent = label;
  };

  (() => {
    const drop = document.getElementById('q_imgDrop');
    if (!drop) return;
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.style.borderColor = 'var(--accent, #7c4dff)'; }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => { drop.style.borderColor = ''; }));
    drop.addEventListener('drop', e => { e.preventDefault(); onQImgFile(e.dataTransfer.files[0]); });
  })();

  window.updateMcAnswerSelect = () => {
    const opts = document.getElementById('q_options').value.split('\n').map(s=>s.trim()).filter(Boolean);
    const sel = document.getElementById('q_answer_mc');
    const prev = sel.value;
    sel.innerHTML = opts.length
      ? opts.map((o,i) => `<option value="${i}">${i+1}번. ${escHtml(o)}</option>`).join('')
      : '<option value="0">선택지를 먼저 입력하세요</option>';
    if (prev && parseInt(prev) < opts.length) sel.value = prev;
  };

  window.resetQForm = () => {
    ['q_docId','q_title','q_content','q_imageUrl','q_options','q_answer_sa','q_rubric','q_minScore','q_essayMin','q_essayMax','q_inDesc','q_outDesc','q_inEx','q_outEx','q_boilerplate'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
    document.getElementById('q_answer_mc').innerHTML = '<option value="0">선택지를 먼저 입력하세요</option>';
    renderQImgPreview();
    renderTestCases([]);
    document.getElementById('q_points').value='10';
    renderQFormSelect('');
    document.getElementById('q_type').value='mc';
    window.toggleQTypeFields();
    document.getElementById('q_cancel_btn').classList.add('hidden');
  };


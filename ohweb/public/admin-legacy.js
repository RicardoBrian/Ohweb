// 시험 관리(admin.html) — 옛 패들릿 수업·정답 분리 이전·누락 번역·레거시 가져오기. admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { collection, addDoc, getDocs, deleteDoc, doc, query, where, orderBy, setDoc, getDoc, serverTimestamp, writeBatch, updateDoc, deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { ST } from './admin-state.js?v=20261212a';
import { confirmDialog, nv, showLoading, toast, translateClassFields, translateTexts } from './admin-core.js?v=20261212a';
import { distinctSorted } from './admin-people.js?v=20261212a';
import { deleteQuestionDoc, loadExamList, saveQuestionDoc } from './admin-exam.js?v=20261212a';
import { tsMs } from './admin-assign.js?v=20261212a';
import { live } from './admin-live.js?v=20261212a';
import { escHtml, jsArg } from './admin-grade.js?v=20261212a';

  // ── 패들릿 수업 관리 ──
  function renderSchoolCheckboxes(selectedIds) {
    const wrap = document.getElementById('adm_school_boxes');
    if (!wrap) return;
    if (!ST.schools.length) { wrap.innerHTML = '<span style="font-size:0.82rem;color:var(--sub);">학교를 먼저 등록하세요.</span>'; return; }
    wrap.innerHTML = ST.schools.map(s => `<label style="display:flex;align-items:center;gap:4px;font-size:0.88rem;"><input type="checkbox" class="adm-s" value="${s.id}"> ${s.name}</label>`).join('');
    if (selectedIds?.length) document.querySelectorAll('.adm-s').forEach(i => i.checked = selectedIds.includes(i.value));
  }

  // ── 패들릿 수업 관리 (Firestore) ──

  // 목록: 같은 수업(이름+학교)끼리 한 카드로 묶고, 카드 안에 반마다 한 줄.
  // 켜진 수업이 위로, 그다음 최근에 만든 순. 위의 필터 줄로 학교·학년·상태·이름을 거른다.
  let _adminClassById = {};
  let _adminList = [];
  window.editAdminClassById = (id) => { if (_adminClassById[id]) window.editAdminUI(_adminClassById[id]); };
  window.translateAdminClassById = (id) => { if (_adminClassById[id]) window.openTranslateModal(_adminClassById[id]); };
  export const tsOf = v => v?.toMillis ? v.toMillis() : (v?.seconds ? v.seconds * 1000 : 0);
  // 시험 시간(§8.32) — 배정이 열리고 닫히는 건 시간으로만 정한다(ON/OFF 스위치 없음, §8.35).
  // status 'ON'은 예전 배정에만 남아 있다(줄에 [닫기]).
  function lkMs(v) { return v instanceof Date ? v.getTime() : tsOf(v); }
  export function lockOf(a) { const s = lkMs(a.lockStart), e = lkMs(a.lockEnd); return s && e && e > Date.now() ? { s, e } : null; }
  export function lockLive(a) { const l = lockOf(a); return !!l && l.s <= Date.now(); }
  export function asOpen(a) { return a.status === 'ON' || lockLive(a); }
  export function hm(ms) { const d = new Date(ms); return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; }
  export function lockLabel(a) { const l = lockOf(a); if (!l) return ''; const d = new Date(l.s); return `${d.getMonth()+1}/${d.getDate()} ${hm(l.s)}~${hm(l.e)}`; }
  window.loadAdminList = async () => {
    const data = await getDocs(query(collection(db, 'classes'), orderBy('createdAt', 'asc')));
    _adminList = data.docs.map(d => ({ id: d.id, ...d.data() }));
    _adminClassById = Object.fromEntries(_adminList.map(c => [c.id, c]));   // 행을 눌러 수정할 때 id 로 찾는다
    renderAdminList();
  };
  AG.on('pad', () => renderAdminList());
  const padGroupId = c => `${(c.name || '').trim()}|${c.schoolName || '관산중학교'}`;
  function renderAdminList() {
    const el = document.getElementById('adminList');
    if (!_adminList.length) { el.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-board"/></svg></div>등록된 수업이 없습니다.</div>'; return; }
    const schoolsAll = [...new Set(_adminList.map(c => c.schoolName || '관산중학교'))].sort((a, b) => a.localeCompare(b, 'ko'));
    const bar = AG.bar('pad', { schools: schoolsAll, grades: AG.gradesOf(_adminList.map(c => c.grade)), status: ['켜짐', '꺼짐'], search: '수업 이름 검색…' });
    const shown = _adminList.filter(c => AG.pass('pad', { school: c.schoolName || '관산중학교', grade: c.grade, on: c.status === 'ON', text: c.name }));
    const groups = AG.groupBy(shown, padGroupId).map(g => ({
      ...g, live: g.items.some(c => c.status === 'ON'), last: Math.max(...g.items.map(c => tsOf(c.createdAt))),
    }));
    groups.sort((x, y) => (y.live - x.live) || (y.last - x.last));
    const onTotal = shown.filter(c => c.status === 'ON').length;
    const sum = `<div class="ag-sum">수업 ${groups.length}개 · 게시판 ${shown.length}개 · 켜짐 ${onTotal}개${shown.length !== _adminList.length ? ` (전체 ${_adminList.length}개 중)` : ''}</div>`;
    if (!groups.length) { el.innerHTML = bar + AG.empty('pad'); return; }
    const row = c => `
      <div class="ag-r row-open" data-open="editAdminClassById" data-arg="${escHtml(c.id)}" title="눌러서 수정">
        <div class="ag-rl"><div class="ag-rn">${escHtml(AG.classLabel(c.grade, c.group))}</div>
          ${c.boardLayout === 'columns' ? '<div class="ag-rs">칼럼형</div>' : ''}</div>
        <div class="ag-ra">
          <label class="ios-switch" title="${c.status==='ON'?'켜짐 — 누르면 끔':'꺼짐 — 누르면 켬'}"><input type="checkbox" ${c.status==='ON'?'checked':''} onchange="toggleClassStatus('${c.id}',this.checked?'ON':'OFF',this)"><span></span></label>
          <button class="btn ghost sm" style="color:var(--accent)" onclick="translateAdminClassById('${c.id}')">번역</button>
          <button class="icon-action danger" title="삭제" onclick="delAdminClass('${c.id}')"><svg width="16" height="16"><use href="#ic-trash"/></svg></button>
        </div>
      </div>`;
    const card = g => {
      const items = g.items.slice().sort((a, b) => AG.byClass({ grade: a.grade, cls: a.group }, { grade: b.grade, cls: b.group }));
      const first = items[0];
      const on = items.filter(c => c.status === 'ON').length;
      const gid = escHtml(JSON.stringify(g.key));
      if (items.length === 1) {   // 반이 하나뿐인 수업은 한 줄로
        const c = first;
        return `<div class="ag-g single${g.live ? ' live' : ''}">
          <div class="ag-r row-open" data-open="editAdminClassById" data-arg="${escHtml(c.id)}" title="눌러서 수정">
            <div class="ag-rl"><div class="ag-name">${escHtml(c.name)}</div>
              <div class="ag-meta"><span>${escHtml(c.schoolName || '관산중학교')}</span><span>${escHtml(AG.classLabel(c.grade, c.group))}</span>${c.boardLayout === 'columns' ? '<span>칼럼형</span>' : ''}</div></div>
            <div class="ag-ra">
              <label class="ios-switch" title="${c.status==='ON'?'켜짐 — 누르면 끔':'꺼짐 — 누르면 켬'}"><input type="checkbox" ${c.status==='ON'?'checked':''} onchange="toggleClassStatus('${c.id}',this.checked?'ON':'OFF',this)"><span></span></label>
              <button class="btn ghost sm" style="color:var(--accent)" onclick="translateAdminClassById('${c.id}')">번역</button>
              <button class="btn ghost sm" title="같은 내용으로 다른 반에 게시판을 더 만듭니다" onclick="copyAdminClass('${c.id}')">＋ 반</button>
              <button class="icon-action danger" title="삭제" onclick="delAdminClass('${c.id}')"><svg width="16" height="16"><use href="#ic-trash"/></svg></button>
            </div>
          </div></div>`;
      }
      return `<div class="ag-g${g.live ? ' live' : ''}${AG.isOpen('pad', g.key) ? '' : ' closed'}" ${AG.gattr('pad', g.key)}>
        <div class="ag-h">
          <span class="ag-caret">▾</span>
          <div class="ag-t"><div class="ag-name">${escHtml(first.name)}</div>
            <div class="ag-meta"><span>${escHtml(first.schoolName || '관산중학교')}</span><span>${items.length}개 반</span>
              <span class="ag-pill${on ? ' on' : ''}">${on ? `켜짐 ${on}/${items.length}` : '모두 꺼짐'}</span></div></div>
          <div class="ag-acts">
            ${items.length > 1 ? `<button class="btn ghost sm" onclick='setClassGroupStatus(${gid}, ${on === items.length ? "\"OFF\"" : "\"ON\""})'>${on === items.length ? '모두 끄기' : '모두 켜기'}</button>` : ''}
            <button class="btn ghost sm" title="같은 내용으로 다른 반에 게시판을 더 만듭니다" onclick="copyAdminClass('${first.id}')">＋ 반</button>
          </div>
        </div>
        <div class="ag-b">${items.map(row).join('')}</div>
      </div>`;
    };
    el.innerHTML = bar + sum + `<div class="ag-list">${groups.map(card).join('')}</div>`;
  }
  window.setClassGroupStatus = async (gid, status) => {
    const items = _adminList.filter(c => padGroupId(c) === gid && c.status !== status);
    if (!items.length) return;
    showLoading(true);
    try {
      await Promise.all(items.map(c => updateDoc(doc(db, 'classes', c.id), { status })));
      items.forEach(c => { c.status = status; });
      toast(`${items.length}개 반 ${status === 'ON' ? '켬' : '끔'}`, 'success');
    } catch (e) { toast('저장 오류: ' + e.message, 'error'); }
    renderAdminList();
    showLoading(false);
  };
  // 같은 수업을 다른 반에 더 만들 때 — 내용만 채우고 반은 새로 담는다.
  window.copyAdminClass = async (id) => {
    const c = _adminClassById[id]; if (!c) return;
    window.resetAdminForm();
    document.getElementById('adm_name').value = c.name || '';
    document.getElementById('adm_desc').value = c.desc || '';
    document.getElementById('adm_ex').value = c.ex || '';
    document.getElementById('adm_popup').value = c.popup || '';
    const layout = c.boardLayout === 'columns' ? 'columns' : 'grid';
    document.querySelector(`input[name="adm_layout"][value="${layout}"]`).checked = true;
    document.getElementById('adm_columns').value = (c.columns || []).join('\n');
    onAdmLayoutChange();
    await buildPaddletDropdowns();
    const schoolSel = document.getElementById('adm_school');
    if ([...schoolSel.options].some(o => o.value === (c.schoolName || '관산중학교'))) { schoolSel.value = c.schoolName || '관산중학교'; onAdmSchoolChange(); }
    const info = document.getElementById('adm_edit_info');
    info.style.display = 'block'; info.innerText = `복사해서 새로 만들기: ${c.name} — 반을 담고 저장하세요`;
    document.getElementById('adm_cancel_btn').classList.remove('hidden');
    document.querySelector('#section-paddlet .pane-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ── 패들릿 배정 드롭다운 (학교/학년/반) ──
  let _padStudents = null;
  async function ensurePadStudents() {
    if (!_padStudents) {
      const snap = await getDocs(collection(db, 'students'));
      _padStudents = snap.docs.map(d => d.data());
    }
    return _padStudents;
  }
  function fillSelect(id, values, placeholder, keep) {
    const sel = document.getElementById(id);
    const cur = sel.value;
    sel.innerHTML = `<option value="">${placeholder}</option>` +
      values.map(v => `<option value="${String(v).replace(/"/g,'&quot;')}">${v}</option>`).join('');
    sel.value = (keep && values.map(String).includes(cur)) ? cur : '';
  }
  // 학생 명렬에 실제 입력된 값만 옵션으로 (임의 범위 없음)
  function padGradeOptions(school) {
    const ds = (_padStudents||[]).filter(s => !school || (s.schoolName||'').trim() === school);
    return distinctSorted(ds.map(s => nv(s.grade)));
  }
  function padClassOptions(school, grade) {
    const ds = (_padStudents||[]).filter(s => (!school || (s.schoolName||'').trim() === school) && (!grade || nv(s.grade) === grade));
    return distinctSorted(ds.map(s => nv(s.class)));
  }
  export async function buildPaddletDropdowns() {
    await ensurePadStudents();
    // 학교도 학생 명렬에 있는 학교만
    const names = distinctSorted((_padStudents||[]).map(s => s.schoolName));
    fillSelect('adm_school', names, '학교 선택', true);
    onAdmSchoolChange();
    renderPending();
  }

  // 배정 대기 학급 목록 (저장 누르기 전까지 staging)
  let _pending = [];
  function renderPending() {
    const el = document.getElementById('adm_pending');
    if (!el) return;
    if (!_pending.length) {
      el.innerHTML = '<span style="font-size:0.8rem;color:var(--sub);">담은 학급이 없습니다. 학교·학년·반 선택 후 [＋ 담기]</span>';
      return;
    }
    el.innerHTML = _pending.map((p,i) => {
      const label = !p.grade ? `${p.school} 전체` : !p.group ? `${p.school} ${p.grade}학년 전체` : `${p.school} ${p.grade}-${p.group}`;
      return `<span style="display:inline-flex;align-items:center;gap:7px;background:var(--accent-light);color:var(--accent);border:1px solid rgba(42,92,230,0.25);border-radius:50px;padding:5px 12px;font-size:0.82rem;font-weight:700;">${label}<span onclick="removePending(${i})" style="cursor:pointer;opacity:0.7;display:inline-flex;"><svg width="11" height="11"><use href="#ic-close"/></svg></span></span>`;
    }).join('');
  }
  window.addPendingClass = () => {
    const school = document.getElementById('adm_school').value.trim();
    const gradeRaw = document.getElementById('adm_grade').value;
    const groupRaw = document.getElementById('adm_class').value;
    if (!school || !gradeRaw) { toast('학교·학년을 선택하세요 (학년은 "전체" 가능).', 'error'); return; }
    if (gradeRaw !== '전체' && !groupRaw) { toast('반을 선택하세요 (반은 "전체" 가능).', 'error'); return; }
    const grade = gradeRaw === '전체' ? '' : nv(gradeRaw);
    const group = (gradeRaw === '전체' || groupRaw === '전체') ? '' : nv(groupRaw);
    if (_pending.some(p => p.school===school && p.grade===grade && p.group===group)) { toast('이미 담은 범위입니다.', 'error'); return; }
    _pending.push({ school, grade, group });
    renderPending();
    const c = document.getElementById('adm_class'); c.value = ''; c.focus();
  };
  window.removePending = (i) => { _pending.splice(i,1); renderPending(); };
  window.onAdmSchoolChange = () => {
    const school = document.getElementById('adm_school').value;
    fillSelect('adm_grade', ['전체', ...padGradeOptions(school)], '학년', true);
    onAdmGradeChange();
  };
  window.onAdmGradeChange = () => {
    const school = document.getElementById('adm_school').value;
    const grade = document.getElementById('adm_grade').value;
    const classSel = document.getElementById('adm_class');
    if (grade === '전체') {
      classSel.innerHTML = '<option value="전체">전체</option>';
      classSel.value = '전체';
      classSel.disabled = true;
    } else {
      classSel.disabled = false;
      fillSelect('adm_class', ['전체', ...padClassOptions(school, grade)], '반', true);
    }
  };

  window.onAdmLayoutChange = () => {
    const v = document.querySelector('input[name="adm_layout"]:checked')?.value || 'grid';
    document.getElementById('adm_columns_wrap').classList.toggle('hidden', v !== 'columns');
  };

  window.saveAdminClass = async () => {
    const id = document.getElementById('adm_docId').value;
    const name = document.getElementById('adm_name').value.trim();
    const desc = document.getElementById('adm_desc').value;
    const ex = document.getElementById('adm_ex').value;
    const popup = document.getElementById('adm_popup').value;
    const boardLayout = document.querySelector('input[name="adm_layout"]:checked')?.value || 'grid';
    const columns = boardLayout === 'columns'
      ? document.getElementById('adm_columns').value.split('\n').map(s => s.trim()).filter(Boolean)
      : [];

    if (!name) { toast('수업명을 입력하세요.', 'error'); return; }
    if (boardLayout === 'columns' && !columns.length) { toast('칼럼형은 칼럼을 1개 이상 입력하세요.', 'error'); return; }

    showLoading(true);
    try {
      // 수업 설명/안내 자동 번역 (zh/ru/en)
      const tr = await translateClassFields(name, desc, ex, columns);
      if (id) {
        // 수정 — 단일 문서 (현재 드롭다운 값 사용)
        const school = document.getElementById('adm_school').value.trim();
        const gradeRaw = document.getElementById('adm_grade').value;
        const groupRaw = document.getElementById('adm_class').value;
        if (!school || !gradeRaw) { toast('학교·학년을 선택하세요 (학년은 "전체" 가능).', 'error'); showLoading(false); return; }
        if (gradeRaw !== '전체' && !groupRaw) { toast('반을 선택하세요 (반은 "전체" 가능).', 'error'); showLoading(false); return; }
        const grade = gradeRaw === '전체' ? '' : nv(gradeRaw);
        const group = (gradeRaw === '전체' || groupRaw === '전체') ? '' : nv(groupRaw);
        await updateDoc(doc(db, 'classes', id), { name, schoolName: school, grade, group, desc, ex, popup, boardLayout, columns, ...tr });
        toast('수정되었습니다.', 'success');
      } else {
        // 저장 — 담아둔 모든 학급에 일괄 배정
        if (!_pending.length) { toast('학급을 담은 뒤 저장하세요.', 'error'); showLoading(false); return; }
        const batch = writeBatch(db);
        _pending.forEach(p => {
          const ref = doc(collection(db, 'classes'));
          batch.set(ref, {
            name, schoolName: p.school, grade: p.grade, group: p.group, desc, ex, popup, boardLayout, columns, ...tr,
            status: 'ON', createdAt: serverTimestamp()
          });
        });
        await batch.commit();
        toast(`${_pending.length}개 학급에 배정되었습니다.`, 'success');
      }
      window.resetAdminForm();
      await window.loadAdminList();
    } catch(e) { toast('오류: ' + e.message, 'error'); }
    showLoading(false);
  };

  window.toggleClassStatus = async (id, status, input) => {
    if (input) input.disabled = true;
    try {
      await updateDoc(doc(db, 'classes', id), { status });
      if (_adminClassById[id]) _adminClassById[id].status = status;
    } catch (e) { toast('저장 오류: ' + e.message, 'error'); }
    renderAdminList();
  };

  window.editAdminUI = async (c) => {
    document.getElementById('adm_docId').value = c.id;
    document.getElementById('adm_name').value = c.name;
    document.getElementById('adm_desc').value = c.desc||'';
    document.getElementById('adm_ex').value = c.ex||'';
    document.getElementById('adm_popup').value = c.popup||'';
    const layout = c.boardLayout === 'columns' ? 'columns' : 'grid';
    document.querySelector(`input[name="adm_layout"][value="${layout}"]`).checked = true;
    document.getElementById('adm_columns').value = (c.columns||[]).join('\n');
    onAdmLayoutChange();
    _pending = []; renderPending();   // 수정은 단일 문서라 담기 목록 미사용
    // 드롭다운 구성 후 값 지정 (기존 수업은 학교 없으면 관산중학교로)
    await buildPaddletDropdowns();
    const school = (c.schoolName || '관산중학교');
    const schoolSel = document.getElementById('adm_school');
    if (![...schoolSel.options].some(o => o.value === school)) {
      schoolSel.insertAdjacentHTML('beforeend', `<option value="${school.replace(/"/g,'&quot;')}">${school}</option>`);
    }
    schoolSel.value = school;
    onAdmSchoolChange();
    const gradeSel = document.getElementById('adm_grade'); const g = nv(c.grade||'') || '전체';
    if (g !== '전체' && ![...gradeSel.options].some(o => o.value === g)) gradeSel.insertAdjacentHTML('beforeend', `<option value="${g}">${g}</option>`);
    gradeSel.value = g; onAdmGradeChange();
    const classSel = document.getElementById('adm_class'); const cl = nv(c.group||'') || '전체';
    if (cl !== '전체' && ![...classSel.options].some(o => o.value === cl)) classSel.insertAdjacentHTML('beforeend', `<option value="${cl}">${cl}</option>`);
    if (!classSel.disabled) classSel.value = cl;
    const info = document.getElementById('adm_edit_info');
    info.style.display='block'; info.innerText=`수정 중: ${c.name}`;
    document.getElementById('adm_cancel_btn').classList.remove('hidden');
  };

  window.delAdminClass = (id) => {
    confirmDialog('수업 삭제', '이 수업을 삭제하시겠습니까?', async () => {
      showLoading(true);
      await deleteDoc(doc(db, 'classes', id));
      await window.loadAdminList();
      showLoading(false);
    });
  };

  window.resetAdminForm = () => {
    document.getElementById('adm_docId').value='';
    document.getElementById('adm_name').value='';
    document.getElementById('adm_desc').value='';
    document.getElementById('adm_ex').value='';
    document.getElementById('adm_popup').value='';
    document.getElementById('adm_grade').value='';
    document.getElementById('adm_class').value='';
    document.querySelector('input[name="adm_layout"][value="grid"]').checked = true;
    document.getElementById('adm_columns').value='';
    onAdmLayoutChange();
    _pending = [];
    renderPending();
    document.getElementById('adm_edit_info').style.display='none';
    document.getElementById('adm_cancel_btn').classList.add('hidden');
  };

  // ── 제출 실패 학생의 보관 답안을 제출로 반영 ──
  // 학생 쪽 채점 서버(ohinfo /api/exam)가 실패하면 exam.html이 답안을
  // exam_progress.pendingAnswers에 남겨둔다. 여기서 서버와 같은 규칙으로
  // 채점해 exam_results를 만들고 제출 처리한다(객관식만 자동, 나머지는
  // 수동 채점 — 코드형은 여기서 실행하지 않으니 "채점"에서 직접 점수 입력).
  window.adoptPendingAnswers = async (progDocId) => {
    const p = (window._resultsProgs || []).find(x => x.id === progDocId);
    if (!p?.pendingAnswers) return;
    if (!confirm(`${p.name||''} 학생의 보관 답안을 제출로 반영할까요?`)) return;
    showLoading(true);
    try {
      const asId = p.asId || window._resultsAsId;
      const asSnap = await getDoc(doc(db,'exam_assignments',asId));
      const examId = p.examId || asSnap.data()?.examId;
      const qSnap = await getDocs(query(collection(db,'exam_questions'), where('examId','==',examId)));
      const questions = qSnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.order||0)-(b.order||0));
      const keys = await Promise.all(questions.map(async q => {
        const k = await getDoc(doc(db,'exam_answers',q.id));
        return k.exists() ? k.data() : { answer: q.answer };
      }));
      // 답안은 문항 ID로 맞춘다(학생이 푸는 사이 문항 순서가 바뀌었을 수 있다).
      // qId가 없는 예전 보관 답안만 번호로 맞춘다 — 서버(/api/exam)와 같은 규칙.
      const byId = new Map(p.pendingAnswers.filter(a => a.qId).map(a => [a.qId, a.value]));
      const byIdx = new Map(p.pendingAnswers.filter(a => !a.qId).map(a => [Number(a.qIdx), a.value]));
      const studentId = p._studentId;
      const batch = writeBatch(db);
      let totalScore = 0, totalPoints = 0;
      questions.forEach((q, i) => {
        const points = Number(q.points) || 0;
        totalPoints += points;
        let value = byId.has(q.id) ? byId.get(q.id) : byIdx.get(i); value = value == null ? '' : String(value);
        // 서버(/api/exam)와 같은 규칙: 객관식도 자동 채점하지 않고 맞았는지(check)만 남긴다.
        let score = 0, feedback = 'manual', check = null;
        if (q.type === 'mc' && keys[i].answer !== undefined && keys[i].answer !== null) {
          check = value !== '' && value === String(keys[i].answer) ? 'correct' : 'wrong';
        } else if (q.type === 'sa' || q.type === 'essay') value = value.trim();
        totalScore += score;
        batch.set(doc(db,'exam_results',`${asId}_${studentId}_${i}`), {
          asId, examId, studentId, name: p.name||'', grade: p.grade||'', class: p.class||'', num: p.num??'',
          lang: 'ko', qIdx: i, questionId: q.id, type: q.type||'', title: q.title||'',
          value, score, maxScore: points, feedback, check, gradedAt: new Date().toISOString(),
        });
      });
      // 제출 시각은 학생이 실제로 제출을 시도한 시각(보관 시각)으로 남긴다.
      const triedAt = tsMs(p.pendingAt);
      batch.set(doc(db,'exam_progress',progDocId), {
        status: 'submitted', totalScore, totalPoints, needsManual: true,
        submitTime: Number.isNaN(triedAt) ? serverTimestamp() : p.pendingAt,
        ...(Number.isNaN(triedAt) || Number.isNaN(tsMs(p.startTime)) ? {} : { elapsedSec: Math.max(0, Math.round((triedAt - tsMs(p.startTime)) / 1000)) }),
      }, { merge: true });
      await batch.commit();
      toast('보관 답안을 제출로 반영했습니다. 서술형·단답형·코드형은 "채점"에서 점수를 입력하세요.', 'success');
      await loadResults();
    } catch(e) { toast('반영 오류: '+e.message, 'error'); }
    showLoading(false);
  };


  // ── 정답 분리 마이그레이션 ──
  // 예전 문항은 정답이 exam_questions 안에 들어있다(= 학생이 읽을 수 있다).
  // 전체 시험의 문항을 훑어서 정답을 exam_answers로 옮기고 원본 필드를 지운다.
  // 반드시 "복사 먼저, 삭제 나중" 순서다 — 중간에 실패해도 정답이 사라지지 않는다.
  window.migrateAnswers = () => {
    confirmDialog('정답 분리', '모든 시험의 문항에서 정답을 학생이 읽을 수 없는 곳으로 옮깁니다.\n시험 채점에 필요한 작업이며, 여러 번 실행해도 안전합니다.', async () => {
      showLoading(true);
      try {
        const snap = await getDocs(collection(db, 'exam_questions'));
        const targets = snap.docs.filter(d => {
          const q = d.data();
          return q.answer !== undefined || q.testCases !== undefined;
        });
        if (!targets.length) { toast('이미 모두 분리되어 있습니다.', 'success'); showLoading(false); return; }

        let done = 0, failed = 0;
        for (const d of targets) {
          const q = d.data();
          try {
            await setDoc(doc(db, 'exam_answers', d.id), {
              examId: q.examId || '',
              answer: q.answer ?? '',
              testCases: q.testCases ?? [],
            });
            await updateDoc(doc(db, 'exam_questions', d.id), {
              answer: deleteField(), testCases: deleteField(),
            });
            done++;
          } catch (e) { failed++; console.error('migrateAnswers', d.id, e); }
        }
        toast(failed ? `${done}개 완료, ${failed}개 실패` : `${done}개 문항의 정답을 분리했습니다.`, failed ? 'error' : 'success');
        const sel = document.getElementById('qlist_examId')?.value;
        if (sel) await loadQList(sel);
      } catch (e) { toast('오류: ' + e.message, 'error'); }
      showLoading(false);
    });
  };

  // ── 누락 번역 보완 ──
  window.fixMissingTranslations = async () => {
    const examId = document.getElementById('qlist_examId').value;
    if (!examId) { toast('시험을 먼저 선택하세요.', 'error'); return; }
    showLoading(true);
    try {
      const qSnap = await getDocs(query(collection(db,'exam_questions'), where('examId','==',examId)));
      // titleEn 하나만으로 "번역 있음"을 판단하지 않는다 — 언어별 API 호출이 개별
      // 실패할 수 있어서(Promise.all), 예전엔 titleEn만 있고 optionsZh 등은 비어있는
      // 반쯤 번역된 문제가 "완료"로 오인되어 영영 다시 안 걸렸다.
      const isIncomplete = d => {
        const q = d.data();
        if (!q.titleEn || !q.titleZh || !q.titleRu) return true;
        if (q.type === 'mc' && (q.options||[]).length) {
          return !q.optionsEn?.length || !q.optionsZh?.length || !q.optionsRu?.length;
        }
        return false;
      };
      const missing = qSnap.docs.filter(isIncomplete);
      if (!missing.length) { toast('모든 문제에 번역이 있습니다.', 'success'); showLoading(false); return; }
      let done = 0, failed = 0;
      for (const qDoc of missing) {
        const q = qDoc.data();
        const toTr = [q.title, q.content].filter(Boolean);
        const optsKo = q.type === 'mc' ? (q.options || []) : [];
        const allTexts = [...toTr, ...optsKo];
        if (!allTexts.length) continue;
        // 언어 하나가 실패해도 나머지 언어/나머지 문제는 계속 진행한다 —
        // 이전엔 Promise.all 실패가 for 루프 밖 try/catch까지 뚫고 올라가서
        // 배치 전체가 중간에 멈췄다(=오래된 시험들이 계속 미번역으로 남던 원인).
        const update = {};
        const langCodes = [['zh-cn','Zh'],['ru','Ru'],['en','En']];
        const settled = await Promise.allSettled(langCodes.map(([code]) => translateTexts(allTexts, code)));
        let ok = false;
        langCodes.forEach(([, cap], i) => {
          if (settled[i].status !== 'fulfilled') return;
          ok = true;
          const res = settled[i].value;
          let idx = 0;
          if (q.title) update['title'+cap] = res[idx++] || '';
          if (q.content) update['content'+cap] = res[idx++] || '';
          if (optsKo.length) update['options'+cap] = res.slice(idx);
        });
        if (Object.keys(update).length) {
          try { await updateDoc(doc(db,'exam_questions',qDoc.id), update); if (ok) done++; }
          catch(e) { failed++; console.error('exam question translate save failed:', qDoc.id, e); }
        } else {
          failed++;
        }
      }
      toast(failed ? `${done}개 완료, ${failed}개 실패(다시 시도해주세요)` : `${done}개 문제 번역 완료`, failed ? 'error' : 'success');
      await loadQList(examId);
    } catch(e) { toast('번역 오류: '+e.message, 'error'); }
    showLoading(false);
  };

  // ── 레거시 시스템 데이터 가져오기 ──
  // 따옴표로 감싼 셀 안의 줄바꿈/구분자는 무시하고, 전체 텍스트를 한 번에 스캔 (RFC4180 스타일)
  function lgParseRows(text) {
    const raw = text.replace(/\r\n/g,'\n');
    if (!raw.trim()) return [];
    const firstLine = raw.split('\n', 1)[0];
    const delim = firstLine.includes('\t') ? '\t' : ',';
    const rows = [];
    let row = []; let cur = ''; let inQ = false;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (inQ) {
        if (ch === '"') { if (raw[i+1] === '"') { cur += '"'; i++; } else inQ = false; }
        else cur += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === delim) { row.push(cur); cur = ''; }
        else if (ch === '\n') { row.push(cur); cur = ''; rows.push(row); row = []; }
        else cur += ch;
      }
    }
    row.push(cur); rows.push(row);
    return rows.filter(r => r.some(c => c.trim() !== ''));
  }
  function lgIsHeader(row) { return /시험ID|타임스탬프|학번|이름|유형/.test(row.join(',')); }

  function lgNv(v) { return String(v||'').replace(/학년|학|반|번/g,'').trim(); }
  function lgParseStudentCode(code) {
    // "2학년-1반-6번" 또는 "공동교육과정-1반-20316번" 형태
    const parts = String(code||'').split('-').map(s=>s.trim());
    return { grade: lgNv(parts[0]||''), class: lgNv(parts[1]||''), num: lgNv(parts[2]||'') };
  }
  function lgParseTestCases(raw) {
    // 형식: "입력1:출력1|입력2:출력2|..." (예: "4 3:7|100 121:221")
    if (!raw || !raw.trim()) return [];
    return raw.split('|').map(pair => {
      const idx = pair.indexOf(':');
      if (idx === -1) return null;
      return { input: pair.slice(0, idx).trim(), expected: pair.slice(idx+1).trim() };
    }).filter(Boolean);
  }
  function lgMapType(t) {
    const s = String(t||'').trim();
    if (s.includes('객관')) return 'mc';
    if (s.includes('코딩') || s.includes('코드') || s.includes('프로그래밍') || s.includes('프로그램')) return 'code';
    if (s.includes('서술') || s.includes('논술')) return 'essay';
    return 'sa'; // 단답형
  }

  let lgData = null; // { exams:[{id,title}], questionsByExam: Map, resultsByExam: Map }

  window.previewLegacy = () => {
    try {
      const examRows = lgParseRows(document.getElementById('lg_exams').value);
      const qRows = lgParseRows(document.getElementById('lg_questions').value);
      const rRows = lgParseRows(document.getElementById('lg_results').value);
      if (examRows.length && lgIsHeader(examRows[0])) examRows.shift();
      if (qRows.length && lgIsHeader(qRows[0])) qRows.shift();
      if (rRows.length && lgIsHeader(rRows[0])) rRows.shift();

      const examsList = examRows.filter(r=>r[0]).map(r => ({ id: r[0].trim(), title: (r[1]||'').trim(), createdAt: (r[2]||'').trim() }));

      const questionsByExam = new Map();
      qRows.forEach(r => {
        const examIdOld = (r[0]||'').trim();
        if (!examIdOld) return;
        const row = {
          type: lgMapType((r[1]||'').trim()), points: parseInt(r[2])||0, title: (r[3]||'').trim(),
          contentKr: r[4]||'', contentEn: r[5]||'', contentCh: r[6]||'', contentRu: r[7]||'',
          optsKr: r[8]||'', optsEn: r[9]||'', optsCh: r[10]||'', optsRu: r[11]||'',
          answer: (r[12]||'').trim(), imageUrl: (r[13]||'').trim(),
          testCaseRaw: r[15]||'', inDesc: r[16]||'', outDesc: r[17]||'', inEx: r[18]||'', outEx: r[19]||'',
        };
        if (!questionsByExam.has(examIdOld)) questionsByExam.set(examIdOld, []);
        questionsByExam.get(examIdOld).push(row);
      });

      const resultsByExam = new Map();
      rRows.forEach(r => {
        const examIdOld = (r[1]||'').trim();
        if (!examIdOld) return;
        const row = {
          timestamp: r[0]||'', studentCode: (r[2]||'').trim(), name: (r[3]||'').trim(),
          lang: (r[4]||'ko').trim(), qIdOld: r[5]||'', rawAnswer: r[6]||'', krAnswer: r[7]||'',
          score: parseFloat(r[8])||0, feedback: r[9]||'',
        };
        if (!row.studentCode || !row.name) return;
        if (!resultsByExam.has(examIdOld)) resultsByExam.set(examIdOld, []);
        resultsByExam.get(examIdOld).push(row);
      });

      lgData = { examsList, questionsByExam, resultsByExam };

      const sel = document.getElementById('lg_examSelect');
      sel.innerHTML = examsList.map(e => {
        const qCount = (questionsByExam.get(e.id)||[]).length;
        const studentSet = new Set((resultsByExam.get(e.id)||[]).map(r=>r.studentCode+'|'+r.name));
        return `<option value="${e.id}">${escHtml(e.title)} (문항 ${qCount}개, 학생 ${studentSet.size}명)</option>`;
      }).join('');

      document.getElementById('lg_summary').innerHTML =
        `시험 ${examsList.length}개 · 문항 ${qRows.length}행 · 결과 ${rRows.length}행 인식됨`;
      document.getElementById('lg_preview').classList.remove('hidden');
      document.getElementById('lg_log').innerText = '';
    } catch(e) { toast('파싱 오류: '+e.message, 'error'); }
  };

  async function lgWipeExisting(legacyExamId) {
    const exSnap = await getDocs(query(collection(db,'exams'), where('legacyExamId','==',legacyExamId)));
    for (const exDoc of exSnap.docs) {
      const examId = exDoc.id;
      const qSnap = await getDocs(query(collection(db,'exam_questions'), where('examId','==',examId)));
      for (const qd of qSnap.docs) await deleteQuestionDoc(qd.id);
      const asSnap = await getDocs(query(collection(db,'exam_assignments'), where('examId','==',examId)));
      for (const asDoc of asSnap.docs) {
        const asId = asDoc.id;
        const progSnap = await getDocs(query(collection(db,'exam_progress'), where('asId','==',asId)));
        for (const pd of progSnap.docs) await deleteDoc(pd.ref);
        const resSnap = await getDocs(query(collection(db,'exam_results'), where('asId','==',asId)));
        for (const rd of resSnap.docs) await deleteDoc(rd.ref);
        await deleteDoc(asDoc.ref);
      }
      await deleteDoc(exDoc.ref);
    }
  }

  async function lgImportOneExam(examIdOld, log) {
    if (!lgData) return;
    const examMeta = lgData.examsList.find(e => e.id === examIdOld);
    if (!examMeta) { log.push(`[건너뜀] ${examIdOld}: Exams 목록에 없음`); return; }
    const qRows = lgData.questionsByExam.get(examIdOld) || [];
    if (!qRows.length) { log.push(`[건너뜀] ${examMeta.title}: 문항 없음`); return; }

    await lgWipeExisting(examIdOld); // 재실행 안전 (기존 것 삭제 후 재생성)

    const examRef = await addDoc(collection(db,'exams'), {
      title: examMeta.title, desc: '', legacyExamId: examIdOld, createdAt: serverTimestamp(),
    });
    const examId = examRef.id;

    const newQuestions = [];
    for (let i = 0; i < qRows.length; i++) {
      const q = qRows[i];
      const data = {
        examId, type: q.type, title: q.title, content: q.contentKr,
        contentEn: q.contentEn, contentZh: q.contentCh, contentRu: q.contentRu,
        imageUrl: q.imageUrl, points: q.points, order: i+1,
        legacy: true, legacyExamId: examIdOld, createdAt: serverTimestamp(),
      };
      if (q.type === 'mc') {
        data.options = q.optsKr.split('|').map(s=>s.trim()).filter(Boolean);
        data.optionsEn = q.optsEn.split('|').map(s=>s.trim()).filter(Boolean);
        data.optionsZh = q.optsCh.split('|').map(s=>s.trim()).filter(Boolean);
        data.optionsRu = q.optsRu.split('|').map(s=>s.trim()).filter(Boolean);
        data.answer = String((parseInt(q.answer,10)||1) - 1);
      } else if (q.type === 'code') {
        data.inDesc = q.inDesc; data.outDesc = q.outDesc; data.inEx = q.inEx; data.outEx = q.outEx;
        data.testCases = lgParseTestCases(q.testCaseRaw);
      } else {
        data.answer = q.answer;
      }
      const qId = await saveQuestionDoc(null, data);
      newQuestions.push({ id: qId, ...data });
    }

    // 결과를 담을 레거시 전용 배정(assignment) 하나 생성
    const asRef = await addDoc(collection(db,'exam_assignments'), {
      examId, code: 'LEGACY', schoolName: '', grade: '', class: '', duration: 0,
      status: 'CLOSED', legacy: true, legacyExamId: examIdOld, createdAt: serverTimestamp(),
    });
    const asId = asRef.id;

    // 학생별로 결과 행 묶기
    const rRows = lgData.resultsByExam.get(examIdOld) || [];
    const byStudent = new Map();
    rRows.forEach(r => {
      const key = r.studentCode + '|' + r.name;
      if (!byStudent.has(key)) byStudent.set(key, []);
      byStudent.get(key).push(r);
    });

    let studentCount = 0;
    for (const [key, rows] of byStudent) {
      const first = rows[0];
      const { grade, class: cls, num } = lgParseStudentCode(first.studentCode);
      const studentId = 'legacy_' + key.replace(/[^\w가-힣]/g,'_');
      let totalScore = 0, totalPoints = 0;
      for (let i = 0; i < rows.length && i < newQuestions.length; i++) {
        const r = rows[i]; const q = newQuestions[i];
        totalScore += r.score; totalPoints += q.points;
        await addDoc(collection(db,'exam_results'), {
          asId, examId, studentId, name: first.name, grade, class: cls, num,
          lang: r.lang || 'ko', qIdx: i, type: q.type, title: q.title, content: q.content,
          value: r.krAnswer || r.rawAnswer || '', score: r.score, maxScore: q.points,
          feedback: r.feedback || '', legacy: true, createdAt: serverTimestamp(),
        });
      }
      await setDoc(doc(db,'exam_progress', `${asId}_${studentId}`), {
        examId, asId, studentId, name: first.name, grade, class: cls, num,
        status: 'submitted', alertCount: 0, totalScore, totalPoints, legacy: true,
      });
      studentCount++;
    }
    log.push(`[완료] ${examMeta.title}: 문항 ${newQuestions.length}개, 학생 ${studentCount}명 가져옴`);
  }

  async function lgDoImport(targets) {
    showLoading(true);
    const log = [];
    try {
      for (const examIdOld of targets) await lgImportOneExam(examIdOld, log);
      document.getElementById('lg_log').innerText = log.join('\n');
      toast('가져오기 완료', 'success');
      await loadExamList();
    } catch(e) {
      log.push('[오류] ' + e.message);
      document.getElementById('lg_log').innerText = log.join('\n');
      toast('가져오기 중 오류 발생', 'error');
    }
    showLoading(false);
  }

  window.runLegacyImport = (all) => {
    if (!lgData) { toast('먼저 미리보기를 실행하세요.', 'error'); return; }
    const targets = all ? lgData.examsList.map(e=>e.id) : [document.getElementById('lg_examSelect').value];
    if (!targets.length || !targets[0]) { toast('가져올 시험을 선택하세요.', 'error'); return; }
    confirmDialog(
      '레거시 데이터 가져오기',
      all ? `시험 ${targets.length}개를 전부 가져옵니다. 같은 시험이 이미 있으면 덮어씁니다. 계속할까요?`
          : `선택한 시험 1개를 가져옵니다. 계속할까요?`,
      () => lgDoImport(targets)
    );
  };

  // ── 패들릿 일괄 번역 ──
  export async function gtranslate(texts, targetLang, sourceLang) {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts, targetLang, sourceLang })
    });
    const data = await res.json();
    if (!res.ok || data.error || !data.translations) throw new Error(data.error || data.message || `HTTP ${res.status}`);
    return data.translations.map(t => t.text);
  }

  async function translateAllLangs(sub, msg, srcLang) {
    const sl = srcLang === 'zh' ? 'zh-cn' : (srcLang || 'ko');
    const targets = ['ko','zh-cn','ru','en'].filter(t => t !== sl);
    const results = await Promise.all(targets.map(tl => gtranslate([sub||'', msg||''], tl, sl)));
    const map = {};
    targets.forEach((tl, i) => { map[tl] = results[i]; });
    const g = (tl) => map[tl] || ['',''];
    return {
      subKo: srcLang==='ko' ? sub : (g('ko')[0]||''),
      msgKo: srcLang==='ko' ? msg : (g('ko')[1]||''),
      subZh: srcLang==='zh' ? sub : (g('zh-cn')[0]||''),
      msgZh: srcLang==='zh' ? msg : (g('zh-cn')[1]||''),
      subRu: srcLang==='ru' ? sub : (g('ru')[0]||''),
      msgRu: srcLang==='ru' ? msg : (g('ru')[1]||''),
      subEn: srcLang==='en' ? sub : (g('en')[0]||''),
      msgEn: srcLang==='en' ? msg : (g('en')[1]||''),
    };
  }

  // ohdlet.html의 classBoardKey와 반드시 동일해야 한다 — 게시글이 어느 수업에
  // 속하는지 이 값으로 구분한다(이름만으로는 학교가 다른 동명 수업과 섞인다).
  function classBoardKey(c) {
    const g = c.grade || '', grp = c.group || '';
    return `${c.name||''}__${c.schoolName||''}${g?('__g'+g):''}${grp?('__c'+grp):''}`;
  }

  let _txClass = null, _txPosts = [], _txChecked = new Set();

  window.openTranslateModal = async (c) => {
    _txClass = c; _txPosts = []; _txChecked = new Set();
    const _txBoardKey = classBoardKey(c);
    const modal = document.getElementById('translateModal');
    document.getElementById('txClassName').textContent = c.name;
    document.getElementById('txList').innerHTML = '<div style="padding:20px;text-align:center;color:var(--sub)">불러오는 중...</div>';
    document.getElementById('txProgress').textContent = '';
    document.getElementById('txRunBtn').disabled = false;
    modal.classList.remove('hidden');
    try {
      // classTitle(이름)만으로 걸러진 posts 중, 이 수업 것이 아닌(동명이지만
      // 다른 학교/학년/반) 게시글은 boardKey로 한 번 더 걸러낸다. boardKey가
      // 없는 옛 게시글은 이름만으로 계속 포함한다(ohdlet.html과 동일한 하위호환).
      const snap = await getDocs(query(collection(db,'posts'), where('classTitle','==',c.name)));
      _txPosts = snap.docs.map(d => ({id:d.id,...d.data()})).filter(p => !p.boardKey || p.boardKey === _txBoardKey);
      // 번역 누락 감지: subKo 비어있거나, 어느 언어 번역이라도 비어있는 게시물
      const isMissing = p => {
        const src = p.srcLang || 'ko';
        if (src==='ko' && (!p.subKo && !p.msgKo)) return false; // 글 자체가 없음
        return !p.subKo || !p.subZh || !p.subRu || !p.subEn;
      };
      const missing = _txPosts.filter(isMissing);
      _txChecked = new Set(missing.map(p => p.id));
      renderTxList(missing, _txPosts);
    } catch(e) {
      document.getElementById('txList').innerHTML = `<div style="color:#ef4444;padding:10px">${e.message}</div>`;
    }
  };

  function renderTxList(missing, all) {
    const el = document.getElementById('txList');
    if (!all.length) { el.innerHTML = '<div style="padding:20px;text-align:center;color:var(--sub)">게시물이 없습니다.</div>'; return; }
    const rows = all.map(p => {
      const src = p.srcLang || 'ko';
      const srcTxt = ({ko:'한국어',zh:'중국어',ru:'러시아어',en:'영어'})[src] || src;
      const sub = p[`sub${({ko:'Ko',zh:'Zh',ru:'Ru',en:'En'})[src]}`] || p.subKo || '';
      const langs = ['Ko','Zh','Ru','En'];
      const missing = langs.filter(l => !p['sub'+l] && !p['msg'+l]);
      const badge = missing.length ? `<span style="font-size:0.7rem;padding:2px 7px;border-radius:50px;background:rgba(239,68,68,0.12);color:#ef4444;margin-left:6px;">누락: ${missing.join(',')}</span>` : `<span style="font-size:0.7rem;padding:2px 7px;border-radius:50px;background:rgba(34,197,94,0.12);color:#16a34a;margin-left:6px;">완료</span>`;
      const checked = _txChecked.has(p.id);
      return `<label style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-radius:10px;border:1px solid var(--border-card);background:var(--glass);margin-bottom:6px;cursor:pointer;">
        <input type="checkbox" ${checked?'checked':''} onchange="txToggle(${jsArg(p.id)},this.checked)" style="width:16px;height:16px;accent-color:var(--accent)">
        <div style="flex:1;min-width:0">
          <div style="font-size:0.85rem;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(sub||'(제목 없음)')}</div>
          <div style="font-size:0.72rem;color:var(--sub)">원문: ${escHtml(srcTxt)} · ${escHtml(p.name||'')} ${badge}</div>
        </div>
      </label>`;
    });
    const missCnt = all.filter(p => _txChecked.has(p.id)).length;
    el.innerHTML = `<div style="font-size:0.82rem;color:var(--sub);margin-bottom:10px">전체 ${all.length}건 · 번역 필요 <strong style="color:var(--accent)">${missing.length}건</strong> 선택됨</div>` + rows.join('');
  }

  window.txToggle = (id, checked) => { if(checked) _txChecked.add(id); else _txChecked.delete(id); };
  window.txSelectAll = (checked) => {
    _txPosts.forEach(p => { if(checked) _txChecked.add(p.id); else _txChecked.delete(p.id); });
    document.querySelectorAll('#txList input[type=checkbox]').forEach(cb => cb.checked = checked);
  };
  window.closeTranslateModal = () => document.getElementById('translateModal').classList.add('hidden');

  window.runTranslate = async () => {
    const ids = [..._txChecked];
    if (!ids.length) { toast('번역할 게시물을 선택하세요.', 'error'); return; }
    document.getElementById('txRunBtn').disabled = true;
    const prog = document.getElementById('txProgress');
    let done = 0;
    for (const id of ids) {
      const p = _txPosts.find(x => x.id === id);
      if (!p) continue;
      const srcLang = p.srcLang || 'ko';
      const sfx = ({ko:'Ko',zh:'Zh',ru:'Ru',en:'En'})[srcLang] || 'Ko';
      const sub = p['sub'+sfx] || p.subKo || '';
      const msg = p['msg'+sfx] || p.msgKo || '';
      prog.textContent = `${done+1}/${ids.length} 번역 중...`;
      try {
        const tr = await translateAllLangs(sub, msg, srcLang);
        await updateDoc(doc(db,'posts',id), tr);
        done++;
      } catch(e) {
        console.error('tx error:', p.id, e);
        prog.textContent = `오류 (${p.id}): ${e.message}`;
        await new Promise(r => setTimeout(r, 500));
      }
      await new Promise(r => setTimeout(r, 120));
    }
    prog.textContent = `${done}건 번역 완료`;
    document.getElementById('txRunBtn').disabled = false;
    toast(`${done}건 번역 완료!`, 'success');
    // 목록 갱신
    await openTranslateModal(_txClass);
  };
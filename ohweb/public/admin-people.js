// 시험 관리(admin.html) — 학교·CSV·학생·앱 공개. admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db, auth } from './firebase-config.js';
import { collection, addDoc, getDocs, deleteDoc, doc, query, orderBy, setDoc, getDoc, serverTimestamp, writeBatch, updateDoc, deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { ST } from './admin-state.js?v=20261212a';
import { APPS, appKey, confirmDialog, nv, showLoading, toast } from './admin-core.js?v=20261212a';
import { inScope } from './admin-assign.js?v=20261212a';
import { escHtml, jsArg } from './admin-grade.js?v=20261212a';

  // ── 학교 관리 ──
  async function loadSchools() {
    const snap = await getDocs(query(collection(db, 'schools'), orderBy('createdAt', 'desc')));
    ST.schools = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    // 학생 수 집계
    const studSnap = await getDocs(collection(db, 'students'));
    const totalStudents = studSnap.size;

    document.getElementById('statSchoolCount').innerText = ST.schools.length;
    document.getElementById('statStudentCount').innerText = totalStudents;

    renderSchoolList();
    populateSchoolSelects();
  }

  function renderSchoolList() {
    const el = document.getElementById('schoolList');
    if (!ST.schools.length) {
      el.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-school"/></svg></div>등록된 학교가 없습니다.</div>';
      return;
    }
    el.innerHTML = ST.schools.map(s => `
      <div class="list-item">
        <div class="list-item-info">
          <div class="list-item-name"><svg width="15" height="15" style="vertical-align:-2px;margin-right:3px;"><use href="#ic-school"/></svg>${s.name}</div>
          <div class="list-item-sub">ID: ${s.id}${s.code ? ' · 코드: ' + s.code : ''}</div>
        </div>
        <div class="list-item-actions">
          <button class="icon-action danger" title="삭제" onclick="deleteSchool('${s.id}', '${s.name}')"><svg width="16" height="16"><use href="#ic-trash"/></svg></button>
        </div>
      </div>
    `).join('');
  }

  function populateSchoolSelects() {
    const opts = ST.schools.map(s => `<option value="${s.name}">${s.name}</option>`).join('');
    const addSchoolEl = document.getElementById('addSchool');
    if (addSchoolEl) addSchoolEl.innerHTML = '<option value="">학교 선택</option>' + opts;
    const addSchoolOptionsEl = document.getElementById('addSchoolOptions');
    if (addSchoolOptionsEl) addSchoolOptionsEl.innerHTML = ST.schools.map(s => `<option value="${s.name}">`).join('');
  }

  window.addSchool = async () => {
    const name = document.getElementById('schoolName').value.trim();
    const code = document.getElementById('schoolCode').value.trim();
    if (!name) { toast('학교 이름을 입력하세요.', 'error'); return; }
    showLoading(true);
    try {
      await addDoc(collection(db, 'schools'), { name, code, createdAt: serverTimestamp() });
      document.getElementById('schoolName').value = '';
      document.getElementById('schoolCode').value = '';
      toast('학교가 추가되었습니다.', 'success');
      await loadSchools();
    } catch (e) {
      toast('오류: ' + e.message, 'error');
    }
    showLoading(false);
  };

  window.deleteSchool = (id, name) => {
    confirmDialog('학교 삭제', `"${name}"을(를) 삭제하시겠습니까? 관련 학생 데이터는 유지됩니다.`, async () => {
      showLoading(true);
      try {
        await deleteDoc(doc(db, 'schools', id));
        toast('삭제되었습니다.', 'success');
        await loadSchools();
      } catch (e) {
        toast('오류: ' + e.message, 'error');
      }
      showLoading(false);
    });
  };

  // ── CSV 업로드 ──
  function parseCSVText(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    const start = /학교|학년|번호|이름/i.test(lines[0]) ? 1 : 0;
    return lines.slice(start).map(line => {
      const cols = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
      return { schoolName: cols[0]||'', grade: cols[1]||'', class: cols[2]||'', number: cols[3]||'', name: cols[4]||'' };
    }).filter(r => r.name);
  }

  function renderCSVPreview() {
    document.getElementById('csvPreviewInfo').innerText = `${ST.csvData.length}명 미리보기`;
    document.getElementById('csvTable').innerHTML = ST.csvData.slice(0, 20).map(r =>
      `<tr><td>${r.schoolName}</td><td>${r.grade}</td><td>${r.class}</td><td>${r.number}</td><td>${r.name}</td></tr>`
    ).join('') + (ST.csvData.length > 20 ? `<tr><td colspan="5" style="text-align:center;color:var(--sub);font-size:0.8rem;">... 외 ${ST.csvData.length - 20}명</td></tr>` : '');
    document.getElementById('csvPreview').classList.remove('hidden');
  }

  export function isGarbled(text) {
    // EUC-KR로 읽으면 한글이 깨져 UTF-8 대체문자(U+FFFD)나 'ï¿½' 패턴이 나옴
    return /�|ï¿½/.test(text) || (text.includes('ê°') || text.includes('ë'));
  }

  window.handleCSV = (input) => {
    const file = input.files[0];
    if (!file) return;

    // 1차: UTF-8로 시도
    const readerUTF = new FileReader();
    readerUTF.onload = (e) => {
      const textUTF = e.target.result;
      if (!isGarbled(textUTF)) {
        ST.csvData = parseCSVText(textUTF);
        renderCSVPreview();
      } else {
        // 2차: EUC-KR로 재시도
        const readerEUC = new FileReader();
        readerEUC.onload = (e2) => {
          ST.csvData = parseCSVText(e2.target.result);
          renderCSVPreview();
        };
        readerEUC.readAsText(file, 'EUC-KR');
      }
    };
    readerUTF.readAsText(file, 'UTF-8');
  };

  window.cancelCSV = () => {
    ST.csvData = [];
    document.getElementById('csvPreview').classList.add('hidden');
    document.getElementById('csvFile').value = '';
  };

  window.uploadCSV = async () => {
    if (!ST.csvData.length) return;
    showLoading(true);
    try {
      const batch = writeBatch(db);
      const newIds = [];
      ST.csvData.forEach(r => {
        const ref = doc(collection(db, 'students'));
        newIds.push(ref.id);
        batch.set(ref, {
          name: r.name, schoolName: r.schoolName||'', grade: r.grade, class: r.class, number: r.number,
          registered: false, password: null,
          createdAt: serverTimestamp()
        });
        batch.set(doc(db, 'student_directory', ref.id), { ...dirOf(r), registered: false, locked: false, failedAttempts: 0 });
      });
      await batch.commit();
      newIds.forEach((id, i) => allStudents.push({ id, ...ST.csvData[i], registered: false }));
      if (await createAccountsAfterAdd(newIds)) toast(`${ST.csvData.length}명 업로드 완료! 처음 비밀번호는 ${DEFAULT_STUDENT_PW}입니다.`, 'success');
      cancelCSV();
      await loadStudents();
    } catch (e) {
      toast('오류: ' + e.message, 'error');
    }
    showLoading(false);
  };

  // ── 학생 목록 ──
  // 학생 캐시 (필터·드롭다운은 이 데이터에서 파생)
  let allStudents = [];

  // 입력된 데이터에서 distinct 값 추출 (숫자 우선 정렬)
  export function distinctSorted(vals) {
    return [...new Set(vals.map(v => String(v||'').trim()).filter(Boolean))].sort((a,b) => {
      const na = parseInt(a,10), nb = parseInt(b,10);
      if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
      return a.localeCompare(b, 'ko');
    });
  }
  function setSelectOptions(sel, values) {
    const cur = sel.value;
    sel.innerHTML = '<option value="">전체</option>' +
      values.map(v => `<option value="${v.replace(/"/g,'&quot;')}">${v}</option>`).join('');
    sel.value = values.includes(cur) ? cur : '';
  }

  // ── 공개용 학생 명단(student_directory) ──
  // 로그인 화면은 로그인 전에 학교/학년/반/번호와 가입·잠금 상태만 필요하다.
  // 그 최소 정보만 student_directory에 두고, 이름·사진이 든 students는 본인과
  // 관리자만 읽게 잠근다. 명단은 여기(학생 화면을 열 때마다)서 students를 기준으로
  // 자동으로 맞춘다 — 빠진 학생 추가, 학교/학년/반/번호 변경 반영, 삭제된 학생 제거.
  // 잠금(locked/failedAttempts)은 로그인 화면이 명단 쪽에 기록하므로 명단이 기준이다.
  const dirOf = s => ({ schoolName: s.schoolName || '', grade: s.grade ?? '', class: s.class ?? '', number: s.number ?? '' });
  async function syncDirectory(students) {
    let dirSnap;
    try { dirSnap = await getDocs(collection(db, 'student_directory')); }
    catch (e) { console.error('student_directory 읽기 실패(규칙 적용 전?):', e); return null; }
    const dir = new Map(dirSnap.docs.map(d => [d.id, d.data()]));
    const ops = [];
    students.forEach(st => {
      const want = dirOf(st);
      const cur = dir.get(st.id);
      if (!cur) {
        ops.push(b => b.set(doc(db, 'student_directory', st.id), { ...want, registered: !!st.registered, locked: !!st.locked, failedAttempts: Number(st.failedAttempts) || 0 }));
      } else {
        const diff = {};
        Object.entries(want).forEach(([k, v]) => { if (String(cur[k] ?? '') !== String(v)) diff[k] = v; });
        if (st.registered && !cur.registered) diff.registered = true;
        if (Object.keys(diff).length) ops.push(b => b.update(doc(db, 'student_directory', st.id), diff));
      }
    });
    const ids = new Set(students.map(st => st.id));
    dir.forEach((_, id) => { if (!ids.has(id)) ops.push(b => b.delete(doc(db, 'student_directory', id))); });
    for (let i = 0; i < ops.length; i += 400) {
      const b = writeBatch(db);
      ops.slice(i, i + 400).forEach(fn => fn(b));
      await b.commit();
    }
    return dir;
  }

  window.loadStudents = async () => {
    const snap = await getDocs(collection(db, 'students'));
    allStudents = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const dir = await syncDirectory(allStudents).catch(e => { console.error('명단 동기화 실패:', e); return null; });
    // 잠금 상태는 명단 쪽이 기준(로그인 화면이 거기에 기록한다).
    if (dir) allStudents.forEach(st => { const d = dir.get(st.id); if (d) { st.locked = !!d.locked; st.failedAttempts = d.failedAttempts || 0; } });
    buildStudentFilters();
    window.populateAddDatalists();
    renderStudents();
  };

  function buildStudentFilters() {
    setSelectOptions(document.getElementById('filterSchool'), distinctSorted(allStudents.map(s => s.schoolName)));
    repopulateFilterGrade();
    repopulateFilterClass();
  }
  function repopulateFilterGrade() {
    const school = document.getElementById('filterSchool').value;
    const grades = distinctSorted(
      allStudents.filter(s => !school || (s.schoolName||'').trim() === school).map(s => nv(s.grade))
    );
    setSelectOptions(document.getElementById('filterGrade'), grades);
  }
  function repopulateFilterClass() {
    const school = document.getElementById('filterSchool').value;
    const grade  = document.getElementById('filterGrade').value;
    const classes = distinctSorted(
      allStudents
        .filter(s => (!school || (s.schoolName||'').trim() === school) && (!grade || nv(s.grade) === grade))
        .map(s => nv(s.class))
    );
    setSelectOptions(document.getElementById('filterClass'), classes);
  }
  window.onFilterSchoolChange = () => { repopulateFilterGrade(); repopulateFilterClass(); renderStudents(); };
  window.onFilterGradeChange  = () => { repopulateFilterClass(); renderStudents(); };

  // 개별 추가 폼: 선택한 학교의 기존 학년/반을 추천(datalist), 새 값 입력도 허용
  window.populateAddDatalists = () => {
    const school = document.getElementById('addSchoolName').value.trim();
    const inScope = allStudents.filter(s => !school || (s.schoolName||'').trim() === school);
    const grades  = distinctSorted(inScope.map(s => nv(s.grade)));
    const classes = distinctSorted(inScope.map(s => nv(s.class)));
    document.getElementById('addGradeOptions').innerHTML = grades.map(g => `<option value="${g.replace(/"/g,'&quot;')}">`).join('');
    document.getElementById('addClassOptions').innerHTML = classes.map(c => `<option value="${c.replace(/"/g,'&quot;')}">`).join('');
  };

  function renderStudents() {
    const school = document.getElementById('filterSchool').value;
    const grade  = document.getElementById('filterGrade').value;
    const cls    = document.getElementById('filterClass').value;

    let students = allStudents.slice();
    if (school) students = students.filter(s => (s.schoolName||'').trim() === school);
    if (grade)  students = students.filter(s => nv(s.grade) === grade);
    if (cls)    students = students.filter(s => nv(s.class) === cls);

    students.sort((a,b) => {
      const g = (parseInt(nv(a.grade))||0) - (parseInt(nv(b.grade))||0);
      if (g !== 0) return g;
      const c = (parseInt(nv(a.class))||0) - (parseInt(nv(b.class))||0);
      if (c !== 0) return c;
      return (parseInt(a.number)||0) - (parseInt(b.number)||0);
    });

    const el = document.getElementById('studentList');
    if (!students.length) {
      el.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-people"/></svg></div>해당 조건의 학생이 없습니다.</div>';
      return;
    }
    el.innerHTML = `
      <div style="margin-bottom:10px; font-size:0.82rem; color:var(--sub); font-weight:700;">${students.length}명</div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>학교</th><th>학년</th><th>반</th><th>번호</th><th>이름</th><th>상태</th><th></th></tr></thead>
          <tbody>
            ${students.map(s => `
              <tr class="row-open" data-open="editStudent" data-arg="${escHtml(s.id)}" title="눌러서 수정">
                <td>${escHtml(s.schoolName)}</td>
                <td>${escHtml(s.grade)}</td>
                <td>${escHtml(s.class)}</td>
                <td>${escHtml(s.number)}</td>
                <td style="font-weight:700;">${escHtml(s.name)}</td>
                <td>${s.registered
                  ? '<span style="font-size:0.72rem;font-weight:700;padding:2px 8px;border-radius:6px;background:rgba(34,197,94,0.15);color:#16a34a;">등록</span>'
                  : '<span style="font-size:0.72rem;font-weight:700;padding:2px 8px;border-radius:6px;background:rgba(120,120,120,0.12);color:var(--sub);">미등록</span>'}
                  ${s.registered && s.mustChangePassword ? '<span style="margin-left:4px;font-size:0.72rem;font-weight:700;padding:2px 8px;border-radius:6px;background:rgba(245,158,11,0.16);color:#b45309;" title="기본 비밀번호(1234) 상태 — 처음 로그인할 때 새 비밀번호를 정합니다">첫 로그인 전</span>' : ''}
                  ${s.locked ? '<span style="margin-left:4px;font-size:0.72rem;font-weight:700;padding:2px 8px;border-radius:6px;background:rgba(239,68,68,0.15);color:#dc2626;">잠김</span>' : ''}</td>
                <td style="white-space:nowrap;">
                  ${s.locked ? `<button class="icon-action" title="잠금 해제" onclick="unlockStudent(${jsArg(s.id)})"><svg width="16" height="16"><use href="#ic-unlock"/></svg></button>` : ''}
                  <button class="icon-action danger" title="삭제" onclick="deleteStudent(${jsArg(s.id)},${jsArg(s.name)})"><svg width="16" height="16"><use href="#ic-trash"/></svg></button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // ── 학생 이름·비밀번호 수정 ──
  window.editStudent = (id) => {
    const s = allStudents.find(x => x.id === id);
    if (!s) return;
    document.getElementById('seId').value = id;
    document.getElementById('seInfo').innerText = `${s.schoolName||''} ${nv(s.grade)}학년 ${nv(s.class)}반 ${s.number||''}번`;
    document.getElementById('seName').value = s.name || '';
    // 기존 비밀번호는 원리상 불러올 수 없다(Firebase Auth는 해시만 보관).
    // 예전엔 Firestore의 평문 password 필드를 채워 넣었는데, 그 필드는
    // 이제 쓰지 않으므로 항상 빈 칸으로 연다 — 비우면 비밀번호 변경 없음.
    document.getElementById('seResetPw').checked = false;
    document.getElementById('seMaster').checked = !!s.isMaster;
    document.getElementById('studentEditModal').classList.add('show');
  };
  // ── 학생 로그인 계정: 교사가 등록하면 기본 비밀번호(1234)로 바로 만든다 ──
  // 학생 회원가입은 없앴다. 계정은 서버(/api/reset-student-password, 서비스 계정)가
  // 만들거나 비밀번호를 바꾸고, 여기서는 Firestore에 "등록됨 + 첫 로그인 때 비밀번호
  // 변경 필요" 표시를 남긴다. 학생은 1234로 처음 로그인하면 새 비밀번호를 정해야
  // 다음 화면으로 넘어간다(ohinfo index.html).
  const DEFAULT_STUDENT_PW = '1234';
  async function setStudentPasswords(ids) {
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/reset-student-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentDocIds: ids, newPassword: DEFAULT_STUDENT_PW, idToken }),
    });
    const data = await res.json().catch(() => ({ error: `계정 설정 실패 (HTTP ${res.status})` }));
    if (!res.ok || data.error) {
      if (data.detail) console.error('reset-student-password:', data.detail);
      const e = new Error(data.error || '계정 설정 실패');
      e.detail = data.detail;
      throw e;
    }
    const okIds = data.results.filter(r => r.ok).map(r => r.id);
    const failed = data.results.filter(r => !r.ok);
    if (failed.length) console.error('계정 설정 실패:', failed);
    // 한 번에 쓸 수 있는 문서 수(500)를 넘지 않게 나눠서 표시를 남긴다.
    for (let i = 0; i < okIds.length; i += 200) {
      const b = writeBatch(db);
      okIds.slice(i, i + 200).forEach(id => {
        b.update(doc(db, 'students', id), { registered: true, mustChangePassword: true, password: deleteField(), locked: false, failedAttempts: 0 });
        b.set(doc(db, 'student_directory', id), { registered: true, locked: false, failedAttempts: 0 }, { merge: true });
      });
      await b.commit();
    }
    okIds.forEach(id => {
      const s = allStudents.find(x => x.id === id);
      if (s) Object.assign(s, { registered: true, mustChangePassword: true, password: null, locked: false, failedAttempts: 0 });
    });
    return { okIds, failed };
  }
  // 학생 문서를 만든 직후 계정까지 만든다 — 계정이 실패해도 학생 문서는 남기고
  // 알려 준다(편집 창의 "1234로 초기화"로 다시 할 수 있다).
  async function createAccountsAfterAdd(ids) {
    try {
      const failed = [];
      for (let i = 0; i < ids.length; i += 300) failed.push(...(await setStudentPasswords(ids.slice(i, i + 300))).failed);
      if (failed.length) toast(`${failed.length}명은 로그인 계정을 만들지 못했습니다.\n학생 편집 창의 [1234로 초기화]로 다시 시도하세요.`, 'error', 7000);
      return failed.length === 0;
    } catch (e) {
      toast(`학생은 추가했지만 로그인 계정을 만들지 못했습니다: ${e.message}${e.detail ? '\n' + e.detail : ''}`, 'error', 9000);
      return false;
    }
  }
  window.closeStudentEdit = () => document.getElementById('studentEditModal').classList.remove('show');
  window.saveStudentEdit = async () => {
    const id = document.getElementById('seId').value;
    const name = document.getElementById('seName').value.trim();
    const resetPw = document.getElementById('seResetPw').checked;
    const isMaster = document.getElementById('seMaster').checked;
    if (!name) { toast('이름을 입력하세요.', 'error'); return; }
    showLoading(true);
    try {
      const existing = allStudents.find(x => x.id === id);
      // 초기화는 실제 Firebase Auth 계정 비밀번호를 1234로 바꾸고(없으면 만들고)
      // "첫 로그인 때 비밀번호 변경" 표시를 남긴다 — setStudentPasswords 참고.
      if (resetPw) {
        const { failed } = await setStudentPasswords([id]);
        if (failed.length) throw new Error(failed[0].error || '비밀번호 초기화 실패');
      }
      await updateDoc(doc(db, 'students', id), { name, isMaster: isMaster || false });
      if (existing) { existing.name = name; existing.isMaster = isMaster || false; }
      closeStudentEdit();
      toast(resetPw ? `저장했습니다. 비밀번호는 ${DEFAULT_STUDENT_PW}입니다.` : '저장되었습니다.', 'success');
      renderStudents();
    } catch (e) {
      toast(e.detail ? `${e.message}\n${e.detail}` : '오류: ' + e.message, 'error', e.detail ? 9000 : 2800);
    }
    showLoading(false);
  };

  window.unlockStudent = async (id) => {
    showLoading(true);
    try {
      // 잠금은 로그인 화면이 공개 명단(student_directory)에 기록한다 — 양쪽 다 푼다.
      await setDoc(doc(db, 'student_directory', id), { locked: false, failedAttempts: 0 }, { merge: true });
      await updateDoc(doc(db, 'students', id), { locked: false, failedAttempts: 0 });
      const s = allStudents.find(x => x.id === id);
      if (s) { s.locked = false; s.failedAttempts = 0; }
      toast('잠금이 해제되었습니다.', 'success');
      renderStudents();
    } catch (e) { toast('오류: ' + e.message, 'error'); }
    showLoading(false);
  };

  window.deleteStudent = (id, name) => {
    confirmDialog('학생 삭제', `"${name}"을(를) 삭제하시겠습니까?`, async () => {
      showLoading(true);
      try {
        await deleteDoc(doc(db, 'students', id));
        await deleteDoc(doc(db, 'student_directory', id)).catch(e => console.error('명단 삭제 실패(다음 동기화 때 정리됨):', e));
        toast('삭제되었습니다.', 'success');
        await loadStudents();
      } catch (e) {
        toast('오류: ' + e.message, 'error');
      }
      showLoading(false);
    });
  };

  // ── 학생 개별 추가 ──
  window.addStudent = async () => {
    const schoolName = document.getElementById('addSchoolName').value.trim();
    const name = document.getElementById('addName').value.trim();
    const grade = document.getElementById('addGrade').value.trim();
    const cls = document.getElementById('addClass').value.trim();
    const number = document.getElementById('addNumber').value.trim();
    const err = document.getElementById('addStudentErr');
    err.innerText = '';
    if (!name)   { err.innerText = '이름을 입력하세요.'; return; }
    if (!grade)  { err.innerText = '학년을 입력하세요.'; return; }
    if (!number) { err.innerText = '번호를 입력하세요.'; return; }
    showLoading(true);
    try {
      const ref = doc(collection(db, 'students'));
      const b = writeBatch(db);
      b.set(ref, {
        schoolName, grade, class: cls, number, name,
        registered: false, password: null,
        createdAt: serverTimestamp()
      });
      b.set(doc(db, 'student_directory', ref.id), { ...dirOf({ schoolName, grade, class: cls, number }), registered: false, locked: false, failedAttempts: 0 });
      await b.commit();
      allStudents.push({ id: ref.id, schoolName, grade, class: cls, number, name, registered: false });
      if (await createAccountsAfterAdd([ref.id])) toast(`${name} 추가 완료! 처음 비밀번호는 ${DEFAULT_STUDENT_PW}입니다.`, 'success');
      document.getElementById('addSchoolName').value = '';
      document.getElementById('addName').value = '';
      document.getElementById('addGrade').value = '';
      document.getElementById('addClass').value = '';
      document.getElementById('addNumber').value = '';
      await loadStudents();
    } catch(e) { err.innerText = '오류: ' + e.message; }
    showLoading(false);
  };

  // ── 앱 설정 ──
  // 학생 데이터 기반으로 학교 드롭다운 채우기 (등록된 학생의 학교명 = 자유텍스트)
  // ── 앱 공개 설정: 학교 하나를 골라 "반 × 앱" 표로 켜고 끈다 ──
  let _appGrade = '';
  let _appRows = [];     // [{ docId, grade, class, count, apps }]
  const APP_SCHOOL_KEY = 'adm_app_school';
  window.loadAppStudents = async () => {
    const snap = await getDocs(collection(db, 'students'));
    ST._appStudents = snap.docs.map(d => d.data());
    const names = [...new Set(ST._appStudents.map(s => (s.schoolName||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
    const sel = document.getElementById('appSchool');
    let cur = sel.value;
    if (!cur) { try { cur = localStorage.getItem(APP_SCHOOL_KEY) || ''; } catch (e) {} }
    if (!names.includes(cur)) cur = names.length === 1 ? names[0] : '';
    sel.innerHTML = '<option value="">학교 선택</option>' + names.map(n => `<option value="${escHtml(n)}">${escHtml(n)}</option>`).join('');
    sel.value = cur;
    window.loadAppSettings();
  };
  window.onAppSchoolChange = () => {
    try { localStorage.setItem(APP_SCHOOL_KEY, document.getElementById('appSchool').value); } catch (e) {}
    _appGrade = '';
    window.loadAppSettings();
  };
  window.setAppGrade = (g) => { _appGrade = g; renderAppMatrix(); };

  window.loadAppSettings = async () => {
    const schoolName = document.getElementById('appSchool').value;
    const area = document.getElementById('appSettingsArea');
    const segEl = document.getElementById('appGradeSeg');

    if (!schoolName) {
      segEl.innerHTML = ''; segEl.style.display = 'none';
      area.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-device"/></svg></div>학교를 선택하세요.</div>';
      return;
    }

    showLoading(true);
    try {
      // 해당 학교 학생들의 실제 (학년·반) 조합만 추출 (없는 학급은 안 보이게)
      const combos = new Map();
      ST._appStudents
        .filter(s => (s.schoolName||'').trim() === schoolName)
        .forEach(s => {
          const g = nv(s.grade), c = nv(s.class);
          if (!g || !c) return;
          const k = g + '|' + c;
          if (!combos.has(k)) combos.set(k, { grade: g, class: c, count: 0 });
          combos.get(k).count++;
        });
      const list = [...combos.values()].sort((a,b) => (parseInt(a.grade)||0)-(parseInt(b.grade)||0) || (parseInt(a.class)||0)-(parseInt(b.class)||0));

      _appRows = await Promise.all(list.map(combo => {
        const docId = appKey(schoolName, combo.grade, combo.class);
        return getDoc(doc(db, 'appSettings', docId)).then(d => ({
          ...combo, docId,
          apps: d.exists() ? { ...(d.data().apps || {}) } : {}
        }));
      }));
      const grades = [...new Set(_appRows.map(r => r.grade))];
      if (_appGrade && !grades.includes(_appGrade)) _appGrade = '';
      renderAppMatrix();
    } catch (e) {
      toast('오류: ' + e.message, 'error');
    }
    showLoading(false);
  };

  function renderAppMatrix() {
    const area = document.getElementById('appSettingsArea');
    const segEl = document.getElementById('appGradeSeg');
    const grades = [...new Set(_appRows.map(r => r.grade))];
    segEl.style.display = grades.length > 1 ? '' : 'none';
    segEl.innerHTML = [['', '전체'], ...grades.map(g => [g, g + '학년'])].map(([v, l]) =>
      `<button type="button" class="${_appGrade === v ? 'on' : ''}" onclick="setAppGrade('${v}')">${l}</button>`).join('');
    if (!_appRows.length) {
      area.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-people"/></svg></div>이 학교에 등록된 학급(학생)이 없습니다.</div>';
      return;
    }
    const rows = _appRows.filter(r => !_appGrade || r.grade === _appGrade);
    const onCount = app => rows.filter(r => r.apps[app.id]).length;
    let lastGrade = null;
    const body = rows.map((r, i) => {
      const head = (!_appGrade && r.grade !== lastGrade && grades.length > 1)
        ? `<tr class="app-mx-grade"><td colspan="${APPS.length + 2}">${r.grade}학년</td></tr>` : '';
      lastGrade = r.grade;
      return head + `<tr>
        <td><b>${r.grade}학년 ${r.class}반</b><span class="app-mx-cnt">${r.count}명</span></td>
        ${APPS.map(app => `<td><label class="ios-switch" title="${r.grade}학년 ${r.class}반 · ${app.name}"><input type="checkbox" ${r.apps[app.id] ? 'checked' : ''} onchange="saveAppSetting('${r.docId}','${app.id}',this.checked,this)"><span></span></label></td>`).join('')}
        <td><span class="app-mx-row"><button type="button" onclick="setAppBulk('row','${r.docId}',true)">모두 켜기</button> <button type="button" onclick="setAppBulk('row','${r.docId}',false)">끄기</button></span></td>
      </tr>`;
    }).join('');
    area.innerHTML = `<div class="app-mx-wrap"><table class="app-mx">
      <thead><tr><th>반</th>${APPS.map(app => `<th><span class="app-mx-h">
        <b><svg width="15" height="15" style="color:var(--sub);"><use href="#${app.icon}"/></svg>${app.name}</b>
        <span style="font-weight:500;">${onCount(app)}/${rows.length}반 공개</span>
        <span class="app-mx-col"><button type="button" onclick="setAppBulk('col','${app.id}',true)">켜기</button><button type="button" onclick="setAppBulk('col','${app.id}',false)">끄기</button></span>
      </span></th>`).join('')}<th></th></tr></thead>
      <tbody>${body}</tbody></table></div>`;
  }

  async function writeAppRow(r) {
    const schoolName = document.getElementById('appSchool').value;
    await setDoc(doc(db, 'appSettings', r.docId), { schoolName, grade: r.grade, class: r.class, apps: r.apps }, { merge: true });
  }

  window.saveAppSetting = async (docId, appId, enabled, input) => {
    const r = _appRows.find(x => x.docId === docId);
    if (!r) return;
    const prev = r.apps[appId];
    r.apps[appId] = enabled;
    if (input) input.disabled = true;
    try {
      await writeAppRow(r);
      const app = APPS.find(a => a.id === appId);
      toast(`${r.grade}학년 ${r.class}반 · ${app ? app.name : appId} ${enabled ? '공개' : '비공개'}`, 'success');
      renderAppMatrix();
    } catch (e) {
      r.apps[appId] = prev;
      if (input) { input.checked = !enabled; input.disabled = false; }
      toast('저장 오류: ' + e.message, 'error');
    }
  };

  // kind 'row' → 그 반의 모든 앱, 'col' → 지금 보이는 모든 반의 그 앱
  window.setAppBulk = async (kind, id, enabled) => {
    const rows = _appRows.filter(r => !_appGrade || r.grade === _appGrade);
    const targets = kind === 'row' ? _appRows.filter(r => r.docId === id) : rows;
    const changed = targets.filter(r => (kind === 'row' ? APPS.map(a => a.id) : [id]).some(a => !!r.apps[a] !== enabled));
    if (!changed.length) { toast('바꿀 것이 없습니다.'); return; }
    showLoading(true);
    try {
      await Promise.all(changed.map(r => {
        (kind === 'row' ? APPS.map(a => a.id) : [id]).forEach(a => { r.apps[a] = enabled; });
        return writeAppRow(r);
      }));
      toast(`${changed.length}개 반 ${enabled ? '공개' : '비공개'}로 저장`, 'success');
    } catch (e) {
      toast('저장 오류: ' + e.message, 'error');
      await window.loadAppSettings();
    }
    renderAppMatrix();
    showLoading(false);
  };

  // ── 초기화 ──
  export async function init() {
    showLoading(true);
    try {
      await loadSchools();
    } catch(e) {
      console.error('init error:', e);
    }
    showLoading(false);
    // 다른 페이지의 와플에서 #섹션으로 들어온 경우 해당 섹션, 아니면 기본 학생 관리
    const target = location.hash.replace('#','');
    if (target && document.getElementById('section-' + target)) showSection(target);
    else showSection('exam');
  }

  

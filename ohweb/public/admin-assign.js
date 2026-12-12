// 시험 관리(admin.html) — 배정 관리·결과 조회. admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db, auth } from './firebase-config.js';
import { collection, getDocs, deleteDoc, doc, query, where, orderBy, getDoc, serverTimestamp, writeBatch, updateDoc, deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { COMCI, periodTimes, hm as hmMin } from './k/now-class.js';
import { ST } from './admin-state.js?v=20261212a';
import { confirmDialog, showLoading, toast } from './admin-core.js?v=20261212a';
import { asOpen, hm, lockLabel, lockLive, lockOf, tsOf } from './admin-legacy.js?v=20261212a';
import { examById, examFormsOf, renderExamCtx } from './admin-exam.js?v=20261212a';
import { live } from './admin-live.js?v=20261212a';
import { escHtml, jsArg } from './admin-grade.js?v=20261212a';

  // ── 배정 관리 ──
  window.onAsGradeChange = () => {
    const grade = document.getElementById('as_grade').value;
    const classSel = document.getElementById('as_class');
    if (!grade) { classSel.value = ''; classSel.disabled = true; }
    else classSel.disabled = false;
  };

  let _pendingAs = [];
  function renderAsPending() {
    const el = document.getElementById('as_pending');
    if (!_pendingAs.length) {
      el.innerHTML = '<span style="font-size:0.8rem;color:var(--sub);">담은 배정이 없습니다. 학교·학년·반 선택 후 [＋ 담기] (반을 "전체"로 담으면 반마다 따로 배정)</span>';
      return;
    }
    el.innerHTML = _pendingAs.map((p,i) => {
      const label = escHtml(`${p.schoolName||'전체 학교'} ${!p.grade ? '전체 학년' : (!p.class ? p.grade+'학년 전체' : p.grade+'학년 '+p.class+'반')}${p.form === 'student' ? ' · 학생별 유형' : p.form ? ` · ${p.form}형` : ''}`);
      return `<span style="display:inline-flex;align-items:center;gap:7px;background:var(--accent-light);color:var(--accent);border:1px solid rgba(42,92,230,0.25);border-radius:50px;padding:5px 12px;font-size:0.82rem;font-weight:700;">${label}<span onclick="removePendingAs(${i})" style="cursor:pointer;opacity:0.7;display:inline-flex;"><svg width="11" height="11"><use href="#ic-close"/></svg></span></span>`;
    }).join('');
  }
  window.removePendingAs = (i) => { _pendingAs.splice(i,1); renderAsPending(); };
  // 학교·학년을 고르고 반을 "전체"로 담으면 그 학년의 반마다 배정을 하나씩 담는다 —
  // 배정 하나가 학년 전체면 반별로 열고 닫을 수 없어서. 한꺼번에 열고 닫는 건
  // 배정 목록 카드의 [모두 열기/닫기]로 한다. 학생 명단에 반이 없으면 예전처럼 학년 전체 하나.
  window.addPendingAssign = async () => {
    const schoolName = document.getElementById('as_schoolName')?.value || '';
    const grade = document.getElementById('as_grade').value;
    const cls = document.getElementById('as_class').value;
    const forms = examFormsOf(examById(document.getElementById('as_examId').value));
    const form = forms.length ? (document.getElementById('as_form').value || 'student') : '';
    let classes = [cls];
    if (schoolName && grade && !cls) {
      const found = [...new Set((await studentsForForms())
        .filter(st => st.schoolName === schoolName && normGC(st.grade) === normGC(grade) && normGC(st.class))
        .map(st => normGC(st.class)))].sort((x, y) => (parseInt(x) || 0) - (parseInt(y) || 0) || x.localeCompare(y));
      if (found.length) classes = found;
    }
    const fresh = classes.filter(c => !_pendingAs.some(p => p.schoolName===schoolName && p.grade===grade && p.class===c));
    if (!fresh.length) { toast('이미 담은 범위입니다.', 'error'); return; }
    fresh.forEach(c => _pendingAs.push({ schoolName, grade, class: c, form }));
    renderAsPending();
    if (classes.length > 1) toast(`${grade}학년 ${fresh.length}개 반을 반마다 따로 담았습니다.`);
  };
  // 배정할 시험이 유형을 쓰면 "학생별 / A형 / B형…" 선택칸을 보여준다.
  window.renderAsFormSelect = () => {
    const forms = examFormsOf(examById(document.getElementById('as_examId').value));
    const sel = document.getElementById('as_form');
    const cur = sel.value;
    sel.innerHTML = '<option value="student">학생별 (번호순 자동)</option>' + forms.map(f => `<option value="${f}">반 전체 ${f}형</option>`).join('');
    sel.value = cur === 'student' || forms.includes(cur) ? cur : 'student';
    document.getElementById('as_form_wrap').classList.toggle('hidden', !forms.length);
  };

  // ── 학생별 유형 나누기 ──
  // 배정 범위(학교·학년·반)의 학생을 반별 번호순으로 A, B, C, A, B, C… 나눈다 —
  // 옆자리끼리 유형이 달라지게. 여기서 정한 표(formByStudent)를 배정에 저장하고,
  // 나중에 추가된 학생처럼 표에 없는 학생은 서버가 학생 ID로 고정 배정한다.
  let _formStudents = null;
  async function studentsForForms() {
    if (!_formStudents) {
      const snap = await getDocs(collection(db, 'students'));
      _formStudents = snap.docs.map(d => ({ id: d.id, name: d.data().name || '', schoolName: d.data().schoolName || '', grade: d.data().grade, class: d.data().class, number: d.data().number }));
    }
    return _formStudents;
  }
  export const normGC = v => String(v ?? '').replace(/학년|년급|학|반|班|кл\./g, '').trim();
  export function inScope(a, st) {
    return (!a.grade || normGC(a.grade) === normGC(st.grade))
      && (!a.class || normGC(a.class) === normGC(st.class))
      && (!a.schoolName || a.schoolName === st.schoolName);
  }
  const byClassNumber = (x, y) => String(x.schoolName).localeCompare(String(y.schoolName))
    || (parseInt(normGC(x.grade)) || 0) - (parseInt(normGC(y.grade)) || 0)
    || (parseInt(normGC(x.class)) || 0) - (parseInt(normGC(y.class)) || 0)
    || (parseInt(x.number) || 0) - (parseInt(y.number) || 0);
  async function autoFormMap(scope, forms) {
    const list = (await studentsForForms()).filter(st => inScope(scope, st)).sort(byClassNumber);
    const map = {}; let key = null, k = 0;
    for (const st of list) {
      const cls = `${st.schoolName}|${normGC(st.grade)}|${normGC(st.class)}`;
      if (cls !== key) { key = cls; k = 0; } // 반마다 A부터 다시
      map[st.id] = forms[k++ % forms.length];
    }
    return map;
  }

  // 배정 만들 때의 시험 시간(비우면 나중에 줄의 시계 아이콘으로). check=true면 오류 글만 돌려준다.
  function asFormWindow(check = false) {
    const day = document.getElementById('as_lkDate')?.value, s = document.getElementById('as_lkS')?.value, e = document.getElementById('as_lkE')?.value;
    if (!day && !s && !e) return check ? '' : {};
    const start = new Date(`${day}T${s}`), end = new Date(`${day}T${e}`);
    if (isNaN(start) || isNaN(end)) return check ? '시험 시간: 날짜·시작·끝을 모두 넣거나 모두 비우세요.' : {};
    if (end <= start) return check ? '시험 시간: 끝 시각이 시작보다 늦어야 합니다.' : {};
    return check ? '' : { lockStart: start, lockEnd: end, status: 'OFF' };
  }
  window.saveAssignment = async () => {
    const docId = document.getElementById('as_docId').value;
    const examId = document.getElementById('as_examId').value;
    // 입장 코드는 선택이다. 학생에게 열지 말지는 배정 ON/OFF로 정하고, 응시
    // 자격(열림·대상·코드)은 ohinfo의 /api/exam이 서버에서 확인한다.
    const code = document.getElementById('as_code').value.trim().toUpperCase();
    const duration = parseInt(document.getElementById('as_duration').value) || 0;
    const entryMinutes = Math.max(0, parseInt(document.getElementById('as_entryMinutes').value) || 0);
    if (!examId) { toast('시험을 선택하세요.', 'error'); return; }
    const wErr = asFormWindow(true); if (wErr) { toast(wErr, 'error'); return; }
    showLoading(true);
    try {
      if (docId) {
        // 수정 — 단일 문서 (현재 드롭다운 값 사용)
        const grade = document.getElementById('as_grade').value;
        const cls = document.getElementById('as_class').value;
        const schoolName = document.getElementById('as_schoolName')?.value || '';
        const forms = examFormsOf(examById(examId));
        const formMode = forms.length ? (document.getElementById('as_form').value || 'student') : '';
        const data = { examId, code, grade, class: cls, schoolName, duration, entryMinutes, formMode, ...asFormWindow(),
          ...(formMode === 'student' ? { formByStudent: await autoFormMap({ grade, class: cls, schoolName }, forms) } : {}) };
        await updateDoc(doc(db,'exam_assignments',docId), data);
      } else {
        // 저장 — 담아둔 모든 범위에 동일한 코드로 일괄 배정
        if (!_pendingAs.length) { toast('배정 범위를 담은 뒤 저장하세요.', 'error'); showLoading(false); return; }
        const batch = writeBatch(db);
        const forms = examFormsOf(examById(examId));
        const win = asFormWindow();
        for (const p of _pendingAs) {
          const ref = doc(collection(db,'exam_assignments'));
          // 담을 때 고른 유형(시험을 바꿨으면 학생별로). 시험이 유형을 안 쓰면 비운다.
          const formMode = !forms.length ? '' : (forms.includes(p.form) ? p.form : 'student');
          batch.set(ref, {
            examId, code, grade: p.grade, class: p.class, schoolName: p.schoolName, duration, entryMinutes, status: 'OFF',
            createdAt: serverTimestamp(), formMode, ...win,
            ...(formMode === 'student' ? { formByStudent: await autoFormMap(p, forms) } : {}),
          });
        }
        await batch.commit();
        _pendingAs = []; renderAsPending();
      }
      toast('저장되었습니다.', 'success');
      resetAsForm();
      await loadAssignList();
    } catch(e) { toast('오류: '+e.message, 'error'); }
    showLoading(false);
  };

  // 배정 목록: 같은 시험·학교끼리 한 카드, 카드 안에 반마다 한 줄. 열린 배정이 위로.
  export async function loadAssignList() {
    const snap = await getDocs(query(collection(db,'exam_assignments'), orderBy('createdAt','desc')));
    ST._assignList = snap.docs.map(d=>({id:d.id,...d.data()}));
    ST._assignCache = {}; ST._assignList.forEach(a => { ST._assignCache[a.id] = a; });
    renderAssignList();
  }
  AG.on('asg', () => renderAssignList());
  const asGroupId = a => `${a.examId}|${a.schoolName || ''}`;
  export function renderAssignList() {
    const el = document.getElementById('assignList');
    const list = ST._assignList;
    if (!list.length) { el.innerHTML = '<div class="empty-state"><div class="empty-icon"><svg width="38" height="38"><use href="#ic-target"/></svg></div>등록된 배정이 없습니다.</div>'; return; }
    const titleOf = a => (ST.exams.find(e=>e.id===a.examId)?.title) || a.examId;
    const bar = AG.bar('asg', {
      schools: [...new Set(list.map(a => a.schoolName || '').filter(Boolean))].sort((x,y)=>x.localeCompare(y,'ko')),
      grades: AG.gradesOf(list.map(a => a.grade)), status: ['열림', '닫힘'], search: '시험 이름·코드 검색…',
    });
    const shown = list.filter(a => (!ST.examCtx || a.examId === ST.examCtx) && AG.pass('asg', { school: a.schoolName || '', grade: a.grade, on: asOpen(a), text: titleOf(a) + ' ' + (a.code || '') }));
    if (!shown.length) { el.innerHTML = bar + AG.empty('asg'); return; }
    const groups = AG.groupBy(shown, asGroupId).map(g => ({ ...g, live: g.items.some(asOpen), last: Math.max(...g.items.map(a => tsOf(a.createdAt))) }));
    groups.sort((x, y) => (y.live - x.live) || (y.last - x.last));
    const row = a => {
      const exam = ST.exams.find(e=>e.id===a.examId);
      const forms = examFormsOf(exam);
      let formInfo = '';
      if (forms.length) {
        if (forms.includes(a.formMode)) formInfo = `${a.formMode}형`;
        else {
          const cnt = {}; Object.values(a.formByStudent || {}).forEach(f => { cnt[f] = (cnt[f] || 0) + 1; });
          formInfo = `학생별 (${forms.map(f => `${f} ${cnt[f] || 0}`).join(' · ')})`;
        }
      }
      const sub = [a.code ? `코드 <b style="letter-spacing:0.08em;">${escHtml(a.code)}</b>` : '코드 없음', a.duration>0 ? Number(a.duration)+'분' : '무제한',
        Number(a.entryMinutes) > 0 ? `입장 마감 시작 후 ${Number(a.entryMinutes)}분` : '', escHtml(formInfo),
        lockOf(a) ? `<span style="color:${lockLive(a) ? '#ef4444' : 'inherit'};font-weight:${lockLive(a) ? 800 : 400};">${lockLive(a) ? '시험 중 · ' : '시험 시간 '}${escHtml(lockLabel(a))}</span>`
          : a.status === 'ON' ? '' : '<span style="color:var(--sub);">시험 시간 없음 — 시계 아이콘으로 정하세요</span>'].filter(Boolean).join(' · ');
      return `<div class="ag-r">
        <div class="ag-rl"><div class="ag-rn">${escHtml(AG.classLabel(a.grade, a.class))}</div><div class="ag-rs">${sub}</div></div>
        <div class="ag-ra">
          ${forms.length ? `<button class="btn ghost sm" title="반 전체 유형을 바꾸거나 학생마다 유형을 정합니다" onclick="openFormModal(${jsArg(a.id)})">유형</button>` : ''}
          ${lockLive(a)
            ? `<button class="btn sm" style="background:#ef4444;color:#fff;" title="지금 시험을 끝냅니다 — 학생들이 다른 화면으로 갈 수 있게 됩니다" onclick="endExamLock(${jsArg(a.id)})">시험 끝내기</button>`
            : `<button class="icon-action" title="시험 시간 — 이 시간 동안 이 반 학생은 시험 화면만 열립니다" onclick="openLockModal(${jsArg(a.id)})"><svg width="16" height="16"><use href="#ic-timer"/></svg></button>`}
          ${a.status === 'ON' ? `<button class="btn ghost sm" title="예전 방식(스위치)으로 열려 있는 배정입니다 — 닫고 시험 시간으로 여세요" onclick="closeLegacyAs(${jsArg(a.id)})">열림 · 닫기</button>` : ''}
          <label class="as-switch" title="켜면 학생 결과 화면에 객관식 정답이 보입니다">
            <span class="as-switch-label">정답 ${a.revealAnswers?'공개':'비공개'}</span>
            <span class="toggle"><input type="checkbox" ${a.revealAnswers?'checked':''} onchange="toggleAsReveal(${jsArg(a.id)},this)"><span class="toggle-track reveal"></span></span>
          </label>
          <button class="icon-action" title="결과 보기" onclick="openAssignResults(${jsArg(a.id)})"><svg width="16" height="16"><use href="#ic-chart"/></svg></button>
          <button class="icon-action danger" title="삭제" onclick="deleteAssign('${a.id}')"><svg width="16" height="16"><use href="#ic-trash"/></svg></button>
        </div>
      </div>`;
    };
    const card = g => {
      const items = g.items.slice().sort((x, y) => AG.byClass({ grade: x.grade, cls: x.class }, { grade: y.grade, cls: y.class }));
      const on = items.filter(asOpen).length;
      const gid = jsArg(g.key);
      return `<div class="ag-g${g.live ? ' live' : ''}${AG.isOpen('asg', g.key) ? '' : ' closed'}" ${AG.gattr('asg', g.key)}>
        <div class="ag-h">
          <span class="ag-caret">▾</span>
          <div class="ag-t"><div class="ag-name">${escHtml(titleOf(items[0]))}</div>
            <div class="ag-meta"><span>${escHtml(items[0].schoolName || '전체 학교')}</span><span>${items.length}개 배정</span>
              <span class="ag-pill${on ? ' on' : ''}">${on ? `열림 ${on}/${items.length}` : '모두 닫힘'}</span></div></div>
          <div class="ag-acts">
            ${items.some(lockLive) ? `<button class="btn sm" style="background:#ef4444;color:#fff;" onclick="endExamLock(${jsArg(items.filter(lockLive).map(a => a.id))})">시험 끝내기</button>`
              : `<button class="btn ghost sm" title="반 전체에 같은 시험 시간을 겁니다 — 이 시간 동안 학생은 시험 화면만 열립니다" onclick="openLockModal(${jsArg(items.map(a => a.id))})">시험 시간</button>`}
            <button class="btn ghost sm" title="이 시험을 다른 반에 더 배정합니다" onclick="prefillAssign(${jsArg(items[0].examId)}, ${jsArg(items[0].schoolName || '')})">＋ 반</button>
          </div>
        </div>
        <div class="ag-b">${items.map(row).join('')}</div>
      </div>`;
    };
    const onTotal = shown.filter(asOpen).length;
    el.innerHTML = bar + `<div class="ag-sum">시험 ${new Set(shown.map(a => a.examId)).size}개 · 배정 ${shown.length}개 · 열림 ${onTotal}개</div><div class="ag-list wide">${groups.map(card).join('')}</div>`;
  }
  // ── 시험 시간(§8.32): lockStart~lockEnd 사이에는 ON 스위치를 안 켜도 열리고,
  // 대상 학생은 학생 사이트 어느 화면을 열어도 시험 화면으로 간다(제출 뒤에도).
  const idList = ids => String(ids).split(',').filter(Boolean); // jsArg는 문자열만 넘긴다
  // ── 교시로 시험 시간 넣기(§8.37): 수업일지(classnote) 시간표 = 교시 시각 + 내 수업(날짜·교시·반).
  // k.js loadNowClass와 같은 캐시(localStorage kaka_tt, 2시간). 시간표가 없으면 교시 칸을 안 보인다(직접 입력만).
  var _tt = null; // var: 시험 관리가 처음 탭을 그릴 때(이 줄보다 먼저) 불릴 수 있다
  async function loadTimetable() {
    if (_tt) return _tt;
    try {
      const uid = auth.currentUser?.uid; if (!uid) return null;
      const p = await getDoc(doc(db, 'classlog_users', uid));
      const { schoolCode, teacherId } = p.exists() ? p.data() : {};
      if (!schoolCode || !teacherId) return null;
      const KEY = 'kaka_tt', id = `${schoolCode}:${teacherId}`, now = Date.now(), today = new Date(now + 9 * 3600000).toISOString().slice(0, 10);
      let tt = null; try { tt = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
      if (!tt || tt.id !== id || now - tt.at > 2 * 3600000 || !tt.lessons.some(l => l.date >= today)) {
        const r = await fetch(`${COMCI}?code=${encodeURIComponent(schoolCode)}&teacher=${encodeURIComponent(teacherId)}`, { signal: AbortSignal.timeout(5000) });
        const d = await r.json();
        if (r.ok && d.lessons) {
          tt = { id, at: now, times: d.times || [], lessons: d.lessons.map(l => ({ date: l.date, period: l.period, grade: l.grade, class: l.class, subjectName: l.subjectName })) };
          try { localStorage.setItem(KEY, JSON.stringify(tt)); } catch {}
        }
      }
      if (!tt || tt.id !== id) return null;
      _tt = { periods: periodTimes(tt.times), lessons: tt.lessons };
      return _tt;
    } catch { return null; }
  }
  function nvGC(v) { return String(v ?? '').replace(/학년|반/g, '').trim(); }
  // 그날 그 반 수업 교시(내 시간표). 여러 번이면 첫 교시.
  function ttSlot(tt, a, day) {
    const ls = tt.lessons.filter(l => l.date === day && nvGC(l.grade) === nvGC(a.grade) && nvGC(l.class) === nvGC(a.class)).sort((x, y) => x.period - y.period);
    const per = ls.length && tt.periods.find(p => p.p === ls[0].period);
    return per ? { p: per.p, start: per.start, end: per.end } : null;
  }
  function periodOpts(tt) { return tt.periods.map(p => `<option value="${p.p}">${p.p}교시 ${hmMin(p.start)}~${hmMin(p.end)}</option>`).join(''); }
  window.onLockPeriod = (ids) => {
    ids = idList(ids);
    const sel = document.getElementById('lk_per'), v = sel?.value || '', tt = _tt;
    const sEl = document.getElementById('lk_s'), eEl = document.getElementById('lk_e'), prev = document.getElementById('lk_prev');
    sEl.disabled = eEl.disabled = v === 'tt';
    if (!tt) return;
    if (v === 'tt') {
      const day = document.getElementById('lk_date').value;
      prev.innerHTML = ids.map(id => ST._assignCache[id]).filter(Boolean).map(a => { const t = ttSlot(tt, a, day);
        return `<div>${escHtml(AG.classLabel(a.grade, a.class))} · ${t ? `${t.p}교시 ${hmMin(t.start)}~${hmMin(t.end)}` : '<span style="color:#ef4444;">이날 시간표에 수업 없음 — 빼고 저장</span>'}</div>`; }).join('');
    } else {
      prev.innerHTML = '';
      const per = tt.periods.find(p => String(p.p) === v);
      if (per) { sEl.value = hmMin(per.start); eEl.value = hmMin(per.end); }
    }
  };
  // 배정 만들기 칸의 교시 고르기 — 고르면 시각을 채운다(날짜가 비었으면 오늘)
  export async function fillAsPeriods() {
    const sel = document.getElementById('as_lkPer'); if (!sel || sel.dataset.done) return;
    const tt = await loadTimetable(); if (!tt || !tt.periods.length) return;
    sel.innerHTML = `<option value="">교시</option>${periodOpts(tt)}`; sel.style.display = ''; sel.dataset.done = '1';
  }
  window.onAsPeriod = () => {
    const v = document.getElementById('as_lkPer').value, per = _tt?.periods.find(p => String(p.p) === v); if (!per) return;
    const d = document.getElementById('as_lkDate');
    if (!d.value) { const n = new Date(); d.value = `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`; }
    document.getElementById('as_lkS').value = hmMin(per.start); document.getElementById('as_lkE').value = hmMin(per.end);
  };
  window.openLockModal = (ids) => {
    ids = idList(ids);
    const a0 = ST._assignCache[ids[0]] || {};
    const now = new Date(), l = lockOf(a0);
    const s0 = l ? new Date(l.s) : new Date(Math.ceil(now.getTime() / 300000) * 300000);
    const e0 = l ? new Date(l.e) : new Date(s0.getTime() + 50 * 60000);
    const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const labels = ids.map(id => ST._assignCache[id]).filter(Boolean).map(a => AG.classLabel(a.grade, a.class)).join(', ');
    const m = document.createElement('div');
    m.id = 'lockModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;align-items:flex-start;justify-content:center;background:rgba(0,0,0,0.5);padding:20px;overflow-y:auto;';
    m.innerHTML = `<div class="card" style="max-width:420px;width:100%;margin:auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <b>시험 시간</b>
        <button class="btn ghost sm" onclick="document.getElementById('lockModal').remove()">닫기</button>
      </div>
      <div style="font-size:0.8rem;color:var(--sub);margin-bottom:12px;line-height:1.5;">${escHtml(labels)}<br>이 시간 동안 이 반 학생은 로그인하면 시험 화면만 열립니다. 제출한 뒤에도 끝날 때까지 그대로이고, 스위치를 안 켜도 시험이 열립니다.</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input class="inp" type="date" id="lk_date" value="${ymd(s0)}" style="flex:1 1 140px;">
        <input class="inp" type="time" id="lk_s" value="${hm(s0.getTime())}" style="width:110px;">
        <span>~</span>
        <input class="inp" type="time" id="lk_e" value="${hm(e0.getTime())}" style="width:110px;">
      </div>
      <div id="lk_perRow" style="display:none;margin-top:10px;">
        <select class="inp" id="lk_per" onchange="onLockPeriod(${jsArg(ids)})" style="width:100%;"></select>
        <div id="lk_prev" style="font-size:0.8rem;color:var(--sub);margin-top:6px;line-height:1.6;"></div>
      </div>
      <div style="display:flex;justify-content:space-between;margin-top:14px;">
        ${l ? `<button class="btn ghost sm" onclick="saveLockModal(${jsArg(ids)}, true)">시간 지우기</button>` : '<span></span>'}
        <button class="btn accent sm" onclick="saveLockModal(${jsArg(ids)})">저장</button>
      </div>
    </div>`;
    document.body.appendChild(m);
    document.getElementById('lk_date').addEventListener('change', () => { if (document.getElementById('lk_per')?.value === 'tt') window.onLockPeriod(ids.join(',')); });
    loadTimetable().then(tt => {
      const row = document.getElementById('lk_perRow'); if (!tt || !row || !tt.periods.length) return;
      document.getElementById('lk_per').innerHTML = `<option value="">교시 고르기 (아니면 위에 직접)</option><option value="tt">시간표대로 — 반마다 그날 그 반 수업 교시</option>${periodOpts(tt)}`;
      row.style.display = '';
      // 새로 거는 거면: 그날 모든 반이 시간표에 있으면 "시간표대로"를 미리 골라 둔다
      const day = document.getElementById('lk_date').value;
      if (!l && ids.every(id => ST._assignCache[id] && ttSlot(tt, ST._assignCache[id], day))) { document.getElementById('lk_per').value = 'tt'; window.onLockPeriod(ids.join(',')); }
    });
  };
  window.saveLockModal = async (ids, clear = false) => {
    ids = idList(ids);
    let data;
    if (!clear && document.getElementById('lk_per')?.value === 'tt' && _tt) {
      // 시간표대로: 반마다 그날 그 반 수업 교시
      const day = document.getElementById('lk_date').value, per = {};
      ids.forEach(id => { const a = ST._assignCache[id], t = a && ttSlot(_tt, a, day);
        if (t) per[id] = { lockStart: new Date(`${day}T${hmMin(t.start)}`), lockEnd: new Date(`${day}T${hmMin(t.end)}`), status: 'OFF' }; });
      const ok = Object.keys(per);
      if (!ok.length) { toast('이날 시간표에 이 반들 수업이 없습니다. 교시나 시각을 직접 고르세요.', 'error'); return; }
      if (ok.every(id => per[id].lockEnd <= new Date())) { toast('끝 시각이 이미 지났습니다.', 'error'); return; }
      showLoading(true);
      try {
        await Promise.all(ok.map(id => updateDoc(doc(db, 'exam_assignments', id), per[id])));
        ok.forEach(id => { const a = ST._assignCache[id]; if (a) Object.assign(a, per[id]); });
        document.getElementById('lockModal')?.remove();
        toast(`시간표대로 ${ok.length}개 반 저장${ok.length < ids.length ? ` · ${ids.length - ok.length}개 반은 수업이 없어 뺐습니다` : ''}`, ok.length < ids.length ? 'error' : 'success');
      } catch (e) { toast('저장 오류: ' + e.message, 'error'); }
      renderAssignList(); showLoading(false);
      return;
    }
    if (clear) data = { lockStart: deleteField(), lockEnd: deleteField(), status: 'OFF' };
    else {
      const day = document.getElementById('lk_date').value, s = document.getElementById('lk_s').value, e = document.getElementById('lk_e').value;
      const start = new Date(`${day}T${s}`), end = new Date(`${day}T${e}`);
      if (isNaN(start) || isNaN(end)) { toast('날짜와 시각을 넣어 주세요.', 'error'); return; }
      if (end <= start) { toast('끝 시각이 시작보다 늦어야 합니다.', 'error'); return; }
      if (end <= new Date()) { toast('끝 시각이 이미 지났습니다.', 'error'); return; }
      data = { lockStart: start, lockEnd: end, status: 'OFF' }; // 열고 닫는 건 시간만
    }
    showLoading(true);
    try {
      await Promise.all(ids.map(id => updateDoc(doc(db, 'exam_assignments', id), data)));
      ids.forEach(id => { const a = ST._assignCache[id]; if (!a) return;
        a.status = 'OFF'; if (clear) { delete a.lockStart; delete a.lockEnd; } else { a.lockStart = data.lockStart; a.lockEnd = data.lockEnd; } });
      document.getElementById('lockModal')?.remove();
      toast(clear ? '시험 시간을 지웠습니다.' : `시험 시간 ${hm(data.lockStart.getTime())}~${hm(data.lockEnd.getTime())} 저장`, 'success');
    } catch (e) { toast('저장 오류: ' + e.message, 'error'); }
    renderAssignList();
    showLoading(false);
  };
  window.endExamLock = async (ids) => {
    ids = idList(ids);
    if (!confirm('지금 시험을 끝낼까요?\n학생들이 다른 화면으로 갈 수 있게 되고, 새로 입장할 수 없습니다.\n(풀던 학생의 제출은 받습니다.)')) return;
    const data = { lockEnd: new Date(), status: 'OFF' };
    showLoading(true);
    try {
      await Promise.all(ids.map(id => updateDoc(doc(db, 'exam_assignments', id), data)));
      ids.forEach(id => { if (ST._assignCache[id]) Object.assign(ST._assignCache[id], data); });
      toast('시험을 끝냈습니다. 학생 화면은 1분 안에 풀립니다.', 'success');
    } catch (e) { toast('저장 오류: ' + e.message, 'error'); }
    renderAssignList();
    showLoading(false);
  };
  window.closeLegacyAs = async (id) => {
    showLoading(true);
    try { await updateDoc(doc(db, 'exam_assignments', id), { status: 'OFF' }); if (ST._assignCache[id]) ST._assignCache[id].status = 'OFF'; toast('닫았습니다.', 'success'); }
    catch (e) { toast('저장 오류: ' + e.message, 'error'); }
    renderAssignList(); showLoading(false);
  };
  window.setAssignGroupStatus = async (gid, open) => {
    const items = ST._assignList.filter(a => asGroupId(a) === gid && (a.status === 'ON') !== open);
    if (!items.length) return;
    showLoading(true);
    try {
      await Promise.all(items.map(a => updateDoc(doc(db,'exam_assignments',a.id), open ? { status: 'ON', openedAt: serverTimestamp() } : { status: 'OFF' })));
      items.forEach(a => { a.status = open ? 'ON' : 'OFF'; });
      toast(`${items.length}개 배정 ${open ? '열림' : '닫힘'}`, 'success');
    } catch (e) { toast('저장 오류: ' + e.message, 'error'); }
    renderAssignList();
    showLoading(false);
  };
  window.prefillAssign = (examId, school) => {
    if (examId !== ST.examCtx) { ST.examCtx = examId; try { sessionStorage.setItem('_examCtx', examId); } catch (e) {} renderExamCtx(); }
    window.resetAsForm();
    document.getElementById('as_examId').value = examId;
    const sch = document.getElementById('as_schoolName');
    if ([...sch.options].some(o => o.value === school)) sch.value = school;
    window.renderAsFormSelect();
    document.querySelector('#examTab-assign .pane-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('반을 고르고 [＋ 담기] 후 저장하세요.');
  };
  window.openAssignResults = async (id) => {
    const ex = ST._assignCache[id]?.examId;
    if (ex && ex !== ST.examCtx) { ST.examCtx = ex; try { sessionStorage.setItem('_examCtx', ex); } catch (e) {} }
    window.showExamTab('results');
    await loadAssignSelect();
    document.getElementById('res_asId').value = id;
    window.loadResults();
  };

  // 배정 목록의 스위치 — 누르는 즉시 저장하고 옆 글자만 바꾼다(목록을 다시
  // 그리지 않아 화면이 깜빡이지 않는다). 저장이 실패하면 스위치를 되돌린다.
  async function saveAsSwitch(input, id, data, labelOn, labelOff) {
    const label = input.closest('.as-switch')?.querySelector('.as-switch-label');
    input.disabled = true;
    try {
      await updateDoc(doc(db,'exam_assignments',id), data);
      if (label) label.textContent = input.checked ? labelOn : labelOff;
      if (ST._assignCache[id]) Object.assign(ST._assignCache[id], data);
      if ('status' in data) renderAssignList();
    } catch(e) {
      input.checked = !input.checked;
      toast('저장 오류: '+e.message, 'error');
    }
    input.disabled = false;
  }
  window.toggleAsStatus = (id, input) => {
    // ON으로 여는 시각을 남긴다 — 배정의 "입장 마감"은 이 시각부터 센다.
    const data = input.checked ? { status: 'ON', openedAt: serverTimestamp() } : { status: 'OFF' };
    return saveAsSwitch(input, id, data, '열림', '닫힘');
  };
  // 정답 공개는 ON/OFF와 따로 둔다(기본 비공개). 늦게 내는 학생이 있어도
  // 선생님이 공개를 켜기 전까지는 결과 화면에 정답이 안 나온다.
  window.toggleAsReveal = (id, input) =>
    saveAsSwitch(input, id, { revealAnswers: input.checked }, '정답 공개', '정답 비공개');

  window.deleteAssign = (id) => {
    confirmDialog('배정 삭제', '이 배정을 삭제하시겠습니까?', async () => {
      showLoading(true);
      await deleteDoc(doc(db,'exam_assignments',id));
      await loadAssignList();
      showLoading(false);
    });
  };

  // ── 배정의 유형 정하기(모달) ──
  // 반 전체 한 유형으로 바꾸거나, 학생마다 유형을 고른다. 이미 입장한 학생은
  // 처음 받은 시험지 유형이 그대로 유지된다(서버가 진행 기록의 form을 우선).
  window.openFormModal = async (asId) => {
    const a = ST._assignCache[asId]; if (!a) return;
    const forms = examFormsOf(examById(a.examId));
    showLoading(true);
    let students = [], started = {};
    try {
      students = (await studentsForForms()).filter(st => inScope(a, st)).sort(byClassNumber);
      (await getDocs(query(collection(db,'exam_progress'), where('asId','==',asId)))).docs
        .forEach(d => { const p = d.data(); if (p.form && p.startTime) started[p.studentId || d.id.split('_').pop()] = p.form; });
    } catch(e) { toast('오류: '+e.message, 'error'); showLoading(false); return; }
    showLoading(false);
    const map = { ...(a.formByStudent || {}) };
    const mode = forms.includes(a.formMode) ? a.formMode : 'student';
    const opt = (v, cur, label) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
    const m = document.createElement('div');
    m.id = 'formModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;align-items:flex-start;justify-content:center;background:rgba(0,0,0,0.5);padding:20px;overflow-y:auto;';
    m.innerHTML = `<div class="card" style="max-width:520px;width:100%;margin:auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <b>시험지 유형</b>
        <button class="btn ghost sm" onclick="document.getElementById('formModal').remove()">닫기</button>
      </div>
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;">
        <select class="inp" id="fm_mode" style="flex:1;" onchange="document.getElementById('fm_list').style.display=this.value==='student'?'':'none';document.getElementById('fm_auto').style.display=this.value==='student'?'':'none'">
          ${opt('student', mode, '학생별')}${forms.map(f => opt(f, mode, `반 전체 ${f}형`)).join('')}
        </select>
        <button class="btn ghost sm" id="fm_auto" style="${mode === 'student' ? '' : 'display:none'}" onclick="autoFillFormModal()">번호순 다시 나누기</button>
      </div>
      <div id="fm_list" style="${mode === 'student' ? '' : 'display:none'}">
        ${students.length ? students.map(st => `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border-card);font-size:0.85rem;">
          <span style="flex:1;">${escHtml(normGC(st.grade))}-${escHtml(normGC(st.class))} ${escHtml(st.number ?? '')}번 ${escHtml(st.name)}</span>
          ${started[st.id] ? `<span style="font-size:0.72rem;color:var(--sub);">응시 시작 · ${escHtml(started[st.id])}형 고정</span>` : ''}
          <select class="fm-sel" data-sid="${escHtml(st.id)}" style="padding:4px 8px;border-radius:8px;border:1px solid var(--border-card);background:var(--glass);font-weight:700;" ${started[st.id] ? 'disabled' : ''}>
            ${forms.map(f => opt(f, started[st.id] || map[st.id] || '', `${f}형`)).join('')}
          </select>
        </div>`).join('') : '<div style="color:var(--sub);font-size:0.85rem;">배정 범위에 학생이 없습니다.</div>'}
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:14px;">
        <button class="btn accent sm" onclick="saveFormModal(${jsArg(asId)})">저장</button>
      </div>
    </div>`;
    document.body.appendChild(m);
    window._formModalCtx = { a, forms };
  };
  window.autoFillFormModal = async () => {
    const { a, forms } = window._formModalCtx;
    const map = await autoFormMap(a, forms);
    document.querySelectorAll('#formModal .fm-sel:not(:disabled)').forEach(sel => { if (map[sel.dataset.sid]) sel.value = map[sel.dataset.sid]; });
  };
  window.saveFormModal = async (asId) => {
    const { a } = window._formModalCtx;
    const mode = document.getElementById('fm_mode').value;
    const data = { formMode: mode };
    if (mode === 'student') {
      const map = { ...(a.formByStudent || {}) };
      document.querySelectorAll('#formModal .fm-sel').forEach(sel => { map[sel.dataset.sid] = sel.value; });
      data.formByStudent = map;
    }
    showLoading(true);
    try {
      await updateDoc(doc(db,'exam_assignments',asId), data);
      document.getElementById('formModal')?.remove();
      toast('유형을 저장했습니다. 이미 입장한 학생은 처음 받은 유형 그대로입니다.', 'success');
      await loadAssignList();
    } catch(e) { toast('저장 오류: '+e.message, 'error'); }
    showLoading(false);
  };

  window.resetAsForm = () => {
    document.getElementById('as_docId').value='';
    document.getElementById('as_examId').value=ST.examCtx;
    document.getElementById('as_code').value='';
    document.getElementById('as_duration').value='45';
    document.getElementById('as_entryMinutes').value='0';
    ['as_lkDate','as_lkS','as_lkE','as_lkPer'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    const asSchEl = document.getElementById('as_schoolName'); if(asSchEl) asSchEl.value='';
    document.getElementById('as_grade').value='';
    onAsGradeChange();
    document.getElementById('as_cancel_btn').classList.add('hidden');
    _pendingAs = []; renderAsPending();
    renderAsFormSelect();
  };

  // ── 결과 조회 ──
  export async function loadAssignSelect() {
    let snap;
    try {
      snap = await getDocs(query(collection(db,'exam_assignments'), orderBy('createdAt','desc')));
    } catch(e) {
      snap = await getDocs(collection(db,'exam_assignments'));
    }
    const list = snap.docs.map(d=>({id:d.id,...d.data()})).filter(a => !ST.examCtx || a.examId === ST.examCtx);
    const sel = document.getElementById('res_asId');
    let cur = sel.value;
    if (ST._gradeAs) { if (list.some(a => a.id === ST._gradeAs)) cur = ST._gradeAs; ST._gradeAs = ''; }
    // 시험이 정해져 있으면 처음엔 그 시험 전체("exam:<시험ID>")를 보여준다.
    if (ST.examCtx && !(cur === 'exam:' + ST.examCtx || list.some(a => a.id === cur))) cur = 'exam:' + ST.examCtx;
    // 시험별로 묶고(optgroup), 맨 위에 시험 전체, 그 아래 반 순서로
    const byExam = AG.groupBy(list, a => a.examId);
    sel.innerHTML = '<option value="">' + (ST.examCtx && !list.length ? '이 시험에 배정이 없습니다' : '배정을 선택하세요') + '</option>' + byExam.map(g => {
      const exam = ST.exams.find(e=>e.id===g.key);
      const items = g.items.slice().sort((x, y) => (x.schoolName||'').localeCompare(y.schoolName||'','ko') || AG.byClass({ grade: x.grade, cls: x.class }, { grade: y.grade, cls: y.class }));
      const all = `exam:${g.key}`;
      return `<optgroup label="${escHtml(exam?.title || g.key)}"><option value="${escHtml(all)}" ${all===cur?'selected':''}>시험 전체 (배정 ${items.length}개)</option>${items.map(a =>
        `<option value="${escHtml(a.id)}" ${a.id===cur?'selected':''}>${escHtml(a.schoolName ? a.schoolName+' ' : '')}${escHtml(AG.classLabel(a.grade, a.class))}${a.code ? ' · '+escHtml(a.code) : ''}${a.status==='ON' ? ' (열림)' : ''}</option>`).join('')}</optgroup>`;
    }).join('');
  }

  // ── 시험 시각 표시 ──
  // startTime/lastEnterAt은 Firestore Timestamp, submitTime은 서버가 ISO 문자열로
  // 쓴다(보관 답안 반영은 Timestamp) — 둘 다 받는다.
  export function tsMs(v) {
    if (!v) return NaN;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v === 'string') return Date.parse(v);
    if (typeof v.seconds === 'number') return v.seconds * 1000;
    return NaN;
  }
  export function fmtTs(v) {
    const ms = tsMs(v);
    if (Number.isNaN(ms)) return '';
    const d = new Date(ms), p2 = n => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  }
  export function elapsedOf(p) {
    if (typeof p.elapsedSec === 'number') return p.elapsedSec;
    const a = tsMs(p.startTime), b = tsMs(p.submitTime);
    return Number.isNaN(a) || Number.isNaN(b) ? null : Math.max(0, Math.round((b - a) / 1000));
  }
  export function fmtElapsed(sec) {
    if (sec == null) return '';
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s2 = sec % 60;
    return h ? `${h}시간 ${m}분` : `${m}분 ${s2}초`;
  }


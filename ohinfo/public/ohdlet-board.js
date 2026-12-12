// 게시판(ohdlet) — 언어·수업 고르기·게시판 열기·글 그리기(메이슨리). ohdlet.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { collection, query, where, orderBy, getDocs, updateDoc, doc, serverTimestamp, increment } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { escHtml, fmtMsg, safePhotoUrl, safeImgUrl, SAFE_ID } from './escape.js';
import { setPageTitle } from './page-title.js';
import { ST } from './ohdlet-state.js?v=202612120005';
import { IS_MASTER, SESSION, _classAudienceOk, _nv, classBoardKey, classBoardKeyBase, closeKeyboard, closePopup, fetchPhotoMap, langSfx, loadClassPosts, openModal, pwCancel, pwConfirm, showPopup, toggleLoading, uiText } from './ohdlet-core.js?v=202612120005';
import { cancelEdit, handleEditClick, handlePinClick, loadAdminList, openDelete, saveAdminClass } from './ohdlet-posts.js?v=202612120005';

// ── 언어 ──
window.toggleLangDD = () => { document.getElementById('langGlobeDD').classList.toggle('hidden'); };
window.closeLangDD = () => { document.getElementById('langGlobeDD').classList.add('hidden'); };
document.addEventListener('click', e => {
  const lg = document.getElementById('langGlobe');
  if (lg && !lg.contains(e.target)) closeLangDD();
});
function updateLangCheck(lang) {
  ['ko','zh','ru','en'].forEach(l => {
    const el = document.getElementById('lck-'+l);
    if (el) el.innerHTML = l === lang ? '<svg width="13" height="13"><use href="#ic-check"/></svg>' : '';
    document.getElementById('m-btn-'+l)?.classList.toggle('active', l===lang);
  });
  setPageTitle('ohdlet', null, lang);
}
updateLangCheck(ST.currentLang);

export function setLanguage(lang) {
  const refreshing = !document.getElementById('step2').classList.contains('hidden');
  ST.currentLang = lang;
  localStorage.setItem('ohinfo_lang', lang);
  updateLangCheck(lang);
  const t = uiText[lang] || uiText.ko;
  // step1
  const clLabel = document.getElementById('ui-class-label'); if (clLabel) clLabel.innerText = t.classLabel;
  const entBtn = document.getElementById('ui-enter-btn'); if (entBtn) entBtn.innerText = t.enter;
  // step2 board
  const subBtn = document.getElementById('subBtn'); if (subBtn) subBtn.innerText = getHidden('f_mode') === 'edit' ? t.edit_finish : t.submit;
  const cancelEditBtn = document.getElementById('cancelEditBtn'); if (cancelEditBtn) cancelEditBtn.innerText = t.cancelEdit;
  const sideRefresh = document.querySelector('.sidebar-refresh'); if (sideRefresh) sideRefresh.innerText = t.refresh;
  const mobRefresh = document.querySelector('.board-header-mobile .btn'); if (mobRefresh) mobRefresh.innerText = t.refreshMob;
  const backHomeBtn = document.querySelector('.board-sidebar > div > .btn.ghost'); if (backHomeBtn) backHomeBtn.innerText = t.backHome;
  const searchInp = document.getElementById('searchInput'); if (searchInp) searchInp.placeholder = t.search;
  const sortNewBtn = document.getElementById('sortNew'); if (sortNewBtn) sortNewBtn.innerText = t.sortNew;
  const sortLikeBtn = document.getElementById('sortLike'); if (sortLikeBtn) sortLikeBtn.innerText = t.sortLike;
  const uploadLabel = document.getElementById('ui-upload-label'); if (uploadLabel) { const prev = document.getElementById('previewArea'); uploadLabel.innerHTML = t.uploadLabel; if (prev) uploadLabel.appendChild(prev); }
  // admin panel
  const admTitle = document.querySelector('#adminPanel h2'); if (admTitle) admTitle.innerText = t.adminTitle;
  const admSaveBtn = document.querySelector('#adminPanel .btn.accent[onclick="saveAdminClass()"]'); if (admSaveBtn) admSaveBtn.innerText = t.admSave;
  const admCancelBtn = document.getElementById('adm_cancel_btn'); if (admCancelBtn) admCancelBtn.innerText = t.admCancel;
  const admNameEl = document.querySelector('[for="adm_name"], #adminPanel .field label:nth-of-type(1)');
  document.querySelectorAll('#adminPanel .field').forEach(f => {
    const lbl = f.querySelector('label'); const inp = f.querySelector('input,textarea');
    if (!lbl || !inp) return;
    if (inp.id === 'adm_name') { lbl.innerText = t.admName; inp.placeholder = t.admNamePh; }
    else if (inp.id === 'adm_desc') { lbl.innerText = t.admDesc; inp.placeholder = t.admDescPh; }
    else if (inp.id === 'adm_ex') { lbl.innerText = t.admEx; inp.placeholder = t.admExPh; }
    else if (inp.id === 'adm_popup') { lbl.innerText = t.admPopup; inp.placeholder = t.admPopupPh; }
  });
  // nav user dropdown
  const ddMy = document.querySelector('#userDropdown .user-dropdown-item:first-child'); if (ddMy) ddMy.innerHTML = `<svg width="15" height="15"><use href="#ic-user"/></svg> ${t.mypage}`;
  const ddOut = document.querySelector('#userDropdown .user-dropdown-item.danger'); if (ddOut) ddOut.innerHTML = `<svg width="15" height="15"><use href="#ic-exit"/></svg> ${t.logout}`;
  // notice popup
  const popTitle = document.querySelector('#popupOverlay h2'); if (popTitle) popTitle.innerText = t.noticeTitle;
  const popOk = document.querySelector('#popupOverlay .btn.accent[onclick="closePopup()"]'); if (popOk) popOk.innerText = t.noticeOk;
  // password overlay
  const pwOk = document.querySelector('.pw-actions .btn.accent[onclick="pwConfirm()"]'); if (pwOk) pwOk.innerText = t.noticeOk;
  const pwCan = document.querySelector('.pw-actions .btn.ghost[onclick="pwCancel()"]'); if (pwCan) pwCan.innerText = t.noticeCancel;
  const pwInp = document.getElementById('pwInput'); if (pwInp) pwInp.placeholder = t.noticePwPh;
  // mypage modal
  const mpT = document.querySelector('#myPageOverlay .modal-title'); if (mpT) mpT.innerText = t.mpTitle;
  const mpPb = document.querySelector('.btn-photo-change'); if (mpPb) mpPb.innerText = t.mpPhotoBtn;
  const mpPwL = document.querySelector('#myPageOverlay .modal-section-label'); if (mpPwL) mpPwL.innerText = t.mpPwLabel;
  const mpC = document.getElementById('mpCurPw'); if (mpC) mpC.placeholder = t.mpCurPw;
  const mpN = document.getElementById('mpNewPw'); if (mpN) mpN.placeholder = t.mpNewPw;
  const mpN2 = document.getElementById('mpNewPw2'); if (mpN2) mpN2.placeholder = t.mpNewPw2;
  const mpSv = document.getElementById('mpSaveBtn'); if (mpSv) mpSv.innerText = t.mpSave;
  // 고정 글자(제목, 설명 라벨, 작성 칸 안내, 모바일 메뉴)
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el && v) el.innerText = v; };
  const setPh = (id, v) => { const el = document.getElementById(id); if (el && v) el.placeholder = v; };
  setTxt('navBrandTitle', t.brand);
  setTxt('ui-teacher-notice-label', t.classDesc);
  setTxt('ui-sidebar-notice-label', t.teacher_notice);
  setTxt('ui-m-back', t.backMob);
  setTxt('ui-m-dark', t.darkMode);
  setPh('p_num', t.numPh); setPh('p_name', t.namePh); setPh('p_pw_display', t.pwPh);
  setPh('p_sub', t.subPh); setPh('p_msg', t.msgPh);
  // nav admin button
  const navAdminBtn = document.querySelector('.nav-admin'); if (navAdminBtn) navAdminBtn.innerText = t.adminBtn;
  if (lang !== 'ru') closeKeyboard();
  updateClassList();
  if (refreshing) manualRefresh();
}

export function getHidden(id) { const el = document.getElementById(id); return el ? el.value : ''; }
export function setHidden(id, val) { let el = document.getElementById(id); if (!el) { el = document.createElement('input'); el.type='hidden'; el.id=id; document.body.appendChild(el); } el.value = val; }

// 마스터의 "전체 수업 목록" 카드 그리드와 같은 방식 — 학생은 자기 학교/
// 학년/반에 맞는 수업만(_classAudienceOk) 카드로 보고 바로 들어간다.
export async function updateClassList() {
  const grid = document.getElementById('classGrid');
  if (!grid) return;
  try {
    const snap = await getDocs(collection(db, 'classes'));
    const classes = snap.docs.map(d => d.data())
      .filter(c => c.status === 'ON' && _classAudienceOk(c))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
    if (!classes.length) { grid.innerHTML = '<div style="color:var(--sub);font-size:0.85rem;">입장 가능한 수업이 없습니다.</div>'; return; }
    const nsfx = langSfx(ST.currentLang);
    // enterClass에 넘기는 이름/학교는 게시글 조회 키라 원문 그대로, 화면 텍스트만 번역.
    grid.innerHTML = classes.map(c => `
      <button onclick="enterClass('${(c.name||'').replace(/'/g,"\\'")}','${(c.grade||'').replace(/'/g,"\\'")}','${(c.group||'').replace(/'/g,"\\'")}','${(c.schoolName||'').replace(/'/g,"\\'")}')"
        style="background:var(--glass-strong);border:1px solid var(--border-card);border-radius:16px;padding:16px 14px;text-align:left;cursor:pointer;transition:all 0.2s;font-family:inherit;"
        onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='var(--border-card)'">
        <div style="font-weight:800;font-size:0.95rem;display:flex;align-items:center;gap:5px;"><svg width="14" height="14" style="color:var(--sub);flex-shrink:0;"><use href="#ic-board"/></svg>${(c['name'+nsfx] || c.name || '(이름없음)')}</div>
      </button>`).join('');
  } catch(e) { grid.innerHTML = `<div style="color:#ef4444;font-size:0.82rem;">오류: ${e.message}</div>`; }
}

// 학생용 카드 그리드(updateClassList)와 마스터용 카드 그리드(loadMasterClassGrid)
// 둘 다 여기로 들어온다 — 어느 쪽이든 클릭한 카드의 학교/학년/반으로 정확히
// 그 수업을 여는 게 전부라 로직을 나눌 이유가 없다.
window.enterClass = (cls, grade, group, schoolName) => {
  setHidden('f_mode','add'); setHidden('f_postId','');
  setHidden('f_grade', grade); setHidden('f_group', group); setHidden('f_class', cls);
  setHidden('f_school', schoolName);
  document.getElementById('step1').classList.add('hidden');
  document.getElementById('step2').classList.remove('hidden');
  manualRefresh();
};

export function goHome() { document.getElementById('step2').classList.add('hidden'); document.getElementById('step1').classList.remove('hidden'); document.getElementById('adminPanel').classList.add('hidden'); cancelEdit(); closeKeyboard(); window.scrollTo(0,0); }

export function navLogoClick() {
  const inBoard = !document.getElementById('step2').classList.contains('hidden');
  if (inBoard) { goHome(); } else { window.location.href = 'home.html'; }
}

// 예전엔 비밀번호("9600")를 이 페이지 소스에 그대로 넣어두고 비교했다 — 소스 보기로
// 누구나 알 수 있었다. 이제 마스터 계정(isMaster)만 쓸 수 있고, 실제 권한은
// Firestore 규칙이 확인한다.
export function toggleAdmin() { Promise.resolve().then(() => { if (!IS_MASTER) return; document.getElementById('adminPanel').classList.toggle('hidden'); if (!document.getElementById('adminPanel').classList.contains('hidden')) { loadAdminList(); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); } }); }

export async function loadMasterClassGrid() {
  const grid = document.getElementById('masterClassGrid');
  grid.innerHTML = '<div style="color:var(--sub);font-size:0.85rem;">불러오는 중...</div>';
  try {
    const snap = await getDocs(collection(db, 'classes'));
    const classes = snap.docs.map(d => d.data()).filter(c => c.status === 'ON').sort((a,b)=>(a.name||'').localeCompare(b.name||'','ko'));
    if (!classes.length) { grid.innerHTML = '<div style="color:var(--sub);font-size:0.85rem;">등록된 수업이 없습니다.</div>'; return; }
    const nsfx = langSfx(ST.currentLang);
    // 카드 클릭 시 넘기는 이름(enterClass 인자)은 게시글 조회 키라 원문 그대로, 화면 텍스트만 번역.
    grid.innerHTML = classes.map(c => `
      <button onclick="enterClass('${(c.name||'').replace(/'/g,"\\'")}','${(c.grade||'').replace(/'/g,"\\'")}','${(c.group||'').replace(/'/g,"\\'")}','${(c.schoolName||'').replace(/'/g,"\\'")}')"
        style="background:var(--glass-strong);border:1px solid var(--border-card);border-radius:16px;padding:18px 16px;text-align:left;cursor:pointer;transition:all 0.2s;font-family:inherit;"
        onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='var(--border-card)'">
        <div style="font-weight:800;font-size:0.97rem;margin-bottom:4px;display:flex;align-items:center;gap:5px;"><svg width="14" height="14" style="color:var(--sub);flex-shrink:0;"><use href="#ic-board"/></svg>${(c['name'+nsfx] || c.name || '(이름없음)')}</div>
        <div style="font-size:0.78rem;color:var(--sub);">${c.schoolName||''} ${c.grade||''}학년 ${c.group||''}반</div>
      </button>`).join('');
  } catch(e) { grid.innerHTML = `<div style="color:#ef4444;font-size:0.82rem;">오류: ${e.message}</div>`; }
}

function showSkeleton() {
  document.getElementById('display').innerHTML = Array(6).fill(`<div class="skel-card"><div class="skeleton skel-line" style="width:55%;"></div><div class="skeleton skel-line" style="width:85%;"></div><div class="skeleton skel-line" style="width:70%;"></div><div class="skeleton skel-img"></div></div>`).join('');
}

export async function manualRefresh() {
  showSkeleton();
  try {
    const classTitle = getHidden('f_class');

    // 수업 정보 조회
    // 이름이 같은 수업이 학교/학년/반 다르게 여러 개 있을 수 있어서(마스터
    // 계정은 전체를 다 보므로 특히 흔함), SESSION이 아니라 이 게시판에
    // 진입할 때(enterClass) 남겨둔 학교/학년/반으로
    // 정확히 하나만 골라야 한다 — 예전엔 마스터일 때 _classAudienceOk가
    // 무조건 true라서 후보가 여러 개 남았고, 그중 하나가 임의로 뽑히면서
    // 같은 이름의 다른 학교 게시글이 통째로 안 보이는 문제가 있었다.
    const audSchool = getHidden('f_school');
    const audGrade = getHidden('f_grade');
    const audGroup = getHidden('f_group');
    let cls = {};
    const clsSnap = await getDocs(query(collection(db, 'classes'), where('name', '==', classTitle)));
    if (!clsSnap.empty) {
      const candidates = clsSnap.docs.map(d => d.data()).filter(c => {
        if ((c.schoolName || '관산중학교') !== audSchool) return false;
        if (c.grade && c.grade !== audGrade) return false;
        if (c.group && c.group !== audGroup) return false;
        return true;
      });
      // 매칭 범위 우선순위: 반 지정 > 학년 지정 > 학교 전체
      candidates.sort((a, b) => (b.group ? 2 : b.grade ? 1 : 0) - (a.group ? 2 : a.grade ? 1 : 0));
      cls = candidates[0] || clsSnap.docs[0].data();
    }
    ST.currentBoardKey = cls.name ? classBoardKey(cls) : '';
    ST.currentClassMeta = {
      boardLayout: cls.boardLayout === 'columns' ? 'columns' : 'grid',
      columns: Array.isArray(cls.columns) ? cls.columns : [],
      // 칼럼 이름 번역(화면 표시용). 글은 한국어 칼럼 이름(columns)으로 나뉜다.
      columnsZh: Array.isArray(cls.columnsZh) ? cls.columnsZh : [],
      columnsRu: Array.isArray(cls.columnsRu) ? cls.columnsRu : [],
      columnsEn: Array.isArray(cls.columnsEn) ? cls.columnsEn : [],
    };
    setHidden('p_column', '');

    // 게시물 조회 (boardKey 없는 옛 게시글은 이름만으로 계속 노출 — 하위호환.
    // 대상(학년/반)이 바뀌어 boardKey 뒷부분만 달라진 글도 이름+학교가
    // 같으면 그대로 노출한다 — classBoardKeyBase 주석 참고)
    const boardKeyBase = cls.name ? classBoardKeyBase(cls) : '';
    const allPosts = await loadClassPosts(classTitle, ST.currentBoardKey);
    // 반별 수업: 같은 이름의 수업을 여러 반에 배정하면 boardKeyBase(이름__학교)가
    // 모두 같아서 다른 반 글까지 섞여 보였다. 이 게시판이 학년/반으로 정해져
    // 있으면, 글을 쓴 학생의 학년/반(글에 저장됨)이 맞는 글만 보여준다.
    const clsGrade = _nv(cls.grade), clsGroup = _nv(cls.group);
    const inAudience = p => (!clsGrade || _nv(p.grade) === clsGrade) && (!clsGroup || _nv(p.group) === clsGroup);
    const rawPosts = allPosts
      .filter(p => !p.deleted && (!p.boardKey || p.boardKey === ST.currentBoardKey || (boardKeyBase && p.boardKey.startsWith(boardKeyBase))))
      .filter(inAudience)
      // AI 실험실 글 중 "반별로 나누기"로 올린 글은 같은 반 학생에게만(마스터는 전부).
      .filter(p => p.aiScope !== 'class' || IS_MASTER || (_nv(p.aiGrade) === SESSION.grade && _nv(p.aiClass) === SESSION.group));
    // 클라이언트 정렬: pinned desc, createdAt desc
    rawPosts.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.createdAt > a.createdAt ? 1 : -1));

    const sfx = langSfx(ST.currentLang);
    const example = cls['ex'+sfx] || cls.ex || '';
    const desc = cls['desc'+sfx] || cls.desc || '';
    const title = cls['name'+sfx] || cls.name || classTitle;
    document.getElementById('boardTitle').innerText = title;
    document.getElementById('boardDesc').innerHTML = fmtMsg(desc);
    document.getElementById('sidebarTitle').innerText = title;
    document.getElementById('sidebarDesc').innerHTML = fmtMsg(desc);
    const wrap = document.getElementById('sidebarDescWrap');
    wrap.style.display = desc.trim() ? '' : 'none';

    // 칼럼형: 사이드바 작성 폼 자리에는 선생님 안내를 대신 보여주고(칼럼
    // 안에 안내가 끼어 방해되던 문제 해결), 실제 글쓰기 폼은 각 칼럼의 +
    // 버튼을 눌렀을 때만 그 칼럼 안으로 옮겨 붙는다(openColumnCompose).
    const isColumns = ST.currentClassMeta.boardLayout === 'columns';
    // 칼럼형일 땐 board-layout 전체를 화면 끝까지 채워서(가운데 정렬
    // max-width 해제) 선생님 안내가 들어있는 사이드바가 화면 진짜
    // 왼쪽 끝에 붙게 한다 — 자유형(메이슨리)일 땐 카드가 너무 넓어지지
    // 않도록 기존 1440px 가운데 정렬을 그대로 유지한다.
    document.querySelector('.board-layout')?.classList.toggle('col-mode', isColumns);
    document.getElementById('sidebarFormSlot').classList.toggle('hidden', isColumns);
    document.getElementById('sidebarNoticeCard').classList.toggle('hidden', !isColumns || !example.trim());
    document.getElementById('sidebarNoticeText').innerHTML = fmtMsg(example);
    // 폼은 appendChild로 위치만 옮겨다니므로(복제 아님) 현재 어디 붙어있든
    // (사이드바/대기 장소/특정 칼럼 안) 실제 노드를 그대로 찾아 옮기면 된다.
    const formCard = document.getElementById('postForm')?.closest('.form-card');
    if (formCard) {
      if (isColumns) {
        document.getElementById('composeHolder').appendChild(formCard); // 새로고침 시 열려있던 인라인 폼은 일단 접어 정리
      } else {
        document.getElementById('sidebarFormSlot').appendChild(formCard);
      }
    }
    if (isColumns) cancelEdit();
    const photoMap = await fetchPhotoMap(rawPosts.map(p => p.studentId));
    ST.currentPosts = rawPosts.map(p => ({
      ...p,
      subject: p['sub'+sfx] || p.subKo || '',
      message: p['msg'+sfx] || p.msgKo || '',
      time: p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '',
      photoUrl: photoMap[String(p.studentId)] || ''
    }));
    ST.currentExample = example;
    render(example, sortedPosts());
    if (cls.popup) showPopup(cls.popup);
  } catch(e) { console.error('manualRefresh error:', e); document.getElementById('display').innerHTML = `<div style="padding:20px;color:#ef4444;">오류: ${e.message}</div>`; }
}

export function setSort(type) { ST.currentSort = type; document.getElementById('sortNew').classList.toggle('active', type==='new'); document.getElementById('sortLike').classList.toggle('active', type==='like'); render(ST.currentExample, sortedPosts()); }
export function sortedPosts() { const p = [...ST.currentPosts]; if (ST.currentSort === 'like') p.sort((a,b) => (b.pinned?1:0)-(a.pinned?1:0) || b.likes-a.likes); return p; }

// ── 마스터 전용: 현재 보고 있는 반 게시글(+댓글)을 엑셀로 내보내기 ──
window.exportToExcel = async () => {
  // 엑셀 라이브러리(약 800KB)는 마스터가 이 단추를 누를 때만 불러온다(학생 화면에서는 받지 않는다)
  if (typeof XLSX === 'undefined') await new Promise(res => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; sc.onload = sc.onerror = res; document.head.appendChild(sc); });
  if (typeof XLSX === 'undefined') { alert('엑셀 내보내기 기능을 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침 후 다시 시도해주세요.'); return; }
  if (!ST.currentPosts.length) { alert('내보낼 게시글이 없습니다.'); return; }
  toggleLoading(true);
  try {
    const isColumns = ST.currentClassMeta.boardLayout === 'columns';
    const postRows = ST.currentPosts.map(p => ({
      번호: p.num || '',
      이름: p.name || '',
      ...(isColumns ? { 칼럼: p.column || '' } : {}),
      제목: p.subject || '',
      내용: p.message || '',
      좋아요: p.likes || 0,
      댓글수: p.commentCount || 0,
      작성일시: p.createdAt ? new Date(p.createdAt).toLocaleString('ko-KR') : '',
    }));

    // 댓글이 달린 게시글만 서브컬렉션을 조회해 댓글 시트에 같이 담는다.
    const withComments = ST.currentPosts.filter(p => (p.commentCount || 0) > 0);
    const commentGroups = await Promise.all(withComments.map(async p => {
      try {
        const snap = await getDocs(query(collection(db, 'posts', p.id, 'comments'), orderBy('createdAt', 'asc')));
        return snap.docs.map(d => {
          const c = d.data();
          return {
            게시글번호: p.num || '', 게시글작성자: p.name || '', 게시글제목: p.subject || '',
            댓글작성자: c.name ? `${c.name}(${c.num || ''})` : '',
            댓글내용: c.text || '',
            작성일시: c.createdAt?.toDate ? c.createdAt.toDate().toLocaleString('ko-KR') : '',
          };
        });
      } catch (e) { return []; } // 이 게시글 댓글만 건너뛰고 나머지는 계속 진행
    }));
    const commentRows = commentGroups.flat();

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(postRows), '게시글');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(commentRows.length ? commentRows : [{ 안내: '댓글 없음' }]), '댓글');
    const title = (document.getElementById('boardTitle')?.innerText || '게시판').trim() || '게시판';
    const safeTitle = title.replace(/[\\/:*?"<>|]/g, '_');
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    XLSX.writeFile(wb, `${safeTitle}_게시글_${dateStr}.xlsx`);
  } catch (e) {
    alert('엑셀 내보내기 중 오류: ' + e.message);
  }
  toggleLoading(false);
};
export function filterPosts() {
  const q = document.getElementById('searchInput').value.trim().toLowerCase();
  document.querySelectorAll('#display .post-card:not(.teacher-card)').forEach(card => {
    const text = (card.dataset.search || '').toLowerCase();
    card.style.display = (!q || text.includes(q)) ? '' : 'none';
  });
  layoutMasonry();
}

// ── 메이슨리: 가장 짧은 열에 카드 배치 (이빨 빠짐 없이 상단 정렬) ──
function colCountFor(w) { return w >= 1500 ? 4 : w >= 1024 ? 3 : w >= 600 ? 2 : 1; }
function layoutMasonry() {
  const display = document.getElementById('display');
  if (!display) return;
  // 칼럼형 게시판일 땐 손대면 안 된다 — 여기서 그냥 진행하면 display를
  // 통째로 비우고 카드를 메이슨리 열(.m-col)로 재배치해버려서, 창 크기를
  // 조절할 때마다(리사이즈 → scheduleRelayout) 칼럼 헤더/구조가 통째로
  // 사라지고 자유형처럼 뒤섞이는 문제가 있었다.
  if (ST.currentClassMeta.boardLayout === 'columns') { updateAllColScrollbars(); return; }
  const cards = [...display.querySelectorAll('.post-card')];
  if (!cards.length) return;
  const cols = colCountFor(display.clientWidth || window.innerWidth);
  display.innerHTML = '';
  const colEls = [];
  for (let i = 0; i < cols; i++) { const d = document.createElement('div'); d.className = 'm-col'; display.appendChild(d); colEls.push(d); }
  cards.forEach(card => {
    let m = 0;
    for (let i = 1; i < cols; i++) { if (colEls[i].offsetHeight < colEls[m].offsetHeight) m = i; }
    colEls[m].appendChild(card);
  });
}
let _relayoutT = null;
function scheduleRelayout() { clearTimeout(_relayoutT); _relayoutT = setTimeout(layoutMasonry, 120); }
window.addEventListener('resize', scheduleRelayout);

// 게시글은 누구나 쓸 수 있는 컬렉션이라, 화면에 넣기 전에 여기서 한 번 걸러낸다:
// 문서 ID에 따옴표 등이 들어 있으면(우리 코드는 그런 ID를 만들지 않는다)
// onclick="…('${id}')" 자리에서 스크립트가 돌 수 있으니 아예 안 그리고,
// 이미지는 base64 이미지/https 주소만, 숫자는 숫자로 강제한다.
// (localStorage 캐시에서 온 옛 데이터도 여기를 지나므로 같이 걸러진다.)
const _postImgs = {};
function postCardHtml(p) {
  if (!SAFE_ID.test(String(p.id))) return '';
  p = { ...p, imgs: (Array.isArray(p.imgs) ? p.imgs : []).map(safeImgUrl).filter(Boolean), likes: Number(p.likes) || 0, commentCount: Number(p.commentCount) || 0 };
  const hasLiked = localStorage.getItem('voted_'+p.id);
  const _srch = escHtml([p.subject,p.subKo,p.message,p.msgKo,p.name].filter(Boolean).join(' '));
  return `<div class="post-card ${p.pinned?'pinned-card':''}" data-id="${escHtml(p.id)}" data-search="${_srch}">
      ${p.pinned ? '<div class="pin-badge"><svg width="11" height="11"><use href="#ic-pin"/></svg> 고정</div>' : ''}
      ${p.subject ? `<div class="post-sub">${escHtml(p.subject)}</div>` : ''}
      ${p.message ? `<div class="post-msg">${fmtMsg(p.message)}</div>` : (!p.subject ? `<div class="post-msg" style="color:var(--sub);font-style:italic;">(내용 없음)</div>` : '')}
      ${buildSlider(p.imgs, p.id)}
      <div class="post-meta">
        <div class="post-meta-left">
          <div class="like-area ${hasLiked?'voted':''}" onclick="toggleLikeUI('${p.id}',this)">
            <span><svg width="14" height="14"><use href="#ic-heart"/></svg></span><span class="like-count" style="font-weight:700;">${p.likes}</span>
          </div>
          <div class="comment-btn" id="cbtn_${p.id}" onclick="toggleComments('${p.id}')">
            <svg width="14" height="14"><use href="#ic-chat"/></svg><span class="comment-count" id="ccount_${p.id}">${p.commentCount||0}</span>
          </div>
        </div>
        <div class="action-links">
          ${IS_MASTER ? `<a class="pin-link ${p.pinned?'is-pinned':''}" onclick="handlePinClick('${p.id}')">${uiText[ST.currentLang]?.pin||uiText.ko.pin}</a>` : ''}
          ${!p._readonly && String(p.studentId)===String(SESSION.id) ? `<a onclick="handleEditClick('${p.id}')">${uiText[ST.currentLang]?.edit||uiText.ko.edit}</a><a class="del-link" onclick="openDelete('${p.id}')">${uiText[ST.currentLang]?.del||uiText.ko.del}</a>` : ''}
        </div>
      </div>
      <div class="comment-panel" id="cpanel_${p.id}"></div>
      <div class="post-byline">${safePhotoUrl(p.photoUrl) ? `<img src="${escHtml(safePhotoUrl(p.photoUrl))}" style="width:18px;height:18px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:5px;">` : ''}${escHtml(p.name)}(${escHtml(p.num)}) · ${escHtml(p.time)}</div>
    </div>`;
}

// render()/renderColumnBoard()는 항상 #display.innerHTML을 통째로 다시
// 쓰는데, 칼럼형에서 학생이 "+"로 작성 폼을 어느 칼럼 안에 열어둔
// 상태라면 그 폼(#postForm)이 지금 #display의 후손이 된다 — 이 상태로
// innerHTML을 갈아치우면 폼 DOM 자체가 통째로 사라져 버려서, 그 뒤로는
// cancelEdit()/submitPost() 등 #postForm을 찾는 모든 코드가
// "Cannot read properties of null (reading 'reset')"로 죽는다.
// manualRefresh()는 render() 호출 전에 폼을 안전한 곳으로 옮겨두지만,
// setSort()/setLanguage()처럼 render()를 직접 부르는 경로는 그 안전장치를
//안 거치므로, render() 진입점 자체에서 매번 대피시킨다.
function evacuateComposeForm() {
  const display = document.getElementById('display');
  const formCard = document.getElementById('postForm')?.closest('.form-card');
  if (display && formCard && display.contains(formCard)) {
    document.getElementById('composeHolder').appendChild(formCard);
  }
}

export function render(ex, posts, isFiltered) {
  evacuateComposeForm();
  if (ST.currentClassMeta.boardLayout === 'columns') return renderColumnBoard(ex, posts, isFiltered);
  const display = document.getElementById('display');
  display.classList.remove('col-board');
  document.getElementById('teacherNotice').innerHTML = '';   // 별도 배너 미사용
  const noticeLabel = uiText[ST.currentLang]?.teacher_notice || '선생님 안내';
  let html = '';
  // 선생님 안내를 그리드 카드 1개로 편입 (다른 게시물과 동일 취급)
  if (ex && !isFiltered) {
    html += `<div class="post-card teacher-card"><div class="post-sub">${noticeLabel}</div><div class="post-msg">${fmtMsg(ex)}</div></div>`;
  }
  if (!posts.length && !(ex && !isFiltered)) {
    display.innerHTML = `<div style="text-align:center;padding:48px 0;color:var(--sub);font-size:0.92rem;">${uiText[ST.currentLang]?.noPost||uiText.ko.noPost}</div>`;
    return;
  }
  posts.forEach((p) => { html += postCardHtml(p); });
  display.innerHTML = html;
  layoutMasonry();
  // 이미지 로드되며 높이가 바뀌면 다시 배치
  display.querySelectorAll('img').forEach(img => { if (!img.complete) img.addEventListener('load', scheduleRelayout, { once: true }); });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    display.querySelectorAll('.post-card').forEach(c => c.classList.add('visible'));
  }));
}

// 패들릿식 칼럼형 게시판 — 수업이 admin에서 "칼럼형"으로 설정돼 있으면
// 자유 배치 메이슨리 대신 관리자가 정의한 칼럼(예: 과학/사회/영어)별로
// 게시글을 나눠 보여준다. 칼럼에 안 맞는(옛 자유형 시절 글이나 삭제된
// 칼럼을 참조하는) 글은 "기타" 칼럼으로 몰아서 유실 없이 보여준다.
function renderColumnBoard(ex, posts, isFiltered) {
  const display = document.getElementById('display');
  display.classList.add('col-board');
  document.getElementById('teacherNotice').innerHTML = '';
  const cols = ST.currentClassMeta.columns.length ? ST.currentClassMeta.columns : ['전체'];
  const buckets = new Map(cols.map(c => [c, []]));
  const others = [];
  posts.forEach(p => {
    if (p.column && buckets.has(p.column)) buckets.get(p.column).push(p);
    else others.push(p);
  });
  const ut = uiText[ST.currentLang] || uiText.ko;
  // 칼럼 이름은 그 언어 번역이 있으면 그걸 보여 준다(없으면 원래 이름)
  const colLabels = ST.currentClassMeta['columns' + langSfx(ST.currentLang)] || [];
  const labelOf = (name, i) => colLabels[i] || (name === '전체' && !ST.currentClassMeta.columns.length ? ut.colAll : name);
  // colId는 DOM id/onclick 인자용 — 칼럼명에 따옴표·특수문자가 있어도 안전하게
  const colHtml = (name, list, colId) => `
    <div class="col-board-col">
      <div class="col-board-header">
        <span>${escHtml(name)}</span>
        <span style="display:flex;align-items:center;gap:6px;">
          <span class="col-board-count">${list.length}</span>
          ${colId !== null ? `<button class="col-board-add" title="${escHtml(ut.colAdd)}" onclick="openColumnCompose('${colId}')">+</button>` : ''}
        </span>
      </div>
      <div class="col-scroll-wrap">
        <div class="col-board-body">
          <div class="col-compose-anchor" id="composeAnchor_${colId}"></div>
          ${list.length ? list.map(postCardHtml).join('') : `<div class="col-board-empty">${uiText[ST.currentLang]?.noPost||uiText.ko.noPost}</div>`}
        </div>
        <div class="col-scrollbar"><div class="col-scrollbar-thumb"></div></div>
      </div>
    </div>`;
  let html = cols.map((name, i) => colHtml(labelOf(name, i), buckets.get(name), String(i))).join('');
  if (others.length) html += colHtml(ut.colOther, others, null);
  display.innerHTML = html;
  display.querySelectorAll('img').forEach(img => { if (!img.complete) img.addEventListener('load', () => {}, { once: true }); });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    display.querySelectorAll('.post-card').forEach(c => c.classList.add('visible'));
  }));
  updateAllColScrollbars();
}

// 칼럼형 게시판의 "가짜" 스크롤바(.col-scrollbar-thumb) 위치·크기 계산.
// 네이티브 스크롤바를 숨기고(CSS) 이 thumb로 대신 그려서, 평소엔 완전히
// 안 보이다가 그 칼럼에 커서를 올렸을 때만(CSS :hover) 반투명하게 글
// 위에 겹쳐 뜨게 한다.
function updateColScrollbar(bodyEl) {
  const wrap = bodyEl.closest('.col-scroll-wrap');
  const thumb = wrap?.querySelector('.col-scrollbar-thumb');
  if (!thumb) return;
  const { scrollTop, scrollHeight, clientHeight } = bodyEl;
  if (scrollHeight <= clientHeight + 1) { thumb.style.display = 'none'; return; }
  thumb.style.display = '';
  const thumbHeight = Math.max(24, (clientHeight / scrollHeight) * clientHeight);
  const maxTop = clientHeight - thumbHeight;
  const top = maxTop <= 0 ? 0 : (scrollTop / (scrollHeight - clientHeight)) * maxTop;
  thumb.style.height = thumbHeight + 'px';
  thumb.style.top = top + 'px';
}
function updateAllColScrollbars() {
  document.querySelectorAll('.col-board-body').forEach(updateColScrollbar);
}
// scroll 이벤트는 버블링되지 않으므로, 매 렌더마다 각 칼럼에 리스너를
// 새로 다는 대신 캡처 단계에서 #display 하나로 위임해 잡는다.
document.getElementById('display')?.addEventListener('scroll', e => {
  if (e.target.classList?.contains('col-board-body')) updateColScrollbar(e.target);
}, true);

// 칼럼 안 + 버튼 → 그 칼럼의 앵커 자리로 실제 작성 폼(#postForm)을 그대로
// 옮겨 붙인다(복제가 아니라 DOM 이동이라 이미지 업로드·번역 등 기존 로직을
// 그대로 재사용). colId는 ST.currentClassMeta.columns의 인덱스(문자열).
window.openColumnCompose = (colId) => {
  cancelEdit();
  const colName = ST.currentClassMeta.columns[Number(colId)];
  if (colName === undefined) return;
  const anchor = document.getElementById('composeAnchor_' + colId);
  const formCard = document.getElementById('postForm').closest('.form-card');
  if (!anchor || !formCard) return;
  anchor.appendChild(formCard);
  setHidden('p_column', colName);
  document.getElementById('cancelEditBtn').classList.remove('hidden'); // 인라인 작성 취소(접기)용
  document.getElementById('p_sub').focus();
};

function buildSlider(imgs, pid) {
  if (!imgs||!imgs.length) return '';
  _postImgs[pid] = imgs;
  if (imgs.length===1) return `<div class="img-slider"><div class="slides-track"><img src="${escHtml(imgs[0])}" onclick="openModal(window._postImgs['${pid}'],0)" loading="lazy"></div></div>`;
  const slides = imgs.map((s,i)=>`<img src="${escHtml(s)}" onclick="openModal(window._postImgs['${pid}'],${i})" loading="lazy">`).join('');
  const dots = imgs.map((_,i)=>`<span class="s-dot ${i===0?'active':''}" onclick="slideTo('${pid}',${i})"></span>`).join('');
  return `<div class="img-slider" id="slider_${pid}"><div class="slides-track" id="track_${pid}">${slides}</div><button class="slider-btn slider-prev" onclick="slidePrev('${pid}',${imgs.length})">‹</button><button class="slider-btn slider-next" onclick="slideNext('${pid}',${imgs.length})">›</button><div class="slider-dots">${dots}</div></div>`;
}
window._postImgs = _postImgs;

const sliderIdx = {};
export function slideTo(id,idx) { sliderIdx[id]=idx; const t=document.getElementById('track_'+id); if(!t)return; t.style.transform=`translateX(-${idx*100}%)`; document.querySelectorAll(`#slider_${id} .s-dot`).forEach((d,i)=>d.classList.toggle('active',i===idx)); }
export function slideNext(id,len){slideTo(id,((sliderIdx[id]||0)+1)%len);}
export function slidePrev(id,len){slideTo(id,((sliderIdx[id]||0)-1+len)%len);}

let touchX = null;
document.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, {passive:true});
document.addEventListener('touchend', e => { if (touchX===null)return; const dx=e.changedTouches[0].clientX-touchX; if(Math.abs(dx)<40){touchX=null;return;} const slider=e.target.closest('.img-slider'); if(!slider){touchX=null;return;} const id=slider.id.replace('slider_',''); const track=document.getElementById('track_'+id); if(!track){touchX=null;return;} const len=track.children.length; dx<0?slideNext(id,len):slidePrev(id,len); touchX=null; }, {passive:true});

export function toggleLikeUI(id, el) {
  const hasLiked = localStorage.getItem('voted_'+id);
  const cnt = el.querySelector('.like-count');
  let cur = parseInt(cnt.innerText);
  el.classList.add('animate');
  setTimeout(() => el.classList.remove('animate'), 350);
  if (hasLiked) {
    cnt.innerText = Math.max(0, cur - 1);
    el.classList.remove('voted');
    localStorage.removeItem('voted_'+id);
    updateDoc(doc(db, 'posts', id), { likes: increment(-1), updatedAt: serverTimestamp() }).catch(e => console.error('like-:', e));
  } else {
    cnt.innerText = cur + 1;
    el.classList.add('voted');
    localStorage.setItem('voted_'+id, '1');
    updateDoc(doc(db, 'posts', id), { likes: increment(1), updatedAt: serverTimestamp() }).catch(e => console.error('like+:', e));
  }
}

// 게시판(ohdlet) — 세션·마이페이지·번역·러시아어 키보드·공용 상태. ohdlet.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { collection, query, where, getDocs, documentId, updateDoc, doc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { saveSession, loadSession, clearSession, verifyStudentAuth, authReady } from './session.js';
import { changeStudentPassword, AuthError } from './student-auth.js';
import { escHtml, safePhotoUrl } from './escape.js';
import { ST } from './ohdlet-state.js?v=202612120005';
import { getHidden } from './ohdlet-board.js?v=202612120005';
import { cancelEdit } from './ohdlet-posts.js?v=202612120005';


// ── 세션 체크 ──
const _st = loadSession();
if (!_st) { window.location.href = 'index.html'; }
// localStorage 세션은 브라우저에서 고칠 수 있다 — 실제 로그인 계정과
// 맞는지 뒤이어 확인하고, 안 맞으면 로그인 화면으로 돌려보낸다.
verifyStudentAuth(_st);
export const _nv = v => String(v||'').replace(/학년|년급|학|반|班|кл\./g,'').trim();
export const SESSION = {
  id: _st?.id || '',
  schoolName: (_st?.schoolName || '').trim(),
  grade: _nv(_st?.grade || ''),
  group: _nv(_st?.class || ''),
  name: _st?.name || '',
  num: String(_st?.number || '')
};
export const IS_MASTER = !!_st?.isMaster;
document.getElementById('exportBtn')?.classList.toggle('hidden', !IS_MASTER);
// 수업의 학교 매칭: 학교 정보 없는 기존 수업은 '관산중학교' 소속으로 간주
const _classSchoolOk = c => IS_MASTER || (c.schoolName || '관산중학교') === SESSION.schoolName;
// 배정 범위: group까지 지정하면 그 반만, grade만 지정하면 그 학년 전체, 둘 다 없으면 학교 전체
export function _classAudienceOk(c) {
  if (IS_MASTER) return true;
  if (!_classSchoolOk(c)) return false;
  if (!c.grade) return true;
  if (c.grade !== SESSION.grade) return false;
  if (!c.group) return true;
  return c.group === SESSION.group;
}
// 게시글 작성자들의 프로필 사진을 한 번에 조회 (studentId → photoUrl).
// 사진은 거의 안 바뀌므로 localStorage에 캐싱해서, 새로고침할 때마다
// 같은 학생 사진을 또 읽지 않게 한다 — 캐시에 없거나 만료된(하루 지난)
// ID만 10명씩 묶어서(문서ID 'in' 쿼리 한도) Firestore에서 조회한다.
const PHOTO_CACHE_KEY = 'ohdlet_photo_cache_v1';
const PHOTO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
function loadPhotoCache() {
  try { return JSON.parse(localStorage.getItem(PHOTO_CACHE_KEY) || '{}'); } catch { return {}; }
}
function savePhotoCache(cache) {
  try { localStorage.setItem(PHOTO_CACHE_KEY, JSON.stringify(cache)); } catch { /* 저장 공간 부족 등은 무시 — 캐싱 없이도 정상 동작 */ }
}
export async function fetchPhotoMap(studentIds) {
  const cache = loadPhotoCache();
  const now = Date.now();
  const ids = [...new Set(studentIds.filter(Boolean).map(String))];
  const map = {};
  const toFetch = [];
  ids.forEach(id => {
    const entry = cache[id];
    if (entry && (now - entry.t) < PHOTO_CACHE_TTL_MS) {
      if (entry.u) map[id] = entry.u;
    } else {
      toFetch.push(id);
    }
  });
  let dirty = false;
  for (let i = 0; i < toFetch.length; i += 10) {
    const batch = toFetch.slice(i, i + 10);
    // students는 본인·관리자만 읽을 수 있게 잠갔다(학생 명단·사진 보호) — 다른
    // 학생 사진 조회가 거부되면 이니셜로 대신 보여주고, 게시판 로딩은 계속한다.
    // (게시글 작성자 사진은 글에 저장된 photoUrl로 따로 보인다.)
    let snap;
    try { snap = await getDocs(query(collection(db, 'students'), where(documentId(), 'in', batch))); }
    catch (e) { batch.forEach(id => { cache[id] = { u: null, t: now }; }); dirty = true; continue; }
    const found = new Set();
    snap.docs.forEach(d => {
      const u = d.data().photoUrl || null;
      found.add(d.id);
      cache[d.id] = { u, t: now };
      if (u) map[d.id] = u;
    });
    batch.forEach(id => { if (!found.has(id)) cache[id] = { u: null, t: now }; });
    dirty = true;
  }
  if (dirty) savePhotoCache(cache);
  return map;
}

// 게시글 목록 캐시 — 액션(글쓰기/삭제/댓글/좋아요/새로고침버튼/언어전환/
// 수업입장) 하나마다 그 반 게시글 전체를 매번 다시 읽던 걸(활발한 수업
// 시간대에 읽기가 크게 증폭되는 원인으로 확인됨) localStorage 캐시 +
// 증분 조회로 바꾼다. 이 반을 이 브라우저에서 처음 보면(캐시 없음)
// 지금처럼 전체를 한 번 읽고, 그 다음부턴 "마지막으로 본 시점 이후
// updatedAt이 바뀐 글"만 읽어서 캐시에 합친다 — 새 글/수정/삭제표시/
// 좋아요/댓글수 변경 전부 posts 문서 쓰기마다 updatedAt을 같이 찍어서
// 이 증분 조회에 걸리게 해뒀다.
//
// classTitle == 이랑 updatedAt > 를 같이 쓰는 쿼리라 Firestore 복합
// 인덱스(posts: classTitle Asc + updatedAt Asc)가 필요하다. 인덱스가
// 아직 없거나 어떤 이유로든 증분 조회가 실패하면 예외 없이 전체
// 재조회로 대체한다 — 이 캐싱은 어디까지나 최적화일 뿐, 실패해도
// 게시판은 그대로 떠야 한다.
function postsCacheKey(boardKey) { return 'ohdlet_posts_v1__' + encodeURIComponent(boardKey || ''); }
function loadPostsCache(boardKey) {
  try {
    const parsed = JSON.parse(localStorage.getItem(postsCacheKey(boardKey)) || 'null');
    if (!parsed || typeof parsed.lastSync !== 'number' || !parsed.posts) return null;
    return parsed;
  } catch { return null; }
}
function savePostsCache(boardKey, cache) {
  try { localStorage.setItem(postsCacheKey(boardKey), JSON.stringify(cache)); }
  catch { /* 이미지 포함 글이 많아 저장 공간이 부족한 경우 등은 무시 — 캐싱 없이도 정상 동작 */ }
}
function mapPostDoc(d) {
  const raw = d.data();
  return {
    ...raw,
    id: d.id,
    imgs: Array.isArray(raw.imgs) ? raw.imgs : [],
    likes: Number(raw.likes) || 0,
    commentCount: Number(raw.commentCount) || 0,
    createdAt: raw.createdAt?.toDate?.()?.toISOString() || '',
    updatedAt: raw.updatedAt?.toDate?.()?.toISOString() || '',
  };
}
function docWatermark(d) {
  const raw = d.data();
  return raw.updatedAt?.toMillis?.() ?? raw.createdAt?.toMillis?.() ?? 0;
}
export async function loadClassPosts(classTitle, boardKey) {
  // 게시글은 로그인한 학생만 읽을 수 있다 — 로그인 복원을 기다린 뒤 읽는다.
  await authReady();
  const cacheKey = boardKey || ('classTitle:' + classTitle);
  const cache = loadPostsCache(cacheKey);
  if (cache) {
    try {
      const incSnap = await getDocs(query(
        collection(db, 'posts'),
        where('classTitle', '==', classTitle),
        where('updatedAt', '>', new Date(cache.lastSync))
      ));
      let watermark = cache.lastSync;
      incSnap.docs.forEach(d => {
        cache.posts[d.id] = mapPostDoc(d);
        const ts = docWatermark(d);
        if (ts > watermark) watermark = ts;
      });
      cache.lastSync = watermark;
      savePostsCache(cacheKey, cache);
      return Object.values(cache.posts);
    } catch (e) {
      // 인덱스 없음 등 — 아래에서 전체 재조회로 대체
    }
  }
  const fullSnap = await getDocs(query(collection(db, 'posts'), where('classTitle', '==', classTitle)));
  const postsMap = {};
  let watermark = 0;
  fullSnap.docs.forEach(d => {
    postsMap[d.id] = mapPostDoc(d);
    const ts = docWatermark(d);
    if (ts > watermark) watermark = ts;
  });
  savePostsCache(cacheKey, { lastSync: watermark || Date.now(), posts: postsMap });
  return Object.values(postsMap);
}

export function classBoardKey(c) {
  const g = c.grade || '', grp = c.group || '';
  return `${c.name||''}__${c.schoolName||''}${g?('__g'+g):''}${grp?('__c'+grp):''}`;
}
// classBoardKey()의 "이름__학교" 부분만 — 선생님이 나중에 그 수업의
// 대상(학년/반)을 바꾸면 새 글의 boardKey가 달라지는데, 예전 글은 옛
// boardKey 그대로라서 정확히 일치 비교만 하면 대상을 바꾸는 순간 기존
// 글이 전부 안 보이게 된다. 학교까지만 같으면 같은 게시판으로 본다
// (마스터 계정이 같은 이름의 다른 학교 수업을 볼 때 글이 섞이는 것만
// 막으면 되고, 학년/반 변경까지 엄격히 구분할 필요는 없다).
export function classBoardKeyBase(c) { return `${c.name||''}__${c.schoolName||''}`; }
export let _mpStudent = { ..._st };

// ── 네비 아바타 ──
function renderAvatar(el, s) {
  if (safePhotoUrl(s.photoUrl)) { el.innerHTML = `<img src="${escHtml(safePhotoUrl(s.photoUrl))}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`; }
  else { el.innerText = (s.name||'?')[0]; }
}
renderAvatar(document.getElementById('navAvatar'), _mpStudent);
document.getElementById('navUserName').innerText = _mpStudent.name || '';

// ── 드롭다운 ──
window.toggleUserMenu = () => { document.getElementById('userDropdown').classList.toggle('hidden'); };
document.addEventListener('click', e => {
  const nu = document.getElementById('navUser');
  if (nu && !nu.contains(e.target)) document.getElementById('userDropdown').classList.add('hidden');
});
window.logout = () => { clearSession(); window.location.href = 'index.html'; };

// ── 마이페이지 ──
let _mpPhotoB64 = null;
window.openMyPage = () => {
  document.getElementById('userDropdown').classList.add('hidden');
  _mpPhotoB64 = null;
  const prev = document.getElementById('mpPhotoPreview');
  if (safePhotoUrl(_mpStudent.photoUrl)) { prev.innerHTML = `<img src="${escHtml(safePhotoUrl(_mpStudent.photoUrl))}">`; }
  else { prev.innerText = (_mpStudent.name||'?')[0]; }
  ['mpCurPw','mpNewPw','mpNewPw2'].forEach(id => document.getElementById(id).value = '');
  const msg = document.getElementById('mpMsg'); msg.innerText = ''; msg.className = 'modal-msg';
  document.getElementById('myPageOverlay').classList.remove('hidden');
};
window.closeMyPage = () => { document.getElementById('myPageOverlay').classList.add('hidden'); };
window.onPhotoChange = (input) => {
  if (!input.files || !input.files[0]) return;
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const MAX = 200; let w = img.width, h = img.height;
      if (w > h) { if (w > MAX) { h = Math.round(h*MAX/w); w = MAX; } }
      else { if (h > MAX) { w = Math.round(w*MAX/h); h = MAX; } }
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      _mpPhotoB64 = canvas.toDataURL('image/jpeg', 0.8);
      document.getElementById('mpPhotoPreview').innerHTML = `<img src="${_mpPhotoB64}">`;
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(input.files[0]);
};
window.saveMyPage = async () => {
  const msgEl = document.getElementById('mpMsg');
  msgEl.className = 'modal-msg'; msgEl.innerText = '';
  const curPw = document.getElementById('mpCurPw').value;
  const newPw = document.getElementById('mpNewPw').value;
  const newPw2 = document.getElementById('mpNewPw2').value;
  const updates = {};
  if (_mpPhotoB64) updates.photoUrl = _mpPhotoB64;
  const _t = uiText[ST.currentLang] || uiText.ko;
  let pwChange = false;
  if (newPw || curPw) {
    if (!curPw) { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpErrCur; return; }
    if (newPw.length < 4) { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpErrShort; return; }
    if (newPw !== newPw2) { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpErrMatch; return; }
    pwChange = true;
  }
  if (!Object.keys(updates).length && !pwChange) { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpErrCur; return; }
  const saveBtn = document.getElementById('mpSaveBtn'); saveBtn.disabled = true;
  try {
    if (pwChange) {
      try { await changeStudentPassword(_mpStudent.id, curPw, newPw); }
      catch (ae) {
        if (ae instanceof AuthError && ae.code === 'wrong-password') { msgEl.className='modal-msg err'; msgEl.innerText=_t.mpErrCur; saveBtn.disabled=false; return; }
        throw ae;
      }
    }
    if (Object.keys(updates).length) await updateDoc(doc(db, 'students', _mpStudent.id), updates);
    Object.assign(_mpStudent, updates);
    saveSession(_mpStudent);
    renderAvatar(document.getElementById('navAvatar'), _mpStudent);
    // 방금 바꾼 내 사진은 캐시 만료(24시간)를 기다리지 않고 바로 반영 —
    // 안 그러면 내가 쓴 글에서 내 사진이 옛날 캐시로 하루 동안 안 바뀐 것처럼 보인다.
    if (updates.photoUrl) {
      const cache = loadPhotoCache();
      cache[String(_mpStudent.id)] = { u: updates.photoUrl, t: Date.now() };
      savePhotoCache(cache);
    }
    msgEl.className='modal-msg ok'; msgEl.innerText=_t.mpOk;
    setTimeout(() => closeMyPage(), 1300);
  } catch(e) { msgEl.className='modal-msg err'; msgEl.innerText=e.message; }
  saveBtn.disabled = false;
};

// ── 상태 ──
// 글 작성창에서 Enter로 텍스트를 줄바꿈하려다 실수로 폼 자체가 다시
// 제출되는 경우(브라우저는 disabled 안 된 다른 필드에서의 Enter도
// form submit으로 취급할 수 있음), submitPost()가 동시에 두 번 겹쳐
// 돌면서 그 사이 manualRefresh()가 서로 꼬여 #postForm이 일시적으로
// 못 찾아지는 크래시(Cannot read properties of null (reading 'closest'))
// 로 이어질 수 있었다. 이 플래그로 중복 실행 자체를 막는다.
let pwResolveCallback = null;
let modalImgList = [];
let modalImgIndex = 0;

export const uiText = {
  ko: {
    opt:"수업을 선택하세요", classLabel:"수업 선택", enter:"입장하기", submit:"게시물 등록", edit_finish:"수정 완료", teacher_notice:"선생님 안내",
    refresh:"↻ 새로고침", refreshMob:"새로고침", backHome:"← 처음으로", search:"검색...", sortNew:"최신순", sortLike:"인기순",
    uploadLabel:"이미지 첨부 (클릭 또는 Ctrl+V, 최대 4장)", cancelEdit:"수정 취소", adminBtn:"관리",
    noPost:"게시물이 없습니다.", pin:"핀", edit:"수정", del:"삭제",
    adminTitle:"수업 관리", admName:"수업명", admDesc:"설명", admEx:"선생님 안내", admPopup:"공지 팝업",
    admNamePh:"수업명", admDescPh:"수업 상세 설명", admExPh:"게시판 최상단 고정 안내", admPopupPh:"입장 시 팝업 (비워두면 미표시)",
    admSave:"저장", admCancel:"취소", admPw:"관리자 비밀번호", admSaved:"저장되었습니다.", admDelConfirm:"삭제하시겠습니까?",
    noticePw:"비밀번호", noticePwPh:"비밀번호 입력", noticeOk:"확인", noticeCancel:"취소", noticeTitle:"공지사항",
    mypage:"마이페이지", logout:"로그아웃",
    mpTitle:"마이페이지", mpPhotoBtn:"사진 변경", mpPwLabel:"비밀번호 변경", mpCurPw:"현재 비밀번호", mpNewPw:"새 비밀번호 (4자 이상)", mpNewPw2:"새 비밀번호 확인", mpSave:"저장",
    mpErrCur:"현재 비밀번호가 맞지 않습니다.", mpErrShort:"새 비밀번호는 4자 이상이어야 합니다.", mpErrMatch:"새 비밀번호가 일치하지 않습니다.", mpOk:"저장되었습니다.",
    brand:"정보 게시판", classDesc:"수업 설명", colAdd:"이 칼럼에 글쓰기", colAll:"전체", colOther:"기타", numPh:"번호", namePh:"이름", pwPh:"비번", subPh:"제목", msgPh:"내용", backMob:"← 뒤로", darkMode:"다크모드",
  },
  zh: {
    opt:"请选择课程", classLabel:"选择课程", enter:"进入", submit:"发布", edit_finish:"完成修改", teacher_notice:"老师须知",
    refresh:"↻ 刷新", refreshMob:"刷新", backHome:"← 返回", search:"搜索...", sortNew:"最新", sortLike:"热门",
    uploadLabel:"附加图片 (点击或 Ctrl+V，最多4张)", cancelEdit:"取消修改", adminBtn:"管理",
    noPost:"没有帖子。", pin:"置顶", edit:"修改", del:"删除",
    adminTitle:"课程管理", admName:"课程名", admDesc:"描述", admEx:"老师须知", admPopup:"公告弹窗",
    admNamePh:"课程名称", admDescPh:"课程详细描述", admExPh:"固定在顶部的提示", admPopupPh:"进入时弹窗（空则不显示）",
    admSave:"保存", admCancel:"取消", admPw:"管理员密码", admSaved:"已保存。", admDelConfirm:"确定删除吗？",
    noticePw:"密码", noticePwPh:"输入密码", noticeOk:"确认", noticeCancel:"取消", noticeTitle:"公告",
    mypage:"我的页面", logout:"退出",
    mpTitle:"我的页面", mpPhotoBtn:"更换照片", mpPwLabel:"修改密码", mpCurPw:"当前密码", mpNewPw:"新密码 (至少4位)", mpNewPw2:"确认新密码", mpSave:"保存",
    mpErrCur:"当前密码不正确。", mpErrShort:"新密码至少需要4位。", mpErrMatch:"两次输入的新密码不一致。", mpOk:"已保存。",
    brand:"信息公告板", classDesc:"课程说明", colAdd:"在此栏发帖", colAll:"全部", colOther:"其他", numPh:"学号", namePh:"姓名", pwPh:"密码", subPh:"标题", msgPh:"内容", backMob:"← 返回", darkMode:"深色模式",
  },
  ru: {
    opt:"Выберите урок", classLabel:"Выбор урока", enter:"Войти", submit:"Опубликовать", edit_finish:"Изм.завершено", teacher_notice:"Заметка учителя",
    refresh:"↻ Обновить", refreshMob:"Обновить", backHome:"← Назад", search:"Поиск...", sortNew:"Новые", sortLike:"Популярные",
    uploadLabel:"Прикрепить фото (клик или Ctrl+V, макс. 4)", cancelEdit:"Отмена", adminBtn:"Управление",
    noPost:"Нет записей.", pin:"Закреп", edit:"Ред.", del:"Удал.",
    adminTitle:"Управление уроком", admName:"Название", admDesc:"Описание", admEx:"Заметка учителя", admPopup:"Всплывающее окно",
    admNamePh:"Название урока", admDescPh:"Описание урока", admExPh:"Закреплённое объявление", admPopupPh:"Всплывающее окно при входе",
    admSave:"Сохранить", admCancel:"Отмена", admPw:"Пароль администратора", admSaved:"Сохранено.", admDelConfirm:"Удалить?",
    noticePw:"Пароль", noticePwPh:"Введите пароль", noticeOk:"OK", noticeCancel:"Отмена", noticeTitle:"Объявление",
    mypage:"Профиль", logout:"Выйти",
    mpTitle:"Профиль", mpPhotoBtn:"Сменить фото", mpPwLabel:"Сменить пароль", mpCurPw:"Текущий пароль", mpNewPw:"Новый пароль (мин. 4)", mpNewPw2:"Подтвердить пароль", mpSave:"Сохранить",
    mpErrCur:"Неверный текущий пароль.", mpErrShort:"Новый пароль должен быть не менее 4 символов.", mpErrMatch:"Пароли не совпадают.", mpOk:"Сохранено.",
    brand:"Доска объявлений", classDesc:"Описание урока", colAdd:"Написать в эту колонку", colAll:"Все", colOther:"Другое", numPh:"Номер", namePh:"Имя", pwPh:"Пароль", subPh:"Заголовок", msgPh:"Текст", backMob:"← Назад", darkMode:"Тёмная тема",
  },
  en: {
    opt:"Select class", classLabel:"Select Class", enter:"Enter", submit:"Post", edit_finish:"Save edit", teacher_notice:"Teacher's Note",
    refresh:"↻ Refresh", refreshMob:"Refresh", backHome:"← Back", search:"Search...", sortNew:"Newest", sortLike:"Popular",
    uploadLabel:"Attach image (click or Ctrl+V, max 4)", cancelEdit:"Cancel edit", adminBtn:"Admin",
    noPost:"No posts.", pin:"Pin", edit:"Edit", del:"Del",
    adminTitle:"Class Management", admName:"Class name", admDesc:"Description", admEx:"Teacher's Note", admPopup:"Notice popup",
    admNamePh:"Class name", admDescPh:"Class description", admExPh:"Fixed notice at top", admPopupPh:"Popup on entry (empty = hidden)",
    admSave:"Save", admCancel:"Cancel", admPw:"Admin password", admSaved:"Saved.", admDelConfirm:"Delete this?",
    noticePw:"Password", noticePwPh:"Enter password", noticeOk:"OK", noticeCancel:"Cancel", noticeTitle:"Notice",
    mypage:"My Page", logout:"Logout",
    mpTitle:"My Page", mpPhotoBtn:"Change Photo", mpPwLabel:"Change Password", mpCurPw:"Current password", mpNewPw:"New password (min. 4)", mpNewPw2:"Confirm new password", mpSave:"Save",
    mpErrCur:"Current password is incorrect.", mpErrShort:"New password must be at least 4 characters.", mpErrMatch:"Passwords do not match.", mpOk:"Saved.",
    brand:"Info Board", classDesc:"Class description", colAdd:"Write in this column", colAll:"All", colOther:"Other", numPh:"No.", namePh:"Name", pwPh:"Password", subPh:"Title", msgPh:"Message", backMob:"← Back", darkMode:"Dark mode",
  }
};

// ── 번역 ──
async function deepl(texts, targetLang, sourceLang = 'ko') {
  const res = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts, targetLang, sourceLang })
  });
  const data = await res.json();
  if (!res.ok || data.error || !data.translations) throw new Error(data.error || data.message || `HTTP ${res.status}`);
  return data.translations.map(t => t.text);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// 학생 여러 명이 동시에 글을 올리면 DeepL 무료 플랜에 순간적으로 요청이
// 몰려 429/타임아웃이 날 수 있다. 실패한 언어만 한두 번 짧게 재시도한다.
async function deeplWithRetry(texts, targetLang, sourceLang, retries = 2) {
  for (let attempt = 0; ; attempt++) {
    try { return await deepl(texts, targetLang, sourceLang); }
    catch (e) {
      if (attempt >= retries) throw e;
      await sleep(300 * (attempt + 1) + Math.random() * 200);
    }
  }
}

// srcLang: 원문 언어 ('ko'|'zh'|'ru'|'en'), sub/msg: 원문
// 반환: { subKo, msgKo, subZh, msgZh, subRu, msgRu, subEn, msgEn }
export async function translatePostAll(sub, msg, srcLang) {
  const sl = srcLang === 'zh' ? 'zh-cn' : srcLang;
  const targets = ['ko','zh-cn','ru','en'].filter(t => t !== sl);
  // 동시에 3개를 한꺼번에 쏘지 않고 살짝 시간차를 둬서 순간 동시요청 수를 낮춘다.
  // Promise.all이 아니라 allSettled를 써서, 한 언어가 실패해도 나머지 성공한
  // 번역까지 같이 버려지지 않게 한다.
  const settled = await Promise.allSettled(
    targets.map((tl, i) => sleep(i * 150).then(() => deeplWithRetry([sub, msg], tl, sl)))
  );
  const map = {};
  targets.forEach((tl, i) => { if (settled[i].status === 'fulfilled') map[tl] = settled[i].value; });
  const g = (tl) => map[tl] || (sl === tl ? [sub, msg] : ['', '']);
  return {
    subKo: srcLang === 'ko' ? sub : (g('ko')[0] || ''),
    msgKo: srcLang === 'ko' ? msg : (g('ko')[1] || ''),
    subZh: srcLang === 'zh' ? sub : (g('zh-cn')[0] || ''),
    msgZh: srcLang === 'zh' ? msg : (g('zh-cn')[1] || ''),
    subRu: srcLang === 'ru' ? sub : (g('ru')[0] || ''),
    msgRu: srcLang === 'ru' ? msg : (g('ru')[1] || ''),
    subEn: srcLang === 'en' ? sub : (g('en')[0] || ''),
    msgEn: srcLang === 'en' ? msg : (g('en')[1] || ''),
  };
}

export function langSfx(l) { return ({ko:'Ko',zh:'Zh',ru:'Ru',en:'En'})[l] || 'Ko'; }

// ── 러시아어 가상키보드 ──
const RU_ROWS = [
  ['й','ц','у','к','е','н','г','ш','щ','з','х','ъ'],
  ['ф','ы','в','а','п','р','о','л','д','ж','э'],
  ['shift','я','ч','с','м','и','т','ь','б','ю','⌫'],
  ['space','enter'],
];
let kbShift = false;
let kbTarget = null;

export function buildKeyboard() {
  const wrap = document.getElementById('kbRows');
  wrap.innerHTML = RU_ROWS.map(row => {
    const keys = row.map(k => {
      if (k === 'shift') return `<button class="kb-key wide" id="kb-shift" onmousedown="event.preventDefault()" onclick="toggleShift()">⇧ Shift</button>`;
      if (k === '⌫')    return `<button class="kb-key wide" onmousedown="event.preventDefault()" onclick="kbBackspace()">⌫</button>`;
      if (k === 'space') return `<button class="kb-key space" onmousedown="event.preventDefault()" onclick="kbInsert(' ')">Space</button>`;
      if (k === 'enter') return `<button class="kb-key wide" onmousedown="event.preventDefault()" onclick="kbInsert('\\n')">↵</button>`;
      return `<button class="kb-key" onmousedown="event.preventDefault()" onclick="kbInsert('${k}')">${k}</button>`;
    }).join('');
    return `<div class="kb-row">${keys}</div>`;
  }).join('');
}

export function toggleShift() {
  kbShift = !kbShift;
  document.getElementById('kb-shift')?.classList.toggle('shift-active', kbShift);
  document.querySelectorAll('.kb-key:not(.wide)').forEach(btn => {
    const ch = btn.innerText;
    if (ch.length === 1) btn.innerText = kbShift ? ch.toUpperCase() : ch.toLowerCase();
  });
}

export function kbInsert(ch) {
  if (!kbTarget) return;
  const val = kbShift && ch.length === 1 ? ch.toUpperCase() : ch;
  const start = kbTarget.selectionStart;
  const end = kbTarget.selectionEnd;
  kbTarget.value = kbTarget.value.slice(0, start) + val + kbTarget.value.slice(end);
  kbTarget.selectionStart = kbTarget.selectionEnd = start + val.length;
  kbTarget.dispatchEvent(new Event('input'));
  if (kbShift && ch.length === 1) toggleShift();
}

export function kbBackspace() {
  if (!kbTarget) return;
  const start = kbTarget.selectionStart;
  const end = kbTarget.selectionEnd;
  if (start === end && start > 0) {
    kbTarget.value = kbTarget.value.slice(0, start - 1) + kbTarget.value.slice(start);
    kbTarget.selectionStart = kbTarget.selectionEnd = start - 1;
  } else if (start !== end) {
    kbTarget.value = kbTarget.value.slice(0, start) + kbTarget.value.slice(end);
    kbTarget.selectionStart = kbTarget.selectionEnd = start;
  }
  kbTarget.dispatchEvent(new Event('input'));
}

function openKeyboard(el) {
  if (window.innerWidth < 768) return;
  kbTarget = el;
  document.getElementById('ruKeyboard').classList.add('show');
}

export function closeKeyboard() {
  document.getElementById('ruKeyboard').classList.remove('show');
  kbTarget = null;
}

export function bindKeyboardTargets() {
  document.querySelectorAll('.ru-target').forEach(el => {
    el.addEventListener('focus', () => { if (ST.currentLang === 'ru') openKeyboard(el); });
  });
}

// ── 비번 모달 ──
function askPassword(label) {
  return new Promise(resolve => {
    pwResolveCallback = resolve;
    document.getElementById('pwLabel').innerText = label || '비밀번호';
    document.getElementById('pwInput').value = '';
    document.getElementById('pwOverlay').classList.add('show');
    setTimeout(() => document.getElementById('pwInput').focus(), 100);
  });
}
export function pwConfirm() { const v = document.getElementById('pwInput').value; document.getElementById('pwOverlay').classList.remove('show'); if (pwResolveCallback) { pwResolveCallback(v); pwResolveCallback = null; } }
export function pwCancel() { document.getElementById('pwOverlay').classList.remove('show'); if (pwResolveCallback) { pwResolveCallback(null); pwResolveCallback = null; } }

// ── 다크모드 ──
export function toggleDark() { document.body.classList.toggle('dark'); localStorage.setItem('dark', document.body.classList.contains('dark') ? '1' : '0'); }
if (localStorage.getItem('dark') === '1') document.body.classList.add('dark');
// kaká 색은 html data-theme 를 따른다 — 어두운 모드 단추(body.dark)와 맞춘다
{ const html = document.documentElement, syncDark = () => { if (document.body.classList.contains('dark')) html.dataset.theme = 'dark'; else if (localStorage.getItem('dark') === '0') html.dataset.theme = 'light'; else delete html.dataset.theme; };
  new MutationObserver(syncDark).observe(document.body, { attributes: true, attributeFilter: ['class'] }); syncDark(); }

// ── 모바일 메뉴 ──
export function toggleMobileMenu() { document.getElementById('mobileMenu').classList.toggle('open'); }
export function closeMobileMenu() { document.getElementById('mobileMenu').classList.remove('open'); }

// ── 로딩 ──
export function toggleLoading(show) { document.getElementById('loadingOverlay').style.display = show ? 'flex' : 'none'; }

// ── 이미지 모달 ──
export function openModal(imgs, idx) { modalImgList = imgs; modalImgIndex = idx; document.getElementById('modalImg').src = imgs[idx]; document.getElementById('modalPrev').style.display = imgs.length > 1 ? 'flex' : 'none'; document.getElementById('modalNext').style.display = imgs.length > 1 ? 'flex' : 'none'; document.getElementById('imageModal').style.display = 'flex'; }
export function handleModalClick(e) { if (e.target === document.getElementById('imageModal')) closeModal(); }
export function closeModal() { document.getElementById('imageModal').style.display = 'none'; }
export function modalNav(dir) { modalImgIndex = (modalImgIndex + dir + modalImgList.length) % modalImgList.length; document.getElementById('modalImg').src = modalImgList[modalImgIndex]; }
document.addEventListener('keydown', e => {
  if (document.getElementById('imageModal').style.display === 'flex') { if (e.key === 'ArrowLeft') modalNav(-1); if (e.key === 'ArrowRight') modalNav(1); if (e.key === 'Escape') closeModal(); }
  if (document.getElementById('pwOverlay').classList.contains('show') && e.key === 'Escape') pwCancel();
});

// ── 공지 팝업 ──
export function showPopup(msg) { if (!msg) return; const key = 'popup_' + getHidden('f_class'); if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); document.getElementById('popupMsg').innerText = msg; document.getElementById('popupOverlay').classList.add('show'); }
export function closePopup() { document.getElementById('popupOverlay').classList.remove('show'); }

// ── 포맷 ──

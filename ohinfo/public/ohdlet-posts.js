// 게시판(ohdlet) — 글쓰기·댓글·좋아요·사진. ohdlet.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { collection, query, where, orderBy, getDocs, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, increment } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { escHtml, safePhotoUrl, SAFE_ID } from './escape.js';
import { ST } from './ohdlet-state.js?v=202612120005';
import { IS_MASTER, SESSION, _classAudienceOk, _mpStudent, bindKeyboardTargets, buildKeyboard, fetchPhotoMap, langSfx, toggleLoading, translatePostAll, uiText } from './ohdlet-core.js?v=202612120005';
import { getHidden, loadMasterClassGrid, manualRefresh, render, setHidden, setLanguage, sortedPosts, updateClassList } from './ohdlet-board.js?v=202612120005';

// ── 댓글 ──
const _commentsCache = {}; // postId → 댓글 배열(펼친 적 있으면 캐시, 새로고침 없이 다시 펼칠 때 재사용)

function renderCommentList(postId, comments, photoMap) {
  const listHtml = comments.length ? comments.map(c => {
    const photo = safePhotoUrl(photoMap[String(c.studentId)]);
    const isMine = String(c.studentId) === String(SESSION.id);
    return `<div class="comment-item">
      <div class="comment-avatar">${photo ? `<img src="${escHtml(photo)}">` : escHtml((c.name||'?')[0])}</div>
      <div class="comment-body">
        <div class="comment-byline">${escHtml(c.name||'')}<span class="num"> (${escHtml(c.num||'')})</span>${isMine ? `<span class="comment-del" onclick="deleteComment('${postId}','${c.id}')">삭제</span>` : ''}</div>
        <div class="comment-text">${escHtml(c.text)}</div>
        <div class="comment-time">${c.createdAt?.toDate ? c.createdAt.toDate().toLocaleString() : ''}</div>
      </div>
    </div>`;
  }).join('') : `<div class="comment-empty">아직 댓글이 없습니다.</div>`;
  return `
    <div class="comment-list" id="clist_${postId}">${listHtml}</div>
    <div class="comment-form">
      <input class="comment-input" id="cinput_${postId}" placeholder="댓글을 입력하세요..." maxlength="500" onkeydown="if(event.key==='Enter')submitComment('${postId}')">
      <button class="comment-send" onclick="submitComment('${postId}')"><svg width="15" height="15"><use href="#ic-send"/></svg></button>
    </div>`;
}

window.toggleComments = async (postId) => {
  const panel = document.getElementById('cpanel_' + postId);
  const btn = document.getElementById('cbtn_' + postId);
  if (!panel) return;
  const opening = !panel.classList.contains('open');
  panel.classList.toggle('open', opening);
  btn?.classList.toggle('open', opening);
  if (!opening) return;
  if (_commentsCache[postId]) { panel.innerHTML = renderCommentList(postId, _commentsCache[postId].comments, _commentsCache[postId].photoMap); return; }
  panel.innerHTML = `<div class="comment-empty">불러오는 중...</div>`;
  try {
    const snap = await getDocs(query(collection(db, 'posts', postId, 'comments'), orderBy('createdAt', 'asc')));
    const comments = snap.docs.filter(d => SAFE_ID.test(d.id)).map(d => ({ id: d.id, ...d.data() }));
    const photoMap = await fetchPhotoMap(comments.map(c => c.studentId));
    _commentsCache[postId] = { comments, photoMap };
    panel.innerHTML = renderCommentList(postId, comments, photoMap);
  } catch (e) {
    panel.innerHTML = `<div class="comment-empty" style="color:#ef4444;">오류: ${escHtml(e.message)}</div>`;
  }
};

window.submitComment = async (postId) => {
  const input = document.getElementById('cinput_' + postId);
  const text = (input?.value || '').trim();
  if (!text) return;
  input.disabled = true;
  try {
    const comment = { studentId: SESSION.id, name: SESSION.name, num: SESSION.num, text, createdAt: serverTimestamp() };
    const ref = await addDoc(collection(db, 'posts', postId, 'comments'), comment);
    await updateDoc(doc(db, 'posts', postId), { commentCount: increment(1), updatedAt: serverTimestamp() });
    // 서버 타임스탬프가 아직 반영 안 된 값이지만(클라 로컬 시간으로 즉시 표시),
    // 다음에 패널을 다시 열면 실제 저장된 값으로 다시 불러온다.
    const local = { ...comment, id: ref.id, createdAt: { toDate: () => new Date() } };
    const cache = _commentsCache[postId] || { comments: [], photoMap: {} };
    cache.comments.push(local);
    cache.photoMap[String(SESSION.id)] = _mpStudent.photoUrl || '';
    _commentsCache[postId] = cache;
    const panel = document.getElementById('cpanel_' + postId);
    if (panel) panel.innerHTML = renderCommentList(postId, cache.comments, cache.photoMap);
    const countEl = document.getElementById('ccount_' + postId);
    if (countEl) countEl.innerText = String((parseInt(countEl.innerText) || 0) + 1);
    document.getElementById('cinput_' + postId)?.focus(); // renderCommentList가 새 input을 그려서 빈 채로 이미 활성화돼 있다
  } catch (e) {
    alert('댓글 등록 오류: ' + e.message);
    input.disabled = false;
  }
};

window.deleteComment = async (postId, commentId) => {
  if (!confirm('댓글을 삭제할까요?')) return;
  try {
    await deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
    await updateDoc(doc(db, 'posts', postId), { commentCount: increment(-1), updatedAt: serverTimestamp() });
    const cache = _commentsCache[postId];
    if (cache) cache.comments = cache.comments.filter(c => c.id !== commentId);
    const panel = document.getElementById('cpanel_' + postId);
    if (panel) panel.innerHTML = renderCommentList(postId, cache?.comments || [], cache?.photoMap || {});
    const countEl = document.getElementById('ccount_' + postId);
    if (countEl) countEl.innerText = String(Math.max(0, (parseInt(countEl.innerText) || 1) - 1));
  } catch (e) {
    alert('댓글 삭제 오류: ' + e.message);
  }
};

export async function handlePinClick(postId) {
  if (!IS_MASTER) return;
  const post = ST.currentPosts.find(p => p.id === postId);
  if (!post) return;
  const isPinned = !post.pinned;
  try {
    // pinnedBy: 규칙이 이 학생 문서의 isMaster를 확인한다.
    await updateDoc(doc(db, 'posts', postId), { pinned: isPinned, pinnedBy: SESSION.id, updatedAt: serverTimestamp() });
    post.pinned = isPinned;
    render(ST.currentExample, sortedPosts());
  } catch(err) { alert(err.message); }
}

export function handleFiles(files) { Array.from(files).forEach(file=>{if(ST.imgList.length>=4)return;const r=new FileReader();r.onload=e=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas');const max=500;let w=img.width,h=img.height;if(w>max||h>max){if(w>h){h*=max/w;w=max;}else{w*=max/h;h=max;}}c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);ST.imgList.push(c.toDataURL('image/jpeg',0.6));updatePreview();};img.src=e.target.result;};r.readAsDataURL(file);}); }
function updatePreview(){document.getElementById('previewArea').innerHTML=ST.imgList.map((s,i)=>`<div class="preview-item"><img src="${s}"><button type="button" class="del-btn" onclick="removeImg(${i})">×</button></div>`).join('');}
function removeImg(i){ST.imgList.splice(i,1);updatePreview();}
window.addEventListener('paste',e=>{if(document.getElementById('step2').classList.contains('hidden'))return;const items=(e.clipboardData||e.originalEvent.clipboardData).items;for(let item of items){if(item.type.startsWith('image/'))handleFiles([item.getAsFile()]);}});

export async function submitPost(event) {
  event.preventDefault();
  if (ST.postSubmitting) return;
  ST.postSubmitting = true;
  toggleLoading(true);
  document.getElementById('subBtn').disabled = true;
  const mode = getHidden('f_mode');
  const sub = document.getElementById('p_sub').value;
  const msg = document.getElementById('p_msg').value;
  const srcLang = ST.currentLang;
  const column = document.getElementById('p_column')?.value || '';
  if (ST.currentClassMeta.boardLayout === 'columns' && !column) {
    alert('칼럼을 선택하세요.');
    toggleLoading(false); document.getElementById('subBtn').disabled = false;
    ST.postSubmitting = false;
    return;
  }

  try {
    // 모든 언어로 번역 (실패해도 저장은 계속)
    let tr = { subKo:'', msgKo:'', subZh:'', msgZh:'', subRu:'', msgRu:'', subEn:'', msgEn:'' };
    if (sub || msg) {
      try { tr = await translatePostAll(sub, msg, srcLang); } catch(te) {
        console.error('translatePostAll:', te);
        // 번역 실패 시 원문만 해당 언어 필드에 저장
        const sfx = langSfx(srcLang);
        tr[`sub${sfx}`] = sub; tr[`msg${sfx}`] = msg;
      }
    }
    const { subKoFinal, msgKoFinal, subZhFinal, msgZhFinal, subRuFinal, msgRuFinal, subEnFinal, msgEnFinal } = {
      subKoFinal: tr.subKo, msgKoFinal: tr.msgKo,
      subZhFinal: tr.subZh, msgZhFinal: tr.msgZh,
      subRuFinal: tr.subRu, msgRuFinal: tr.msgRu,
      subEnFinal: tr.subEn, msgEnFinal: tr.msgEn,
    };

    if (mode === 'edit') {
      const postId = getHidden('f_postId');
      await updateDoc(doc(db, 'posts', postId), {
        srcLang,
        subKo: subKoFinal, msgKo: msgKoFinal,
        subZh: subZhFinal, msgZh: msgZhFinal,
        subRu: subRuFinal, msgRu: msgRuFinal,
        subEn: subEnFinal, msgEn: msgEnFinal,
        imgs: ST.imgList,
        updatedAt: serverTimestamp(),
        ...(ST.currentClassMeta.boardLayout === 'columns' ? { column } : {})
      });
    } else {
      await addDoc(collection(db, 'posts'), {
        classTitle: getHidden('f_class'),
        boardKey: ST.currentBoardKey,
        grade: getHidden('f_grade'),
        group: getHidden('f_group'),
        num: document.getElementById('p_num').value,
        name: document.getElementById('p_name').value,
        studentId: SESSION.id,
        srcLang,
        subKo: subKoFinal, msgKo: msgKoFinal,
        subZh: subZhFinal, msgZh: msgZhFinal,
        subRu: subRuFinal, msgRu: msgRuFinal,
        subEn: subEnFinal, msgEn: msgEnFinal,
        imgs: ST.imgList,
        column: ST.currentClassMeta.boardLayout === 'columns' ? column : '',
        likes: 0,
        pinned: false,
        deleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    await manualRefresh();
    cancelEdit(); // 폼 reset·필드 정리 전부 여기서 처리 (아래 fillSession도 포함)
    setTimeout(() => { const first = document.querySelector('.grid-board .post-card:not(.teacher-card)'); if (first) first.scrollIntoView({behavior:'smooth',block:'center'}); }, 150);
  } catch(err) { alert(err.message); document.getElementById('subBtn').disabled = false; }
  ST.postSubmitting = false;
  toggleLoading(false);
}

export async function handleEditClick(postId) {
  const post = ST.currentPosts.find(p=>p.id===postId); if(!post) return;
  if (String(post.studentId) !== String(SESSION.id)) { alert('본인 게시물만 수정할 수 있습니다.'); return; }
  const sfx = langSfx(post.srcLang || ST.currentLang);
  setHidden('f_mode','edit'); setHidden('f_postId',post.id);
  document.getElementById('p_name').value = post.name;
  document.getElementById('p_num').value = post.num;
  document.getElementById('p_sub').value = post['sub'+sfx] || '';
  document.getElementById('p_msg').value = post['msg'+sfx] || '';
  ST.imgList = Array.isArray(post.imgs) ? [...post.imgs] : [];
  updatePreview();
  document.getElementById('subBtn').innerText = uiText[ST.currentLang]?.edit_finish||uiText.ko.edit_finish;
  document.getElementById('cancelEditBtn').classList.remove('hidden');
  if (ST.currentClassMeta.boardLayout === 'columns') {
    // 칼럼형: 사이드바엔 폼이 없으니(선생님 안내가 대신 있음) 그 글이
    // 속한 칼럼(삭제된 칼럼이면 "기타") 안으로 폼을 옮겨 붙인다.
    setHidden('p_column', post.column || '');
    const idx = ST.currentClassMeta.columns.indexOf(post.column);
    const anchor = document.getElementById('composeAnchor_' + (idx >= 0 ? idx : 'null'));
    const formCard = document.getElementById('postForm')?.closest('.form-card');
    if (anchor && formCard) anchor.appendChild(formCard);
    anchor?.scrollIntoView({behavior:'smooth',block:'center'});
  } else {
    document.querySelector('.board-sidebar').scrollIntoView({behavior:'smooth',block:'start'});
  }
}
export function cancelEdit(){const pf=document.getElementById('postForm');if(!pf)return;pf.reset();fillSession();setHidden('f_mode','add');setHidden('f_postId','');ST.imgList=[];updatePreview();document.getElementById('subBtn').innerText=uiText[ST.currentLang]?.submit||uiText.ko.submit;document.getElementById('subBtn').disabled=false;document.getElementById('cancelEditBtn').classList.add('hidden');if(ST.currentClassMeta.boardLayout==='columns'){const holder=document.getElementById('composeHolder');const card=pf.closest('.form-card');if(holder&&card)holder.appendChild(card);}}

export async function openDelete(id) {
  if (!confirm(uiText[ST.currentLang]?.admDelConfirm||uiText.ko.admDelConfirm)) return;
  toggleLoading(true);
  try {
    await updateDoc(doc(db, 'posts', id), { deleted: true, updatedAt: serverTimestamp() });
    await manualRefresh();
  } catch(e) { alert(e.message); }
  toggleLoading(false);
}

export async function loadAdminList() {
  try {
    const q = query(collection(db, 'classes'), orderBy('createdAt'));
    const snap = await getDocs(q);
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    document.getElementById('adminList').innerHTML = list.map(c => `<div class="admin-item"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;"><label class="ios-switch"><input type="checkbox" ${c.status==='ON'?'checked':''} onchange="toggleClassStatus('${c.id}',this.checked?'ON':'OFF')"><span></span></label><span style="font-size:0.88rem;">${c.grade}학년 ${c.group}반 — <b>${c.name}</b></span></div><div style="display:flex;gap:12px;"><a onclick='editAdminUI(${JSON.stringify(c)})' style="font-size:0.82rem;font-weight:700;color:var(--accent);cursor:pointer;">수정</a><a onclick="delAdminClass('${c.id}')" style="font-size:0.82rem;font-weight:700;color:#ef4444;cursor:pointer;">삭제</a></div></div>`).join('');
  } catch(e) {}
}

export async function toggleClassStatus(id, status) {
  toggleLoading(true);
  try {
    await updateDoc(doc(db, 'classes', id), { status });
    await loadAdminList();
    await updateClassList();
  } catch(e) {}
  toggleLoading(false);
}

export function editAdminUI(c) {
  document.getElementById('adm_row').value = c.id;
  document.getElementById('adm_grade_hidden').value = c.grade || '';
  document.getElementById('adm_group_hidden').value = c.group || '';
  document.getElementById('adm_name').value = c.name;
  document.getElementById('adm_desc').value = c.desc || '';
  document.getElementById('adm_ex').value = c.ex || '';
  document.getElementById('adm_popup').value = c.popup || '';
  document.getElementById('adm_target_area').classList.add('hidden');
  const info = document.getElementById('adm_edit_info');
  info.classList.remove('hidden');
  info.innerText = `수정 중: [${c.grade}학년 ${c.group}반] ${c.name}`;
  document.getElementById('adm_cancel_btn').classList.remove('hidden');
  window.scrollTo({top: document.body.scrollHeight, behavior:'smooth'});
}

export async function saveAdminClass() {
  const classId = document.getElementById('adm_row').value;
  const name = document.getElementById('adm_name').value;
  const desc = document.getElementById('adm_desc').value;
  const ex = document.getElementById('adm_ex').value;
  const popup = document.getElementById('adm_popup').value;
  if (classId) {
    const grade = document.getElementById('adm_grade_hidden').value;
    const group = document.getElementById('adm_group_hidden').value;
    toggleLoading(true);
    try {
      await updateDoc(doc(db, 'classes', classId), { grade, group, name, desc, ex, popup });
      alert(uiText[ST.currentLang]?.admSaved||uiText.ko.admSaved);
      resetAdminForm();
      await loadAdminList();
      await updateClassList();
    } catch(err) { alert(err.message); }
    toggleLoading(false);
  } else {
    const gL = [...document.querySelectorAll('.adm-g:checked')].map(i => i.value.replace('학년', ''));
    const bL = [...document.querySelectorAll('.adm-b:checked')].map(i => i.value.replace('반', ''));
    if (!gL.length || !bL.length) { alert(uiText[ST.currentLang]?.admSave||uiText.ko.admSave); return; }
    toggleLoading(true);
    try {
      const promises = [];
      for (const grade of gL) {
        for (const group of bL) {
          promises.push(addDoc(collection(db, 'classes'), { grade, group, name, desc, ex, popup, status: 'ON', createdAt: serverTimestamp() }));
        }
      }
      await Promise.all(promises);
      alert(uiText[ST.currentLang]?.admSaved||uiText.ko.admSaved);
      resetAdminForm();
      await loadAdminList();
      await updateClassList();
    } catch(err) { alert(err.message); }
    toggleLoading(false);
  }
}

export async function delAdminClass(id) {
  if (!confirm(uiText[ST.currentLang]?.admDelConfirm||uiText.ko.admDelConfirm)) return;
  toggleLoading(true);
  try {
    await deleteDoc(doc(db, 'classes', id));
    await loadAdminList();
  } catch(e) {}
  toggleLoading(false);
}

export function resetAdminForm(){['adm_row','adm_grade_hidden','adm_group_hidden','adm_name','adm_desc','adm_ex','adm_popup'].forEach(id=>document.getElementById(id).value='');document.querySelectorAll('#adm_target_area input').forEach(i=>i.checked=false);document.getElementById('adm_target_area').classList.remove('hidden');document.getElementById('adm_edit_info').classList.add('hidden');document.getElementById('adm_cancel_btn').classList.add('hidden');}

function fillSession() {
  document.getElementById('p_name').value = SESSION.name;
  document.getElementById('p_num').value = SESSION.num;
}

window.onload = () => {
  // 설문 등 다른 페이지에서 로그인 요구로 넘어왔던 학생 — 여기 들를 필요 없이
  // 원래 가려던 곳으로 바로 보낸다(이전엔 카드/드롭다운 클릭 시점에야 확인했는데,
  // 카드 그리드로 바뀌면서 클릭 이벤트에 얹을 이유가 없어져 로드 시점으로 옮김).
  const redirect = sessionStorage.getItem('ohinfo_redirect');
  if (redirect) { sessionStorage.removeItem('ohinfo_redirect'); location.href = redirect; return; }

  // profile card in step1
  const s1Photo = document.getElementById('s1Photo');
  if (s1Photo) {
    if (safePhotoUrl(_mpStudent.photoUrl)) { s1Photo.innerHTML = `<img src="${escHtml(safePhotoUrl(_mpStudent.photoUrl))}">`; }
    else { s1Photo.innerText = (SESSION.name||'?')[0]; }
  }
  const s1Name = document.getElementById('s1Name'); if (s1Name) s1Name.innerText = SESSION.name;
  const s1Meta = document.getElementById('s1Meta'); if (s1Meta) s1Meta.innerText = `${_mpStudent.schoolName||''}\n${SESSION.grade}학년 ${SESSION.group}반 · ${SESSION.num}번`;
  buildKeyboard(); bindKeyboardTargets(); updateClassList(); setLanguage(ST.currentLang);
  fillSession();
  // 마스터 계정: 수업 카드 그리드 표시
  if (IS_MASTER) {
    document.getElementById('step1Normal').classList.add('hidden');
    document.getElementById('step1Master').classList.remove('hidden');
    loadMasterClassGrid();
  }
  openBoardFromUrl();
};

// 다른 화면(AI 실험실 등)에서 "ohdlet에서 보기"로 들어오면 그 게시판을 바로 연다.
// ohdlet.html?board=게시판이름&school=학교&grade=학년&group=반 — 들어갈 수 있는 게시판일 때만.
async function openBoardFromUrl() {
  const q = new URLSearchParams(location.search);
  const name = q.get('board');
  if (!name) return;
  try {
    const snap = await getDocs(query(collection(db, 'classes'), where('name', '==', name)));
    const c = snap.docs.map(d => d.data()).find(x => x.status === 'ON'
      && (x.schoolName || '') === (q.get('school') || '') && (x.grade || '') === (q.get('grade') || '') && (x.group || '') === (q.get('group') || '')
      && (IS_MASTER || _classAudienceOk(x)));
    if (c) enterClass(c.name, c.grade || '', c.group || '', c.schoolName || '');
  } catch (e) { console.warn('openBoardFromUrl', e); }
  history.replaceState(null, '', location.pathname);
}

// kaká 게시판 — ohdlet 게시판(posts·posts/{id}/comments·classes)을 kaká 모양으로 그린다. 데이터·글 형식은 ohdlet과 같다
// (boardKey·번역 필드 sub/msg{Ko,Zh,Ru,En}·이미지 base64·좋아요 표시 localStorage voted_{id}) — 같은 글이 옛 화면에서도 보인다.
// 학생 차시 화면(k/index.html)이 게시판 블록 자리에 바로 그리고, 넓게 보기는 k/board.html.
// 선생님 기능(고정·엑셀·게시판 만들기)은 옛 ohdlet 화면 그대로. 설계: PLATFORM-DESIGN §8.14
import { db } from '/firebase-config.js';
import { collection, query, where, getDocs, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, increment, onSnapshot, orderBy }
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { authReady } from '/session.js';
import { escHtml as esc, fmtMsg, safeImgUrl, SAFE_ID } from '/escape.js';
import { icon } from '/kaka/icons.js?v=1128';

const T = {
  ko: { sub: '제목', msg: '내용', photo: '사진 넣기 (4장까지)', post: '올리기', save: '고치기', cancel: '취소', posting: '올리는 중…', newest: '새 글', liked: '좋아요 순', none: '아직 글이 없습니다. 첫 글을 올려 보세요.', like: '좋아요', comments: '댓글', edit: '고치기', del: '지우기', delQ: '이 글을 지울까요?', delC: '댓글을 지울까요?', cph: '댓글 쓰기', send: '보내기', pinned: '고정', column: '칼럼', pickCol: '칼럼을 고르세요.', empty: '제목이나 내용을 쓰세요.', etc: '기타', notFound: '게시판을 찾지 못했습니다. 선생님께 알려 주세요.', fail: '불러오지 못했습니다.', err: '저장하지 못했습니다', close: '닫기', prev: '이전', next: '다음', ex: '예시', count: n => `글 ${n}개`, removeImg: '사진 빼기' },
  zh: { sub: '标题', msg: '内容', photo: '添加图片（最多4张）', post: '发布', save: '修改', cancel: '取消', posting: '发布中…', newest: '最新', liked: '最多赞', none: '还没有帖子。来发第一篇吧。', like: '赞', comments: '评论', edit: '修改', del: '删除', delQ: '要删除这篇帖子吗？', delC: '要删除这条评论吗？', cph: '写评论', send: '发送', pinned: '置顶', column: '栏目', pickCol: '请选择栏目。', empty: '请写标题或内容。', etc: '其他', notFound: '找不到留言板。请告诉老师。', fail: '加载失败。', err: '保存失败', close: '关闭', prev: '上一张', next: '下一张', ex: '示例', count: n => `${n}篇`, removeImg: '移除图片' },
  ru: { sub: 'Заголовок', msg: 'Текст', photo: 'Добавить фото (до 4)', post: 'Опубликовать', save: 'Сохранить', cancel: 'Отмена', posting: 'Публикуем…', newest: 'Новые', liked: 'Популярные', none: 'Пока нет записей. Напишите первую.', like: 'Нравится', comments: 'Комментарии', edit: 'Изменить', del: 'Удалить', delQ: 'Удалить запись?', delC: 'Удалить комментарий?', cph: 'Написать комментарий', send: 'Отправить', pinned: 'Закреплено', column: 'Колонка', pickCol: 'Выберите колонку.', empty: 'Напишите заголовок или текст.', etc: 'Другое', notFound: 'Доска не найдена. Сообщите учителю.', fail: 'Не удалось загрузить.', err: 'Не удалось сохранить', close: 'Закрыть', prev: 'Назад', next: 'Вперёд', ex: 'Пример', count: n => `записей: ${n}`, removeImg: 'Убрать фото' },
  en: { sub: 'Title', msg: 'Message', photo: 'Add photos (up to 4)', post: 'Post', save: 'Save', cancel: 'Cancel', posting: 'Posting…', newest: 'Newest', liked: 'Most liked', none: 'No posts yet. Be the first.', like: 'Like', comments: 'Comments', edit: 'Edit', del: 'Delete', delQ: 'Delete this post?', delC: 'Delete this comment?', cph: 'Write a comment', send: 'Send', pinned: 'Pinned', column: 'Column', pickCol: 'Choose a column.', empty: 'Write a title or a message.', etc: 'Other', notFound: 'Board not found. Please tell your teacher.', fail: 'Could not load.', err: 'Could not save', close: 'Close', prev: 'Previous', next: 'Next', ex: 'Example', count: n => `${n} posts`, removeImg: 'Remove photo' },
};
const SFX = { ko: 'Ko', zh: 'Zh', ru: 'Ru', en: 'En' };
const nv = v => String(v || '').replace(/학년|년급|학|반|班|кл\./g, '').trim();
// ohdlet 과 같은 게시판 열쇠
export const boardKeyOf = c => { const g = c.grade || '', grp = c.group || ''; return `${c.name || ''}__${c.schoolName || ''}${g ? '__g' + g : ''}${grp ? '__c' + grp : ''}`; };
const boardKeyBase = c => `${c.name || ''}__${c.schoolName || ''}`;

export const BOARD_CSS = `
.kb { display: grid; gap: var(--space-5); }
.kb [hidden] { display: none !important; }
.kb__ex { max-width: 560px; }
.kb-form { display: grid; gap: var(--space-2); max-width: 640px; }
.kb-form .k-textarea { min-height: 84px; }
.kb-form__row { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
.kb-form__row select { max-width: 220px; }
.kb-prev { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.kb-prev:empty { display: none; }
.kb-prev span { position: relative; }
.kb-prev img { width: 64px; height: 64px; object-fit: cover; border-radius: var(--radius-sm); display: block; }
.kb-prev button { position: absolute; top: -8px; right: -8px; width: 24px; height: 24px; background: var(--surface); border: 1px solid var(--line-strong); border-radius: 50%; }
.kb-msg { font: 400 14px/20px var(--font-sans); color: var(--danger); }
.kb-msg:empty { display: none; }
.kb-tools { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; font: 400 14px/20px var(--font-sans); color: var(--ink-2); }
.kb-tools .k-btn[aria-pressed="true"] { background: var(--surface-2); border-color: var(--line-strong); }
.kb-list { list-style: none; margin: 0; padding: 0; max-width: 640px; }
.kb-cols { max-width: none; }
.kb-col h3 { font: 600 15px/22px var(--font-sans); margin: 0 0 var(--space-1); }
.kb-post { padding: var(--space-4) 0; border-bottom: 1px solid var(--line); }
.kb-post:first-child { padding-top: var(--space-2); }
.kb-post__sub { font: 600 16px/24px var(--font-sans); margin: 0 0 2px; display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap; }
.kb-post__msg { font: 400 15px/24px var(--font-sans); margin: 0; white-space: pre-wrap; word-break: break-word; }
.kb-post__msg a { word-break: break-all; }
.kb-post__imgs { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2); }
.kb-post__imgs button { padding: 0; border: 0; background: none; cursor: zoom-in; border-radius: var(--radius-sm); }
.kb-post__imgs img { height: 120px; max-width: 100%; object-fit: cover; border-radius: var(--radius-sm); display: block; }
.kb-post__meta { display: flex; flex-wrap: wrap; gap: 2px var(--space-2); align-items: center; margin-top: var(--space-2); font: 400 13px/20px var(--font-sans); color: var(--ink-3); }
.kb-post__meta .who { margin-right: var(--space-2); }
.kb-cnt { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px; border: 0; background: none; border-radius: var(--radius-sm); color: var(--ink-2); font: 500 13px/20px var(--font-sans); cursor: pointer; }
.kb-cnt:hover { background: var(--surface-2); color: var(--ink); }
.kb-cnt[aria-pressed="true"] { color: var(--danger); }
.kb-cnt[aria-pressed="true"] svg { fill: currentColor; }
.kb-cnt[aria-expanded="true"] { background: var(--surface-2); color: var(--ink); }
.kb-post__meta .k-ibtn { width: 28px; height: 28px; }
.kb-cm { margin: var(--space-2) 0 0; padding-left: var(--space-4); border-left: 2px solid var(--line); display: grid; gap: var(--space-2); }
.kb-cm ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
.kb-cm li { font: 400 14px/20px var(--font-sans); }
.kb-cm li .who { color: var(--ink-2); font-weight: 500; margin-right: 6px; }
.kb-cm li .k-ibtn { width: 24px; height: 24px; vertical-align: middle; }
.kb-cm form { display: flex; gap: var(--space-2); max-width: 480px; }
.kb-cm .k-input { flex: 1; min-width: 0; height: 34px; }
.kb-view { border: 0; padding: 0; background: transparent; max-width: 96vw; max-height: 96vh; }
.kb-view::backdrop { background: rgb(0 0 0 / .8); }
.kb-view img { max-width: 92vw; max-height: 86vh; display: block; margin: 0 auto; border-radius: var(--radius-sm); }
.kb-view__bar { display: flex; justify-content: center; gap: var(--space-2); margin-top: var(--space-2); }
.kb-view__bar .k-ibtn { background: var(--surface); }
`;

// 사진: 긴 변 500px, JPEG 0.6 (ohdlet 과 같다 — 글 하나에 base64 로 들어가므로 작게)
const shrink = file => new Promise((res, rej) => {
  const r = new FileReader();
  r.onerror = rej;
  r.onload = e => { const img = new Image(); img.onerror = rej; img.onload = () => {
    const max = 500; let w = img.width, h = img.height;
    if (w > max || h > max) { if (w > h) { h *= max / w; w = max; } else { w *= max / h; h = max; } }
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
    res(c.toDataURL('image/jpeg', 0.6));
  }; img.src = e.target.result; };
  r.readAsDataURL(file);
});

// 글 번역(ohdlet 과 같은 /api/translate, 실패한 언어는 비움 — 화면은 한국어로 대체)
async function translateAll(sub, msg, src) {
  const sl = src === 'zh' ? 'zh-cn' : src, out = { [`sub${SFX[src]}`]: sub, [`msg${SFX[src]}`]: msg };
  const targets = ['ko', 'zh-cn', 'ru', 'en'].filter(t => t !== sl);
  const one = async (tl, tries = 2) => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [sub, msg], targetLang: tl, sourceLang: sl }) });
        const d = await r.json(); if (!r.ok || !d.translations) throw new Error(d.error || r.status);
        return d.translations.map(x => x.text);
      } catch (e) { if (i >= tries) throw e; await new Promise(z => setTimeout(z, 300 * (i + 1))); }
    }
  };
  const got = await Promise.allSettled(targets.map((tl, i) => new Promise(z => setTimeout(z, i * 150)).then(() => one(tl))));
  targets.forEach((tl, i) => { const s = { 'zh-cn': 'Zh', ko: 'Ko', ru: 'Ru', en: 'En' }[tl]; const v = got[i].status === 'fulfilled' ? got[i].value : ['', '']; out['sub' + s] = sub ? v[0] || '' : ''; out['msg' + s] = msg ? v[1] || '' : ''; });
  for (const s of Object.values(SFX)) { out['sub' + s] ??= ''; out['msg' + s] ??= ''; }
  return out;
}

/**
 * el 안에 게시판을 그린다. board = 도구 블록의 {name, school, grade, group}, me = 학생 세션.
 * 돌려주는 함수를 부르면 실시간 듣기를 끈다(화면을 다시 그리기 전에).
 */
export function mountBoard(el, { board, me, lang = 'ko' }) {
  const t = T[lang] || T.ko, sfx = SFX[lang] || 'Ko';
  const myId = String(me?.id || ''), isMaster = !!me?.isMaster;
  let cls = null, posts = [], sort = 'new', imgs = [], editing = null, busy = false, stopPosts = null, alive = true;
  const open = new Map(); // 댓글 펼친 글 → { list, stop }
  const $ = s => el.querySelector(s);
  el.classList.add('kb');
  el.innerHTML = `<p class="k-hint" style="margin:0">…</p>`;

  const colName = c => { const i = (cls.columns || []).indexOf(c); return i >= 0 ? ((lang !== 'ko' && cls['columns' + sfx]?.[i]) || c) : t.etc; };
  const when = v => { const d = v?.toDate?.() || (v ? new Date(v) : null); if (!d || isNaN(d)) return ''; const same = d.toDateString() === new Date().toDateString();
    return d.toLocaleString(lang === 'zh' ? 'zh-CN' : lang, same ? { hour: '2-digit', minute: '2-digit' } : { month: 'numeric', day: 'numeric' }); };

  function postHtml(p) {
    if (!SAFE_ID.test(p.id)) return '';
    const sub = p['sub' + sfx] || p.subKo || '', msg = p['msg' + sfx] || p.msgKo || '';
    const pics = (Array.isArray(p.imgs) ? p.imgs : []).map(safeImgUrl).filter(Boolean);
    const liked = (() => { try { return !!localStorage.getItem('voted_' + p.id); } catch { return false; } })();
    const mine = myId && String(p.studentId) === myId, cm = open.get(p.id);
    return `<li class="kb-post" data-post="${esc(p.id)}">
      ${sub || p.pinned ? `<p class="kb-post__sub">${esc(sub)}${p.pinned ? `<span class="k-chip">${icon('pin', 12)}${esc(t.pinned)}</span>` : ''}</p>` : ''}
      ${msg ? `<p class="kb-post__msg">${fmtMsg(msg)}</p>` : ''}
      ${pics.length ? `<div class="kb-post__imgs">${pics.map((s, i) => `<button type="button" data-view="${i}" aria-label="${i + 1}"><img src="${esc(s)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
      <div class="kb-post__meta"><span class="who">${esc(p.name || '')}${p.num ? ` (${esc(p.num)})` : ''} · ${esc(when(p.createdAt))}</span>
        <button type="button" class="kb-cnt" data-like aria-pressed="${liked}" aria-label="${esc(t.like)} ${Number(p.likes) || 0}">${icon('heart', 15)}${Number(p.likes) || 0}</button>
        <button type="button" class="kb-cnt" data-cm aria-expanded="${!!cm}" aria-label="${esc(t.comments)} ${Number(p.commentCount) || 0}">${icon('message', 15)}${Number(p.commentCount) || 0}</button>
        ${mine ? `<button type="button" class="k-ibtn" data-edit aria-label="${esc(t.edit)}" data-tip="${esc(t.edit)}">${icon('pencil', 15)}</button><button type="button" class="k-ibtn" data-del aria-label="${esc(t.del)}" data-tip="${esc(t.del)}">${icon('trash', 15)}</button>` : ''}</div>
      ${cm ? `<div class="kb-cm">${cm.list ? `<ul>${cm.list.map(c => `<li><span class="who">${esc(c.name || '')}</span>${esc(c.text || '')}${myId && String(c.studentId) === myId ? ` <button type="button" class="k-ibtn" data-cdel="${esc(c.id)}" aria-label="${esc(t.del)}" data-tip="${esc(t.del)}">${icon('x', 13)}</button>` : ''}</li>`).join('')}</ul>` : ''}
        <form data-cform><input class="k-input" maxlength="500" placeholder="${esc(t.cph)}" aria-label="${esc(t.cph)}"><button class="k-ibtn" aria-label="${esc(t.send)}" data-tip="${esc(t.send)}">${icon('send', 16)}</button></form></div>` : ''}
    </li>`;
  }
  const sorted = list => [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (sort === 'like' ? (Number(b.likes) || 0) - (Number(a.likes) || 0) : 0) || ((b.createdAt?.toMillis?.() ?? 9e15) - (a.createdAt?.toMillis?.() ?? 9e15)));
  function paintList() {
    const box = $('#kb-posts'); if (!box) return;
    // 댓글 입력 중이면 그 글자는 지키고, 포커스도 되돌린다
    const typing = document.activeElement?.closest?.('[data-cform]') && !document.activeElement.disabled ? { id: document.activeElement.closest('[data-post]').dataset.post, v: document.activeElement.value } : null;
    $('#kb-count').textContent = t.count(posts.length);
    if (!posts.length) box.innerHTML = `<p class="k-hint" style="margin:0">${esc(t.none)}</p>`;
    else if (cls.boardLayout === 'columns') {
      const cols = [...(cls.columns || [])]; if (posts.some(p => !cols.includes(p.column))) cols.push(null);
      box.innerHTML = `<div class="k-columns kb-cols">${cols.map(c => { const ps = sorted(posts.filter(p => c === null ? !(cls.columns || []).includes(p.column) : p.column === c));
        return `<section class="kb-col"><h3>${esc(c === null ? t.etc : colName(c))} <span class="k-muted" style="font-weight:400">${ps.length}</span></h3><ul class="kb-list">${ps.map(postHtml).join('')}</ul></section>`; }).join('')}</div>`;
    } else box.innerHTML = `<ul class="kb-list">${sorted(posts).map(postHtml).join('')}</ul>`;
    if (typing) { const inp = box.querySelector(`[data-post="${CSS.escape(typing.id)}"] [data-cform] input`); if (inp) { inp.value = typing.v; inp.focus(); } }
  }
  function paintForm() {
    $('#kb-prev').innerHTML = imgs.map((s, i) => `<span><img src="${esc(s)}" alt=""><button type="button" class="k-ibtn" data-rmimg="${i}" aria-label="${esc(t.removeImg)}">${icon('x', 12)}</button></span>`).join('');
    $('#kb-send').textContent = editing ? t.save : t.post;
    $('#kb-cancel').hidden = !editing;
  }
  const say = m => { $('#kb-err').textContent = m || ''; };

  async function start() {
    await authReady();
    const snap = await getDocs(query(collection(db, 'classes'), where('name', '==', board.name || '')));
    const all = snap.docs.map(d => d.data());
    cls = all.find(x => (x.schoolName || '') === (board.school || '') && (x.grade || '') === (board.grade || '') && (x.group || '') === (board.group || ''));
    if (!alive) return;
    if (!cls) { el.innerHTML = `<div class="k-callout" style="max-width:560px"><span>${esc(t.notFound)}</span></div>`; return; }
    const ex = cls['ex' + sfx] || cls.ex || '', desc = cls['desc' + sfx] || cls.desc || '';
    const isCols = cls.boardLayout === 'columns';
    el.innerHTML = `${desc ? `<p class="k-tool__desc" style="margin:0">${fmtMsg(desc)}</p>` : ''}
      ${ex ? `<div class="k-callout kb__ex"><span class="k-callout__label">${esc(t.ex)}</span><span>${fmtMsg(ex)}</span></div>` : ''}
      <form class="kb-form" id="kb-form">
        ${isCols ? `<select class="k-select" id="kb-col" aria-label="${esc(t.column)}"><option value="">${esc(t.column)}</option>${(cls.columns || []).map(c => `<option value="${esc(c)}">${esc(colName(c))}</option>`).join('')}</select>` : ''}
        <input class="k-input" id="kb-sub" maxlength="100" placeholder="${esc(t.sub)}" aria-label="${esc(t.sub)}">
        <textarea class="k-textarea" id="kb-text" maxlength="3000" placeholder="${esc(t.msg)}" aria-label="${esc(t.msg)}"></textarea>
        <div class="kb-prev" id="kb-prev"></div>
        <div class="kb-form__row"><button class="k-btn k-btn--primary" id="kb-send" type="submit">${esc(t.post)}</button><button class="k-btn" id="kb-cancel" type="button" hidden>${esc(t.cancel)}</button>
          <label class="k-ibtn" data-tip="${esc(t.photo)}" aria-label="${esc(t.photo)}" style="cursor:pointer">${icon('image')}<input type="file" id="kb-file" accept="image/*" multiple hidden></label>
          <span class="kb-msg" id="kb-err" role="alert"></span></div>
      </form>
      <div class="kb-tools"><span id="kb-count"></span><button type="button" class="k-btn k-btn--sm" data-sort="new" aria-pressed="true">${esc(t.newest)}</button><button type="button" class="k-btn k-btn--sm" data-sort="like" aria-pressed="false">${esc(t.liked)}</button></div>
      <div id="kb-posts"><p class="k-hint" style="margin:0">…</p></div>
      <dialog class="kb-view" id="kb-view"><img alt=""><div class="kb-view__bar"><button class="k-ibtn" data-vnav="-1" aria-label="${esc(t.prev)}">‹</button><button class="k-ibtn" data-vclose aria-label="${esc(t.close)}">${icon('x')}</button><button class="k-ibtn" data-vnav="1" aria-label="${esc(t.next)}">›</button></div></dialog>`;
    // ohdlet 과 같은 고르기: 이 게시판 열쇠(또는 옛 글·대상만 바뀐 글), 게시판 학년·반, AI 실험실 반별 글
    const key = boardKeyOf(cls), base = boardKeyBase(cls), cg = nv(cls.grade), cc = nv(cls.group);
    const keep = p => !p.deleted && (!p.boardKey || p.boardKey === key || p.boardKey.startsWith(base))
      && (!cg || nv(p.grade) === cg) && (!cc || nv(p.group) === cc)
      && (p.aiScope !== 'class' || isMaster || (nv(p.aiGrade) === nv(me.grade) && nv(p.aiClass) === nv(me.class)));
    stopPosts = onSnapshot(query(collection(db, 'posts'), where('classTitle', '==', cls.name)), s => {
      posts = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(keep);
      paintList();
    }, e => { const b = $('#kb-posts'); if (b) b.innerHTML = `<p class="k-hint" style="margin:0">${esc(t.fail)} (${esc(e.code || e.message)})</p>`; });
  }

  function openComments(id) {
    if (open.has(id)) { open.get(id).stop?.(); open.delete(id); return paintList(); }
    const ent = { list: null, stop: null }; open.set(id, ent); paintList();
    ent.stop = onSnapshot(query(collection(db, 'posts', id, 'comments'), orderBy('createdAt', 'asc')), s => {
      ent.list = s.docs.filter(d => SAFE_ID.test(d.id)).map(d => ({ id: d.id, ...d.data() })); paintList();
    }, () => { ent.list = []; paintList(); });
  }

  async function submit(e) {
    e.preventDefault(); if (busy) return;
    const sub = $('#kb-sub').value.trim(), msg = $('#kb-text').value.trim(), column = $('#kb-col')?.value || '';
    if (!sub && !msg && !imgs.length) return say(t.empty);
    if (cls.boardLayout === 'columns' && !column) return say(t.pickCol);
    busy = true; say(''); $('#kb-send').disabled = true; $('#kb-send').textContent = t.posting;
    try {
      let tr = {}; for (const s of Object.values(SFX)) { tr['sub' + s] = ''; tr['msg' + s] = ''; }
      if (sub || msg) { try { tr = await translateAll(sub, msg, lang); } catch { tr['sub' + sfx] = sub; tr['msg' + sfx] = msg; } }
      if (editing) {
        await updateDoc(doc(db, 'posts', editing), { srcLang: lang, ...tr, imgs, updatedAt: serverTimestamp(), ...(cls.boardLayout === 'columns' ? { column } : {}) });
      } else {
        await addDoc(collection(db, 'posts'), { classTitle: cls.name, boardKey: boardKeyOf(cls), grade: cls.grade || '', group: cls.group || '',
          num: String(me.number || ''), name: me.name || '', studentId: myId, srcLang: lang, ...tr, imgs,
          column: cls.boardLayout === 'columns' ? column : '', likes: 0, pinned: false, deleted: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      editing = null; imgs = []; $('#kb-form').reset();
    } catch (err) { say(`${t.err}: ${err.code || err.message}`); }
    busy = false; $('#kb-send').disabled = false; paintForm();
  }

  async function onClick(e) {
    const b = e.target.closest('button,[data-view]'); if (!b || !el.contains(b)) return;
    const pid = b.closest('[data-post]')?.dataset.post, p = posts.find(x => x.id === pid);
    if (b.dataset.sort) { sort = b.dataset.sort; el.querySelectorAll('[data-sort]').forEach(x => x.setAttribute('aria-pressed', x === b)); return paintList(); }
    if (b.dataset.rmimg != null) { imgs.splice(Number(b.dataset.rmimg), 1); return paintForm(); }
    if (b.id === 'kb-cancel') { editing = null; imgs = []; $('#kb-form').reset(); say(''); return paintForm(); }
    if (b.hasAttribute('data-vclose')) return $('#kb-view').close();
    if (b.dataset.vnav) { const v = $('#kb-view'); v._i = (v._i + Number(b.dataset.vnav) + v._list.length) % v._list.length; v.querySelector('img').src = v._list[v._i]; return; }
    if (!p) return;
    if (b.dataset.view != null) {
      const v = $('#kb-view'); v._list = (p.imgs || []).map(safeImgUrl).filter(Boolean); v._i = Number(b.dataset.view);
      v.querySelector('img').src = v._list[v._i]; v.querySelectorAll('[data-vnav]').forEach(x => { x.hidden = v._list.length < 2; }); v.showModal(); return;
    }
    if (b.hasAttribute('data-like')) {
      const k = 'voted_' + p.id; let had = false; try { had = !!localStorage.getItem(k); had ? localStorage.removeItem(k) : localStorage.setItem(k, '1'); } catch {}
      p.likes = Math.max(0, (Number(p.likes) || 0) + (had ? -1 : 1)); paintList();
      updateDoc(doc(db, 'posts', p.id), { likes: increment(had ? -1 : 1), updatedAt: serverTimestamp() }).catch(err => console.warn('like', err));
      return;
    }
    if (b.hasAttribute('data-cm')) return openComments(p.id);
    if (b.hasAttribute('data-edit')) {
      const s = SFX[p.srcLang] || 'Ko'; editing = p.id; imgs = [...(p.imgs || [])];
      $('#kb-sub').value = p['sub' + s] || ''; $('#kb-text').value = p['msg' + s] || ''; if ($('#kb-col')) $('#kb-col').value = p.column || '';
      paintForm(); $('#kb-form').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#kb-sub').focus(); return;
    }
    if (b.hasAttribute('data-del')) { if (confirm(t.delQ)) updateDoc(doc(db, 'posts', p.id), { deleted: true, updatedAt: serverTimestamp() }).catch(err => alert(`${t.err}: ${err.code || err.message}`)); return; }
    if (b.dataset.cdel) {
      if (!confirm(t.delC)) return;
      try { await deleteDoc(doc(db, 'posts', p.id, 'comments', b.dataset.cdel)); await updateDoc(doc(db, 'posts', p.id), { commentCount: increment(-1), updatedAt: serverTimestamp() }); }
      catch (err) { alert(`${t.err}: ${err.code || err.message}`); }
    }
  }
  async function onSubmit(e) {
    if (e.target.id === 'kb-form') return submit(e);
    const f = e.target.closest('[data-cform]'); if (!f) return;
    e.preventDefault();
    const inp = f.querySelector('input'), text = inp.value.trim(), pid = f.closest('[data-post]').dataset.post; if (!text) return;
    inp.disabled = true;
    try {
      await addDoc(collection(db, 'posts', pid, 'comments'), { studentId: myId, name: me.name || '', num: String(me.number || ''), text, createdAt: serverTimestamp() });
      await updateDoc(doc(db, 'posts', pid), { commentCount: increment(1), updatedAt: serverTimestamp() });
      // 보내는 동안 댓글 목록이 다시 그려졌을 수 있다(칸이 새로 생김) — 지금 칸을 비운다
      const now = el.querySelector(`[data-post="${CSS.escape(pid)}"] [data-cform] input`) || inp; now.value = ''; inp.value = '';
    } catch (err) { alert(`${t.err}: ${err.code || err.message}`); }
    inp.disabled = false;
    el.querySelector(`[data-post="${CSS.escape(pid)}"] [data-cform] input`)?.focus();
  }
  async function onChange(e) {
    if (e.target.id !== 'kb-file') return;
    for (const f of [...e.target.files]) { if (imgs.length >= 4) break; try { imgs.push(await shrink(f)); } catch {} }
    e.target.value = ''; paintForm();
  }
  function onPaste(e) {
    if (!e.target.closest?.('#kb-form')) return;
    const files = [...(e.clipboardData?.items || [])].filter(i => i.type.startsWith('image/')).map(i => i.getAsFile());
    if (files.length) { e.preventDefault(); onChange({ target: { id: 'kb-file', files, set value(v) {} } }); }
  }
  el.addEventListener('click', onClick); el.addEventListener('submit', onSubmit); el.addEventListener('change', onChange); el.addEventListener('paste', onPaste);
  start().catch(e => { if (alive) el.innerHTML = `<p class="k-hint">${esc(t.fail)} (${esc(e.code || e.message)})</p>`; });
  return () => {
    alive = false; stopPosts?.(); for (const c of open.values()) c.stop?.(); open.clear();
    el.removeEventListener('click', onClick); el.removeEventListener('submit', onSubmit); el.removeEventListener('change', onChange); el.removeEventListener('paste', onPaste);
  };
}

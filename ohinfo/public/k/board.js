// kaká 게시판 = 결과물 벽. 학생이 자기 결과물(사진·링크·설명)을 벽에 붙이고, 친구 것을 둘러보며 좋아요·댓글.
// 데이터·글 형식은 ohdlet 그대로(posts·posts/{id}/comments·classes, boardKey, 번역 필드 sub/msg{Ko,Zh,Ru,En},
// 사진 base64, 좋아요 표시 localStorage voted_{id}) — 같은 글이 옛 화면에서도 보인다.
// 벽: 사진이 큰 타일을 가로로 먼저 채움(자유형) / 칼럼이 옆으로(칼럼형). 타일을 누르면 크게 + 댓글(창).
// 학생 차시 화면(k/index.html)이 게시판 블록 아래에 그리고, 넓게 보기는 k/board.html. 설계: PLATFORM-DESIGN §8.14
import { db } from '/firebase-config.js';
import { collection, query, where, getDocs, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, increment, onSnapshot, orderBy }
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { authReady } from '/session.js';
import { escHtml as esc, fmtMsg, safeImgUrl, SAFE_ID } from '/escape.js';
import { icon } from '/kaka/icons.js?v=1134';

const T = {
  ko: { add: '올리기', addTitle: '내 결과물 올리기', editTitle: '내 결과물 고치기', drop: '사진을 끌어다 놓거나 눌러서 고르세요', dropSub: '4장까지 · 붙여넣기(Ctrl+V)도 됩니다', sub: '제목', msg: '설명 (링크를 붙여 넣으면 눌러서 열 수 있어요)', post: '올리기', save: '고치기', cancel: '취소', posting: '올리는 중…', newest: '새 글', liked: '좋아요 순', none: '아직 올린 결과물이 없습니다. 첫 번째로 올려 보세요.', like: '좋아요', comments: '댓글', noComments: '아직 댓글이 없습니다.', edit: '고치기', del: '지우기', delQ: '이 글을 지울까요?', delC: '댓글을 지울까요?', cph: '댓글 쓰기', send: '보내기', pinned: '고정', column: '칼럼', pickCol: '칼럼을 고르세요.', empty: '사진이나 제목·설명을 넣으세요.', etc: '기타', notFound: '게시판을 찾지 못했습니다. 선생님께 알려 주세요.', fail: '불러오지 못했습니다.', err: '저장하지 못했습니다', close: '닫기', ex: '선생님 예시', count: n => `${n}개`, removeImg: '사진 빼기', mine: '내 것', addTo: c => `${c}에 올리기` },
  zh: { add: '发布', addTitle: '发布我的作品', editTitle: '修改我的作品', drop: '把图片拖到这里或点击选择', dropSub: '最多4张 · 也可以粘贴(Ctrl+V)', sub: '标题', msg: '说明（粘贴链接后可以点击打开）', post: '发布', save: '修改', cancel: '取消', posting: '发布中…', newest: '最新', liked: '最多赞', none: '还没有作品。来做第一个吧。', like: '赞', comments: '评论', noComments: '还没有评论。', edit: '修改', del: '删除', delQ: '要删除这篇吗？', delC: '要删除这条评论吗？', cph: '写评论', send: '发送', pinned: '置顶', column: '栏目', pickCol: '请选择栏目。', empty: '请添加图片或标题、说明。', etc: '其他', notFound: '找不到留言板。请告诉老师。', fail: '加载失败。', err: '保存失败', close: '关闭', ex: '老师的示例', count: n => `${n}个`, removeImg: '移除图片', mine: '我的', addTo: c => `发布到「${c}」` },
  ru: { add: 'Добавить', addTitle: 'Моя работа', editTitle: 'Изменить работу', drop: 'Перетащите фото сюда или нажмите, чтобы выбрать', dropSub: 'до 4 · можно вставить (Ctrl+V)', sub: 'Заголовок', msg: 'Описание (вставленные ссылки можно открыть)', post: 'Опубликовать', save: 'Сохранить', cancel: 'Отмена', posting: 'Публикуем…', newest: 'Новые', liked: 'Популярные', none: 'Работ пока нет. Будьте первым.', like: 'Нравится', comments: 'Комментарии', noComments: 'Комментариев пока нет.', edit: 'Изменить', del: 'Удалить', delQ: 'Удалить запись?', delC: 'Удалить комментарий?', cph: 'Написать комментарий', send: 'Отправить', pinned: 'Закреплено', column: 'Колонка', pickCol: 'Выберите колонку.', empty: 'Добавьте фото, заголовок или описание.', etc: 'Другое', notFound: 'Доска не найдена. Сообщите учителю.', fail: 'Не удалось загрузить.', err: 'Не удалось сохранить', close: 'Закрыть', ex: 'Пример учителя', count: n => `${n}`, removeImg: 'Убрать фото', mine: 'моё', addTo: c => `Добавить в «${c}»` },
  en: { add: 'Add', addTitle: 'Share my work', editTitle: 'Edit my work', drop: 'Drop photos here or click to choose', dropSub: 'up to 4 · paste (Ctrl+V) works too', sub: 'Title', msg: 'Description (pasted links become clickable)', post: 'Post', save: 'Save', cancel: 'Cancel', posting: 'Posting…', newest: 'Newest', liked: 'Most liked', none: 'Nothing shared yet. Be the first.', like: 'Like', comments: 'Comments', noComments: 'No comments yet.', edit: 'Edit', del: 'Delete', delQ: 'Delete this post?', delC: 'Delete this comment?', cph: 'Write a comment', send: 'Send', pinned: 'Pinned', column: 'Column', pickCol: 'Choose a column.', empty: 'Add a photo, a title or a description.', etc: 'Other', notFound: 'Board not found. Please tell your teacher.', fail: 'Could not load.', err: 'Could not save', close: 'Close', ex: "Teacher's example", count: n => `${n}`, removeImg: 'Remove photo', mine: 'mine', addTo: c => `Add to “${c}”` },
};
const SFX = { ko: 'Ko', zh: 'Zh', ru: 'Ru', en: 'En' };
const nv = v => String(v || '').replace(/학년|년급|학|반|班|кл\./g, '').trim();
// ohdlet 과 같은 게시판 열쇠
export const boardKeyOf = c => { const g = c.grade || '', grp = c.group || ''; return `${c.name || ''}__${c.schoolName || ''}${g ? '__g' + g : ''}${grp ? '__c' + grp : ''}`; };
const boardKeyBase = c => `${c.name || ''}__${c.schoolName || ''}`;
const TILE_W = 220, GAP = 16;
// 칸 색: 학생마다(칼럼형은 칼럼마다) 옅은 색을 하나씩 — 테두리 없이 바탕 색으로만 나눈다. 파란색은 안 쓴다(§7.2).
const TINTS = ['#2f6a4f', '#b08a2e', '#b0553a', '#7a5a8a', '#6b7d34', '#a8566e', '#8a6a4a', '#3f7a6c'];
const hashOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const tintOf = key => TINTS[hashOf(key) % TINTS.length];

export const BOARD_CSS = `
.kb { display: grid; gap: var(--space-4); }
.kb [hidden] { display: none !important; }
.kb-tools { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; font: 400 14px/20px var(--font-sans); color: var(--ink-2); }
.kb-tools .k-btn svg { margin-right: 4px; }
.kb-tools .k-btn[aria-pressed="true"] { background: var(--surface-2); border-color: var(--line-strong); }
.kb-tools .kb-count { margin: 0 var(--space-2); }
/* 벽: 타일 하나 = 학생 결과물 하나. 테두리·그림자 없이 옅은 바탕만 */
.kb-wall { display: grid; gap: ${GAP}px; align-items: start; }
.kb-wall__col { display: grid; gap: ${GAP}px; align-content: start; min-width: 0; }
.kb-tile { --t: var(--ink-3); background: color-mix(in srgb, var(--t) 12%, var(--surface)); box-shadow: inset 0 4px 0 var(--t); border-radius: var(--radius-md); overflow: hidden; min-width: 0; }
.kb-tile.is-mine { outline: 2px solid var(--t); outline-offset: 1px; }
.kb-tile .kb-tile__img { margin-top: 4px; }
.kb-tile__open { display: block; width: 100%; padding: 0; border: 0; background: none; text-align: left; color: inherit; font: inherit; cursor: pointer; }
.kb-tile__open:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.kb-tile__img { position: relative; display: block; background: var(--surface-2); }
.kb-tile__img img { display: block; width: 100%; height: auto; max-height: 340px; object-fit: cover; }
.kb-tile__more { position: absolute; right: 8px; bottom: 8px; padding: 0 8px; border-radius: 999px; background: rgb(0 0 0 / .6); color: #fff; font: 500 12px/22px var(--font-sans); }
.kb-tile__text { display: grid; gap: 4px; padding: 10px 12px 0; }
.kb-tile__sub { font: 600 15px/22px var(--font-sans); margin: 0; overflow-wrap: anywhere; }
.kb-tile__msg { font: 400 14px/21px var(--font-sans); color: var(--ink-2); margin: 0; display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-wrap; overflow-wrap: anywhere; }
.kb-tile__meta { display: flex; align-items: center; gap: 2px; padding: 6px 6px 8px 12px; font: 400 13px/20px var(--font-sans); color: var(--ink-3); }
.kb-tile__meta .who { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-tile .k-chip { margin-right: auto; }
.kb-cnt { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 6px; border: 0; background: none; border-radius: var(--radius-sm); color: var(--ink-2); font: 500 13px/20px var(--font-sans); cursor: pointer; }
.kb-cnt:hover { background: var(--surface-2); color: var(--ink); }
.kb-cnt[aria-pressed="true"] { color: var(--danger); }
.kb-cnt[aria-pressed="true"] svg { fill: currentColor; }
.kb-none { margin: 0; }
/* 칼럼형: 칼럼이 옆으로 늘어선다. 화면이 넓으면 칼럼이 폭을 나눠 채우고, 좁으면 옆으로 넘긴다.
   칼럼마다 색 하나 — 칼럼 바탕은 아주 옅게, 그 칼럼 글은 같은 색으로 조금 진하게 */
.kb-shelf { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(240px, 1fr); gap: var(--space-3); overflow-x: auto; padding-bottom: var(--space-2); align-items: start; }
.kb-shelf__col { --ct: var(--ink-3); display: grid; gap: ${GAP - 4}px; align-content: start; padding: var(--space-3); border-radius: var(--radius-md); background: color-mix(in srgb, var(--ct) 9%, transparent); min-height: 120px; }
.kb-shelf__col .kb-tile { background: color-mix(in srgb, var(--ct) 7%, var(--surface)); box-shadow: inset 0 4px 0 var(--ct); }
.kb-shelf__col .kb-tile.is-mine { outline-color: var(--ct); }
.kb-shelf__head { display: flex; align-items: center; gap: var(--space-2); font: 600 15px/22px var(--font-sans); margin: 0; padding: 0 0 6px 2px; color: color-mix(in srgb, var(--ct) 75%, var(--ink)); border-bottom: 2px solid var(--ct); }
.kb-shelf__head .n { font-weight: 400; color: var(--ink-3); }
.kb-shelf__head .k-ibtn { width: 28px; height: 28px; margin-left: auto; }
/* 창: 크게 보기·올리기 */
.kb-dlg { border: 0; padding: 0; border-radius: var(--radius-lg, 12px); background: var(--bg, var(--surface)); color: var(--ink); width: min(720px, 94vw); max-height: 92vh; }
.kb-dlg::backdrop { background: rgb(0 0 0 / .55); }
.kb-dlg__in { padding: var(--space-5); display: grid; gap: var(--space-3); }
.kb-dlg__top { display: flex; align-items: center; gap: var(--space-2); font: 400 14px/20px var(--font-sans); color: var(--ink-2); }
.kb-dlg__top .who { flex: 1; min-width: 0; }
.kb-dlg h2 { font: 600 20px/28px var(--font-sans); margin: 0; overflow-wrap: anywhere; }
.kb-dlg__msg { font: 400 16px/26px var(--font-sans); margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.kb-dlg__imgs { display: grid; gap: var(--space-2); }
.kb-dlg__imgs img { display: block; max-width: 100%; max-height: 70vh; margin: 0 auto; border-radius: var(--radius-sm); }
.kb-cm { display: grid; gap: var(--space-2); border-top: 1px solid var(--line); padding-top: var(--space-3); }
.kb-cm ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
.kb-cm li { font: 400 14px/20px var(--font-sans); }
.kb-cm li .who { color: var(--ink-2); font-weight: 500; margin-right: 6px; }
.kb-cm li .k-ibtn { width: 24px; height: 24px; vertical-align: middle; }
.kb-cm form { display: flex; gap: var(--space-2); }
.kb-cm .k-input { flex: 1; min-width: 0; }
.kb-drop { display: grid; place-items: center; gap: 2px; padding: var(--space-5) var(--space-4); border: 1.5px dashed var(--line-strong); border-radius: var(--radius-md); text-align: center; cursor: pointer; color: var(--ink-2); font: 500 14px/20px var(--font-sans); }
.kb-drop small { font: 400 13px/18px var(--font-sans); color: var(--ink-3); }
.kb-drop.is-over, .kb-drop:hover { border-color: var(--accent); color: var(--ink); }
.kb-prev { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.kb-prev:empty { display: none; }
.kb-prev span { position: relative; }
.kb-prev img { width: 96px; height: 96px; object-fit: cover; border-radius: var(--radius-sm); display: block; }
.kb-prev button { position: absolute; top: -8px; right: -8px; width: 24px; height: 24px; background: var(--surface); border: 1px solid var(--line-strong); border-radius: 50%; }
.kb-form .k-textarea { min-height: 96px; }
.kb-form__row { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
.kb-msg { font: 400 14px/20px var(--font-sans); color: var(--danger); }
.kb-msg:empty { display: none; }
`;

// 사진: 긴 변 640px, JPEG 0.65 — 글 하나에 base64 로 들어가고(문서 1MB 한도) 반 전체가 실시간으로 받으므로 작게
const shrink = file => new Promise((res, rej) => {
  const r = new FileReader();
  r.onerror = rej;
  r.onload = e => { const img = new Image(); img.onerror = rej; img.onload = () => {
    const max = 640; let w = img.width, h = img.height;
    if (w > max || h > max) { if (w > h) { h *= max / w; w = max; } else { w *= max / h; h = max; } }
    const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    res(c.toDataURL('image/jpeg', 0.65));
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
 * el 안에 결과물 벽을 그린다. board = 도구 블록의 {name, school, grade, group}, me = 학생 세션.
 * 돌려주는 함수를 부르면 실시간 듣기를 끈다(화면을 다시 그리기 전에).
 */
export function mountBoard(el, { board, me, lang = 'ko' }) {
  const t = T[lang] || T.ko, sfx = SFX[lang] || 'Ko';
  const myId = String(me?.id || ''), isMaster = !!me?.isMaster;
  let cls = null, posts = [], sort = 'new', alive = true, stopPosts = null, ro = null, ncols = 0;
  let viewing = null, cm = null;                         // 크게 보는 글, 그 글 댓글 { id, list, stop }
  let editing = null, imgs = [], busy = false;           // 올리기 창
  const $ = s => el.querySelector(s);
  el.classList.add('kb');
  el.innerHTML = `<p class="k-hint" style="margin:0">…</p>`;

  const ms = v => typeof v?.toMillis === 'function' ? v.toMillis() : v ? Date.parse(v) || 9e15 : 9e15; // 막 올린 글(시각 대기 중)은 맨 앞
  const subOf = p => p['sub' + sfx] || p.subKo || '', msgOf = p => p['msg' + sfx] || p.msgKo || '';
  const picsOf = p => (Array.isArray(p.imgs) ? p.imgs : []).map(safeImgUrl).filter(Boolean);
  const liked = id => { try { return !!localStorage.getItem('voted_' + id); } catch { return false; } };
  const colName = c => { const i = (cls.columns || []).indexOf(c); return i >= 0 ? ((lang !== 'ko' && cls['columns' + sfx]?.[i]) || c) : t.etc; };
  const when = v => { const d = v?.toDate?.() || (v ? new Date(v) : null); if (!d || isNaN(d)) return ''; const same = d.toDateString() === new Date().toDateString();
    return d.toLocaleString(lang === 'zh' ? 'zh-CN' : lang, same ? { hour: '2-digit', minute: '2-digit' } : { month: 'numeric', day: 'numeric' }); };
  const sorted = list => [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (sort === 'like' ? (Number(b.likes) || 0) - (Number(a.likes) || 0) : 0) || (ms(b.createdAt) - ms(a.createdAt)));
  const likeBtn = p => `<button type="button" class="kb-cnt" data-like="${esc(p.id)}" aria-pressed="${liked(p.id)}" aria-label="${esc(t.like)} ${Number(p.likes) || 0}">${icon('heart', 15)}${Number(p.likes) || 0}</button>`;

  function tileHtml(p) {
    if (!SAFE_ID.test(p.id)) return '';
    const sub = subOf(p), msg = msgOf(p), pics = picsOf(p), mine = myId && String(p.studentId) === myId;
    return `<article class="kb-tile${mine ? ' is-mine' : ''}" data-post="${esc(p.id)}" style="--t:${tintOf(p.studentId || p.id)}">
      <button type="button" class="kb-tile__open" data-open="${esc(p.id)}" aria-label="${esc(sub || msg.slice(0, 40) || p.name || '')}">
        ${pics.length ? `<span class="kb-tile__img"><img src="${esc(pics[0])}" alt="" loading="lazy">${pics.length > 1 ? `<span class="kb-tile__more">+${pics.length - 1}</span>` : ''}</span>` : ''}
        ${sub || msg ? `<span class="kb-tile__text">${sub ? `<span class="kb-tile__sub">${esc(sub)}</span>` : ''}${msg ? `<span class="kb-tile__msg">${esc(msg)}</span>` : ''}</span>` : ''}
      </button>
      <div class="kb-tile__meta">${p.pinned ? `<span class="k-chip">${icon('pin', 12)}${esc(t.pinned)}</span>` : `<span class="who">${esc(p.name || '')}${mine ? ` · ${esc(t.mine)}` : ''}</span>`}
        ${likeBtn(p)}<button type="button" class="kb-cnt" data-open="${esc(p.id)}" aria-label="${esc(t.comments)} ${Number(p.commentCount) || 0}">${icon('message', 15)}${Number(p.commentCount) || 0}</button></div>
    </article>`;
  }
  // 자유형: 가로로 먼저 채운다(새 글이 왼쪽 위부터). 칸 수는 폭에 맞춰.
  function paintWall() {
    const box = $('#kb-wall'); if (!box) return;
    $('#kb-count').textContent = t.count(posts.length);
    if (!posts.length) { box.className = ''; box.innerHTML = `<p class="k-hint kb-none">${esc(t.none)}</p>`; return; }
    if (cls.boardLayout === 'columns') {
      const cols = [...(cls.columns || [])]; if (posts.some(p => !cols.includes(p.column))) cols.push(null);
      box.className = 'kb-shelf';
      box.innerHTML = cols.map((c, ci) => { const ps = sorted(posts.filter(p => c === null ? !(cls.columns || []).includes(p.column) : p.column === c)), name = c === null ? t.etc : colName(c);
        return `<section class="kb-shelf__col" style="--ct:${c === null ? 'var(--ink-3)' : TINTS[ci % TINTS.length]}"><h3 class="kb-shelf__head">${esc(name)} <span class="n">${ps.length}</span>${c !== null ? `<button type="button" class="k-ibtn" data-add="${esc(c)}" aria-label="${esc(t.addTo(name))}" data-tip="${esc(t.addTo(name))}">${icon('plus', 16)}</button>` : ''}</h3>${ps.map(tileHtml).join('')}</section>`; }).join('');
      return;
    }
    const n = Math.max(1, Math.floor((box.clientWidth + GAP) / (TILE_W + GAP))); ncols = n;
    const cols = Array.from({ length: n }, () => []);
    sorted(posts).forEach((p, i) => cols[i % n].push(p));
    box.className = 'kb-wall'; box.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    box.innerHTML = cols.map(c => `<div class="kb-wall__col">${c.map(tileHtml).join('')}</div>`).join('');
  }

  // ── 크게 보기 + 댓글 ──
  function paintDetail() {
    const dlg = $('#kb-detail'), p = posts.find(x => x.id === viewing);
    if (!dlg) return;
    if (!p) { if (dlg.open) dlg.close(); return; }
    const typing = dlg.querySelector('[data-cform] input')?.value || '', focus = document.activeElement?.closest?.('[data-cform]');
    const sub = subOf(p), msg = msgOf(p), mine = myId && String(p.studentId) === myId;
    dlg.innerHTML = `<div class="kb-dlg__in">
      <div class="kb-dlg__top"><span class="who">${esc(p.name || '')}${p.num ? ` (${esc(p.num)})` : ''} · ${esc(when(p.createdAt))}${p.column ? ` · ${esc(colName(p.column))}` : ''}</span>
        ${mine ? `<button type="button" class="k-ibtn" data-edit="${esc(p.id)}" aria-label="${esc(t.edit)}" data-tip="${esc(t.edit)}">${icon('pencil', 16)}</button><button type="button" class="k-ibtn" data-del="${esc(p.id)}" aria-label="${esc(t.del)}" data-tip="${esc(t.del)}">${icon('trash', 16)}</button>` : ''}
        <button type="button" class="k-ibtn" data-close aria-label="${esc(t.close)}" data-tip="${esc(t.close)}">${icon('x')}</button></div>
      ${sub ? `<h2>${esc(sub)}</h2>` : ''}
      ${picsOf(p).length ? `<div class="kb-dlg__imgs">${picsOf(p).map(s => `<img src="${esc(s)}" alt="">`).join('')}</div>` : ''}
      ${msg ? `<p class="kb-dlg__msg">${fmtMsg(msg)}</p>` : ''}
      <div>${likeBtn(p)}</div>
      <div class="kb-cm"><span class="k-label">${esc(t.comments)} ${Number(p.commentCount) || 0}</span>
        ${cm?.list ? (cm.list.length ? `<ul>${cm.list.map(c => `<li><span class="who">${esc(c.name || '')}</span>${esc(c.text || '')}${myId && String(c.studentId) === myId ? ` <button type="button" class="k-ibtn" data-cdel="${esc(c.id)}" aria-label="${esc(t.del)}" data-tip="${esc(t.del)}">${icon('x', 13)}</button>` : ''}</li>`).join('')}</ul>` : `<p class="k-hint" style="margin:0">${esc(t.noComments)}</p>`) : ''}
        <form data-cform><input class="k-input" maxlength="500" placeholder="${esc(t.cph)}" aria-label="${esc(t.cph)}"><button class="k-ibtn" aria-label="${esc(t.send)}" data-tip="${esc(t.send)}">${icon('send', 16)}</button></form></div></div>`;
    const inp = dlg.querySelector('[data-cform] input'); inp.value = typing; if (focus) inp.focus();
  }
  function openDetail(id) {
    viewing = id; cm?.stop?.(); $('#kb-detail').innerHTML = '';
    cm = { id, list: null, stop: null };
    cm.stop = onSnapshot(query(collection(db, 'posts', id, 'comments'), orderBy('createdAt', 'asc')), s => {
      if (cm?.id !== id) return; cm.list = s.docs.filter(d => SAFE_ID.test(d.id)).map(d => ({ id: d.id, ...d.data() })); paintDetail();
    }, () => { if (cm?.id === id) { cm.list = []; paintDetail(); } });
    paintDetail(); $('#kb-detail').showModal();
  }
  const closeDetail = () => { viewing = null; cm?.stop?.(); cm = null; };

  // ── 올리기 창 ──
  function paintPrev() {
    $('#kb-prev').innerHTML = imgs.map((s, i) => `<span><img src="${esc(s)}" alt=""><button type="button" class="k-ibtn" data-rmimg="${i}" aria-label="${esc(t.removeImg)}">${icon('x', 12)}</button></span>`).join('');
    $('#kb-drop').hidden = imgs.length >= 4;
  }
  function openCompose(p = null, column = '') {
    editing = p?.id || null; imgs = p ? [...picsOf(p)] : [];
    const s = p ? SFX[p.srcLang] || 'Ko' : '';
    $('#kb-ctitle').textContent = p ? t.editTitle : t.addTitle;
    $('#kb-sub').value = p ? p['sub' + s] || '' : ''; $('#kb-text').value = p ? p['msg' + s] || '' : '';
    if ($('#kb-col')) $('#kb-col').value = p ? p.column || '' : column;
    $('#kb-send').textContent = p ? t.save : t.post; $('#kb-err').textContent = '';
    paintPrev(); $('#kb-compose').showModal();
  }
  async function addFiles(files) {
    for (const f of [...files]) { if (imgs.length >= 4) break; if (!f?.type?.startsWith('image/')) continue; try { imgs.push(await shrink(f)); } catch {} }
    paintPrev();
  }
  async function submit(e) {
    e.preventDefault(); if (busy) return;
    const sub = $('#kb-sub').value.trim(), msg = $('#kb-text').value.trim(), column = $('#kb-col')?.value || '';
    const say = m => { $('#kb-err').textContent = m; };
    if (!sub && !msg && !imgs.length) return say(t.empty);
    if (cls.boardLayout === 'columns' && !column) return say(t.pickCol);
    busy = true; say(''); $('#kb-send').disabled = true; $('#kb-send').textContent = t.posting;
    try {
      let tr = {}; for (const s of Object.values(SFX)) { tr['sub' + s] = ''; tr['msg' + s] = ''; }
      if (sub || msg) { try { tr = await translateAll(sub, msg, lang); } catch { tr['sub' + sfx] = sub; tr['msg' + sfx] = msg; } }
      if (editing) await updateDoc(doc(db, 'posts', editing), { srcLang: lang, ...tr, imgs, updatedAt: serverTimestamp(), ...(cls.boardLayout === 'columns' ? { column } : {}) });
      else await addDoc(collection(db, 'posts'), { classTitle: cls.name, boardKey: boardKeyOf(cls), grade: cls.grade || '', group: cls.group || '',
        num: String(me.number || ''), name: me.name || '', studentId: myId, srcLang: lang, ...tr, imgs,
        column: cls.boardLayout === 'columns' ? column : '', likes: 0, pinned: false, deleted: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      editing = null; imgs = []; $('#kb-compose').close();
    } catch (err) { say(`${t.err}: ${err.code || err.message}`); }
    busy = false; $('#kb-send').disabled = false; $('#kb-send').textContent = editing ? t.save : t.post;
  }

  async function start() {
    await authReady();
    const snap = await getDocs(query(collection(db, 'classes'), where('name', '==', board.name || '')));
    cls = snap.docs.map(d => d.data()).find(x => (x.schoolName || '') === (board.school || '') && (x.grade || '') === (board.grade || '') && (x.group || '') === (board.group || ''));
    if (!alive) return;
    if (!cls) { el.innerHTML = `<div class="k-callout" style="max-width:560px"><span>${esc(t.notFound)}</span></div>`; return; }
    const ex = cls['ex' + sfx] || cls.ex || '', desc = cls['desc' + sfx] || cls.desc || '', isCols = cls.boardLayout === 'columns';
    el.innerHTML = `${desc ? `<p class="k-tool__desc" style="margin:0;max-width:640px">${fmtMsg(desc)}</p>` : ''}
      <div class="kb-tools">${isCols ? '' : `<button type="button" class="k-btn k-btn--primary" data-add="">${icon('plus', 16)}${esc(t.add)}</button>`}<span class="kb-count" id="kb-count"></span>
        <button type="button" class="k-btn k-btn--sm" data-sort="new" aria-pressed="true">${esc(t.newest)}</button><button type="button" class="k-btn k-btn--sm" data-sort="like" aria-pressed="false">${esc(t.liked)}</button></div>
      <div id="kb-wall"><p class="k-hint" style="margin:0">…</p></div>
      <dialog class="kb-dlg" id="kb-detail"></dialog>
      <dialog class="kb-dlg" id="kb-compose"><form class="kb-dlg__in kb-form" id="kb-form">
        <div class="kb-dlg__top"><h2 id="kb-ctitle" style="flex:1">${esc(t.addTitle)}</h2><button type="button" class="k-ibtn" data-cclose aria-label="${esc(t.close)}">${icon('x')}</button></div>
        ${ex ? `<div class="k-callout"><span class="k-callout__label">${esc(t.ex)}</span><span>${fmtMsg(ex)}</span></div>` : ''}
        ${isCols ? `<select class="k-select" id="kb-col" aria-label="${esc(t.column)}" style="max-width:260px"><option value="">${esc(t.column)}</option>${(cls.columns || []).map(c => `<option value="${esc(c)}">${esc(colName(c))}</option>`).join('')}</select>` : ''}
        <label class="kb-drop" id="kb-drop">${icon('image', 22)}<span>${esc(t.drop)}</span><small>${esc(t.dropSub)}</small><input type="file" id="kb-file" accept="image/*" multiple hidden></label>
        <div class="kb-prev" id="kb-prev"></div>
        <input class="k-input" id="kb-sub" maxlength="100" placeholder="${esc(t.sub)}" aria-label="${esc(t.sub)}">
        <textarea class="k-textarea" id="kb-text" maxlength="3000" placeholder="${esc(t.msg)}" aria-label="${esc(t.msg)}"></textarea>
        <div class="kb-form__row"><button class="k-btn k-btn--primary" id="kb-send" type="submit">${esc(t.post)}</button><button class="k-btn" type="button" data-cclose>${esc(t.cancel)}</button><span class="kb-msg" id="kb-err" role="alert"></span></div>
      </form></dialog>`;
    $('#kb-detail').addEventListener('close', closeDetail);
    $('#kb-detail').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); }); // 바깥 누르면 닫기
    const drop = $('#kb-drop');
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('is-over'); addFiles(e.dataTransfer.files); });
    $('#kb-compose').addEventListener('paste', e => { const f = [...(e.clipboardData?.items || [])].filter(i => i.type.startsWith('image/')).map(i => i.getAsFile()); if (f.length) { e.preventDefault(); addFiles(f); } });
    ro = new ResizeObserver(() => { const box = $('#kb-wall'); if (box && cls.boardLayout !== 'columns' && posts.length && Math.max(1, Math.floor((box.clientWidth + GAP) / (TILE_W + GAP))) !== ncols) paintWall(); });
    ro.observe($('#kb-wall'));
    // ohdlet 과 같은 고르기: 이 게시판 열쇠(또는 옛 글·대상만 바뀐 글), 게시판 학년·반, AI 실험실 반별 글
    const key = boardKeyOf(cls), base = boardKeyBase(cls), cg = nv(cls.grade), cc = nv(cls.group);
    const keep = p => !p.deleted && (!p.boardKey || p.boardKey === key || p.boardKey.startsWith(base))
      && (!cg || nv(p.grade) === cg) && (!cc || nv(p.group) === cc)
      && (p.aiScope !== 'class' || isMaster || (nv(p.aiGrade) === nv(me.grade) && nv(p.aiClass) === nv(me.class)));
    stopPosts = onSnapshot(query(collection(db, 'posts'), where('classTitle', '==', cls.name)), s => {
      posts = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(keep);
      paintWall(); if (viewing) paintDetail();
    }, e => { const b = $('#kb-wall'); if (b) b.innerHTML = `<p class="k-hint" style="margin:0">${esc(t.fail)} (${esc(e.code || e.message)})</p>`; });
  }

  async function onClick(e) {
    const b = e.target.closest('button'); if (!b || !el.contains(b)) return;
    if (b.dataset.sort) { sort = b.dataset.sort; el.querySelectorAll('[data-sort]').forEach(x => x.setAttribute('aria-pressed', x === b)); return paintWall(); }
    if (b.dataset.add != null) return openCompose(null, b.dataset.add);
    if (b.hasAttribute('data-cclose')) return $('#kb-compose').close();
    if (b.dataset.rmimg != null) { imgs.splice(Number(b.dataset.rmimg), 1); return paintPrev(); }
    if (b.hasAttribute('data-close')) return $('#kb-detail').close();
    if (b.dataset.open) return openDetail(b.dataset.open);
    if (b.dataset.like) {
      const p = posts.find(x => x.id === b.dataset.like); if (!p) return;
      const k = 'voted_' + p.id; let had = false; try { had = !!localStorage.getItem(k); had ? localStorage.removeItem(k) : localStorage.setItem(k, '1'); } catch {}
      p.likes = Math.max(0, (Number(p.likes) || 0) + (had ? -1 : 1)); paintWall(); if (viewing) paintDetail();
      updateDoc(doc(db, 'posts', p.id), { likes: increment(had ? -1 : 1), updatedAt: serverTimestamp() }).catch(err => console.warn('like', err));
      return;
    }
    if (b.dataset.edit) { const p = posts.find(x => x.id === b.dataset.edit); $('#kb-detail').close(); if (p) openCompose(p); return; }
    if (b.dataset.del) {
      if (!confirm(t.delQ)) return;
      try { await updateDoc(doc(db, 'posts', b.dataset.del), { deleted: true, updatedAt: serverTimestamp() }); $('#kb-detail').close(); }
      catch (err) { alert(`${t.err}: ${err.code || err.message}`); }
      return;
    }
    if (b.dataset.cdel && viewing) {
      if (!confirm(t.delC)) return;
      try { await deleteDoc(doc(db, 'posts', viewing, 'comments', b.dataset.cdel)); await updateDoc(doc(db, 'posts', viewing), { commentCount: increment(-1), updatedAt: serverTimestamp() }); }
      catch (err) { alert(`${t.err}: ${err.code || err.message}`); }
    }
  }
  async function onSubmit(e) {
    if (e.target.id === 'kb-form') return submit(e);
    const f = e.target.closest('[data-cform]'); if (!f || !viewing) return;
    e.preventDefault();
    const pid = viewing, inp = f.querySelector('input'), text = inp.value.trim(); if (!text) return;
    inp.disabled = true;
    try {
      await addDoc(collection(db, 'posts', pid, 'comments'), { studentId: myId, name: me.name || '', num: String(me.number || ''), text, createdAt: serverTimestamp() });
      await updateDoc(doc(db, 'posts', pid), { commentCount: increment(1), updatedAt: serverTimestamp() });
      inp.value = ''; const now = $('#kb-detail [data-cform] input'); if (now) { now.value = ''; now.focus(); }
    } catch (err) { alert(`${t.err}: ${err.code || err.message}`); }
    inp.disabled = false;
  }
  const onChange = e => { if (e.target.id === 'kb-file') { addFiles(e.target.files).then(() => { e.target.value = ''; }); } };
  el.addEventListener('click', onClick); el.addEventListener('submit', onSubmit); el.addEventListener('change', onChange);
  start().catch(e => { if (alive) el.innerHTML = `<p class="k-hint">${esc(t.fail)} (${esc(e.code || e.message)})</p>`; });
  return () => {
    alive = false; stopPosts?.(); closeDetail(); ro?.disconnect();
    el.removeEventListener('click', onClick); el.removeEventListener('submit', onSubmit); el.removeEventListener('change', onChange);
  };
}

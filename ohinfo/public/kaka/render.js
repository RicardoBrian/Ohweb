// 차시 문서 그리기 — 선생님 미리 보기·발표(admin.kakainfo.com/k/)와 학생 화면(kakainfo.com/k/)이 같이 쓴다.
// 선생님 화면은 https://kakainfo.com/kaka/render.js 로 불러온다(_headers 의 CORS 허용).
// 문서: { blocks: [{id, type, data}], tr: { zh|ru|en: { [blockId]: { src, data } } } }
export const LANGS = [['ko', '한국어'], ['zh', '中文'], ['ru', 'Русский'], ['en', 'English']];
export const TOOLS = { scratch: '스크래치', python: '파이썬', quiz: '확인 문제', board: '게시판', colab: '코랩', ailab: 'AI 실험실', appinventor: '앱 인벤터 실행기', makecode: 'MakeCode' };

// Firestore는 undefined 값과 배열 안의 배열(표 칸)을 받지 않는다 → 저장할 때 {_a: [...]}로 감싸고, 읽을 때 푼다.
export function fsEncode(v, inArr = false) {
  if (Array.isArray(v)) { const a = v.map(x => fsEncode(x, true)); return inArr ? { _a: a } : a; }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, fsEncode(x)]));
  return v;
}
export function fsDecode(v) {
  if (Array.isArray(v)) return v.map(fsDecode);
  if (v && typeof v === 'object') { if (Array.isArray(v._a) && Object.keys(v).length === 1) return v._a.map(fsDecode); return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fsDecode(x)])); }
  return v;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 구글 드라이브 공유 링크 → 바로 보이는 그림 주소
export function driveImg(url) {
  const m = String(url || '').match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})/);
  return m ? `https://lh3.googleusercontent.com/d/${m[1]}` : url;
}

// 임베드: 원래 주소 → { src: 넣을 주소, kind: ratio(16:9) | tall(긴 문서) | default(480px) | html(업로드 HTML, 격리) | video | audio }
// ohnotion/lib/notion.js providerEmbed 와 같은 규칙.
export function embedOf(url, as = '') {
  url = String(url || '').trim();
  if (!/^https:\/\//i.test(url)) return null;
  if (as === 'html' || as === 'video' || as === 'audio') return { src: url, kind: as };
  if (as === 'pdf') return { src: url, kind: 'tall' };
  let m;
  if ((m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/))) { const t = url.match(/[?&]t=(\d+)/); return { src: `https://www.youtube.com/embed/${m[1]}${t ? `?start=${t[1]}` : ''}`, kind: 'ratio' }; }
  if ((m = url.match(/vimeo\.com\/(\d+)/))) return { src: `https://player.vimeo.com/video/${m[1]}`, kind: 'ratio' };
  if ((m = url.match(/docs\.google\.com\/presentation\/d\/([\w-]+)/))) return { src: `https://docs.google.com/presentation/d/${m[1]}/embed`, kind: 'ratio' };
  if ((m = url.match(/docs\.google\.com\/document\/d\/([\w-]+)/))) return { src: `https://docs.google.com/document/d/${m[1]}/preview`, kind: 'tall' };
  if ((m = url.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/))) return { src: `https://docs.google.com/spreadsheets/d/${m[1]}/preview`, kind: 'tall' };
  if (/docs\.google\.com\/forms\//.test(url)) { try { const u = new URL(url.replace(/\/edit(\?|#|$)/, '/viewform$1')); u.searchParams.set('embedded', 'true'); return { src: u.href, kind: 'tall' }; } catch { /* 기본 */ } }
  if ((m = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/))) return { src: `https://drive.google.com/file/d/${m[1]}/preview`, kind: 'ratio' };
  if (/figma\.com\/(file|design|proto|board)\//.test(url)) return { src: `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(url)}`, kind: 'ratio' };
  if ((m = url.match(/codepen\.io\/([\w-]+)\/pen\/([\w-]+)/))) return { src: `https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result`, kind: 'tall' };
  if ((m = url.match(/loom\.com\/share\/([\w-]+)/))) return { src: `https://www.loom.com/embed/${m[1]}`, kind: 'ratio' };
  if (/canva\.com\/design\/.+\/view/.test(url)) return { src: url.includes('embed') ? url : `${url}${url.includes('?') ? '&' : '?'}embed`, kind: 'ratio' };
  if (/\.pdf(\?|$)/i.test(url)) return { src: url, kind: 'tall' };
  if (/\.html?(\?|$)/i.test(url)) return { src: url, kind: 'html' };
  return { src: url, kind: 'default' };
}
export function embedHtml(d) {
  const e = embedOf(d.url, d.as);
  if (!e) return '';
  const cap = d.caption ? `<figcaption>${clean(d.caption)}</figcaption>` : '';
  const open = `<a class="kd-embed__open" href="${esc(d.url)}" target="_blank" rel="noopener">새 탭에서 열기</a>`;
  if (e.kind === 'video') return `<figure class="kd-embed"><video src="${esc(e.src)}" controls preload="metadata"></video>${cap}</figure>`;
  if (e.kind === 'audio') return `<figure class="kd-embed"><audio src="${esc(e.src)}" controls preload="none"></audio>${cap}</figure>`;
  const frame = e.kind === 'html'
    ? `<iframe src="${esc(e.src)}" sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads" loading="lazy" title="${esc(String(d.caption || '').replace(/<[^>]+>/g, '') || 'HTML')}"></iframe>`
    : `<iframe src="${esc(e.src)}" loading="lazy" allowfullscreen allow="autoplay; fullscreen; picture-in-picture; clipboard-write" referrerpolicy="strict-origin-when-cross-origin" title="임베드"></iframe>`;
  return `<figure class="kd-embed kd-embed--${e.kind}"><div class="kd-embed__frame">${frame}</div>${cap}${open}</figure>`;
}

// 글 안 서식은 편집기가 만드는 몇 가지만 남긴다(굵게·기울임·밑줄·형광·코드·링크·줄바꿈).
const KEEP = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'MARK', 'CODE', 'A', 'BR']);
export function clean(html) {
  const doc = new DOMParser().parseFromString(`<div>${html ?? ''}</div>`, 'text/html');
  const walk = node => {
    for (const c of [...node.childNodes]) {
      if (c.nodeType === 3) continue;
      if (c.nodeType !== 1 || !KEEP.has(c.tagName)) { if (c.nodeType === 1) { walk(c); c.replaceWith(...c.childNodes); } else c.remove(); continue; }
      const href = c.tagName === 'A' ? c.getAttribute('href') : null;
      for (const a of [...c.attributes]) c.removeAttribute(a.name);
      if (href && /^https?:\/\//.test(href)) { c.setAttribute('href', href); c.setAttribute('target', '_blank'); c.setAttribute('rel', 'noopener'); }
      walk(c);
    }
  };
  walk(doc.body.firstChild);
  return doc.body.firstChild.innerHTML;
}

// ── 번역할 글 꺼내기 / 번역 글 넣기 (블록 구조는 그대로) ──
const listTexts = items => items.flatMap(it => [it.content ?? '', ...listTexts(it.items || [])]);
const listPut = (items, q) => items.map(it => ({ ...it, content: q.shift() ?? '', items: listPut(it.items || [], q) }));
// 확인 문제: 문제·보기·해설(모두 HTML 글)만 번역한다. 정답은 번역본에 넣지 않는다.
const quizTexts = qs => qs.flatMap(x => [x.q ?? '', ...(x.type === 'mc' ? (x.options || []) : []), x.explain ?? '']);
const quizPut = (qs, q) => qs.map(x => ({ id: x.id, type: x.type, q: q.shift() ?? '', ...(x.type === 'mc' ? { options: (x.options || []).map(() => q.shift() ?? '') } : {}), explain: q.shift() ?? '' }));
export function textsOf(b) {
  const d = b.data || {};
  switch (b.type) {
    case 'header': case 'paragraph': return [d.text ?? ''];
    case 'list': return listTexts(d.items || []);
    case 'callout': return [d.text ?? ''];
    case 'image': case 'embed': return [d.caption ?? ''];
    case 'table': return (d.content || []).flat();
    case 'tool': return [d.title ?? '', d.desc ?? '', ...(d.tool === 'quiz' ? quizTexts(d.questions || []) : [])];
    case 'timer': return [d.label ?? ''];
    case 'toggle': return [d.text ?? '', ...(d.blocks || []).flatMap(textsOf)];
    case 'columns': return (d.cols || []).flat().flatMap(textsOf);
    default: return [];
  }
}
// 안쪽 블록(접기·2단)에 번역 글을 차례로 나눠 넣는다
const putInner = (blocks, q) => blocks.map(x => ({ ...x, data: withTexts(x, q.splice(0, textsOf(x).length)) }));
export function withTexts(b, texts) {
  const q = [...texts], d = b.data || {};
  switch (b.type) {
    case 'header': case 'paragraph': case 'callout': return { ...d, text: q[0] ?? '' };
    case 'list': return { ...d, items: listPut(d.items || [], q) };
    case 'image': case 'embed': return { ...d, caption: q[0] ?? '' };
    case 'table': return { ...d, content: (d.content || []).map(r => r.map(() => q.shift() ?? '')) };
    case 'tool': { const out = { ...d, title: q[0] ?? '', desc: q[1] ?? '' }; q.splice(0, 2); if (d.tool === 'quiz') out.questions = quizPut(d.questions || [], q); return out; }
    case 'timer': return { ...d, label: q[0] ?? '' };
    case 'toggle': { q.shift(); return { ...d, text: texts[0] ?? '', blocks: putInner(d.blocks || [], q) }; }
    case 'columns': return { ...d, cols: (d.cols || []).map(c => putInner(c, q)) };
    default: return d;
  }
}
export const needsTr = b => textsOf(b).some(t => String(t).replace(/<[^>]+>|&nbsp;/g, '').trim());
// 원문이 바뀌었는지 알아보는 표(짧은 해시)
export function srcKey(b) {
  const s = JSON.stringify(textsOf(b));
  let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
// 언어에 맞는 블록: 번역이 있으면 번역, 없으면 한국어
// 게시판(ohdlet) 바로 열기 주소 — ohdlet.html 의 openBoardFromUrl
export const boardHref = x => `/ohdlet.html?${new URLSearchParams({ board: x.name, school: x.school || '', grade: x.grade || '', group: x.group || '' })}`;
export function localized(doc, lang) {
  const tr = (lang !== 'ko' && doc.tr?.[lang]) || {};
  return (doc.blocks || []).map(b => tr[b.id] ? { ...b, data: { ...b.data, ...tr[b.id].data }, stale: tr[b.id].src !== srcKey(b) } : { ...b, missing: lang !== 'ko' && needsTr(b) });
}

// ── 그리기 ──
// 확인 문제(연습): 문제마다 고르기·쓰기 → [확인](학생 화면 index.html 이 서버 quiz-check 로). 정답·해설은 서버만 갖고 있다.
function quizHtml(b, mode) {
  const qs = b.data.questions || [];
  if (!qs.length) return '';
  return `<ol class="kd-quiz" data-block="${esc(b.id)}">${qs.map((x, i) => `<li class="kd-q" data-q="${esc(x.id)}" data-type="${x.type === 'mc' ? 'mc' : 'sa'}">
    <div class="kd-q__text">${clean(x.q || '')}</div>
    ${x.type === 'mc' ? `<div class="kd-q__opts" role="radiogroup">${(x.options || []).map((o, oi) => `<label class="kd-q__opt"><input type="radio" name="q-${esc(b.id)}-${esc(x.id)}" value="${oi}"${mode === 'read' ? '' : ' disabled'}><span>${clean(o)}</span></label>`).join('')}</div>`
      : `<input class="k-input kd-q__in" maxlength="200" autocomplete="off" spellcheck="false" aria-label="${i + 1}"${mode === 'read' ? '' : ' disabled'}>`}
    ${mode === 'read' ? `<div class="kd-q__foot"><button class="k-btn k-btn--sm" type="button" data-check>확인</button><span class="kd-q__res" aria-live="polite"></span></div><div class="kd-q__explain" hidden></div>` : ''}</li>`).join('')}</ol>`;
}

const listHtml = (d, items) => {
  const tag = d.style === 'ordered' ? 'ol' : 'ul';
  return `<${tag} class="kd-list">${items.map(it => `<li>${d.style === 'checklist' ? `<span class="kd-check ${it.meta?.checked ? 'is-on' : ''}"></span>` : ''}${clean(it.content)}${it.items?.length ? listHtml(d, it.items) : ''}</li>`).join('')}</${tag}>`;
};
export function blockHtml(b, { mode = 'read' } = {}) {
  const d = b.data || {};
  switch (b.type) {
    case 'header': { const lv = Math.min(3, Math.max(1, d.level || 2)); return `<h${lv + 1} class="kd-h kd-h${lv}">${clean(d.text)}</h${lv + 1}>`; }
    case 'paragraph': return clean(d.text) ? `<p class="kd-p">${clean(d.text)}</p>` : '';
    case 'list': return listHtml(d, d.items || []);
    case 'callout': return `<div class="k-callout kd-callout ${d.tone ? 'k-callout--' + d.tone : ''}"><span>${clean(d.text)}</span></div>`;
    case 'image': return d.url ? `<figure class="kd-fig"><img src="${esc(driveImg(d.url))}" alt="${esc(String(d.caption || '').replace(/<[^>]+>/g, ''))}" loading="lazy">${d.caption ? `<figcaption>${clean(d.caption)}</figcaption>` : ''}</figure>` : '';
    case 'embed': return embedHtml(d);
    case 'toggle': { const lv = d.level ? Math.min(3, Math.max(1, d.level)) : 0;
      return `<details class="kd-toggle${lv ? ' kd-toggle--h' : ''}"><summary>${lv ? `<span class="kd-h kd-h${lv}">${clean(d.text)}</span>` : clean(d.text)}</summary><div class="kd-toggle__body">${(d.blocks || []).map(x => blockHtml(x, { mode })).join('')}</div></details>`; }
    case 'columns': return `<div class="kd-cols" style="--kd-n:${(d.cols || []).length || 2}">${(d.cols || []).map(c => `<div class="kd-col">${c.map(x => blockHtml(x, { mode })).join('')}</div>`).join('')}</div>`;
    case 'code': return `<div class="k-code kd-code"><pre>${esc(d.code)}</pre></div>`;
    case 'table': return `<div class="kd-table"><table class="k-table">${(d.content || []).map((r, i) => `<tr>${r.map(c => (i === 0 && d.withHeadings) ? `<th>${clean(c)}</th>` : `<td>${clean(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
    case 'tool': return `<div class="k-tool kd-tool" data-block="${esc(b.id)}"><div class="k-tool__head"><span class="k-tag">${esc(TOOLS[d.tool] || d.tool)}</span><span class="k-tool__name">${esc(d.title)}</span></div>${d.desc ? `<p class="k-tool__desc">${clean(d.desc)}</p>` : ''}${d.tool === 'quiz' ? quizHtml(b, mode) : ''}${mode === 'read' && (['python', 'scratch', 'colab', 'appinventor'].includes(d.tool)) ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="${d.tool}"></div>` : ''}${mode === 'read' && d.tool === 'board' && d.board?.name ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="board" data-href="${esc(boardHref(d.board))}" data-board="${esc(JSON.stringify(d.board))}"></div>` : ''}${mode === 'read' && d.tool === 'ailab' && d.lab?.id ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="ailab" data-href="/ailab.html?as=${encodeURIComponent(d.lab.id)}"></div>` : ''}</div>`;
    case 'timer': return mode === 'slide' ? `<div class="kd-timer" data-min="${Number(d.minutes) || 5}"><button class="k-btn kd-timer__btn">${Number(d.minutes) || 5}분 타이머 시작</button><span class="kd-timer__label">${esc(d.label)}</span></div>` : '';
    case 'note': case 'slide': return '';
    default: return '';
  }
}
export const renderBlocks = (blocks, opt) => blocks.map(b => {
  const h = blockHtml(b, opt);
  return h && (b.stale || b.missing) && opt?.marks ? `<div class="kd-mark" title="${b.stale ? '원문이 바뀌었습니다' : '번역이 없습니다'}">${h}</div>` : h;
}).join('');

// 발표: 슬라이드 나눔 블록과 제목1에서 장을 나눈다(지금 노션 발표와 같은 규칙). 빈 장은 버린다.
export function splitSlides(blocks) {
  const out = [[]];
  for (const b of blocks) {
    if (b.type === 'slide') { out.push([]); continue; }
    if (b.type === 'header' && (b.data?.level || 2) === 1 && out.at(-1).length) out.push([]);
    out.at(-1).push(b);
  }
  return out.filter(s => s.some(b => b.type !== 'note'));
}

export const DOC_CSS = `
.kd { max-width: var(--reading-w); font: 400 18px/30px var(--font-sans); color: var(--ink); }
.kd > * { margin: 0 0 16px; }
.kd-h { font-weight: 600; margin: 32px 0 12px; } .kd-h1 { font-size: 28px; line-height: 36px; } .kd-h2 { font-size: 22px; line-height: 30px; } .kd-h3 { font-size: 19px; line-height: 28px; }
.kd > .kd-h:first-child { margin-top: 0; }
.kd a:not(.k-btn) { color: var(--accent-ink); }
.kd mark { background: var(--warn-soft); color: inherit; }
.kd code { font: 400 .88em var(--font-mono); background: var(--surface-2); padding: 1px 5px; border-radius: var(--radius-sm); }
.kd-list { padding-left: 1.4em; } .kd-list li { margin: 4px 0; }
.kd-check { display: inline-block; width: 14px; height: 14px; border: 1.5px solid var(--line-strong); border-radius: 3px; margin-right: 8px; vertical-align: -1px; }
.kd-check.is-on { background: var(--accent); border-color: var(--accent); }
.kd-fig img { max-width: 100%; border-radius: var(--radius-md); display: block; } .kd-fig figcaption { font-size: 14px; color: var(--ink-2); margin-top: 6px; }
.kd-code pre { margin: 0; padding: 12px 14px; overflow-x: auto; font: 400 15px/24px var(--font-mono); }
.kd-table { overflow-x: auto; }
.kd .k-table { font: inherit; } .kd .k-table th { font: 600 .85em/1.4 var(--font-sans); color: var(--ink-2); } .kd .k-table td, .kd .k-table th { padding: .45em .8em; }
.kd-embed__frame { position: relative; width: 100%; border: 1px solid var(--line); border-radius: var(--radius-md); overflow: hidden; background: #fff; }
.kd-embed__frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.kd-embed--ratio .kd-embed__frame { aspect-ratio: 16 / 9; border: 0; background: var(--surface-2); }
.kd-embed--tall .kd-embed__frame, .kd-embed--html .kd-embed__frame { height: 75vh; min-height: 480px; }
.kd-embed--default .kd-embed__frame { height: 480px; }
.kd-embed video { width: 100%; border-radius: var(--radius-md); display: block; } .kd-embed audio { width: 100%; }
.kd-embed figcaption { font-size: 14px; color: var(--ink-2); margin-top: 6px; }
.kd-embed__open { display: inline-block; margin-top: 4px; font-size: 13px; line-height: 20px; color: var(--ink-3) !important; }
.kd-toggle > summary { cursor: pointer; list-style: none; position: relative; padding-left: 26px; }
.kd-toggle > summary::-webkit-details-marker { display: none; }
.kd-toggle > summary::before { content: ""; position: absolute; left: 6px; top: calc(15px - 5px); border: 5px solid transparent; border-left: 7px solid var(--ink-2); border-right: 0; transition: transform .12s ease-out; }
.kd-toggle[open] > summary::before { transform: rotate(90deg); }
.kd-toggle--h > summary::before { top: calc(.75em - 5px); }
.kd-toggle > summary .kd-h { display: inline; margin: 0; }
.kd-toggle__body { padding: 8px 0 0 26px; } .kd-toggle__body > * { margin: 0 0 12px; }
.kd-cols { display: grid; grid-template-columns: repeat(var(--kd-n), minmax(0, 1fr)); gap: 24px; }
.kd-col > * { margin: 0 0 12px; } .kd-col > .kd-h:first-child { margin-top: 0; }
@media (max-width: 640px) { .kd-cols { grid-template-columns: 1fr; } }
.kd-mark { box-shadow: -10px 0 0 -7px var(--warn); }
`;

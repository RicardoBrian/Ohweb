// 차시 문서 그리기 — 선생님 미리 보기·발표(admin.kakainfo.com/k/)와 학생 화면(kakainfo.com/k/)이 같이 쓴다.
// 선생님 화면은 https://kakainfo.com/kaka/render.js 로 불러온다(_headers 의 CORS 허용).
// 문서: { blocks: [{id, type, data}], tr: { zh|ru|en: { [blockId]: { src, data } } } }
export const LANGS = [['ko', '한국어'], ['zh', '中文'], ['ru', 'Русский'], ['en', 'English']];
// 학생 화면 언어별 도구 이름(blockHtml 의 lang)
const TOOLS_TR = {
  zh: { scratch: 'Scratch', python: 'Python', quiz: '小测验', board: '留言板', colab: 'Colab', ailab: 'AI实验室', exam: '考试', survey: '问卷', consent: '同意书', appinventor: 'App Inventor', makecode: 'MakeCode', write: '写作', report: '报告' },
  ru: { scratch: 'Scratch', python: 'Python', quiz: 'Проверка', board: 'Доска', colab: 'Colab', ailab: 'AI-лаборатория', exam: 'Экзамен', survey: 'Опрос', consent: 'Согласие', appinventor: 'App Inventor', makecode: 'MakeCode', write: 'Текст', report: 'Отчёт' },
  en: { scratch: 'Scratch', python: 'Python', quiz: 'Quiz', board: 'Board', colab: 'Colab', ailab: 'AI Lab', exam: 'Exam', survey: 'Survey', consent: 'Consent', appinventor: 'App Inventor', makecode: 'MakeCode', write: 'Writing', report: 'Report' },
};
const COPY_L = { ko: ['복사', '복사됨'], zh: ['复制', '已复制'], ru: ['Копировать', 'Скопировано'], en: ['Copy', 'Copied'] };
const copyL = el => COPY_L[el?.closest?.('[lang]')?.getAttribute('lang')?.slice(0, 2)] || COPY_L.ko;
// 설문 도구: 어느 설문인지(pre|post). 값이 지워졌어도 [열기]가 사라지지 않게 제목(번역 포함)으로 짐작한다.
const surveyOf = d => /^[a-z]+$/.test(d.survey || '') ? d.survey : /사후|post|课后|после/i.test(d.title || '') ? 'post' : 'pre';
export const TOOLS = { scratch: '스크래치', python: '파이썬', quiz: '확인 문제', board: '게시판', colab: '코랩', ailab: 'AI 실험실', exam: '시험', survey: '설문', consent: '동의서', appinventor: '앱 인벤터 실행기', makecode: 'MakeCode', write: '글쓰기', report: '보고서' };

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

// 코드 언어: 저장 값 → 화면 이름 (Prism 이름이 다르면 PRISM_OF)
export const CODE_LANGS = { python: 'Python', javascript: 'JavaScript', html: 'HTML', css: 'CSS', c: 'C', cpp: 'C++', java: 'Java', json: 'JSON', sql: 'SQL', bash: 'Bash', text: '글' };
const PRISM_OF = { html: 'markup', text: 'none' };

// ── 화면에 붙은 뒤: 수식(KaTeX)·코드 색(Prism)·코드 복사 ──
// .kd 안에 수식·언어 코드가 들어오면 그때 한 번 라이브러리를 불러 그린다. 편집 중인 글(contenteditable)은 건드리지 않는다.
const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist', PRISM = 'https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0';
const loaded = {};
const load = (src, css) => (loaded[src] ||= new Promise((res, rej) => {
  if (css) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: css }));
  document.head.append(Object.assign(document.createElement('script'), { src, onload: res, onerror: rej }));
}));
// ── 실행 칸(보기 코드·연습 칸) — 코드 블록 run, §8.24. 실행은 시험·파이썬 도구와 같은 서버(/api/run-python) ──
const RUN_URL = typeof location !== 'undefined' && /(^|\.)kakainfo\.com$/.test(location.hostname) ? 'https://kakainfo.com/api/run-python' : '/api/run-python';
const RUN_L = { ko: ['실행', '입력', '실행 중…', '(출력 없음)', '시간이 너무 오래 걸려 멈췄습니다', '실행하지 못했습니다. 잠시 뒤 다시 눌러 보세요.', '처음 코드로'],
  en: ['Run', 'Input', 'Running…', '(no output)', 'Stopped: took too long', 'Could not run. Try again in a moment.', 'Reset code'],
  zh: ['运行', '输入', '运行中…', '（没有输出）', '运行时间太长，已停止', '无法运行，请稍后再试。', '恢复初始代码'],
  ru: ['Запуск', 'Ввод', 'Выполняется…', '(нет вывода)', 'Остановлено: слишком долго', 'Не удалось запустить. Попробуйте позже.', 'Вернуть код'] };
const runL = el => RUN_L[el.closest('[lang]')?.getAttribute('lang')?.slice(0, 2)] || RUN_L.ko;
let cmMod = null;
async function mountRunners() {
  const eds = [...document.querySelectorAll('.kd-run__ed:not([data-done])')].filter(e => !e.closest('[contenteditable="true"]'));
  const boxes = [...document.querySelectorAll('.kd-runbox:not([data-lab])')];
  boxes.forEach(b => { b.setAttribute('data-lab', ''); const L = runL(b); b.querySelectorAll('[data-kl]').forEach(x => { x.textContent = L[x.dataset.kl === 'run' ? 0 : 1]; }); b.querySelector('[data-kreset]')?.setAttribute('aria-label', L[6]); b.querySelector('[data-kreset]')?.setAttribute('data-tip', L[6]); });
  if (!eds.length) return;
  eds.forEach(e => e.setAttribute('data-done', ''));
  try {
    cmMod ||= import(new URL('./vendor/cm-python.js?v=1128', import.meta.url).href);
    const { pyEditor } = await cmMod;
    for (const box of eds) {
      const ta = box.querySelector('textarea'); if (!ta) continue;
      const go = () => box.closest('.kd-runbox').querySelector('[data-krun]').click();
      box._cm = pyEditor(box, { doc: ta.value, keys: { 'Mod-Enter': go, 'Ctrl-Enter': go } });
      ta.remove();
    }
  } catch { /* 편집기를 못 불러오면 글 칸 그대로 */ }
}
async function runClick(b) {
  const box = b.closest('.kd-runbox'), ed = box.querySelector('.kd-run__ed'), out = box.querySelector('.kd-q__out'), L = runL(box);
  if (b.hasAttribute('data-kreset')) { const v = ed.dataset.start || ''; if (ed._cm) ed._cm.setValue(v); else { const ta = ed.querySelector('textarea'); if (ta) ta.value = v; } out.hidden = true; return; }
  const code = ed ? (ed._cm ? ed._cm.getValue() : ed.querySelector('textarea')?.value ?? '') : box.querySelector('pre code')?.textContent ?? '';
  b.disabled = true; out.hidden = false; out.className = 'kd-q__out is-dim'; out.textContent = L[2];
  try {
    let r;
    for (let i = 0; i < 3; i++) {
      const res = await fetch(RUN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, stdin: box.querySelector('.kd-q__stdin textarea')?.value || '' }) });
      r = await res.json().catch(() => ({ error: 'HTTP ' + res.status }));
      if (!(i < 2 && /OCI runtime|Resource temporarily|crun:|EAGAIN|429|Too Many/i.test(`${r.error || ''} ${r.stderr || ''}`) && !r.stdout)) break;
      await new Promise(z => setTimeout(z, 700 * (i + 1)));
    }
    out.className = 'kd-q__out';
    if (r.error) { out.classList.add('is-err'); out.textContent = r.error; }
    else out.innerHTML = (r.stdout ? esc(r.stdout) : '') + (r.stderr ? `<span class="is-err">${esc(r.stderr)}</span>` : '') + (r.timedOut ? `<span class="is-err">${esc(L[4])}</span>` : '') || `<span class="is-dim">${esc(L[3])}</span>`;
  } catch { out.className = 'kd-q__out is-err'; out.textContent = L[5]; }
  b.disabled = false;
}
async function hydrate() {
  mountRunners();
  const eqs = [...document.querySelectorAll('.kd .kd-eq:not([data-done])')].filter(e => !e.closest('[contenteditable="true"]'));
  const codes = [...document.querySelectorAll('.kd code[class*="language-"]:not([data-done])')];
  if (eqs.length) {
    eqs.forEach(e => e.setAttribute('data-done', ''));
    try {
      await load(KATEX + '/katex.min.js', KATEX + '/katex.min.css');
      eqs.forEach(e => { try { globalThis.katex.render(e.textContent, e, { displayMode: e.classList.contains('kd-eq--block'), throwOnError: false }); } catch { /* 원문 그대로 */ } });
    } catch { /* 못 불러오면 원문 */ }
  }
  if (codes.length) {
    codes.forEach(e => e.setAttribute('data-done', ''));
    try {
      globalThis.Prism = globalThis.Prism || { manual: true };
      await load(PRISM + '/components/prism-core.min.js');
      await load(PRISM + '/plugins/autoloader/prism-autoloader.min.js');
      codes.forEach(e => globalThis.Prism.highlightElement(e));
    } catch { /* 색 없이 */ }
  }
}
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  let t = 0;
  const kick = () => { if (!t) t = requestAnimationFrame(() => { t = 0; hydrate(); }); };
  new MutationObserver(kick).observe(document.documentElement, { childList: true, subtree: true });
  kick();
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-krun], [data-kreset]'); if (b) runClick(b); });
  // 보기 코드: 고르기·복사·끌기·오른쪽 클릭 막기(보고 직접 쳐 보게)
  for (const ev of ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart']) document.addEventListener(ev, e => { if (e.target.closest?.('.kd-nocopy')) e.preventDefault(); }, true);
  document.addEventListener('click', e => {
    const b = e.target.closest?.('.kd-code__copy'); if (!b) return;
    navigator.clipboard?.writeText(b.parentElement.querySelector('pre').textContent).then(() => { b.textContent = copyL(b)[1]; setTimeout(() => { b.textContent = copyL(b)[0]; }, 1200); }).catch(() => {});
  });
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
const KEEP = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'MARK', 'CODE', 'A', 'BR', 'SPAN']);
// span 은 글자색(kc-색, kc-색-bg)·수식(kd-eq)만 남긴다
export const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
const SPAN_OK = new RegExp(`^(kc-(${COLORS.join('|')})(-bg)?|kd-eq)$`);
export function clean(html) {
  const doc = new DOMParser().parseFromString(`<div>${html ?? ''}</div>`, 'text/html');
  const walk = node => {
    for (const c of [...node.childNodes]) {
      if (c.nodeType === 3) continue;
      if (c.nodeType !== 1 || !KEEP.has(c.tagName)) { if (c.nodeType === 1) { walk(c); c.replaceWith(...c.childNodes); } else c.remove(); continue; }
      const href = c.tagName === 'A' ? c.getAttribute('href') : null;
      const cls = c.tagName === 'SPAN' ? (c.getAttribute('class') || '').split(/\s+/).filter(x => SPAN_OK.test(x)).join(' ') : '';
      if (c.tagName === 'SPAN' && !cls) { walk(c); c.replaceWith(...c.childNodes); continue; }
      for (const a of [...c.attributes]) c.removeAttribute(a.name);
      if (cls) c.setAttribute('class', cls);
      if (href && /^https?:\/\//.test(href)) { c.setAttribute('href', href); c.setAttribute('target', '_blank'); c.setAttribute('rel', 'noopener'); }
      else if (href && /^#lesson=[\w-]+$/.test(href)) c.setAttribute('href', href); // 같은 과목의 다른 차시(노션 하위 페이지를 옮긴 것)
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
const quizPut = (qs, q) => qs.map(x => ({ id: x.id, type: x.type, ...(x.type === 'code' ? { starter: x.starter || '' } : {}), q: q.shift() ?? '', ...(x.type === 'mc' ? { options: (x.options || []).map(() => q.shift() ?? '') } : {}), explain: q.shift() ?? '' }));
export function textsOf(b) {
  const d = b.data || {};
  switch (b.type) {
    case 'header': case 'paragraph': return [d.text ?? ''];
    case 'list': return listTexts(d.items || []);
    case 'callout': return [d.text ?? ''];
    case 'image': case 'embed': return [d.caption ?? ''];
    case 'bookmark': return [d.title ?? '', d.desc ?? ''];
    case 'table': return (d.content || []).flat();
    case 'tool': return [d.title ?? '', d.desc ?? '', ...(d.tool === 'quiz' ? quizTexts(d.questions || []) : [])];
    case 'timer': return [d.label ?? ''];
    case 'answer': return [d.prompt ?? ''];
    case 'check': return [d.title ?? '', ...(d.items || []).map(it => it.text ?? '')];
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
    case 'bookmark': return { ...d, title: q[0] ?? '', desc: q[1] ?? '' };
    case 'table': return { ...d, content: (d.content || []).map(r => r.map(() => q.shift() ?? '')) };
    case 'tool': { const out = { ...d, title: q[0] ?? '', desc: q[1] ?? '' }; q.splice(0, 2); if (d.tool === 'quiz') out.questions = quizPut(d.questions || [], q); return out; }
    case 'timer': return { ...d, label: q[0] ?? '' };
    case 'answer': return { ...d, prompt: q[0] ?? '' };
    case 'check': return { ...d, title: q[0] ?? '', items: (d.items || []).map((it, i) => ({ ...it, text: q[i + 1] ?? '' })) };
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
  return `<ol class="kd-quiz" data-block="${esc(b.id)}">${qs.map((x, i) => `<li class="kd-q" data-q="${esc(x.id)}" data-type="${x.type === 'mc' ? 'mc' : x.type === 'code' ? 'code' : 'sa'}">
    <div class="kd-q__text">${clean(x.q || '')}</div>
    ${x.type === 'mc' ? `<div class="kd-q__opts" role="radiogroup">${(x.options || []).map((o, oi) => `<label class="kd-q__opt"><input type="radio" name="q-${esc(b.id)}-${esc(x.id)}" value="${oi}"${mode === 'read' ? '' : ' disabled'}><span>${clean(o)}</span></label>`).join('')}</div>`
      : x.type === 'code' ? (mode === 'read' ? `<div class="kd-q__code"><textarea class="kd-q__src" spellcheck="false" aria-label="${i + 1}">${esc(x.starter || '')}</textarea></div><details class="kd-q__stdin"><summary>입력</summary><textarea class="k-input" rows="3" spellcheck="false"></textarea></details><pre class="kd-q__out" hidden></pre>` : `<pre class="kd-code"><code>${esc(x.starter || '')}</code></pre>`)
      : `<input class="k-input kd-q__in" maxlength="200" autocomplete="off" spellcheck="false" aria-label="${i + 1}"${mode === 'read' ? '' : ' disabled'}>`}
    ${mode === 'read' ? `<div class="kd-q__foot">${x.type === 'code' ? '<button class="k-btn k-btn--sm" type="button" data-run>실행</button>' : ''}<button class="k-btn k-btn--sm" type="button" data-check>확인</button><span class="kd-q__res" aria-live="polite"></span></div><div class="kd-q__explain" hidden></div>` : ''}</li>`).join('')}</ol>`;
}

const listHtml = (d, items) => {
  const tag = d.style === 'ordered' ? 'ol' : 'ul';
  return `<${tag} class="kd-list">${items.map(it => `<li>${d.style === 'checklist' ? `<span class="kd-check ${it.meta?.checked ? 'is-on' : ''}"></span>` : ''}${clean(it.content)}${it.items?.length ? listHtml(d, it.items) : ''}</li>`).join('')}</${tag}>`;
};
// act: 발표 장 안에서도 학생이 쓰게(학생 고정 화면 — 문제 풀기·도구 [열기]). 모양은 발표, 칸은 읽기 화면과 같다.
const PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>';
const UNDO = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
function runHtml(d) {
  const code = String(d.code || ''), show = d.run === 'show';
  return `<div class="kd-runbox" data-kind="${show ? 'show' : 'try'}">${show
    ? `<div class="k-code kd-code kd-nocopy"><span class="kd-code__lang">Python</span><pre><code class="language-python">${esc(code)}</code></pre></div>`
    : `<div class="kd-q__code kd-run__ed" data-start="${esc(code)}"><textarea class="kd-q__src" spellcheck="false">${esc(code)}</textarea></div>`}
    <div class="kd-run__bar"><button type="button" class="k-btn k-btn--sm k-btn--primary" data-krun>${PLAY}<span data-kl="run">실행</span></button>${show ? '' : `<button type="button" class="k-ibtn" data-kreset aria-label="처음 코드로" data-tip="처음 코드로">${UNDO}</button>`}
    <details class="kd-q__stdin"><summary data-kl="input">입력</summary><textarea class="k-input" rows="2" spellcheck="false"></textarea></details></div>
    <pre class="kd-q__out" hidden></pre></div>`;
}
// ── 학습지 전용 블록: 답 쓰는 칸(answer)·체크리스트(check). 학생 입력은 차시 화면(kaka/sheet.js)이 서버(/api/lesson sheet-save)에 저장한다. 발표에는 안 나온다(aud 기본 study). ──
const ANS_PH = { ko: '여기에 답을 쓰세요', zh: '在这里写答案', ru: 'Напишите ответ здесь', en: 'Write your answer here' };
function answerHtml(b, lang, preview) {
  const d = b.data || {}, id = esc(b.id), long = d.size !== 'short', ph = esc(ANS_PH[lang] || ANS_PH.ko), off = preview ? ' disabled' : '';
  return `<div class="kd-ans" data-block="${id}">${clean(d.prompt) ? `<label class="kd-ans__q" for="ans-${id}">${clean(d.prompt)}</label>` : ''}${long
    ? `<textarea class="k-textarea kd-ans__in" id="ans-${id}" data-ans="${id}" rows="${Math.min(12, Math.max(3, Number(d.rows) || 4))}" maxlength="3000" placeholder="${ph}"${off}></textarea>`
    : `<input class="k-input kd-ans__in" id="ans-${id}" data-ans="${id}" maxlength="300" autocomplete="off" placeholder="${ph}"${off}>`}<span class="kd-ans__st" aria-live="polite"></span></div>`;
}
function checkHtml(b, lang, preview) {
  const d = b.data || {}, id = esc(b.id), off = preview ? ' disabled' : '';
  const items = (d.items || []).filter(it => clean(it.text));
  if (!items.length) return '';
  return `<div class="kd-chk" data-block="${id}">${clean(d.title) ? `<p class="kd-chk__t">${clean(d.title)}</p>` : ''}<ul class="kd-chk__list">${items.map(it => `<li><label class="kd-chk__i"><input type="checkbox" data-chk="${id}" data-item="${esc(it.id)}"${off}><span>${clean(it.text)}</span></label></li>`).join('')}</ul></div>`;
}

// ── 보이는 곳(aud): 블록 속성 'both'(발표·학습지 모두, 기본) | 'slide'(발표에서만) | 'study'(학습지에서만).
// 편집기의 블록 설정(tune)이 b.tunes.aud 에 적는다. 답 칸·체크리스트는 안 정하면 학습지에서만.
export const audOf = b => {
  const a = b?.tunes?.aud || b?.data?.aud || b?.aud || '';
  return a === 'slide' || a === 'study' || a === 'both' ? a : (b?.type === 'answer' || b?.type === 'check') ? 'study' : 'both';
};
export const audShows = (b, mode) => { const a = audOf(b); return mode === 'slide' ? a !== 'study' : a !== 'slide'; };
export function blockHtml(b, { mode = 'read', act = false, lang = 'ko', preview = false } = {}) {
  const d = b.data || {}, live = mode === 'read' || act;
  switch (b.type) {
    case 'header': { const lv = Math.min(3, Math.max(1, d.level || 2)); return `<h${lv + 1} class="kd-h kd-h${lv}">${clean(d.text)}</h${lv + 1}>`; }
    case 'paragraph': return clean(d.text) ? `<p class="kd-p">${clean(d.text)}</p>` : '';
    case 'list': return listHtml(d, d.items || []);
    case 'callout': return `<div class="k-callout kd-callout ${d.tone ? 'k-callout--' + d.tone : ''}"><span>${clean(d.text)}</span></div>`;
    case 'image': return d.url ? `<figure class="kd-fig"><img src="${esc(driveImg(d.url))}" alt="${esc(String(d.caption || '').replace(/<[^>]+>/g, ''))}" loading="lazy">${d.caption ? `<figcaption>${clean(d.caption)}</figcaption>` : ''}</figure>` : '';
    case 'embed': return embedHtml(d);
    case 'toggle': { const lv = d.level ? Math.min(3, Math.max(1, d.level)) : 0;
      return `<details class="kd-toggle${lv ? ' kd-toggle--h' : ''}"><summary>${lv ? `<span class="kd-h kd-h${lv}">${clean(d.text)}</span>` : clean(d.text)}</summary><div class="kd-toggle__body">${(d.blocks || []).map(x => blockHtml(x, { mode, act })).join('')}</div></details>`; }
    case 'columns': return `<div class="kd-cols" style="--kd-n:${(d.cols || []).length || 2}">${(d.cols || []).map(c => `<div class="kd-col">${c.map(x => blockHtml(x, { mode, act })).join('')}</div>`).join('')}</div>`;
    case 'code': { const lang = CODE_LANGS[d.lang] ? d.lang : '';
      // 파이썬 코드 블록 run: 'show' = 보기 코드(실행만, 고르기·복사 막음) · 'try' = 연습 칸(고치고 실행, 저장 안 함) — §8.24
      if (d.run === 'show' || d.run === 'try') return runHtml(d);
      return `<div class="k-code kd-code">${lang ? `<span class="kd-code__lang">${CODE_LANGS[lang]}</span>` : ''}<button type="button" class="kd-code__copy" data-copy>${COPY_L[lang]?.[0] || '복사'}</button><pre><code${lang ? ` class="language-${PRISM_OF[lang] || lang}"` : ''}>${esc(d.code)}</code></pre></div>`; }
    case 'math': return d.tex ? `<div class="kd-math"><span class="kd-eq kd-eq--block">${esc(d.tex)}</span></div>` : '';
    case 'bookmark': { if (!/^https?:\/\//i.test(d.url || '')) return ''; let host = d.url; try { host = new URL(d.url).hostname.replace(/^www\./, ''); } catch { /* 그대로 */ }
      return `<a class="kd-bm${d.download ? ' kd-bm--dl' : ''}" href="${esc(d.url)}"${d.download ? ' download' : ' target="_blank" rel="noopener"'}><span class="kd-bm__text"><span class="kd-bm__t">${clean(d.title) || esc(host)}</span>${d.desc ? `<span class="kd-bm__d">${clean(d.desc)}</span>` : ''}<span class="kd-bm__u">${esc(host)}</span></span>${/^https:\/\//.test(d.image || '') ? `<span class="kd-bm__img"><img src="${esc(d.image)}" alt="" loading="lazy" onerror="this.parentNode.remove()"></span>` : ''}</a>`; }
    case 'table': return `<div class="kd-table"><table class="k-table">${(d.content || []).map((r, i) => `<tr>${r.map(c => (i === 0 && d.withHeadings) ? `<th>${clean(c)}</th>` : `<td>${clean(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
    case 'tool': return `<div class="k-tool kd-tool" data-block="${esc(b.id)}"><div class="k-tool__head"><span class="k-tag">${esc(TOOLS_TR[lang]?.[d.tool] || TOOLS[d.tool] || d.tool)}</span><span class="k-tool__name">${esc(d.title)}</span></div>${d.desc ? `<p class="k-tool__desc">${clean(d.desc)}</p>` : ''}${d.tool === 'quiz' ? quizHtml(b, live ? 'read' : mode) : ''}${live && (['python', 'scratch', 'colab', 'appinventor', 'makecode', 'write'].includes(d.tool)) ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="${d.tool}"></div>` : ''}${live && d.tool === 'board' && d.board?.name ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="board" data-href="${esc(boardHref(d.board))}" data-board="${esc(JSON.stringify(d.board))}"></div>` : ''}${live && d.tool === 'exam' ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="exam" data-href="/exam.html"></div>` : ''}${live && d.tool === 'consent' ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="consent" data-href="/k/consent.html"></div>` : ''}
      ${live && d.tool === 'survey' ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="survey" data-href="/k/survey.html?f=${surveyOf(d)}"></div>` : ''}${live && d.tool === 'report' && d.form?.id ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="report" data-href="/k/form.html?id=${encodeURIComponent(d.form.id)}"></div>` : ''}${live && d.tool === 'ailab' && d.lab?.id ? `<div class="k-tool__foot kd-tool__slot" data-block="${esc(b.id)}" data-tool="ailab" data-href="/ailab.html?as=${encodeURIComponent(d.lab.id)}"></div>` : ''}</div>`;
    case 'timer': return mode === 'slide' ? `<div class="kd-timer" data-min="${Number(d.minutes) || 5}"><button class="k-btn kd-timer__btn">${Number(d.minutes) || 5}분 타이머 시작</button><span class="kd-timer__label">${esc(d.label)}</span></div>` : '';
    case 'answer': return mode === 'slide' ? '' : answerHtml(b, lang, preview);
    case 'check': return mode === 'slide' ? '' : checkHtml(b, lang, preview);
    case 'note': case 'slide': return '';
    default: return '';
  }
}
export const renderBlocks = (blocks, opt) => blocks.filter(b => audShows(b, opt?.mode)).map(b => {
  const h = blockHtml(b, opt);
  return h && (b.stale || b.missing) && opt?.marks ? `<div class="kd-mark" title="${b.stale ? '원문이 바뀌었습니다' : '번역이 없습니다'}">${h}</div>` : h;
}).join('');

// 발표: 장 나누기 — ohnotion 발표와 같은 규칙. ① 슬라이드 나눔마다 ② 제목1이 2개 이상이면 제목1마다, 아니면 제목2가 2개 이상일 때 제목2마다
// (제목 모양 접기도 제목으로 센다). 빈 장(메모만 있는 장 포함)은 버린다.
const headLv = b => (b.type === 'header' ? (b.data?.level || 2) : b.type === 'toggle' && b.data?.level ? b.data.level : 0);
// slideRanges: 문서 전체를 빠짐없이 이은 장 범위 [{ from, to, all, blocks }]. all = 구분선까지 든 블록, blocks = 구분선을 뺀 내용.
// 슬라이드 나눔(구분선)은 다음 장 맨 앞에 붙는다. 발표·학습지 구역·편집기 장 카드가 모두 이 규칙 하나를 쓴다(장 번호가 어긋나지 않게).
export function slideRanges(blocks) {
  const count = lv => blocks.filter(b => headLv(b) === lv).length;
  const split = count(1) >= 2 ? 1 : count(2) >= 2 ? 2 : 0;
  const out = [{ from: 0, all: [], blocks: [] }];
  blocks.forEach((b, i) => {
    if (b.type === 'slide') { out.push({ from: i, all: [b], blocks: [] }); return; }
    const cur = out.at(-1).blocks; // 막 [3단 제목]만 놓인 장이면(발표 테마의 단계 알약) 그 뒤 2단 제목은 같은 장
    if (split && headLv(b) === split && cur.length && !(split === 2 && cur.length === 1 && headLv(cur[0]) === 3)) out.push({ from: i, all: [], blocks: [] });
    const g = out.at(-1); g.all.push(b); g.blocks.push(b);
  });
  out.forEach((g, i) => { g.to = i + 1 < out.length ? out[i + 1].from : blocks.length; });
  return out;
}
// mode: 'slide'(발표, 기본) | 'read'(학습지) — 그 쪽에 안 보이는 블록(aud)은 뺀다. 빈 장(메모만 있는 장 포함)은 버린다.
export function splitSlides(blocks, mode = 'slide') {
  return slideRanges(blocks).map(g => g.blocks.filter(b => audShows(b, mode))).filter(s => s.some(b => b.type !== 'note'));
}

// 발표 테마(ebs = PPT 모양: 파란 바탕·회색 카드·위쪽 창 막대). 장 맨 앞이 [3단 제목 + 2단 제목]이면 막대(단계 알약 + 제목)로 빼고,
// [2단 제목]만 있으면 제목만 막대로. 나머지는 본문. 테마 없으면 그대로.
export function slideOf(blocks, opt, theme) {
  if (!theme) return renderBlocks(blocks, opt);
  const lv = b => b?.type === 'header' ? (b.data?.level || 2) : 0;
  let i = 0, pill = '', title = '';
  if (lv(blocks[0]) === 3 && lv(blocks[1]) === 2) { pill = clean(blocks[0].data.text); title = clean(blocks[1].data.text); i = 2; }
  else if (lv(blocks[0]) === 2) { title = clean(blocks[0].data.text); i = 1; }
  return { html: renderBlocks(blocks.slice(i), opt), bar: i ? { pill, title } : null };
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
.kc-gray { color: #787774; } .kc-brown { color: #9f6b53; } .kc-orange { color: #d9730d; } .kc-yellow { color: #b8860b; } .kc-green { color: #448361; }
.kc-blue { color: #337ea9; } .kc-purple { color: #9065b0; } .kc-pink { color: #c14c8a; } .kc-red { color: #d44c47; }
.kc-gray-bg { background: rgba(135,131,120,.15); } .kc-brown-bg { background: rgba(140,46,0,.1); } .kc-orange-bg { background: rgba(245,93,0,.12); } .kc-yellow-bg { background: rgba(233,168,0,.18); } .kc-green-bg { background: rgba(0,135,107,.12); }
.kc-blue-bg { background: rgba(0,120,223,.12); } .kc-purple-bg { background: rgba(103,36,222,.1); } .kc-pink-bg { background: rgba(221,0,129,.1); } .kc-red-bg { background: rgba(255,0,26,.1); }
[class*="kc-"][class$="-bg"] { border-radius: 3px; padding: 0 2px; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .kc-gray { color: #9b9b9b; } :root:not([data-theme="light"]) .kc-brown { color: #ba856f; } :root:not([data-theme="light"]) .kc-orange { color: #c77d48; } :root:not([data-theme="light"]) .kc-yellow { color: #ca9849; } :root:not([data-theme="light"]) .kc-green { color: #529e72; } :root:not([data-theme="light"]) .kc-blue { color: #5e87c9; } :root:not([data-theme="light"]) .kc-purple { color: #9d68d3; } :root:not([data-theme="light"]) .kc-pink { color: #d15796; } :root:not([data-theme="light"]) .kc-red { color: #df5452; } }
[data-theme="dark"] .kc-gray { color: #9b9b9b; } [data-theme="dark"] .kc-brown { color: #ba856f; } [data-theme="dark"] .kc-orange { color: #c77d48; } [data-theme="dark"] .kc-yellow { color: #ca9849; } [data-theme="dark"] .kc-green { color: #529e72; } [data-theme="dark"] .kc-blue { color: #5e87c9; } [data-theme="dark"] .kc-purple { color: #9d68d3; } [data-theme="dark"] .kc-pink { color: #d15796; } [data-theme="dark"] .kc-red { color: #df5452; }
.kd-math { overflow-x: auto; text-align: center; }
.kd-code { position: relative; }
.kd-code__lang { position: absolute; top: 6px; left: 14px; font: 500 11px/16px var(--font-sans); color: rgba(233,234,229,.5); }
.kd-code__lang + .kd-code__copy + pre { padding-top: 26px; }
.kd-code__copy { position: absolute; top: 6px; right: 8px; padding: 2px 8px; border: 0; border-radius: var(--radius-sm); background: rgba(255,255,255,.08); color: rgba(233,234,229,.75); font: 500 12px/18px var(--font-sans); cursor: pointer; opacity: 0; transition: opacity .12s; }
.kd-runbox { display: grid; gap: var(--space-2); max-width: 720px; margin: var(--space-3) 0; }
.kd-runbox .kd-code { margin: 0; }
.kd-nocopy, .kd-nocopy * { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.kd-code__lang + pre { padding-top: 26px; }
.kd-run__ed { --cm-min: 96px; }
.kd-run__bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.kd-run__bar .k-btn svg { margin-right: 4px; }
.kd-run__bar .kd-q__stdin { flex: 1 1 200px; }
/* 발표 장(TV·교실 화면)에선 실행 버튼·되돌리기를 크게 — 뒤에서도 보이고 터치로 누르기 쉽게(§8.37) */
.kslide .kd-run__bar .k-btn { height: 48px; padding: 0 22px; font-size: 19px; border-radius: 12px; }
.kslide .kd-run__bar .k-btn svg { width: 20px; height: 20px; margin-right: 6px; }
.kslide .kd-run__bar .k-ibtn { width: 48px; height: 48px; }
.kslide .kd-run__bar .k-ibtn svg { width: 22px; height: 22px; }
.kd-code:hover .kd-code__copy, .kd-code__copy:focus-visible { opacity: 1; }
.kd-code code { font: inherit; background: none; padding: 0; color: inherit; }
.kd-code .token.comment, .kd-code .token.prolog { color: #8b9490; font-style: italic; } .kd-code .token.string, .kd-code .token.attr-value { color: #b5d68e; }
.kd-code .token.keyword, .kd-code .token.tag, .kd-code .token.selector { color: #e6a26b; } .kd-code .token.number, .kd-code .token.boolean, .kd-code .token.constant { color: #d7a7e8; }
.kd-code .token.function, .kd-code .token.class-name, .kd-code .token.attr-name, .kd-code .token.property { color: #8cc6e8; } .kd-code .token.builtin { color: #e8d28c; } .kd-code .token.operator, .kd-code .token.punctuation { color: #b9bdb7; }
.kd-bm { display: flex; border: 1px solid var(--line); border-radius: var(--radius-md); overflow: hidden; text-decoration: none; color: var(--ink) !important; min-height: 96px; }
.kd-bm:hover { background: var(--surface-2); }
.kd-bm__text { flex: 1 1 200px; min-width: 0; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
.kd-bm__t { font: 500 15px/22px var(--font-sans); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kd-bm__d { font: 400 13px/19px var(--font-sans); color: var(--ink-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.kd-bm__u { font: 400 12px/18px var(--font-sans); color: var(--ink-3); margin-top: auto; }
.kd-bm__img { flex: 0 1 30%; max-width: 220px; position: relative; } .kd-bm__img img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
@media (max-width: 640px) { .kd-bm__img { display: none; } }
.kd-mark { box-shadow: -10px 0 0 -7px var(--warn); }
`;

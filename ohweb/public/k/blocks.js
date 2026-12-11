// 차시 문서 편집기(Editor.js)에 얹는 우리 블록: 슬라이드 나눔, 안내 상자, 그림, 도구, 타이머, 발표자 메모.
// 저장 형식은 Editor.js 블록 {id, type, data}. 그리는 쪽은 render.js.
import { TOOLS, driveImg, embedHtml, blockHtml, CODE_LANGS, COLORS } from 'https://kakainfo.com/kaka/render.js?v=1210';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1134';
import { ASSESSABLE } from 'https://kakainfo.com/kaka/progress.js?v=1129';
const RAIL_TOOLS = ['python', 'scratch', 'colab', 'appinventor', 'write', 'ailab', 'report', 'survey', 'consent']; // 학생 오른쪽 '제출할 것'에 뜨는 도구(ohinfo k/index.html 과 같게)

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
// 입력칸 값 변경은 DOM이 안 바뀌어 편집기가 모른다 → 직접 알려야 자동 저장된다.
const escT = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = s => { const t = document.createElement('textarea'); t.innerHTML = String(s ?? '').replace(/<[^>]+>/g, ''); return t.value; };
const watch = (tool, root) => { const f = () => tool.block?.dispatchChange(); root.addEventListener('input', f); root.addEventListener('change', f); return root; };
const editable = (cls, html, placeholder) => {
  const e = el('div', cls, html || '');
  e.contentEditable = 'true'; e.dataset.placeholder = placeholder;
  return e;
};

export class Slide {
  static get toolbox() { return { title: '슬라이드 나눔', icon: icon('slide') }; }
  static get isReadOnlySupported() { return true; }
  render() { return el('div', 'kb-slide', '<span>슬라이드 나눔</span>'); }
  save() { return {}; }
}

export class Callout {
  static get toolbox() { return { title: '안내 상자', icon: icon('callout') }; }
  static get enableLineBreaks() { return true; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.data = { tone: data.tone || '', text: data.text || '' }; }
  render() {
    this.wrap = el('div', 'kb-callout');
    this.text = editable('kb-callout__text', this.data.text, '안내할 내용');
    this.paint();
    this.wrap.append(this.text);
    return this.wrap;
  }
  paint() { this.wrap.className = 'kb-callout k-callout' + (this.data.tone ? ' k-callout--' + this.data.tone : ''); }
  renderSettings() {
    return [['', '회색'], ['tip', '초록'], ['warn', '겨자']].map(([tone, label]) => ({
      icon: '<span style="display:block;width:10px;height:10px;border-radius:50%;background:currentColor"></span>', label, isActive: this.data.tone === tone, closeOnActivate: true, toggle: 'tone',
      onActivate: () => { this.data.tone = tone; this.paint(); this.block?.dispatchChange(); },
    }));
  }
  save() { return { tone: this.data.tone, text: this.text.innerHTML }; }
}

export class Image {
  static get toolbox() { return { title: '그림', icon: icon('image') }; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.data = { url: data.url || '', caption: data.caption || '' }; }
  render() {
    const w = el('div', 'kb-image');
    const url = el('input', 'k-input'); url.placeholder = '그림 주소(구글 드라이브 공유 링크도 됩니다)'; url.value = this.data.url;
    const img = el('img'); img.alt = '';
    const show = () => { img.src = driveImg(url.value.trim()); img.hidden = !url.value.trim(); };
    url.addEventListener('change', show); show();
    this.url = url;
    this.caption = editable('kb-image__cap', this.data.caption, '그림 설명(없어도 됩니다)');
    w.append(url, img, this.caption);
    return watch(this, w);
  }
  save() { return { url: this.url.value.trim(), caption: this.caption.innerHTML }; }
}

// 임베드: 주소 하나(유튜브·구글 문서·슬라이드·설문·드라이브·피그마·코드펜·PDF·HTML 파일…) → 학생 화면에 바로 띄운다.
export class Embed {
  static get toolbox() { return { title: '임베드', icon: icon('embed') }; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.data = { url: data.url || '', caption: data.caption || '', as: data.as || '' }; }
  render() {
    const w = el('div', 'kb-embed');
    const url = el('input', 'k-input'); url.placeholder = '띄울 주소(유튜브·구글 문서·슬라이드·설문·PDF·HTML 파일 주소)'; url.value = this.data.url;
    const prev = el('div', 'kd');
    const show = () => { prev.innerHTML = embedHtml({ url: url.value.trim(), as: url.value.trim() === this.data.url ? this.data.as : '' }); };
    url.addEventListener('change', show); show();
    this.url = url;
    this.caption = editable('kb-image__cap', this.data.caption, '설명(없어도 됩니다)');
    w.append(url, prev, this.caption);
    return watch(this, w);
  }
  save() { const u = this.url.value.trim(); return { url: u, caption: this.caption.innerHTML, ...(u === this.data.url && this.data.as ? { as: this.data.as } : {}) }; }
}

// 코드: 언어를 고르면 학생 화면에서 색이 칠해진다(Prism). 탭 키는 들여쓰기.
export class Code {
  static get toolbox() { return { title: '코드', icon: icon('code') }; }
  static get enableLineBreaks() { return true; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.data = { code: data.code || '', lang: data.lang || '', run: data.run || '' }; }
  render() {
    const w = el('div', 'kb-code');
    // 학생 화면(§8.24): 보기(복사 됨) · 실행만(보기 코드 — 고르기·복사 막음) · 연습 칸(고치고 실행, 저장 안 함). 실행은 파이썬만.
    const run = el('select', 'k-input kb-code__lang kb-code__run'); run.setAttribute('aria-label', '학생 화면');
    run.innerHTML = '<option value="">보기만(복사 됨)</option><option value="show">파이썬 실행만(복사 막음)</option><option value="try">파이썬 연습 칸(고치고 실행)</option>';
    run.value = this.data.run;
    const hint = el('span', 'k-hint'); hint.style.margin = '0';
    const sel = el('select', 'k-input kb-code__lang');
    sel.innerHTML = `<option value="">언어(색 없음)</option>` + Object.entries(CODE_LANGS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
    sel.value = this.data.lang;
    const sync = () => {
      if (run.value) sel.value = 'python';
      sel.disabled = !!run.value;
      hint.textContent = run.value === 'show' ? '학생은 [실행]으로 결과만 봅니다. 코드를 고르거나 복사할 수 없어 보고 직접 쳐야 합니다. 발표 화면에서도 실행됩니다.'
        : run.value === 'try' ? '학생이 그 자리에서 고치고 [실행]합니다(발표 중 학생 고정 화면 포함). 저장·제출은 없습니다 — 제출받을 것은 도구 블록(파이썬·확인 문제)으로.' : '';
    };
    run.addEventListener('change', () => { sync(); this.block?.dispatchChange(); }); sync();
    const ta = el('textarea', 'ce-code__textarea'); ta.value = this.data.code; ta.placeholder = '코드'; ta.spellcheck = false;
    const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; };
    ta.addEventListener('input', fit); requestAnimationFrame(fit);
    ta.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); } });
    const head = el('div', 'row'); head.style.cssText = 'gap:8px;align-items:center;flex-wrap:wrap'; head.append(sel, run, hint);
    w.append(head, ta);
    Object.assign(this, { sel, ta, run });
    return watch(this, w);
  }
  save() { const run = this.run.value; return { code: this.ta.value, ...(run ? { lang: 'python', run } : this.sel.value ? { lang: this.sel.value } : {}) }; }
}

// 수식 한 줄(KaTeX). 글 안의 짧은 수식은 글을 고르고 [수식].
export class MathBlock {
  static get toolbox() { return { title: '수식', icon: icon('math') }; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.data = { tex: data.tex || '' }; }
  render() {
    const w = el('div', 'kb-math');
    const ta = el('input', 'k-input'); ta.value = this.data.tex; ta.placeholder = '수식(LaTeX) — 예: x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}'; ta.spellcheck = false;
    const prev = el('div', 'kd');
    const show = () => { prev.innerHTML = blockHtml({ type: 'math', data: { tex: ta.value.trim() } }); };
    ta.addEventListener('input', show); show();
    w.append(ta, prev);
    this.ta = ta;
    return watch(this, w);
  }
  save() { return { tex: this.ta.value.trim() }; }
}

// 링크 카드: 주소 + 제목·설명(노션 북마크를 가져오면 채워져 있다)
export class Bookmark {
  static get toolbox() { return { title: '링크 카드', icon: icon('link') }; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.data = { url: data.url || '', title: data.title || '', desc: data.desc || '', image: data.image || '', download: !!data.download }; }
  render() {
    const w = el('div', 'kb-bm');
    const url = el('input', 'k-input'); url.placeholder = '주소 https://…'; url.value = this.data.url;
    const title = el('input', 'k-input'); title.placeholder = '제목(비우면 주소)'; title.value = unesc(this.data.title);
    this.desc = editable('kb-image__cap', this.data.desc, '설명(없어도 됩니다)');
    w.append(url, title, this.desc);
    Object.assign(this, { url, title });
    return watch(this, w);
  }
  save() { return { url: this.url.value.trim(), title: escT(this.title.value.trim()), desc: this.desc.innerHTML, ...(this.data.image ? { image: this.data.image } : {}), ...(this.data.download ? { download: true } : {}) }; } // 내려받기 표시(download)는 편집기에 칸이 없어도 지킨다
}

// ── 글 안 도구: 글자색, 수식 ──
// 고른 글을 <span class="kc-색"> / <span class="kc-색-bg"> 로 감싼다. 같은 색을 다시 고르면 푼다.
const unwrap = n => n.replaceWith(...n.childNodes);
const spanOf = (range, re) => { let n = range.commonAncestorContainer; if (n.nodeType === 3) n = n.parentElement; return n?.closest?.('span') && re.test(n.closest('span').className) ? n.closest('span') : null; };
export class ColorInline {
  static get isInline() { return true; }
  static get title() { return '글자색'; }
  static get sanitize() { return { span: { class: true } }; }
  constructor({ api }) { this.api = api; }
  render() {
    this.btn = el('button', 'ce-inline-tool', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 18h14"/><path d="m7 14 5-10 5 10"/><path d="M9 10h6"/></svg>');
    this.btn.type = 'button'; this.btn.title = '글자색';
    return this.btn;
  }
  surround(range) {
    if (!range) return;
    this.range = range.cloneRange();
    document.querySelector('.kb-colors')?.remove();
    const pop = el('div', 'kb-colors');
    const sw = (cls, label, style) => `<button type="button" data-c="${cls}" title="${label}" aria-label="${label}" style="${style}">${cls.endsWith('-bg') ? '' : 'A'}</button>`;
    pop.innerHTML = `<div>${COLORS.map(c => sw('kc-' + c, c, '')).join('')}</div><div>${COLORS.map(c => sw('kc-' + c + '-bg', c + ' 배경', '')).join('')}</div><button type="button" data-c="" class="kb-colors__x">색 없애기</button>`;
    pop.querySelectorAll('[data-c]').forEach(b => { if (b.dataset.c) b.classList.add(b.dataset.c); });
    const r = range.getBoundingClientRect();
    Object.assign(pop.style, { left: Math.max(8, r.left + scrollX) + 'px', top: r.bottom + scrollY + 8 + 'px' });
    pop.addEventListener('mousedown', e => e.preventDefault());
    pop.addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      const old = spanOf(this.range, /\bkc-/);
      if (old) unwrap(old);
      if (b.dataset.c && !(old && old.className === b.dataset.c)) {
        const span = document.createElement('span'); span.className = b.dataset.c;
        span.append(this.range.extractContents()); this.range.insertNode(span);
      }
      pop.remove(); this.api?.inlineToolbar?.close?.();
      span0()?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const span0 = () => { let n = this.range.startContainer; if (n.nodeType === 3) n = n.parentElement; return n?.closest?.('[contenteditable]'); };
    document.body.append(pop);
    setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('mousedown', off); } }), 0);
  }
  checkState(sel) { const a = !!(sel?.rangeCount && spanOf(sel.getRangeAt(0), /\bkc-/)); this.btn?.classList.toggle('ce-inline-tool--active', a); return a; }
}
export class MathInline {
  static get isInline() { return true; }
  static get title() { return '수식'; }
  static get sanitize() { return { span: { class: true } }; }
  render() {
    this.btn = el('button', 'ce-inline-tool', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 5H8l5 7-5 7h8"/></svg>');
    this.btn.type = 'button'; this.btn.title = '수식(LaTeX)';
    return this.btn;
  }
  surround(range) {
    const old = spanOf(range, /\bkd-eq\b/);
    if (old) return unwrap(old);
    const span = document.createElement('span'); span.className = 'kd-eq';
    span.append(range.extractContents()); range.insertNode(span);
  }
  checkState(sel) { const a = !!(sel?.rangeCount && spanOf(sel.getRangeAt(0), /\bkd-eq\b/)); this.btn?.classList.toggle('ce-inline-tool--active', a); return a; }
}

// ── "/" 로 블록 메뉴: Editor.js 2.31 은 빈 줄에 "/" 를 글자로 넣고 메뉴를 열어, 고른 블록이 "/" 줄 아래에 새로 생기고 "/" 가 남는다.
// 빈 글·제목 줄에서는 글자 없이 메뉴만 연다(빈 줄이라 고른 블록이 그 자리를 바꾼다). 글이 있는 줄의 "/" 는 그냥 글자.
export function slashMenu(holder, editor) {
  holder.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const t = e.target;
    if (!t?.isContentEditable || !t.matches('.ce-paragraph, .ce-header') || t.closest('.codex-editor') !== holder.querySelector('.codex-editor')) return; // 안쪽 편집기 줄은 그쪽이
    if (t.textContent.trim() || t.querySelector('img')) return;
    e.preventDefault(); e.stopPropagation();
    editor.toolbar.toggleToolbox(true);
  }, true);
}

// ── 안쪽 편집기(접기·2단): 블록 안에 작은 Editor.js 를 하나 더 띄운다 ──
// 안쪽에는 글·제목·목록·안내 상자·그림·임베드·코드·표만(도구·슬라이드·타이머·메모·접기·2단은 바깥에서만).
// 키·붙여넣기 이벤트가 바깥 편집기로 새면 Enter 가 바깥 블록을 나누므로 막는다.
function innerEditor(holder, blocks, onChange) {
  const G = globalThis;
  for (const ev of ['keydown', 'keyup', 'paste', 'input', 'cut', 'copy', 'drop']) holder.addEventListener(ev, e => e.stopPropagation());
  const ed = new G.EditorJS({
    holder, data: { blocks: blocks || [] }, minHeight: 24, placeholder: '여기에 씁니다.',
    tools: {
      header: { class: G.Header, inlineToolbar: true, config: { levels: [2, 3], defaultLevel: 3 } },
      list: { class: G.EditorjsList, inlineToolbar: true }, callout: { class: Callout, inlineToolbar: true },
      image: { class: Image, inlineToolbar: true }, embed: { class: Embed, inlineToolbar: true },
      code: Code, math: MathBlock, bookmark: Bookmark, table: { class: G.Table, inlineToolbar: true }, marker: G.Marker, inlineCode: G.InlineCode, color: ColorInline, eq: MathInline,
    },
    inlineToolbar: ['bold', 'italic', 'link', 'color', 'marker', 'eq', 'inlineCode'],
    i18n: { messages: { toolNames: { Text: '글', Heading: '제목', 'Unordered List': '목록', 'Ordered List': '번호 목록', Checklist: '체크 목록', Code: '코드', Table: '표', Marker: '형광', InlineCode: '코드 글자', Bold: '굵게', Italic: '기울임', Link: '링크' },
      ui: { toolbar: { toolbox: { Add: '넣기' } }, popover: { Filter: '찾기', 'Nothing found': '없습니다' } } } },
    onChange,
  });
  slashMenu(holder, ed);
  return ed;
}
const innerSave = async ed => { try { await ed.isReady; return (await ed.save()).blocks; } catch { return []; } };

export class Toggle {
  static get toolbox() { return { title: '접기', icon: icon('toggle') }; }
  static get enableLineBreaks() { return true; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.data = { text: data.text || '', level: data.level || 0, blocks: data.blocks || [] }; }
  render() {
    const w = el('div', 'kb-toggle');
    const head = el('div', 'kb-toggle__head');
    head.append(el('span', 'kb-toggle__tri'));
    this.text = editable('kb-toggle__sum' + (this.data.level ? ' kb-toggle__sum--h' : ''), this.data.text, '접힌 줄(누르면 펼쳐짐) — 예: 정답 보기');
    this.text.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } });
    head.append(this.text);
    const body = el('div', 'kb-toggle__body');
    w.append(head, body, el('span', 'k-hint', '학생 화면에서는 접혀 있고, 누르면 펼쳐집니다.'));
    this.ed = innerEditor(body, this.data.blocks, () => this.block?.dispatchChange());
    return watch(this, w);
  }
  async save() { return { text: this.text.innerHTML, ...(this.data.level ? { level: this.data.level } : {}), blocks: await innerSave(this.ed) }; }
}

export class Columns {
  static get toolbox() { return { title: '2단', icon: icon('columns') }; }
  static get enableLineBreaks() { return true; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.cols = (data.cols?.length ? data.cols : [[], []]).slice(0, 3); }
  render() {
    this.wrap = el('div', 'kb-cols');
    this.paint();
    return this.wrap;
  }
  paint() {
    this.wrap.innerHTML = ''; this.wrap.style.setProperty('--n', this.cols.length);
    this.eds = this.cols.map(c => { const h = el('div', 'kb-col'); this.wrap.append(h); return innerEditor(h, c, () => this.block?.dispatchChange()); });
  }
  renderSettings() {
    return [[2, '2단'], [3, '3단']].map(([n, label]) => ({
      icon: icon('columns'), label, isActive: this.cols.length === n, closeOnActivate: true, toggle: 'cols',
      onActivate: async () => {
        const cur = await Promise.all(this.eds.map(innerSave));
        this.cols = n > cur.length ? [...cur, ...Array(n - cur.length).fill([])] : [...cur.slice(0, n - 1), cur.slice(n - 1).flat()];
        this.eds.forEach(e => e.destroy?.()); this.paint(); this.block?.dispatchChange();
      },
    }));
  }
  async save() { return { cols: await Promise.all(this.eds.map(innerSave)) }; }
}

// 반마다 고르는 도구: 목록 불러오기 → [{ v: 블록에 저장할 값, label, cls: 그 반 것이면 반 }]
const PICK = {
  board: { field: 'boards', what: '게시판', load: async (c, nv) => {
    const { db, collection, getDocs } = await import('./k.js?v=1203');
    return (await getDocs(collection(db, 'classes'))).docs.map(d => d.data())
      .filter(x => x.status === 'ON' && (x.schoolName || '관산중학교') === (c.schoolName || '관산중학교') && (!x.grade || nv(x.grade) === nv(c.grade)))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'))
      .map(x => ({ v: { name: x.name || '', school: x.schoolName || '', grade: x.grade || '', group: x.group || '' }, cls: x.group || '', label: (x.name || '') + (x.group ? '' : x.grade ? ' · 학년 전체' : ' · 학교 전체') }));
  } },
  ailab: { field: 'labs', what: 'AI 실험실 수업', load: async (c, nv) => {
    const { db, collection, getDocs, query, where } = await import('./k.js?v=1203');
    return (await getDocs(query(collection(db, 'ai_assignments'), where('status', '==', 'ON')))).docs.map(d => ({ id: d.id, ...d.data() }))
      .filter(a => (!a.schoolName || a.schoolName === c.schoolName) && (!a.grade || nv(a.grade) === nv(c.grade)))
      .sort((a, b) => (a.title || a.id).localeCompare(b.title || b.id, 'ko'))
      .map(a => ({ v: { id: a.id, title: a.title || '' }, cls: a.class || '', label: (a.title || a.id) + (a.class ? '' : ' · 학년 전체') }));
  } },
};

export class Tool {
  static get toolbox() { return { title: '도구', icon: icon('tool') }; }
  static get isReadOnlySupported() { return true; }
  static get enableLineBreaks() { return true; }
  constructor({ data, block, config }) { this.block = block; this.course = config?.course || null; this.data = { optional: !!data.optional, survey: data.survey || '', tool: data.tool || 'scratch', title: data.title || '', desc: data.desc || '', starter: data.starter || '', starterId: data.starterId || '', starterName: data.starterName || '', boards: data.boards || {}, labs: data.labs || {}, form: data.form?.id ? { id: data.form.id, title: data.form.title || '' } : null, assess: data.assess ? { areaId: data.assess.areaId || '', scoreId: data.assess.scoreId || '', due: { ...(data.assess.due || {}) } } : null, questions: (data.questions || []).map(q => ({ ...q, options: [...(q.options || [])] })) }; }
  render() {
    const w = el('div', 'kb-tool k-tool');
    const head = el('div', 'k-tool__head');
    const sel = el('select', 'k-input kb-tool__sel');
    this.sel = sel;
    sel.innerHTML = Object.entries(TOOLS).map(([k, v]) => `<option value="${k}" ${k === this.data.tool ? 'selected' : ''}>${v}</option>`).join('');
    const title = el('input', 'k-input kb-tool__title'); title.placeholder = '할 일 이름(예: 별 그리기)'; title.value = this.data.title;
    sel.setAttribute('aria-label', '도구'); title.setAttribute('aria-label', '할 일 이름');
    head.append(sel, title);   // 학생 화면과 같은 줄: [도구] 할 일 이름
    this.desc = editable('k-tool__desc kb-tool__desc', this.data.desc, '학생에게 보일 설명');
    // 파이썬: 학생이 처음 열 때 들어 있을 코드. 학생 작업은 학생 계정에 저장되고 '학생 작업'에서 본다.
    const starter = el('textarea', 'k-textarea kb-tool__starter'); starter.placeholder = '처음 코드(비워도 됨)'; starter.value = this.data.starter; starter.spellcheck = false;
    starter.style.cssText = 'font:400 14px/22px var(--font-mono);min-height:88px';
    starter.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Tab') { e.preventDefault(); starter.setRangeText('    ', starter.selectionStart, starter.selectionEnd, 'end'); this.block?.dispatchChange(); } });
    // 스크래치: 시작 파일(.sb3)을 올려 두면(Firestore scratch_projects) 학생이 처음 열 때 그것으로 시작한다(없으면 기본 고양이).
    const sb = el('div', 'row kb-tool__sb3');
    const file = el('input'); file.type = 'file'; file.accept = '.sb3'; file.hidden = true;
    const btn = (text, fn) => { const b = el('button', 'k-btn k-btn--sm'); b.type = 'button'; b.textContent = text; b.addEventListener('click', fn); return b; };
    const paintSb = msg => {
      sb.replaceChildren();
      const lab = el('span', 'k-hint'); lab.style.margin = '0';
      if (msg) lab.textContent = msg;
      else if (this.data.starterId) lab.textContent = `시작 파일: ${this.data.starterName || '이름 없음'}`;
      if (this.data.starterId && !msg) sb.append(lab, btn('바꾸기', () => file.click()), btn('빼기', () => { this.data.starterId = this.data.starterName = ''; paintSb(); this.block?.dispatchChange(); }));
      else sb.append(btn('시작 파일 올리기 (.sb3)', () => file.click()), lab);
    };
    file.addEventListener('change', async () => {
      const f = file.files[0]; file.value = ''; if (!f) return;
      paintSb('올리는 중…');
      try {
        const { unpackSb3, saveProject } = await import('./scratch-fs.js?v=1128');
        this.data.starterId = await saveProject(await unpackSb3(f)); this.data.starterName = f.name; paintSb(); this.block?.dispatchChange();
      } catch (e) { paintSb('올리지 못했습니다: ' + e.message); }
    });
    paintSb();
    // 게시판·AI 실험실: 반마다 하나를 고르거나 비운다. 비운 반 학생에게는 이 블록이 안 보인다(서버가 뺀다).
    //   게시판 = ohdlet 게시판(classes) → data.boards, AI 실험실 = 수업(ai_assignments) → data.labs  { 반: 고른 것 }
    const bd = el('div', 'kb-tool__boards');
    bd.style.cssText = 'display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;align-items:center';
    const nv = v => String(v ?? '').replace(/학년|반/g, '').trim();
    const lists = {};
    // 스크래치도 AI 실험실 수업을 반마다 고른다 → "우리 모둠 AI" 확장 블록(그 반 학생 모둠이 배포한 AI). 비우면 그 반엔 AI 블록 없음(스크래치는 그대로 보임).
    const paintPick = async kind => {
      const P = PICK[kind], c = this.course, classes = (c?.classes || []).map(nv), want = this.sel.value === 'scratch' ? 'ailab' : this.sel.value;
      const msg = t => { bd.innerHTML = `<span class="k-hint" style="grid-column:1/-1;margin:0">${t}</span>`; };
      if (!classes.length) return msg('과목에 반이 없습니다. 과목 설정에서 반을 넣으세요.');
      if (!lists[kind]) { msg(`${P.what} 목록을 불러오는 중…`); lists[kind] = await P.load(c, nv); }
      if (want !== kind) return;
      const store = this.data[P.field] ||= {}, sc = this.sel.value === 'scratch';
      bd.replaceChildren();
      if (sc) { const h = el('span', 'k-label', '우리 모둠 AI 블록 — 반마다 AI 실험실 수업을 고르면, 학생 스크래치에 그 모둠이 배포한 AI(이미지·글·표 분류) 블록이 생깁니다'); h.style.cssText = 'grid-column:1/-1;margin:var(--space-3) 0 0'; bd.append(h); }
      for (const cls of classes) {
        const fit = lists[kind].filter(x => !x.cls || nv(x.cls) === cls);
        const cur = store[cls] ? JSON.stringify(store[cls]) : '';
        const lab = el('label', 'k-label', `${cls}반`); lab.style.margin = '0';
        const s2 = el('select', 'k-input'); s2.dataset.cls = cls; lab.htmlFor = s2.id = `kb-pick-${this.block?.id || ''}-${cls}`;
        s2.innerHTML = `<option value="">${sc ? '없음(AI 블록 안 씀)' : '비움(이 반에는 안 보임)'}</option>` + fit.map((x, i) => `<option value="${i}" ${cur === JSON.stringify(x.v) ? 'selected' : ''}>${x.label.replace(/[<&]/g, '')}</option>`).join('');
        s2.addEventListener('change', () => { const x = fit[s2.value]; if (x) store[cls] = x.v; else delete store[cls]; });
        bd.append(lab, s2);
      }
    };
    // 확인 문제(연습): 객관식(보기 + 정답 하나)·단답형(정답 여러 개는 | 로)·코드(처음 코드 + 테스트: 입력 → 예상 출력). 해설은 학생이 [확인]한 뒤에 보인다.
    //   글은 HTML 로 저장(번역이 HTML 로 오므로) — 칸에는 글자로 보이게 풀어 둔다.
    // 보고서: 설문지(student_forms) 하나를 고른다 → 학생은 차시 카드 아래에 펼쳐 바로 쓰고 낸다(응답은 설문 결과에 그대로)
    const fm = el('label', 'k-field kb-tool__form'); fm.style.display = 'none';
    const fsel = el('select', 'k-input'); fsel.setAttribute('aria-label', '보고서 양식(설문지)');
    fm.append(el('span', 'k-label', '보고서 양식 — [도구] → 설문지에서 만든 것'), fsel);
    const paintForms = async () => {
      if (fsel.dataset.loaded) return; fsel.dataset.loaded = '1';
      const cur = this.data.form;
      fsel.innerHTML = cur ? `<option value="${cur.id}">${cur.title || cur.id}</option>` : '<option value="">불러오는 중…</option>';
      try {
        const { db, collection, getDocs } = await import('./k.js?v=1203');
        const ms = v => v?.toMillis?.() || 0;
        const list = (await getDocs(collection(db, 'student_forms'))).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.updatedAt || b.createdAt) - ms(a.updatedAt || a.createdAt));
        const opt = f => { const o = document.createElement('option'); o.value = f.id; o.textContent = (f.title || f.id) + (f.status === 'closed' ? ' (마감)' : f.status === 'draft' ? ' (준비 중)' : ''); return o; };
        fsel.innerHTML = '<option value="">설문지를 고르세요</option>'; list.forEach(f => fsel.append(opt(f)));
        if (cur && !list.some(f => f.id === cur.id)) fsel.append(opt({ id: cur.id, title: (cur.title || cur.id) + ' (지워짐)' }));
        fsel.value = cur?.id || '';
      } catch (e) { fsel.innerHTML = `<option value="">설문지 목록을 불러오지 못했습니다: ${e.code || e.message}</option>`; }
    };
    fsel.addEventListener('change', () => {
      const o = fsel.selectedOptions[0];
      this.data.form = fsel.value ? { id: fsel.value, title: o.textContent.replace(/ \((마감|준비 중|지워짐)\)$/, '') } : null;
      if (this.data.form && !title.value.trim()) title.value = this.data.form.title;
    });
    const qz = el('div', 'kb-quiz'); qz.style.cssText = 'display:grid;gap:var(--space-4)';
    ['keydown', 'paste', 'keyup'].forEach(ev => qz.addEventListener(ev, e => e.stopPropagation())); // Editor.js 가 Enter·붙여넣기를 가로채지 않게
    const qs = this.data.questions;
    const newId = () => Math.random().toString(36).slice(2, 8);
    const inp = (v, ph, fn) => { const i = el('input', 'k-input'); i.value = v ?? ''; i.placeholder = ph; i.addEventListener('input', () => fn(i.value)); return i; };
    const small = (text, fn, tip) => { const b = el('button', 'k-btn k-btn--sm'); b.type = 'button'; b.textContent = text; b.style.justifySelf = 'start'; b.style.flex = 'none'; if (tip) b.title = tip; b.addEventListener('click', () => { fn(); paintQz(); this.block?.dispatchChange(); }); return b; };
    const paintQz = () => {
      qz.replaceChildren();
      qs.forEach((q, i) => {
        const box = el('div', 'kb-q'); box.style.cssText = 'display:grid;gap:6px;padding-top:var(--space-3);border-top:1px solid var(--line)';
        const top = el('div'); top.style.cssText = 'display:flex;flex-wrap:nowrap;gap:6px;align-items:center';
        const ty = el('select', 'k-input'); ty.style.width = 'auto';
        ty.innerHTML = `<option value="mc"${q.type === 'mc' ? ' selected' : ''}>객관식</option><option value="sa"${q.type === 'sa' ? ' selected' : ''}>단답형</option><option value="code"${q.type === 'code' ? ' selected' : ''}>코드</option>`;
        ty.addEventListener('change', () => { q.type = ty.value; q.options ||= []; if (q.type === 'mc' && !q.options.length) q.options = ['', '']; if (q.type === 'code') { q.starter ??= ''; if (!q.cases?.length) q.cases = [{ input: '', expected: '' }]; } q.answer = q.type === 'mc' ? 0 : ''; paintQz(); });
        top.append(el('strong', '', `${i + 1}번`), ty, small('빼기', () => qs.splice(i, 1)), ...(i ? [small('위로', () => qs.splice(i - 1, 0, ...qs.splice(i, 1)))] : []));
        box.append(top, inp(unesc(q.q), '문제', v => { q.q = escT(v); }));
        if (q.type === 'mc') {
          q.options.forEach((o, oi) => {
            const r = el('div'); r.style.cssText = 'display:flex;flex-wrap:nowrap;gap:6px;align-items:center';
            const rad = el('input'); rad.type = 'radio'; rad.name = `kb-ans-${this.block?.id || ''}-${q.id}`; rad.checked = Number(q.answer) === oi; rad.title = '정답';
            rad.addEventListener('change', () => { q.answer = oi; });
            const oin = inp(unesc(o), `보기 ${oi + 1}`, v => { q.options[oi] = escT(v); }); oin.style.cssText = 'flex:1;min-width:0;width:auto';
            r.append(rad, oin, ...(q.options.length > 2 ? [small('×', () => { q.options.splice(oi, 1); if (Number(q.answer) >= q.options.length) q.answer = 0; }, '보기 빼기')] : []));
            box.append(r);
          });
          if (q.options.length < 6) box.append(small('+ 보기', () => q.options.push('')));
        } else if (q.type === 'code') {
          const area = (v, ph, fn, rows) => { const a = el('textarea', 'k-input'); a.value = v ?? ''; a.placeholder = ph; a.rows = rows; a.spellcheck = false; a.style.cssText = 'font-family:var(--font-mono);font-size:14px;resize:vertical;min-width:0'; a.addEventListener('input', () => fn(a.value)); return a; };
          box.append(area(q.starter, '처음 코드(선택) — 학생 칸에 미리 들어감', v => { q.starter = v; }, 3));
          const lab = el('span', 'k-label', '테스트 — 이 입력을 넣고 실행한 출력이 예상 출력과 모두 같으면 맞음(끝 공백·빈 줄은 무시)'); box.append(lab);
          q.cases.forEach((c, ci) => {
            const r = el('div'); r.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto;gap:6px;align-items:start';
            r.append(area(c.input, `입력 ${ci + 1} (없으면 비움)`, v => { c.input = v; }, 2), area(c.expected, `예상 출력 ${ci + 1}`, v => { c.expected = v; }, 2),
              ...(q.cases.length > 1 ? [small('×', () => q.cases.splice(ci, 1), '테스트 빼기')] : [el('span')]));
            box.append(r);
          });
          if (q.cases.length < 10) box.append(small('+ 테스트', () => q.cases.push({ input: '', expected: '' })));
        } else box.append(inp(q.answer, '정답 (여러 개 받으려면 | 로: 서울|서울시)', v => { q.answer = v; }));
        box.append(inp(unesc(q.explain), '해설(선택) — 학생이 확인한 뒤에 보임', v => { q.explain = escT(v); }));
        qz.append(box);
      });
      qz.append(small('+ 문제', () => qs.push({ id: newId(), type: 'mc', q: '', options: ['', '', '', ''], answer: 0, explain: '' })));
    };
    paintQz();
    // 수행평가(PLATFORM-DESIGN §8.40): 이 칸을 평가 계획 영역에 잇고 반마다 마감을 둔다 → 학생 카드에 평가 띠·[제출], 첫 화면 '해야 할 수행평가', 채점 화면에 냄·늦음
    const as = el('div', 'kb-assess'); as.style.cssText = 'display:grid;gap:6px;padding-top:var(--space-3);border-top:1px solid var(--line)';
    let plan = null;
    const paintAs = async () => {
      const on = !!this.data.assess, A = this.data.assess, c = this.course, classes = (c?.classes || []).map(nv);
      as.replaceChildren();
      const top = el('label', 'row'); top.style.cssText = 'gap:6px;align-items:center;margin:0;font-weight:500';
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = on; cb.style.accentColor = 'var(--accent)';
      cb.addEventListener('change', () => { this.data.assess = cb.checked ? { areaId: '', scoreId: '', due: {} } : null; paintAs(); this.block?.dispatchChange(); });
      top.append(cb, el('span', '', '수행평가로 내게 하기'));
      as.append(top);
      if (!on) return;
      if (!plan && c?.id) { try { const { db, doc, getDoc } = await import('./k.js?v=1203'); plan = (await getDoc(doc(db, 'assess_plans', c.id))).data() || { areas: [] }; } catch { plan = { areas: [] }; } }
      const areas = plan?.areas || [];
      const g = el('div'); g.style.cssText = 'display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;align-items:center';
      const al = el('label', 'k-label', '평가 영역'); al.style.margin = '0';
      const asel = el('select', 'k-input'); al.htmlFor = asel.id = `kb-area-${this.block?.id || ''}`;
      asel.innerHTML = '<option value="">고르세요</option>' + areas.map(a => `<option value="${String(a.id).replace(/"/g, '')}" ${a.id === A.areaId ? 'selected' : ''}>${String(a.name || a.id).replace(/[<&]/g, '')}${a.max ? ` (${a.max}점)` : ''}${a.scoreId ? '' : ' · 채점 연결 없음'}</option>`).join('');
      asel.addEventListener('change', () => { const a = areas.find(x => x.id === asel.value); A.areaId = a?.id || ''; A.scoreId = a?.scoreId || ''; paintAs(); this.block?.dispatchChange(); });
      g.append(al, asel);
      for (const cls of classes) {
        const l = el('label', 'k-label', `${cls}반 마감`); l.style.margin = '0';
        const d = el('input', 'k-input'); d.type = 'datetime-local'; d.value = A.due[cls] || ''; d.dataset.cls = cls; l.htmlFor = d.id = `kb-due-${this.block?.id || ''}-${cls}`;
        d.addEventListener('change', () => { if (d.value) A.due[cls] = d.value; else delete A.due[cls]; this.block?.dispatchChange(); });
        g.append(l, d);
      }
      as.append(g);
      const a = areas.find(x => x.id === A.areaId);
      const tip = el('p', 'k-hint'); tip.style.margin = '0';
      tip.textContent = !areas.length ? '이 과목에 평가 계획이 없습니다. 과목 [평가] 탭에서 먼저 만드세요.'
        : a && !a.scoreId ? '이 영역은 아직 채점과 이어지지 않았습니다. 과목 [평가] 탭에서 [채점 시작]을 누르면 학생 제출물이 채점 화면에 붙습니다.'
        : '마감이 지나도 낼 수 있고 "늦음"으로 표시됩니다. 비운 반은 마감 없이 냅니다.';
      as.append(tip);
    };
    const hint = el('p', 'k-hint'); hint.style.margin = '0';
    const sync = () => {
      const py = sel.value === 'python', sc = sel.value === 'scratch', bo = sel.value === 'board', pk = !!PICK[sel.value];
      // .row·grid 의 display 가 hidden 속성을 이기므로 style 로 숨긴다
      as.style.display = ASSESSABLE.includes(sel.value) ? 'grid' : 'none'; if (ASSESSABLE.includes(sel.value) && !as.childElementCount) paintAs();
      starter.hidden = !py; sb.style.display = sc ? '' : 'none'; fm.style.display = sel.value === 'report' ? 'grid' : 'none'; if (sel.value === 'report') paintForms(); bd.style.display = pk || sc ? 'grid' : 'none'; qz.style.display = sel.value === 'quiz' ? 'grid' : 'none';
      if (pk || sc) { const k = sc ? 'ailab' : sel.value; paintPick(k).catch(e => { bd.textContent = `${PICK[k].what} 목록을 불러오지 못했습니다: ${e.message}`; }); }
      hint.innerHTML = py ? '학생은 차시 화면에서 [열기] → 코드를 쓰고 실행합니다. 학생 계정에 자동 저장됩니다.'
        : sc ? '학생은 [열기] → 사이트 안 스크래치에서 만들고, 학생 계정에 자동 저장됩니다.'
        : bo ? '학생은 [열기] → 우리 반 게시판(ohdlet)으로 바로 갑니다.'
        : sel.value === 'ailab' ? '학생은 [열기] → AI 실험실의 우리 반 수업으로 바로 갑니다. 수업·모둠은 관리자 화면 AI 실험실에서 만듭니다.'
        : sel.value === 'quiz' ? '학생은 차시 화면에서 바로 풀고 [확인]하면 맞았는지·정답·해설이 나옵니다(연습, 다시 풀기 됨). 정답은 학생 화면에 미리 가지 않습니다. 코드 문제는 학생이 [실행]으로 돌려 보고, [확인]하면 서버가 테스트를 모두 돌려 몇 개 통과했는지 알려 줍니다. 결과는 학생 작업에서 봅니다.'
        : sel.value === 'appinventor' ? '학생은 [열기] → MIT 앱 인벤터에서 만든 앱을 .aia 로 내보내 올리면, 사이트 안 실행기에서 바로 실행해 보고 제출합니다. 핸드폰 테스트를 대신합니다.'
        : sel.value === 'exam' ? '학생은 [열기] → 시험 화면으로 갑니다. 시험·배정은 [도구] → 시험에서 만듭니다(반별로 켠 시험만 보임).'
        : sel.value === 'write' ? '학생은 차시 화면 카드 안에서 바로 글을 씁니다(보고서·소감 등). 학생 계정에 자동 저장되고, 수행평가로 정하면 [제출]이 생깁니다.'
        : sel.value === 'report' ? '학생은 [열기] → 카드 아래에 보고서(설문지 문항)가 펼쳐져 바로 쓰고 [내기]합니다. 쓰는 중인 답은 그 기기에 저장되고, 응답은 설문지 결과에 모입니다. 고칠 수 있게 하려면 설문지에서 "응답 고치기"를 켜세요.'
        : sel.value === 'colab' ? '학생은 [열기] → 새 노트북 열기로 자기 구글 계정에 노트북을 만들고, 공유 링크를 붙여 넣어 제출합니다. 선생님 노트북은 필요 없습니다.'
        : '이 도구 연결은 다음 단계에서 붙입니다.';
    };
    // 설문(EBS 사전·사후): 어느 설문인지. 이 값이 없으면 학생 화면에 [열기]가 안 생긴다(2026-12-09 편집기 저장 때 지워지던 문제)
    const sv = el('select', 'k-input'); sv.setAttribute('aria-label', '설문'); sv.style.maxWidth = '220px';
    sv.innerHTML = [['pre', '사전 설문'], ['post', '사후 설문'], ['use', '사용성 설문']].map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
    sv.value = this.data.survey || 'pre';
    sv.addEventListener('change', () => { this.data.survey = sv.value; this.block?.dispatchChange(); });
    const syncSv = () => { sv.style.display = sel.value === 'survey' ? '' : 'none'; if (sel.value === 'survey' && !this.data.survey) this.data.survey = sv.value;
      if (sel.value === 'survey') hint.innerHTML = '학생은 [열기] → 수업 오른쪽 칸에서 자기 언어로 답합니다. 구글 폼으로는 [도구] → EBS 사전·사후 설문에서 넘깁니다.'; };
    sel.addEventListener('change', sync); sync();
    sel.addEventListener('change', syncSv); syncSv();
    // 꼭 안 내도 되는 칸(예: 채점 안 하는 계획서) → 학생 오른쪽 '제출할 것'에 '선택'으로(2026-12-01 사용자)
    const opt = el('label', 'row'); opt.style.cssText = 'gap:6px;align-items:center;margin:0';
    const ocb = el('input'); ocb.type = 'checkbox'; ocb.checked = !!this.data.optional; ocb.style.accentColor = 'var(--accent)';
    ocb.addEventListener('change', () => { this.data.optional = ocb.checked; this.block?.dispatchChange(); });
    opt.append(ocb, el('span', '', '꼭 안 내도 됨(학생 화면에 "선택"으로 표시)'));
    const syncOpt = () => { opt.style.display = RAIL_TOOLS.includes(sel.value) && !this.data.assess ? 'flex' : 'none'; };
    sel.addEventListener('change', syncOpt); as.addEventListener('change', () => setTimeout(syncOpt)); syncOpt();
    w.append(head, this.desc, starter, sb, file, bd, fm, qz, sv, as, opt, hint);
    Object.assign(this, { sel, title, starter });
    return watch(this, w);
  }
  save() {
    const py = this.sel.value === 'python', sc = this.sel.value === 'scratch', bo = this.sel.value === 'board';
    return { tool: this.sel.value, title: this.title.value.trim(), desc: this.desc.innerHTML, ...(py ? { starter: this.starter.value } : {}),
      ...(PICK[this.sel.value] ? { [PICK[this.sel.value].field]: { ...(this.data[PICK[this.sel.value].field] || {}) } } : {}),
      ...(sc && this.data.starterId ? { starterId: this.data.starterId, starterName: this.data.starterName } : {}),
      ...(sc && Object.keys(this.data.labs || {}).length ? { labs: { ...this.data.labs } } : {}),
      ...(this.sel.value === 'survey' ? { survey: this.data.survey || 'pre' } : {}),
      ...(this.sel.value === 'report' && this.data.form ? { form: { ...this.data.form } } : {}),
      ...(RAIL_TOOLS.includes(this.sel.value) && this.data.optional && !this.data.assess ? { optional: true } : {}),
      ...(ASSESSABLE.includes(this.sel.value) && this.data.assess ? { assess: { areaId: this.data.assess.areaId, scoreId: this.data.assess.scoreId, due: { ...this.data.assess.due } } } : {}),
      ...(this.sel.value === 'quiz' ? { questions: this.data.questions.filter(q => q.q.trim()).map(q => q.type === 'mc'
        ? { id: q.id, type: 'mc', q: q.q, options: q.options.map(o => o.trim()).filter(Boolean), answer: Number(q.answer) || 0, explain: q.explain || '' }
        : q.type === 'code' ? { id: q.id, type: 'code', q: q.q, starter: q.starter || '', cases: (q.cases || []).filter(c => c.input.trim() || c.expected.trim()).slice(0, 10).map(c => ({ input: c.input, expected: c.expected })), explain: q.explain || '' }
        : { id: q.id, type: 'sa', q: q.q, answer: String(q.answer || '').trim(), explain: q.explain || '' }) } : {}) };
  }
}

export class Timer {
  static get toolbox() { return { title: '타이머', icon: icon('timer') }; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.data = { minutes: data.minutes || 5, label: data.label || '' }; }
  render() {
    const w = el('div', 'kb-timer');
    w.append(el('span', 'k-label', '타이머'));
    const m = el('input', 'k-input'); m.type = 'number'; m.min = 1; m.max = 90; m.value = this.data.minutes; m.style.width = '80px';
    const l = el('input', 'k-input'); l.placeholder = '무엇을 하는 시간인지'; l.value = this.data.label;
    w.append(m, el('span', 'k-muted', '분'), l, el('span', 'k-hint', '발표 화면에만 보입니다.'));
    Object.assign(this, { m, l });
    return watch(this, w);
  }
  save() { return { minutes: Math.max(1, Math.min(90, Number(this.m.value) || 5)), label: this.l.value.trim() }; }
}

export class Note {
  static get toolbox() { return { title: '발표자 메모', icon: icon('note') }; }
  static get enableLineBreaks() { return true; }
  static get isReadOnlySupported() { return true; }
  constructor({ data }) { this.data = { text: data.text || '' }; }
  render() {
    const w = el('div', 'kb-note');
    w.append(el('span', 'k-label', '발표자 메모 · 학생에게 안 보임'));
    this.text = editable('kb-note__text', this.data.text, '말할 내용');
    w.append(this.text);
    return w;
  }
  save() { return { text: this.text.innerHTML }; }
}

// 편집기 안 모양(kaka.css 위에 얹음)
export const EDITOR_CSS = `
.codex-editor { font: 400 17px/28px var(--font-sans); color: var(--ink); }
#editor .ce-block__content, #editor .ce-toolbar__content { max-width: 720px; margin: 0; }
#editor .tc-wrap { max-width: 720px; }
.codex-editor--narrow .ce-toolbar__actions { right: auto; left: -60px; }
.ce-toolbar__actions { right: auto; left: -60px; }
.ce-header { font-weight: 600; } h1.ce-header { font-size: 28px; line-height: 36px; } h2.ce-header { font-size: 22px; line-height: 30px; } h3.ce-header { font-size: 18px; line-height: 26px; }
[contenteditable][data-placeholder]:empty::before { content: attr(data-placeholder); color: var(--ink-3); }
.kb-slide { display: flex; align-items: center; gap: 12px; color: var(--ink-3); font: 500 13px/1 var(--font-sans); padding: 14px 0; }
.kb-slide::before, .kb-slide::after { content: ""; flex: 1; border-top: 1px dashed var(--line-strong); }
.kb-callout { margin: 6px 0; max-width: 560px; width: auto; }
.kb-callout__text { outline: none; min-height: 24px; }
.kb-image { display: grid; gap: 8px; margin: 8px 0; max-width: 560px; }
.kb-image img { max-width: 100%; border-radius: var(--radius-md); }
.kb-image__cap { color: var(--ink-2); font-size: 14px; outline: none; }
.kb-tool { margin: 8px 0; }
.kb-tool__sel { width: auto; height: 28px; padding: 0 26px 0 10px; border: 0; border-radius: var(--radius-sm); background: var(--surface-2) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23666' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 9px center; appearance: none; -webkit-appearance: none; font: 500 13px/28px var(--font-sans); color: var(--ink-2); cursor: pointer; }
.kb-tool__title { flex: 1; min-width: 160px; height: 32px; font-weight: 600; }
.codex-editor .inline-code { font: 400 .88em var(--font-mono); color: inherit; background: var(--surface-2); padding: 1px 5px; border-radius: var(--radius-sm); letter-spacing: 0; }
.kb-tool__desc { outline: none; min-height: 22px; }
.kb-timer { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 0; }
.kb-timer .k-input { width: 220px; }
.kb-note { display: grid; gap: 4px; padding: 8px 12px; border-left: 3px solid var(--warn); background: var(--warn-soft); max-width: 560px; border-radius: 0 var(--radius-sm) var(--radius-sm) 0; }
.kb-note__text { outline: none; font-size: 15px; }
.kb-code { display: grid; gap: 6px; max-width: 720px; margin: 6px 0; }
.kb-code__lang { width: auto; height: 28px; font-size: 13px; justify-self: start; }
.kb-code .ce-code__textarea { width: 100%; box-sizing: border-box; padding: 10px 14px; resize: none; min-height: 60px; }
.kb-math, .kb-bm { display: grid; gap: 6px; max-width: 560px; margin: 8px 0; }
.kb-math .k-input { font-family: var(--font-mono); font-size: 14px; }
.ce-paragraph .kd-eq, .ce-header .kd-eq, .kb-callout .kd-eq, li .kd-eq { font-family: var(--font-mono); font-size: .9em; background: var(--surface-2); padding: 0 4px; border-radius: 3px; }
.kb-colors { position: absolute; z-index: 60; display: grid; gap: 4px; padding: 8px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-md); box-shadow: var(--shadow-pop); }
.kb-colors > div { display: flex; gap: 4px; }
.kb-colors button[data-c] { width: 24px; height: 24px; border: 1px solid var(--line); border-radius: 4px; background: var(--surface); font: 600 13px/1 var(--font-sans); cursor: pointer; padding: 0; }
.kb-colors .kb-colors__x { width: auto !important; padding: 0 8px !important; font-weight: 400 !important; color: var(--ink-2); }
.kb-toggle { margin: 6px 0; max-width: 720px; }
.kb-toggle__head { display: flex; align-items: baseline; gap: 10px; }
.kb-toggle__tri { flex: none; width: 0; height: 0; border: 5px solid transparent; border-top: 7px solid var(--ink-2); border-bottom: 0; transform: translateY(-2px); }
.kb-toggle__sum { flex: 1; outline: none; font-weight: 500; min-height: 28px; }
.kb-toggle__sum--h { font-size: 22px; line-height: 30px; font-weight: 600; }
.kb-toggle__body { margin: 4px 0 2px 20px; padding-left: 12px; border-left: 1px solid var(--line); }
.kb-cols { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 16px; max-width: 720px; margin: 6px 0; }
.kb-col { min-width: 0; padding: 4px 8px; border: 1px dashed var(--line-strong); border-radius: var(--radius-md); }
.kb-toggle__body .ce-block__content, .kb-col .ce-block__content, .kb-toggle__body .ce-toolbar__content, .kb-col .ce-toolbar__content { max-width: none; margin: 0; }
.kb-toggle__body .codex-editor__redactor, .kb-col .codex-editor__redactor { padding-bottom: 8px !important; }
.kb-toggle__body .ce-toolbar__actions, .kb-col .ce-toolbar__actions { left: -44px; }
.kb-toggle__body .kb-image, .kb-col .kb-image, .kb-col .kb-callout { max-width: none; }
.ce-code__textarea { font: 400 14px/22px var(--font-mono); background: var(--code-bg); color: var(--code-ink); border: 0; border-radius: var(--radius-md); max-width: 720px; }
.tc-wrap { --color-border: var(--line); }
.ce-popover, .ce-inline-toolbar, .ce-conversion-toolbar, .ce-settings { color: #1c1e1d; }
`;

// 학습지 전용 블록 두 가지 — 답 쓰는 칸(answer), 체크리스트(check). 학생 화면 모양은 kaka/render.js, 저장은 kaka/sheet.js + /api/lesson sheet-save.
// 저장 형식: answer { prompt, size: 'long'|'short' } · check { title, items: [{ id, text }] }. 발표에는 안 나온다(aud 기본 study).
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1230';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const editable = (cls, html, placeholder) => { const e = el('div', cls, html || ''); e.contentEditable = 'true'; e.dataset.placeholder = placeholder; return e; };
const rid = () => 'i' + Math.random().toString(36).slice(2, 8);

export class Answer {
  static get toolbox() { return { title: '답 쓰는 칸', icon: icon('answer') }; }
  static get enableLineBreaks() { return true; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) { this.block = block; this.data = { prompt: data.prompt || '', size: data.size === 'short' ? 'short' : 'long' }; }
  render() {
    this.wrap = el('div', 'kb-ans');
    this.q = editable('kb-ans__q', this.data.prompt, '질문이나 안내(예: 오늘 배운 것을 한 문장으로 정리해 보세요)');
    this.q.addEventListener('input', () => this.block?.dispatchChange());
    this.box = el('div', 'kb-ans__box'); this.paint();
    this.wrap.append(this.q, this.box);
    return this.wrap;
  }
  paint() { this.box.className = 'kb-ans__box kb-ans__box--' + this.data.size; this.box.textContent = this.data.size === 'short' ? '학생이 여기에 짧게 씁니다' : '학생이 여기에 자세히 씁니다'; }
  renderSettings() {
    return [['short', '짧은 답(한 줄)', 'paragraph'], ['long', '서술(여러 줄)', 'list']].map(([v, title, ic]) => ({
      icon: icon(ic, 18), title, isActive: this.data.size === v, closeOnActivate: true, toggle: 'asize',
      onActivate: () => { this.data.size = v; this.paint(); this.block?.dispatchChange(); },
    }));
  }
  save() { return { prompt: this.q.innerHTML.trim(), size: this.data.size }; }
}

export class Check {
  static get toolbox() { return { title: '체크리스트', icon: icon('checks') }; }
  static get enableLineBreaks() { return true; }
  static get isReadOnlySupported() { return true; }
  constructor({ data, block }) {
    this.block = block;
    this.data = { title: data.title || '', items: Array.isArray(data.items) && data.items.length ? data.items.map(it => ({ id: it.id || rid(), text: it.text || '' })) : [{ id: rid(), text: '' }] };
  }
  render() {
    this.wrap = el('div', 'kb-chk');
    this.t = editable('kb-chk__t', this.data.title, '제목(없어도 됩니다) — 예: 오늘 수업 점검');
    this.t.addEventListener('input', () => this.block?.dispatchChange());
    this.list = el('div', 'kb-chk__list');
    this.data.items.forEach(it => this.list.append(this.row(it)));
    this.wrap.append(this.t, this.list);
    return this.wrap;
  }
  row(it) {
    const r = el('div', 'kb-chk__row'); r.dataset.id = it.id;
    r.append(el('span', 'kb-chk__box'));
    const t = editable('kb-chk__text', it.text, '확인할 내용');
    t.addEventListener('input', () => this.block?.dispatchChange());
    t.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const n = this.row({ id: rid(), text: '' }); r.after(n); n.querySelector('.kb-chk__text').focus(); this.block?.dispatchChange(); }
      else if (e.key === 'Backspace' && !t.textContent && this.list.children.length > 1) {
        e.preventDefault(); e.stopPropagation(); const p = r.previousElementSibling || r.nextElementSibling; r.remove(); p?.querySelector('.kb-chk__text')?.focus(); this.block?.dispatchChange();
      }
    });
    r.append(t);
    return r;
  }
  save() {
    const items = [...this.list.children].map(r => ({ id: r.dataset.id, text: r.querySelector('.kb-chk__text').innerHTML.trim() })).filter(it => it.text.replace(/<[^>]+>|&nbsp;/g, '').trim());
    return { title: this.t.innerHTML.trim(), items };
  }
}

export const SHEET_BLOCK_CSS = `
.kb-ans, .kb-chk { display: grid; gap: 8px; max-width: 560px; margin: 8px 0; }
.kb-ans__q, .kb-chk__t { outline: none; font-weight: 500; min-height: 24px; }
.kb-ans__box { border: 1px dashed var(--line-strong); border-radius: var(--radius-md); color: var(--ink-3); font: 400 14px/20px var(--font-sans); padding: 10px 12px; }
.kb-ans__box--long { min-height: 84px; } .kb-ans__box--short { min-height: 20px; }
.kb-chk__row { display: flex; align-items: flex-start; gap: 10px; padding: 3px 0; }
.kb-chk__box { flex: none; width: 16px; height: 16px; margin-top: 5px; border: 1.5px solid var(--line-strong); border-radius: 3px; box-sizing: border-box; }
.kb-chk__text { flex: 1; outline: none; min-height: 24px; }
`;

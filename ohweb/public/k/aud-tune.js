// 블록마다 '어디에 보일지' — 편집기 블록 설정(⋮⋮ 메뉴)에서 고른다. 저장은 Editor.js 블록 설정(tune)이라 b.tunes.aud 에 'slide' | 'study' | 'both'.
//   모두(기본) · 발표에서만(큰 그림·한 줄 구호) · 학습지에서만(자세한 설명·예시·정리 칸).  답 칸·체크리스트는 안 정하면 학습지에서만.
// 읽는 쪽은 render.js 의 audOf/audShows. 안쪽 블록(접기·2단 안)은 따로 못 정한다.
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1230';

const STUDY_ONLY = new Set(['answer', 'check']);
const CHOICES = [['both', '발표와 학습지 모두', 'eye'], ['slide', '발표에서만', 'present'], ['study', '학습지에서만', 'book']];
const SHORT = { slide: '발표에서만', study: '학습지에서만' };

export class AudTune {
  static get isTune() { return true; }
  constructor({ data, block }) {
    this.block = block;
    this.dflt = STUDY_ONLY.has(block?.name) ? 'study' : 'both';
    this.aud = ['slide', 'study', 'both'].includes(data) ? data : '';
  }
  get now() { return this.aud || this.dflt; }
  render() {
    return CHOICES.map(([v, title, ic]) => ({
      icon: icon(ic, 18), title, isActive: this.now === v, closeOnActivate: true, toggle: 'aud',
      onActivate: () => { this.aud = v === this.dflt ? '' : v; this.mark(); this.block?.dispatchChange(); },
    }));
  }
  wrap(content) {
    this.box = document.createElement('div'); this.box.className = 'kb-aud'; this.box.append(content); this.mark();
    return this.box;
  }
  mark() { if (this.box) { this.box.dataset.aud = this.now; this.box.dataset.audTag = SHORT[this.now] || ''; } }
  save() { return this.aud || undefined; }
}

export const AUD_CSS = `
.kb-aud { position: relative; }
.kb-aud[data-aud="slide"], .kb-aud[data-aud="study"] { box-shadow: -10px 0 0 -7px var(--ink-3); }
.kb-aud[data-aud-tag]:not([data-aud-tag=""])::after { content: attr(data-aud-tag); position: absolute; top: 0; right: 0; padding: 0 6px; border-radius: var(--radius-sm); background: var(--surface-2); color: var(--ink-3); font: 500 11px/18px var(--font-sans); pointer-events: none; }
`;

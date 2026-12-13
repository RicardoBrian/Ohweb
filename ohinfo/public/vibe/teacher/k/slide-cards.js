// 장 카드 — 편집기의 [장] 탭. 슬라이드 나눔(구분선)·제목 규칙으로 갈린 '장'을 한 줄씩 묶어 보여 주고, 장째로 옮기고·복제하고·지운다.
// 장을 가르는 규칙은 kaka/render.js slideRanges 하나 — 발표·학생 학습지 구역과 번호가 같다. 저장 형식(블록 목록)은 그대로.
import { slideRanges, audShows, audOf } from 'https://kakainfo.com/kaka/render.js?v=1230';
import { icon } from 'https://kakainfo.com/kaka/icons.js?v=1230';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const txt = h => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const rid = () => Math.random().toString(36).slice(2, 12);
const KIND = { header: '제목', paragraph: '글', list: '목록', callout: '안내 상자', image: '그림', embed: '임베드', toggle: '접기', columns: '2단', code: '코드', math: '수식', bookmark: '링크 카드', table: '표', tool: '도구', timer: '타이머', note: '발표자 메모', answer: '답 칸', check: '체크리스트', slide: '슬라이드 나눔' };
const textOf = b => { const d = b.data || {}; return txt(d.text ?? d.prompt ?? d.title ?? d.caption ?? d.label ?? d.code ?? d.tex ?? (d.items?.[0]?.content ?? d.items?.[0]?.text) ?? (d.content?.[0] || []).join(' ')); };

// ── 블록 목록 ↔ 장 묶음 ──
const groupsOf = blocks => slideRanges(blocks).filter(g => g.all.length).map(g => ({ body: g.blocks, div: g.all[0]?.type === 'slide' ? g.all[0] : null }));
const join = groups => groups.flatMap((g, i) => i === 0 ? g.body : [g.div || { id: rid(), type: 'slide', data: {} }, ...g.body]);
// 복제한 블록: 새 id(번역·학생 작업은 블록 id 에 걸려 있다), 수행평가 칸은 복제본에서 뺀다
const reId = b => {
  const c = { ...b, id: rid(), data: structuredClone(b.data || {}) };
  if (c.type === 'tool') delete c.data.assess;
  if (c.type === 'toggle') c.data.blocks = (c.data.blocks || []).map(reId);
  if (c.type === 'columns') c.data.cols = (c.data.cols || []).map(col => col.map(reId));
  if (b.tunes) c.tunes = structuredClone(b.tunes);
  return c;
};

/** 카드 자료: [{ i, no(문서 안 순서), pres(발표 몇 장째, 0=안 나옴), study(학습지 몇 구역째), title, snippet, kinds, blocks }] */
export function cardsOf(blocks) {
  let p = 0, s = 0;
  return slideRanges(blocks).filter(g => g.all.length).map((g, i) => {
    const shown = m => g.blocks.filter(b => audShows(b, m)).some(b => b.type !== 'note');
    const pres = shown('slide') ? ++p : 0, study = shown('read') ? ++s : 0;
    const head = g.blocks.slice(0, 2).find(b => b.type === 'header' || (b.type === 'toggle' && b.data?.level));
    const body = g.blocks.find(b => !['header', 'note', 'slide'].includes(b.type) && textOf(b));
    const kinds = {}; g.blocks.forEach(b => { if (['tool', 'answer', 'check', 'image', 'embed', 'code', 'note'].includes(b.type)) kinds[b.type] = (kinds[b.type] || 0) + 1; });
    return { i, no: i + 1, pres, study, title: head ? textOf(head) : '', snippet: body ? textOf(body).slice(0, 90) : '', kinds, blocks: g.blocks };
  });
}
export const opsOf = {
  move(blocks, i, d) { const g = groupsOf(blocks), j = i + d; if (j < 0 || j >= g.length) return null; [g[i], g[j]] = [g[j], g[i]]; return join(g); },
  dup(blocks, i) { const g = groupsOf(blocks); g.splice(i + 1, 0, { body: g[i].body.map(reId), div: null }); return join(g); },
  del(blocks, i) { const g = groupsOf(blocks); g.splice(i, 1); return join(g); },
  add(blocks, at = null) { const g = groupsOf(blocks); g.splice(at == null ? g.length : at + 1, 0, { body: [{ id: rid(), type: 'header', data: { text: '새 장', level: 2 } }], div: null }); return join(g); },
};

const BTN = (a, i, ic, tip, extra = '') => `<button type="button" class="k-ibtn" data-sc="${a}" data-i="${i}" aria-label="${tip}" data-tip="${tip}"${extra}>${icon(ic, 18)}</button>`;
const KIND_LABEL = { tool: '도구', answer: '답 칸', check: '체크리스트', image: '그림', embed: '임베드', code: '코드', note: '발표자 메모' };

/** pane 에 장 카드를 그리고 단추를 잇는다. ctx = { blocks(): 지금 블록, apply(blocks, focusI): 바꿔 저장·다시 그림, edit(blockIndex): 편집 탭에서 그 블록으로, confirm(title, body, ok): Promise<boolean> } */
export function mountSlideCards(pane, ctx) {
  const open = (mountSlideCards.open ||= new Set());
  const cards = cardsOf(ctx.blocks());
  const np = cards.filter(c => c.pres).length, ns = cards.filter(c => c.study).length;
  pane.innerHTML = `<div class="sc-head"><p class="k-muted t-small" style="margin:0">장 ${cards.length}개 · 발표 ${np}장 · 학습지 ${ns}구역. 장은 슬라이드 나눔이나 제목 1(없으면 제목 2)로 갈립니다. 순서를 바꾸면 발표와 학습지가 같이 바뀝니다.</p>
    <button type="button" class="k-btn k-btn--sm" data-sc="add" data-i="${cards.length - 1}">${icon('plus', 16)}<span>장 추가</span></button></div>
    ${cards.length ? `<ol class="sc-list">${cards.map(c => {
    const isOpen = open.has(c.blocks[0]?.id || c.i);
    const meta = [c.pres ? `발표 ${c.pres}번째` : '발표에 안 나옴', c.study ? `학습지 ${c.study}번째` : '학습지에 안 나옴', ...Object.entries(c.kinds).map(([k, n]) => `${KIND_LABEL[k]} ${n}`)].join(' · ');
    return `<li class="sc" data-i="${c.i}"><span class="sc__no">${c.no}</span>
      <div class="sc__main"><b class="sc__t">${esc(c.title) || '<span class="k-muted">제목 없음</span>'}</b>${c.snippet ? `<span class="sc__s">${esc(c.snippet)}</span>` : ''}<span class="sc__m">${esc(meta)} · 블록 ${c.blocks.length}개</span></div>
      <div class="sc__act">${BTN('edit', c.i, 'pencil', '이 장 고치기')}${BTN('up', c.i, 'arrowUp', '위로', c.i === 0 ? ' disabled' : '')}${BTN('down', c.i, 'arrowDown', '아래로', c.i === cards.length - 1 ? ' disabled' : '')}${BTN('dup', c.i, 'copy', '장 복제')}${BTN('del', c.i, 'trash', '장 지우기')}${BTN('fold', c.i, 'chevronDown', isOpen ? '블록 접기' : '블록 보기', ` aria-expanded="${isOpen}"`)}</div>
      ${isOpen ? `<ul class="sc__out">${c.blocks.map(b => { const a = audOf(b); return `<li><span class="sc__k">${esc(KIND[b.type] || b.type)}</span><span class="sc__x">${esc(textOf(b)) || '&nbsp;'}</span>${a !== 'both' ? `<span class="sc__a">${a === 'slide' ? '발표에서만' : '학습지에서만'}</span>` : ''}</li>`; }).join('')}</ul>` : ''}</li>`;
  }).join('')}</ol>` : '<p class="k-muted">아직 장이 없습니다. 편집 탭에서 글을 쓰면 여기에 나타납니다.</p>'}<p class="sc-live" id="sc-live" role="status" aria-live="polite"></p>`;

  pane.onclick = async e => {
    const b = e.target.closest('button[data-sc]'); if (!b || b.disabled) return;
    const a = b.dataset.sc, i = Number(b.dataset.i), c = cards[i], blocks = ctx.blocks();
    const say = t => { const l = pane.querySelector('#sc-live'); if (l) l.textContent = t; };
    if (a === 'edit') return ctx.edit(blocks.indexOf(c.blocks[0]) >= 0 ? blocks.indexOf(c.blocks[0]) : 0);
    if (a === 'fold') { const k = c.blocks[0]?.id || c.i; open.has(k) ? open.delete(k) : open.add(k); return mountSlideCards(pane, ctx); }
    if (a === 'up' || a === 'down') { const d = a === 'up' ? -1 : 1, nb = opsOf.move(blocks, i, d); if (nb) await ctx.apply(nb, i + d, `${c.no}번 장을 ${a === 'up' ? '위' : '아래'}로 옮겼습니다.`, a); return; }
    if (a === 'dup') return ctx.apply(opsOf.dup(blocks, i), i + 1, `${c.no}번 장을 복제했습니다.`);
    if (a === 'add') return ctx.apply(opsOf.add(blocks, c ? i : null), (c ? i : cards.length - 1) + 1, '새 장을 넣었습니다.');
    if (a === 'del') {
      const tracked = c.blocks.filter(x => ['tool', 'answer', 'check'].includes(x.type)).length;
      const ok = await ctx.confirm(`${c.no}번 장을 지울까요?`, `${c.title ? `「${c.title}」 장의 ` : ''}블록 ${c.blocks.length}개가 지워집니다.${tracked ? ` 도구·답 칸 ${tracked}개가 들어 있어, 학생이 한 작업이 이 차시에서 보이지 않게 됩니다.` : ''} 되돌리려면 편집 탭에서 다시 만들어야 합니다.`, '지우기');
      if (ok) await ctx.apply(opsOf.del(blocks, i), Math.max(0, i - 1), `${c.no}번 장을 지웠습니다.`);
    }
  };
}

export const CARDS_CSS = `
.sc-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); max-width: 760px; margin: 0 0 var(--space-3); }
.sc-head .k-btn { display: inline-flex; align-items: center; gap: 6px; }
.sc-list { list-style: none; margin: 0; padding: 0; max-width: 760px; }
.sc { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 4px 12px; align-items: start; padding: 14px 0; border-bottom: 1px solid var(--line); }
.sc__no { font: 600 22px/28px var(--font-sans); color: var(--ink-3); text-align: right; font-variant-numeric: tabular-nums; }
.sc__main { display: grid; gap: 2px; min-width: 0; }
.sc__t { font: 600 16px/24px var(--font-sans); overflow-wrap: anywhere; }
.sc__s { font: 400 14px/20px var(--font-sans); color: var(--ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sc__m { font: 400 12px/18px var(--font-sans); color: var(--ink-3); }
.sc__act { display: flex; gap: 2px; }
.sc__act .k-ibtn[aria-expanded="true"] svg { transform: rotate(180deg); }
.sc__out { grid-column: 2 / -1; list-style: none; margin: 8px 0 0; padding: 0 0 0 12px; border-left: 1px solid var(--line); }
.sc__out li { display: flex; align-items: baseline; gap: 10px; padding: 2px 0; font: 400 13px/20px var(--font-sans); }
.sc__k { flex: none; width: 5.5em; color: var(--ink-3); }
.sc__x { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink-2); }
.sc__a { flex: none; color: var(--ink-3); font-size: 12px; }
.sc-live { height: 0; margin: 0; overflow: hidden; }
@media (max-width: 560px) { .sc { grid-template-columns: 32px minmax(0, 1fr); } .sc__act { grid-column: 2; flex-wrap: wrap; } .sc__out { grid-column: 2; } }
`;

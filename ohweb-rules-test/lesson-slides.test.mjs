// 장 나누기·보이는 곳(aud) 순수 규칙 점검 — 옛 splitSlides(origin/main 의 것)와 aud 없는 문서에서 똑같은지(발표 회귀), aud 필터, 번역 글 꺼내기/넣기
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { splitSlides, slideRanges, audOf, audShows, textsOf, withTexts, srcKey } from '../ohinfo/public/kaka/render.js';

let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };

// 옛 규칙 = 이 변경 전(origin/main 7bfbdf324fc4d7c9050794e6e17345e32452df16) render.js 의 splitSlides — git 에서 꺼냄(고정 SHA 라 합친 뒤에도 옛것과 비교)
const dir = mkdtempSync(path.join(tmpdir(), 'oldrender-'));
const oldSrc = execFileSync('git', ['show', process.env.OLD_REF || '7bfbdf324fc4d7c9050794e6e17345e32452df16:ohinfo/public/kaka/render.js'], { cwd: path.dirname(new URL(import.meta.url).pathname), maxBuffer: 1 << 24 }).toString();
writeFileSync(path.join(dir, 'old.mjs'), oldSrc);
const oldMod = await import(path.join(dir, 'old.mjs'));
const hasAud = typeof oldMod.audOf === 'function';

let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const mk = i => {
  const r = rnd();
  if (r < 0.12) return { id: 'h1_' + i, type: 'header', data: { text: 'H1', level: 1 } };
  if (r < 0.28) return { id: 'h2_' + i, type: 'header', data: { text: 'H2', level: 2 } };
  if (r < 0.34) return { id: 'h3_' + i, type: 'header', data: { text: 'H3', level: 3 } };
  if (r < 0.42) return { id: 's_' + i, type: 'slide', data: {} };
  if (r < 0.50) return { id: 'n_' + i, type: 'note', data: { text: 'memo' } };
  if (r < 0.55) return { id: 't_' + i, type: 'toggle', data: { text: 'T', level: 2, blocks: [] } };
  return { id: 'p_' + i, type: 'paragraph', data: { text: 'x' + i } };
};
let same = 0;
for (let k = 0; k < 400; k++) {
  const blocks = Array.from({ length: Math.floor(rnd() * 14) }, (_, i) => mk(i));
  const a = JSON.stringify(oldMod.splitSlides(blocks).map(s => s.map(b => b.id))), b = JSON.stringify(splitSlides(blocks).map(s => s.map(x => x.id)));
  if (a === b) same++; else { ok('aud 없는 문서: 옛 splitSlides 와 같음', false, a + ' ≠ ' + b); break; }
  // 범위는 문서 전체를 빠짐없이 한 번씩
  const rg = slideRanges(blocks), flat = rg.flatMap(g => g.all.map(x => x.id)).join(',');
  if (flat !== blocks.map(x => x.id).join(',')) { ok('slideRanges 가 문서를 빠짐없이 이음', false, flat); break; }
  if (rg.some(g => g.all.length !== g.to - g.from)) { ok('slideRanges from/to 가 맞음', false); break; }
}
ok(`aud 없는 문서 400개: 옛 splitSlides 와 똑같은 장·블록 (${same}/400)`, same === 400);

// aud
const B = (id, type, aud, data = {}) => ({ id, type, data, ...(aud ? { tunes: { aud } } : {}) });
ok('aud 기본은 both(없으면)', audOf(B('a', 'paragraph')) === 'both');
ok('aud 는 tunes.aud 에서', audOf(B('a', 'paragraph', 'slide')) === 'slide' && audOf(B('a', 'paragraph', 'study')) === 'study');
ok('답 칸·체크리스트는 기본 study, 직접 both 로 바꾸면 both', audOf(B('a', 'answer')) === 'study' && audOf(B('c', 'check')) === 'study' && audOf(B('a', 'answer', 'both')) === 'both');
ok('엉뚱한 값은 기본으로', audOf(B('a', 'paragraph', 'x')) === 'both');
ok('발표엔 study 가 안 보이고 학습지엔 slide 가 안 보임', !audShows(B('a', 'paragraph', 'study'), 'slide') && audShows(B('a', 'paragraph', 'study'), 'read') && !audShows(B('a', 'paragraph', 'slide'), 'read') && audShows(B('a', 'paragraph', 'slide'), 'slide'));
const doc = [B('h1', 'header', '', { text: 'A', level: 1 }), B('p1', 'paragraph', 'slide'), B('p2', 'paragraph', 'study'), B('an', 'answer'), B('h2', 'header', '', { text: 'B', level: 1 }), B('p3', 'paragraph', 'slide'), B('n1', 'note')];
ok('발표 장: 학습지 전용 뺌, 학습지만 든 장 아님', JSON.stringify(splitSlides(doc, 'slide').map(s => s.map(b => b.id))) === JSON.stringify([['h1', 'p1'], ['h2', 'p3', 'n1']]));
const rd = JSON.stringify(splitSlides(doc, 'read').map(s => s.map(b => b.id)));
ok('학습지 구역: 발표 전용 뺌, 장 나눔은 그대로', rd === JSON.stringify([['h1', 'p2', 'an'], ['h2', 'n1']]), rd);
// 번역 글
const an = { id: 'an', type: 'answer', data: { prompt: '가', size: 'long' } }, ck = { id: 'ck', type: 'check', data: { title: '제목', items: [{ id: 'i1', text: '하나' }, { id: 'i2', text: '둘' }] } };
ok('답 칸 글 꺼내기·넣기', JSON.stringify(textsOf(an)) === '["가"]' && withTexts(an, ['A']).prompt === 'A' && withTexts(an, ['A']).size === 'long');
ok('체크리스트 글 꺼내기·넣기(항목 id 유지)', JSON.stringify(textsOf(ck)) === '["제목","하나","둘"]' && JSON.stringify(withTexts(ck, ['T', 'x', 'y']).items) === '[{"id":"i1","text":"x"},{"id":"i2","text":"y"}]' && withTexts(ck, ['T', 'x', 'y']).title === 'T');
ok('srcKey 가 항목 글이 바뀌면 달라짐', srcKey(ck) !== srcKey({ ...ck, data: { ...ck.data, items: [{ id: 'i1', text: '셋' }, ck.data.items[1]] } }));
console.log(fails ? `\n실패 ${fails}` : '\n전부 통과'); process.exit(fails ? 1 : 0);

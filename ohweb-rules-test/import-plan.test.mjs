// 자료 가져오기 규칙(파일 점검·장 만들기) — 노드에서
import { checkFiles, blocksFromPages, LIMITS } from '../ohweb/public/k/import-plan.js';
import { splitSlides } from '../ohinfo/public/kaka/render.js';
let fails = 0; const ok = (l, c, x = '') => { if (c) console.log('✅ ' + l); else { fails++; console.log('❌ ' + l + (x ? ' — ' + x : '')); } };
const F = (name, type, size = 1000) => ({ name, type, size });
const r = checkFiles([F('a.pdf', 'application/pdf'), F('b.png', 'image/png'), F('c.pptx', ''), F('d.txt', 'text/plain'), F('big.pdf', 'application/pdf', 40 * 1048576)]);
ok('PDF·이미지만 통과', r.ok.length === 2);
ok('PPTX 는 PDF 로 내보내라는 안내', r.errors.some(e => /c\.pptx/.test(e) && /PDF/.test(e)));
ok('다른 형식·큰 파일은 사유와 함께 거절', r.errors.some(e => /d\.txt/.test(e)) && r.errors.some(e => /big\.pdf/.test(e) && /30MB/.test(e)));
ok('합계 상한', checkFiles([1, 2, 3].map(i => F(i + '.pdf', 'application/pdf', 29 * 1048576))).ok.length === 0);
const b = blocksFromPages([{ url: 'https://x/1.jpg' }, { url: 'https://x/2.jpg' }, { url: 'https://x/3.jpg' }]);
ok('쪽 3개 = 그림 3 + 구분선 2 + 학습지 설명 자리 3', b.filter(x => x.type === 'image').length === 3 && b.filter(x => x.type === 'slide').length === 2 && b.filter(x => x.type === 'paragraph').length === 3 && b[0].type === 'image');
ok('발표 장 3개, 학습지 구역 3개(설명 자리는 발표에 안 나옴)', splitSlides(b, 'slide').length === 3 && splitSlides(b, 'read').length === 3 && splitSlides(b, 'slide').every(s => s.length === 1));
ok('블록 id 가 모두 다름', new Set(b.map(x => x.id)).size === b.length);
console.log(fails ? `\n실패 ${fails}` : '\n전부 통과'); process.exit(fails ? 1 : 0);

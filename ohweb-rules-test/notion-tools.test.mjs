// 노션 → kaká 도구 블록 규칙(ohweb/public/k/notion-tools.js). node notion-tools.test.mjs
import { toolize, fixFormLinks } from '../ohweb/public/k/notion-tools.js';
let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };
const C = text => ({ id: Math.random().toString(36).slice(2), type: 'callout', data: { tone: '', text } });

const r = toolize([
  C('<b><a href="https://ai2.kakainfo.com/">테스트 화면 열기</a></b>'),
  C('<b><a href="https://colab.research.google.com/">Google Colab 열기</a></b>[파일]-[Drive의 새 노트북]으로 만든다.'),
  C('<b><a href="https://scratch.mit.edu/">스크래치 열기</a></b>'),
  C('<a href="https://scratch.mit.edu/projects/editor/">또 스크래치</a>'),
  { id: 'e1', type: 'embed', data: { url: 'https://scratch.mit.edu/projects/1222971061/embed' } },
  C('<a href="https://kakainfo.com/formfill?id=abc123">제출</a>'),
  { id: 't1', type: 'toggle', data: { text: '안', blocks: [C('<a href="https://kakainfo.com/formfill.html?id=X9">폼</a>')] } },
]);
const b = r.blocks;
ok('앱인벤터 테스트 화면 → 앱 인벤터 실행기(새 ID)', b[0].type === 'tool' && b[0].data.tool === 'appinventor' && !b[0].id);
ok('코랩 → 코랩 도구, 남은 글은 설명', b[1].data.tool === 'colab' && b[1].data.desc === '[파일]-[Drive의 새 노트북]으로 만든다.', b[1].data.desc);
ok('스크래치 → 스크래치 도구(처음 한 번만)', b[2].data.tool === 'scratch' && b[3].type === 'callout');
ok('스크래치 작품 임베드는 그대로', b[4].type === 'embed');
ok('옛 설문 주소 → k/form(안쪽 블록도)', b[5].data.text.includes('https://kakainfo.com/k/form.html?id=abc123') && b[6].data.blocks[0].data.text.includes('/k/form.html?id=X9'));
ok('바뀐 도구 목록', r.changes.join() === 'appinventor,colab,scratch', r.changes.join());
ok('이미 같은 도구가 있으면 링크 그대로', toolize([{ type: 'tool', data: { tool: 'colab' } }, C('<a href="https://colab.research.google.com/">c</a>')]).blocks[1].type === 'callout');
ok('시험 화면 → 시험 도구', toolize([C('<b><a href="https://kakainfo.com/exam.html">시험 열기</a></b>')]).blocks[0].data?.tool === 'exam');
ok('fixFormLinks 는 다른 링크를 안 건드림', fixFormLinks('<a href="https://kakainfo.com/ailab">x</a>') === '<a href="https://kakainfo.com/ailab">x</a>');
console.log(fails ? `실패 ${fails}건` : '전부 통과');
process.exit(fails ? 1 : 0);

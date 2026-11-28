// 노션 → kaká 블록 바꾸기(ohnotion/lib/to-kaka.js) — 노드에서 바로 돈다.
import { toKaka, rich } from '../ohnotion/lib/to-kaka.js';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (c) console.log('✅', m); else { bad++; console.log('❌', m); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rt = (s, a = {}, href = null) => ({ type: 'text', plain_text: s, href, annotations: { bold: false, italic: false, underline: false, strikethrough: false, code: false, color: 'default', ...a } });
const B = (type, v, extra = {}) => ({ id: 'aaaaaaaa-bbbb-cccc-dddd-' + String(++B.i).padStart(12, '0'), type, [type]: v, ...extra }); B.i = 0;

ok(rich([rt('굵게', { bold: true }), rt(' 그냥 '), rt('<코드>', { code: true }), rt('링크', {}, 'https://a.com'), rt('형광', { color: 'yellow_background' })])
  === '<b>굵게</b> 그냥 <code>&lt;코드&gt;</code><a href="https://a.com">링크</a><mark>형광</mark>', '서식 글: 굵게·코드(이스케이프)·링크·형광');
ok(rich([rt('노션 안', {}, '/abc123')]).includes('https://www.notion.so/abc123'), '노션 안 링크는 notion.so 주소로');
ok(rich([rt('a\nb')]) === 'a<br>b', '줄바꿈은 <br>');

const tree = [
  B('heading_1', { rich_text: [rt('1. 알고리즘')] }),
  B('paragraph', { rich_text: [rt('🌐 다른 언어')] }),
  B('paragraph', { rich_text: [rt('첫 글')] }),
  B('paragraph', { rich_text: [] }),
  B('bulleted_list_item', { rich_text: [rt('하나')] }, { children: [B('bulleted_list_item', { rich_text: [rt('안쪽')] })] }),
  B('bulleted_list_item', { rich_text: [rt('둘')] }),
  B('numbered_list_item', { rich_text: [rt('번호')] }),
  B('to_do', { rich_text: [rt('할 일')], checked: true }),
  B('divider', {}),
  B('heading_2', { rich_text: [rt('토글 제목')], is_toggleable: true }, { children: [B('paragraph', { rich_text: [rt('토글 안')] })] }),
  B('callout', { rich_text: [rt('주의')], color: 'yellow_background', icon: { type: 'emoji', emoji: '⚠️' } }, { children: [B('paragraph', { rich_text: [rt('둘째 줄')] }), B('image', { type: 'external', external: { url: 'https://x.com/a.png' }, caption: [] })] }),
  B('callout', { rich_text: [rt('👉 링크')], color: 'blue_background' }),
  B('image', { type: 'file', file: { url: 'https://s3/expiring' }, caption: [rt('그림 설명')] }),
  B('code', { rich_text: [rt('print("hi")')], language: 'python' }),
  B('table', { has_column_header: true, table_width: 2 }, { children: [B('table_row', { cells: [[rt('가')], [rt('나')]] }), B('table_row', { cells: [[rt('1')], [rt('2', { bold: true })]] })] }),
  B('column_list', {}, { children: [B('column', {}, { children: [B('paragraph', { rich_text: [rt('왼쪽')] })] }), B('column', {}, { children: [B('paragraph', { rich_text: [rt('오른쪽')] })] })] }),
  B('toggle', { rich_text: [rt('정답 보기')] }, { children: [B('paragraph', { rich_text: [rt('정답')] })] }),
  B('bookmark', { url: 'https://scratch.mit.edu', caption: [] }, { meta: { title: 'Scratch' } }),
  B('child_page', { title: '[zh] 算法' }),
  B('child_page', { title: '활동지' }),
  B('child_database', { title: '제출' }),
  B('table_of_contents', {}),
  B('divider', {}),
];
const { blocks, skipped } = toKaka(tree);
const T = blocks.map(b => b.type);
console.log(T.join(' '));
ok(eq(T, ['header', 'paragraph', 'list', 'list', 'list', 'slide', 'header', 'paragraph', 'callout', 'image', 'callout', 'image', 'code', 'table', 'paragraph', 'paragraph', 'paragraph', 'paragraph', 'paragraph', 'paragraph']), '블록 순서·종류(빈 글·언어 줄·언어 페이지·끝 구분선 뺌)');
ok(blocks[0].data.level === 1 && blocks[6].data.level === 2, '제목1 → 제목1(새 장), 토글 제목2 → 제목2 + 안쪽 펼침');
ok(eq(blocks[2].data.items.map(i => [i.content, i.items.map(x => x.content)]), [['하나', ['안쪽']], ['둘', []]]) && blocks[2].data.style === 'unordered', '이어진 글머리 목록은 한 블록, 안쪽 목록 유지');
ok(blocks[3].data.style === 'ordered' && blocks[4].data.style === 'checklist' && blocks[4].data.items[0].meta.checked === true, '번호 목록 · 할 일(체크됨)');
ok(blocks[8].data.tone === 'warn' && blocks[8].data.text === '주의<br>둘째 줄' && !blocks[8].data.text.includes('⚠'), '노랑 콜아웃 → 겨자(warn), 안쪽 글은 줄로, 아이콘 뺌');
ok(blocks[9].data.url === 'https://x.com/a.png', '콜아웃 안 그림은 콜아웃 뒤로');
ok(blocks[10].data.tone === '', '파랑 콜아웃 → 회색');
ok(/^https:\/\/note\.kakainfo\.com\/api\/file\?b=aaaaaaaabbbbccccdddd0{9}\d{3}$/.test(blocks[11].data.url) && blocks[11].data.caption === '그림 설명', '노션 업로드 그림 → note.kakainfo.com/api/file?b= (만료 없음)');
ok(blocks[12].data.code === 'print("hi")', '코드');
ok(eq(blocks[13].data, { withHeadings: true, content: [['가', '나'], ['1', '<b>2</b>']] }), '표(머리줄·서식)');
ok(blocks[14].data.text === '왼쪽' && blocks[15].data.text === '오른쪽', '2단은 차례대로 펼침');
ok(blocks[16].data.text === '<b>정답 보기</b>' && blocks[17].data.text === '정답', '토글 → 굵은 글 + 안쪽');
ok(blocks[18].data.text === '<a href="https://scratch.mit.edu">Scratch</a>', '북마크 → 제목 링크');
ok(blocks[19].data.text.includes('활동지') && blocks[19].data.text.includes('notion.so'), '하위 페이지 → 노션 링크');
ok(skipped.child_database === 1 && skipped.table_of_contents === 1 && skipped.lang_page === 1, '못 가져온 것 세기: ' + JSON.stringify(skipped));
ok(toKaka([B('divider', {}), B('paragraph', { rich_text: [rt('a')] })]).blocks[0].type === 'paragraph', '맨 앞 구분선은 뺌');
// 임베드: 올린 HTML 파일(파일 블록·임베드 블록) → 격리 실행, 유튜브 → 임베드, 올린 영상 → video, PDF
const E = toKaka([
  B('file', { type: 'file', file: { url: 'https://prod-files-secure.s3.amazonaws.com/x/flow.html?X-Amz=1' }, name: '순서도.html', caption: [] }),
  B('embed', { url: 'https://prod-files-secure.s3.us-west-2.amazonaws.com/a/b/flow.html?sig=1', caption: [rt('순서도')] }),
  B('video', { type: 'external', external: { url: 'https://youtu.be/abcdefg' }, caption: [] }),
  B('video', { type: 'file', file: { url: 'https://s3/x.mp4' }, caption: [] }),
  B('pdf', { type: 'file', file: { url: 'https://s3/x.pdf' }, caption: [] }),
  B('embed', { url: 'https://docs.google.com/presentation/d/abc/edit', caption: [] }),
  B('file', { type: 'file', file: { url: 'https://s3/a.hwp' }, name: '활동지.hwp', caption: [] }),
]).blocks;
console.log(E.map(b => b.type + (b.data.as ? ':' + b.data.as : '')).join(' '));
ok(E[0].type === 'embed' && E[0].data.as === 'html' && /api\/file\?b=/.test(E[0].data.url) && E[0].data.caption === '순서도.html', '올린 HTML 파일 → 임베드(격리 실행), 이름이 설명');
ok(E[1].type === 'embed' && E[1].data.as === 'html' && /api\/file\?b=/.test(E[1].data.url), '임베드 블록 속 올린 HTML(서명 주소) → /api/file');
ok(E[2].type === 'embed' && E[2].data.url === 'https://youtu.be/abcdefg' && !E[2].data.as, '유튜브 영상 → 임베드');
ok(E[3].data.as === 'video' && E[4].data.as === 'pdf' && E[5].type === 'embed', '올린 영상·PDF·구글 슬라이드 → 임베드');
ok(E[6].type === 'paragraph' && E[6].data.text.includes('활동지.hwp'), '그 밖의 파일 → 링크');
const { embedOf } = await import('../ohinfo/public/kaka/render.js');
ok(embedOf('https://youtu.be/abcdefg?t=30').src === 'https://www.youtube.com/embed/abcdefg?start=30' && embedOf('https://docs.google.com/presentation/d/abc/edit').src.endsWith('/abc/embed') && embedOf('https://x.com/a.html').kind === 'html' && embedOf('javascript:alert(1)') === null, 'embedOf: 유튜브·슬라이드·HTML, https 아니면 안 띄움');
console.log(bad ? `❌ ${bad}/${n} 실패` : `✅ notion-import — ${n} checks`);
process.exit(bad ? 1 : 0);

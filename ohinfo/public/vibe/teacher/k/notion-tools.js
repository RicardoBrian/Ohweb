// 노션에서 가져온 블록의 옛 도구 링크를 kaká 수업 도구 블록으로 (PLATFORM-DESIGN §8.18) — 순수 함수.
// 노션에서 모두 가져오기(notion-batch.js)가 쓰고, 이미 가져온 차시는 옛 tools/kaka-migrate/toolize.mjs(지움, git 기록)가 같은 규칙으로 고쳤다.
//  - 안내 상자·문단에 앱인벤터 테스트 화면(ai2.kakainfo.com) 링크 → 앱 인벤터 실행기(실행해 보고 제출)
//  - 코랩(colab.research.google.com) 링크 → 코랩(새 노트북 열기 + 공유 링크 제출). 상자의 나머지 글은 도구 설명으로
//  - 스크래치(scratch.mit.edu, 작품 임베드 말고) 링크 → 스크래치(사이트 안에서 만들고 저절로 저장)
//  - 시험 화면(kakainfo.com/exam) → 시험
//  - 옛 설문 주소(kakainfo.com/formfill?id=) → 새 설문 화면(kakainfo.com/k/form.html?id=)
// 도구마다 처음 한 번만 바꾼다(학생 작업은 도구 블록 하나에 쌓인다). 안쪽(접기·2단)은 링크 주소만 고친다.

export const toolData = (tool, title, desc = '') => ({ tool, title, desc, starter: '', starterId: '', starterName: '', boards: {}, labs: {}, questions: [] });

const RULES = [
  { tool: 'appinventor', re: /href="https?:\/\/ai2\.kakainfo\.com[^"]*"/, title: '앱 실행해 보기·제출' },
  { tool: 'colab', re: /href="https?:\/\/colab\.research\.google\.com[^"]*"/, title: 'Colab 노트북' },
  { tool: 'exam', re: /href="https?:\/\/(?:www\.)?kakainfo\.com\/exam(?:\.html)?["?#]/, title: '시험 보기' },
  { tool: 'scratch', re: /href="https?:\/\/scratch\.mit\.edu(\/|\/projects\/editor\/?)?(\?[^"]*)?"/, title: '스크래치에서 만들기' },
];
const FORM_RE = /https?:\/\/(?:www\.)?kakainfo\.com\/formfill(?:\.html)?\?id=([\w-]+)/g;

// 링크(<a>…</a>)를 빼고 남은 글 — 도구 설명으로 쓴다
const rest = html => String(html || '').replace(/<a [^>]*>.*?<\/a>/g, '').replace(/^(\s|<br\s*\/?>|<\/?b>)+|(\s|<br\s*\/?>|<\/?b>)+$/g, '').replace(/<b>\s*<\/b>/g, '');

export function fixFormLinks(v) {
  if (typeof v === 'string') return v.replace(FORM_RE, 'https://kakainfo.com/k/form.html?id=$1');
  if (Array.isArray(v)) return v.map(fixFormLinks);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixFormLinks(x)]));
  return v;
}

// blocks: 풀린(fsDecode) 블록 배열. 돌려주는 것: { blocks, changes: ['colab', …] }
export function toolize(blocks, { title } = {}) {
  const done = new Set(blocks.filter(b => b.type === 'tool').map(b => b.data?.tool)), changes = [];
  const out = blocks.map(b => {
    if (b.type !== 'callout' && b.type !== 'paragraph') return fixFormLinks(b);
    const text = String(b.data?.text || '');
    const r = RULES.find(r => r.re.test(text) && !done.has(r.tool));
    if (!r) return fixFormLinks(b);
    done.add(r.tool); changes.push(r.tool);
    return { type: 'tool', data: toolData(r.tool, title && r.tool !== 'colab' ? title : r.title, r.tool === 'colab' ? rest(text) : '') };
  });
  return { blocks: out, changes };
}

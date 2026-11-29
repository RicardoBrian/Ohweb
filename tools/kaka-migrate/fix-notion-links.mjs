// 노션에서 옮긴 노트 안 링크 바로잡기 (2026-11-29). 다시 돌려도 안전.
//   node tools/kaka-migrate/fix-notion-links.mjs [--apply]
//  - 노션 페이지 멘션이 "Untitled"로 들어온 차시 링크(#lesson=) → 그 차시 이름(번역본은 차시 이름 번역)
//  - 아직 남은 노션 주소(notion.so·app.notion.com — 학생은 못 엶) → note.kakainfo.com/{이 차시 주소}/{페이지}?notion (공개 사이트). 글이 Untitled면 그 페이지 제목
import { listAll, getDoc, commitUpdates } from '../exam-grading/firestore.mjs';

const APPLY = process.argv.includes('--apply');
const lessons = await listAll('course_lessons');
const by = Object.fromEntries(lessons.map(l => [l.id, l]));
const titles = {};
async function noteTitle(slug, id) {
  const k = slug + '/' + id;
  if (!(k in titles)) {
    const html = await fetch(`https://note.kakainfo.com/${encodeURIComponent(slug)}/${id}?notion`).then(r => r.text()).catch(() => '');
    titles[k] = ((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '').replace(/\s+—\s+[^—]*$/, '').trim();
    if (/찾을 수 없/.test(titles[k])) titles[k] = '';
  }
  return titles[k];
}
const NOTION = /<a href=\\?"https?:\/\/(?:www\.)?(?:notion\.so|app\.notion\.com)\/(?:p\/)?(?:[^"\\]*?-)?([0-9a-f]{32})[^"\\]*\\?"([^>]*)>(.*?)<\/a>/g;

let total = 0;
const writes = [];
for (const l of lessons.filter(l => l.docId && l.notion)) {
  const d = await getDoc('docs/' + l.docId); if (!d) continue;
  const slug = l.notion.slug || by[l.notion?.parent]?.notion?.slug || '';
  const fix = async (s, lang) => {
    let out = s.replace(/(<a href=\\?"#lesson=([\w-]+)\\?">)Untitled(<\/a>)/g, (all, a, id, z) => { const t = by[id]; if (!t) return all; total++; return a + ((lang && t.i18n?.[lang]) || t.name) + z; });
    // 노션 주소 → 공개 사이트(제목 가져오기는 비동기라 두 번에)
    const found = [...out.matchAll(NOTION)];
    for (const m of found) {
      if (!slug) continue;
      const [all, id, attrs, inner] = m;
      const q = all.includes('\\"') ? '\\"' : '"';
      const text = /^\s*Untitled\s*$/.test(inner) ? (await noteTitle(slug, id)) || inner : inner;
      out = out.replace(all, `<a href=${q}https://note.kakainfo.com/${encodeURIComponent(slug)}/${id}?notion${q}${attrs}>${text}</a>`); total++;
    }
    return out;
  };
  const blocks = JSON.parse(await fix(JSON.stringify(d.blocks)));
  const tr = {};
  for (const [lang, m] of Object.entries(d.tr || {})) tr[lang] = JSON.parse(await fix(JSON.stringify(m), lang));
  if (JSON.stringify(blocks) === JSON.stringify(d.blocks) && JSON.stringify(tr) === JSON.stringify(d.tr || {})) continue;
  console.log(`= ${l.name}`);
  writes.push({ path: 'docs/' + l.docId, data: { blocks, tr } });
}
console.log(`바꿀 링크 ${total}개 (차시 ${writes.length}개). 노션 제목: ${JSON.stringify(titles)}`);
if (APPLY) { await commitUpdates(writes); console.log('썼습니다'); } else console.log('바꾸지 않았습니다. --apply');

// 노션에서 옮긴 차시 맨 위의 "English · …" 줄(노션 영어판 하위 페이지 링크) 빼기 (2026-11-29, PLATFORM-DESIGN §8.18). 다시 돌려도 안전.
//   node tools/kaka-migrate/drop-english-links.mjs            무엇을 빼는지만 보여 줌
//   node tools/kaka-migrate/drop-english-links.mjs --apply    백업(~/code/Ohweb-backups) 뒤 운영 DB에 씀
// kaká는 언어 메뉴(En)로 같은 차시의 영어 번역을 보여 주므로, 이 링크는 학생을 옛 노션 사이트로 보내기만 한다.
// 빼는 것: 글이 그 링크 하나뿐인 문단, 또는 그런 문단 하나만 든 2단·3단 블록(나머지 칸은 비어 있음). 번역(tr)의 같은 블록 ID도 뺀다.
import { homedir } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { listAll, getDoc, commitUpdates } from '../exam-grading/firestore.mjs';

const APPLY = process.argv.includes('--apply');
// 링크 하나뿐인 글: 노션 공개 사이트 하위 페이지(…?notion 또는 끝 페이지 ID) + 글이 영어판 표시
const ENG = /^\s*<a href="https:\/\/note\.kakainfo\.com\/[^"]+">\s*(?:English\b[^<]*|[A-Za-z][A-Za-z ,:'—–-]*)<\/a>\s*$/;
const isEngPara = b => b?.type === 'paragraph' && ENG.test(b.data?.text || '') && /English|^[^가-힣]*$/.test(b.data.text);
const colsOf = b => (b.data?.cols || []).map(c => (Array.isArray(c) ? c : c?._a || [])); // 저장 모양: 칸마다 {_a: 블록[]}(Firestore 겹 배열 피하기)
const isEngBlock = b => isEngPara(b) || (b?.type === 'columns' && (() => { const cs = colsOf(b).filter(c => c.length); return cs.length === 1 && cs[0].length === 1 && isEngPara(cs[0][0]); })());

const lessons = (await listAll('course_lessons')).filter(l => l.docId && l.notion);
const writes = [], backup = {};
for (const l of lessons) {
  const d = await getDoc('docs/' + l.docId); if (!d?.blocks) continue;
  // 맨 위 몇 블록 안에서만(본문 중간의 링크는 건드리지 않음)
  const top = d.blocks.slice(0, 4).filter(isEngBlock);
  const drop = top.map(b => b.id), dropAll = [...drop, ...top.flatMap(b => colsOf(b).flat().map(x => x.id))];
  if (!drop.length) continue;
  const blocks = d.blocks.filter(b => !drop.includes(b.id));
  const tr = Object.fromEntries(Object.entries(d.tr || {}).map(([lang, m]) => [lang, Object.fromEntries(Object.entries(m || {}).filter(([k]) => !dropAll.includes(k)))]));
  console.log(`= ${l.name} — 뺌: ${d.blocks.filter(b => drop.includes(b.id)).map(b => JSON.stringify(b).replace(/<[^>]+>/g, '').slice(0, 120)).join(' / ')}`);
  backup[l.docId] = { blocks: d.blocks, tr: d.tr || {} };
  writes.push({ path: 'docs/' + l.docId, data: { blocks, tr } });
}
console.log(`차시 ${writes.length}개`);
if (!APPLY) { console.log('바꾸지 않았습니다. --apply'); process.exit(0); }
const dir = path.join(homedir(), 'code/Ohweb-backups'); mkdirSync(dir, { recursive: true });
const f = path.join(dir, `drop-english-links-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(f, JSON.stringify(backup));
console.log('백업: ' + f + ' (되돌리기: 그 파일의 blocks·tr 를 docs/{ID} 에 다시 쓰면 됨)');
await commitUpdates(writes); console.log('썼습니다');

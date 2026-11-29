// eval-backup.mjs 로 만든 백업을 운영 DB에 되돌린다 (PLATFORM-DESIGN §4·§5 작업용 안전장치).
//   node tools/backup/eval-restore.mjs <백업 폴더> [컬렉션 …]            무엇을 되돌리는지만(문서 수, 지금과 다른 문서 수)
//   node tools/backup/eval-restore.mjs <백업 폴더> [컬렉션 …] --apply    백업의 문서를 통째로 다시 씀(필드까지 백업 그대로)
//   … --prune --apply   백업 뒤에 새로 생긴 문서도 지움(그 컬렉션을 백업 순간으로 완전히 되돌림. 그동안 학생이 낸 것도 사라지니 조심)
// 컬렉션을 안 쓰면 백업에 든 전부. 되돌리기 전 지금 상태도 같은 방식으로 먼저 백업해 둔다(eval-backup.mjs).
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { accessToken, commitRaw, DOCS_ROOT, isEmulator } from '../exam-grading/firestore.mjs';

const args = process.argv.slice(2), APPLY = args.includes('--apply'), PRUNE = args.includes('--prune');
const [dir, ...want] = args.filter(a => !a.startsWith('--'));
if (!dir || !existsSync(path.join(dir, 'manifest.json'))) { console.log('백업 폴더(manifest.json 있는 곳)를 주세요'); process.exit(1); }
const man = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const cols = want.length ? want : Object.keys(man.collections).filter(c => !c.includes('→'));
const BASE = isEmulator ? `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/${DOCS_ROOT}` : `https://firestore.googleapis.com/v1/${DOCS_ROOT}`;
const call = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + await accessToken(), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new Error(`Firestore ${r.status}: ${t.slice(0, 200)}`); return JSON.parse(t);
};
async function readAll(col) {
  const out = []; let after = null;
  for (;;) {
    const q = { from: [{ collectionId: col }], orderBy: [{ field: { fieldPath: '__name__' } }], limit: 1000, ...(after ? { startAt: { values: [{ referenceValue: after }], before: false } } : {}) };
    const rows = (await call(`${BASE}:runQuery`, { structuredQuery: q })).filter(r => r.document).map(r => r.document);
    out.push(...rows); if (rows.length < 1000) return out; after = rows.at(-1).name;
  }
}
const same = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});
for (const col of cols) {
  const bak = JSON.parse(readFileSync(path.join(dir, col + '.json'), 'utf8'));
  const now = new Map((await readAll(col)).map(d => [d.name, d]));
  const changed = bak.filter(d => !now.has(d.name) || !same(now.get(d.name).fields, d.fields));
  const extra = [...now.keys()].filter(n => !bak.some(d => d.name === n));
  console.log(`${col}: 백업 ${bak.length} · 다른 문서 ${changed.length} · 백업 뒤 새 문서 ${extra.length}${PRUNE ? '(지움)' : '(둠)'}`);
  if (!APPLY) continue;
  await commitRaw(changed.map(d => ({ update: { name: d.name, fields: d.fields || {} } })));
  if (PRUNE && extra.length) await commitRaw(extra.map(name => ({ delete: name })));
}
console.log(APPLY ? '되돌렸습니다' : '바꾸지 않았습니다. --apply');

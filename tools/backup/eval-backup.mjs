// 평가·기록·세특 작업(PLATFORM-DESIGN §4·§5) 전에 운영 데이터 통째 백업 (2026-11-29, 사용자 "이미 작성된 것들 따로 저장해 놓고 수정").
//   node tools/backup/eval-backup.mjs            → ~/code/Ohweb-backups/eval-{시각}/{컬렉션}.json + manifest.json
//   node tools/backup/eval-backup.mjs --copy     → 위 + 운영 DB 안 백업 컬렉션 bak{날짜}_{컬렉션}(규칙에 없어 아무도 못 읽음)
// 파일은 Firestore REST 원본 모양({name, fields, createTime, updateTime}) 그대로 — 값 종류(시각·숫자)가 바뀌지 않는다.
// 되돌리기: tools/backup/eval-restore.mjs (README 같은 설명은 그 파일 머리에).
import { homedir } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { accessToken, commitRaw, DOCS_ROOT, PROJECT, isEmulator } from '../exam-grading/firestore.mjs';

export const COLLECTIONS = ['exams', 'exam_questions', 'exam_assignments', 'exam_progress', 'exam_answers', 'exam_results',
  'score_assessments', 'score_results', 'score_templates', 'score_notes', 'score_ai', 'setuk', 'setuk_jobs',
  'observations', 'observation_settings', 'work', 'work_history'];
const COPY = process.argv.includes('--copy');
const BASE = isEmulator ? `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/${DOCS_ROOT}` : `https://firestore.googleapis.com/v1/${DOCS_ROOT}`;
const call = async (url, body) => {
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + await accessToken(), 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new Error(`Firestore ${r.status}: ${t.slice(0, 200)}`); return t ? JSON.parse(t) : {};
};
// 이름 순으로 1000개씩(큰 컬렉션도 끝까지)
async function readAll(col) {
  const out = [];
  let after = null;
  for (;;) {
    const q = { from: [{ collectionId: col }], orderBy: [{ field: { fieldPath: '__name__' } }], limit: 1000, ...(after ? { startAt: { values: [{ referenceValue: after }], before: false } } : {}) };
    const rows = (await call(`${BASE}:runQuery`, { structuredQuery: q })).filter(r => r.document).map(r => r.document);
    out.push(...rows);
    if (rows.length < 1000) return out;
    after = rows.at(-1).name;
  }
}

const stamp = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16).replace(/[-:T]/g, '');
const dir = path.join(homedir(), 'code/Ohweb-backups', `eval-${stamp}${isEmulator ? '-emu' : ''}`);
mkdirSync(dir, { recursive: true });
const manifest = { project: PROJECT, at: new Date().toISOString(), collections: {}, subcollections: {} };
for (const col of COLLECTIONS) {
  const docs = await readAll(col);
  writeFileSync(path.join(dir, col + '.json'), JSON.stringify(docs));
  manifest.collections[col] = docs.length;
  // 하위 컬렉션이 있는지(앞 문서 몇 개만 본다) — 있으면 알려서 따로 챙기게
  for (const d of docs.slice(0, 3)) {
    const ids = (await call(`${BASE.replace(DOCS_ROOT, '')}${d.name}:listCollectionIds`, {})).collectionIds || [];
    if (ids.length) manifest.subcollections[col] = [...new Set([...(manifest.subcollections[col] || []), ...ids])];
  }
  console.log(`${col}: ${docs.length}`);
  if (COPY && docs.length) {
    const bak = `bak${stamp.slice(0, 8)}_${col}`;
    await commitRaw(docs.map(d => ({ update: { name: d.name.replace(`/documents/${col}/`, `/documents/${bak}/`), fields: d.fields || {} } })));
    manifest.collections[col + ' → ' + bak] = docs.length;
  }
}
writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('백업: ' + dir);
if (Object.keys(manifest.subcollections).length) console.log('⚠ 하위 컬렉션 있음(따로 챙기기):', JSON.stringify(manifest.subcollections));

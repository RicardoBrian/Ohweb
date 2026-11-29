// 수행평가 제출(설문지) → 차시의 도구 학생 작업으로 옮기기 (2026-11-29 사용자 "제출도 도구로, 이미 낸 것도 옮겨 줘").
//   node tools/kaka-migrate/toolize-work.mjs            몇 건 옮길지만 보여 줌
//   node tools/kaka-migrate/toolize-work.mjs --apply    옮김(설문지 응답은 그대로 둠 — 지우지 않는다)
// 낸 것마다 저장 기록(work_history, migratedFrom=응답 ID) 한 줄, 마지막 것이 학생 작업(work). 다시 돌려도 이미 옮긴 응답은 건너뜀.
//  - .aia(앱 인벤터): 드라이브에서 받아 scratch_assets/{MD5}.aia, 앱 통계는 사이트 실행기(kaka/aia/run.html)가 센다(학생이 낼 때와 같음)
//  - .sb3(스크래치): project.json → scratch_projects, 그림·소리 → scratch_assets(없는 것만)
//  - 코랩: 보고서 답에 있는 노트북 공유 링크
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDoc, queryEq, commitRaw, toValue, DOCS_ROOT } from '../exam-grading/firestore.mjs';
import { inspect, missingAssets, putAsset, MAX_JSON } from '../../ohinfo/lib/scratch-store.js';
import { md5 } from '../../ohinfo/public/kaka/md5.js';

const APPLY = process.argv.includes('--apply');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const req = createRequire(path.join(ROOT, 'ohweb-rules-test/package.json'));
const { unzipSync, strFromU8 } = req('fflate');

const JOBS = [
  { form: 'fJ73nNuphpx3r4kLE69p', lesson: 'nt-3f105bf8c76d8142b3dcfb6852df89fe', tool: 'appinventor' }, // O/X 퀴즈 앱 수행평가
  { form: '9xP6c6Uh00hvEpCTuNYj', lesson: 'nt-40705bf8c76d81d080e9e22902c81e4e', tool: 'appinventor' }, // 폭탄 돌리기 앱 수행평가
  { form: 'A48wOCxlNTcMEq6F4aEQ', lesson: 'nt-41605bf8c76d81d1a4c0c5927b1f6c31', tool: 'appinventor' }, // 내 앱 만들기(결과보고서의 .aia)
  { form: '0kVuBpSeAbJpO8zpJfjf', lesson: 'nt-40c05bf8c76d811796e1cc54bc07332b', tool: 'scratch' },     // 도형펜슬 수행평가
  { form: 'LaKCd0vTFXDzZEDwO3Tv', lesson: 'nt-42305bf8c76d81b49be9ec8db629464a', tool: 'colab' },       // 나만의 인공지능 모델(보고서의 코랩 링크)
];
const COLAB_RE = /https:\/\/(colab\.research\.google\.com\/drive\/[\w-]{10,}|drive\.google\.com\/file\/d\/[\w-]{10,})[^\s<>"']{0,300}/;

// scratch-store 가 쓰는 db 모양(운영 Firestore REST)
const strip = d => { if (!d) return null; const { id, path: p, ...rest } = d; return rest; };
const rid = () => Array.from({ length: 20 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]).join('');
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toValue(v)]));
const db = {
  get: async p => strip(await getDoc(p)),
  getMany: async ps => Object.fromEntries(await Promise.all(ps.map(async p => [p, strip(await getDoc(p))]))),
  set: async (p, data) => { await commitRaw([{ update: { name: `${DOCS_ROOT}/${p}`, fields: fields(data) } }]); },
  add: async (col, data) => { const id = rid(); await commitRaw([{ update: { name: `${DOCS_ROOT}/${col}/${id}`, fields: fields(data) }, currentDocument: { exists: false } }]); return id; },
};
const normGC = v => String(v ?? '').replace(/[^0-9]/g, '') || String(v ?? '');

async function drive(url) {
  const id = (String(url).match(/\/d\/([\w-]{20,})/) || String(url).match(/[?&]id=([\w-]{20,})/) || [])[1];
  if (!id) throw new Error('드라이브 주소가 아님 ' + url);
  const r = await fetch(`https://drive.google.com/uc?export=download&id=${id}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (!r.ok || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error(`받지 못함(${r.status}) ${url}`);
  return buf;
}

let browser, page;
async function aiaStats(bytes, name) {
  if (!page) {
    const { chromium } = req('playwright-core');
    browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
    page = await browser.newPage(); await page.goto('https://kakainfo.com/kaka/aia/run.html?embed=1'); await page.waitForTimeout(1500);
  }
  const b64 = Buffer.from(bytes).toString('base64');
  const r = await page.evaluate(([b64, name]) => new Promise(ok => {
    const id = Math.random().toString(36).slice(2);
    const on = e => { if (e.data?.type === 'kaka-aia-opened' && e.data.id === id) { removeEventListener('message', on); ok(e.data); } };
    addEventListener('message', on); postMessage({ type: 'kaka-aia-open', id, b64, name }, location.origin);
    setTimeout(() => ok({ ok: false }), 20000);
  }), [b64, name]);
  return r.ok ? r.stats || {} : {};
}

const log = [];
let total = 0, moved = 0, skipped = 0;
for (const job of JOBS) {
  const lesson = await getDoc(`course_lessons/${job.lesson}`), doc = await getDoc(`docs/${lesson.docId}`);
  const tools = (doc.blocks || []).filter(b => b.type === 'tool' && b.data?.tool === job.tool);
  if (tools.length !== 1) throw new Error(`${lesson.name}: ${job.tool} 도구가 ${tools.length}개`);
  const blockId = tools[0].id;
  const rs = (await queryEq('student_form_responses', { formId: job.form })).sort((a, b) => String(a.submittedAt).localeCompare(String(b.submittedAt)));
  const per = { ok: 0, skip: 0, anon: 0, none: 0, err: [] };
  for (const r of rs) {
    total++;
    const ans = r.answers || [];
    const file = ans.flatMap(a => a.type === 'file' && Array.isArray(a.answer) ? a.answer : []).find(f => job.tool === 'scratch' ? /\.sb3$/i.test(f.name) : /\.aia$/i.test(f.name));
    const colab = job.tool === 'colab' ? (ans.map(a => String(a.answer || '').match(COLAB_RE)?.[0]).find(Boolean)) : null;
    if (job.tool === 'colab' ? !colab : !file) { per.none++; continue; }
    if (!r.respondentId || r.respondentId === 'anonymous') { per.anon++; continue; }
    const st = await db.get(`students/${r.respondentId}`);
    if (!st) { per.err.push(`${r.respondentName}: 학생 없음`); continue; }
    if ((await queryEq('work_history', { migratedFrom: r.id })).length) { per.skip++; skipped++; continue; }
    if (!APPLY) { per.ok++; continue; }
    const studentId = r.respondentId, workId = `${studentId}_${job.lesson}_${blockId}`, at = r.submittedAt;
    const base = { studentId, schoolName: st.schoolName || '', grade: normGC(st.grade), class: normGC(st.class), number: Number(st.number) || 0, courseId: lesson.courseId, lessonId: job.lesson, blockId, tool: job.tool };
    try {
      let hist, work;
      if (job.tool === 'appinventor') {
        const bytes = await drive(file.url), id = `${await md5(bytes)}.aia`;
        if ((await missingAssets(db, [id])).length) await putAsset(db, id, bytes);
        const stats = await aiaStats(bytes, file.name), name = String(file.name).replace(/[\\/<>"]/g, '').slice(0, 120);
        hist = { file: id, name, bytes: bytes.length, stats }; work = hist;
      } else if (job.tool === 'scratch') {
        const files = unzipSync(await drive(file.url)), text = strFromU8(files['project.json'] || new Uint8Array());
        if (!text || text.length > MAX_JSON) throw new Error('project.json 없음/너무 큼');
        const info = inspect(JSON.parse(text));
        const have = Object.keys(files).filter(n => n !== 'project.json');
        for (const n of have) { const id = n.toLowerCase(); if (info.assets.includes(id) && (await missingAssets(db, [id])).length) await putAsset(db, id, files[n]); }
        const projectId = await db.add('scratch_projects', { json: text, assets: info.assets.join(','), bytes: text.length, blocks: info.blocks, sprites: info.sprites, workId, createdAt: at });
        hist = { projectId, bytes: text.length, blocks: info.blocks, sprites: info.sprites }; work = { ...hist, projectInHistory: true };
      } else { hist = { url: colab }; work = hist; }
      await db.add('work_history', { workId, studentId, lessonId: job.lesson, blockId, tool: job.tool, ...hist, at, reason: job.tool === 'scratch' ? 'save' : 'submit', migratedFrom: r.id });
      const w = await db.get(`work/${workId}`);
      const saves = (Number(w?.saves) || 0) + 1;
      if (!w || String(w.updatedAt) <= at) await db.set(`work/${workId}`, { ...base, ...work, updatedAt: at, createdAt: w?.createdAt || at, saves });
      else await db.set(`work/${workId}`, { ...w, saves });
      per.ok++; moved++;
    } catch (e) { per.err.push(`${r.respondentName}: ${e.message}`); }
  }
  log.push(`= ${lesson.name} ← 설문 ${rs.length}건: 옮김 ${per.ok} · 이미 옮김 ${per.skip} · 익명 ${per.anon} · 파일/링크 없음 ${per.none}${per.err.length ? ` · 실패 ${per.err.length}\n    ${per.err.join('\n    ')}` : ''}`);
}
if (browser) await browser.close();
console.log(log.join('\n'));
console.log(APPLY ? `\n옮김 ${moved}건(이미 옮긴 것 ${skipped}건)` : '\n바꾸지 않았습니다. 실제로 하려면 --apply');

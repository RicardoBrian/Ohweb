// 시험 점수 확인 — 자동 확인(화면·DB 없는 순수 함수). PLATFORM-DESIGN §4.4.
// 제출물에서 센 결과를 공통 형식 [{item, pass, note}] 로 내고, 평가 요소의 수행 수준(criteria[i].levels)에서 하나를 "제안"한다.
// 제안은 미리 골라 두기만 한다 — 선생님이 확인·수정해서 저장한다. 학생 이름은 쓰지 않는다(AI 에 보내는 것도 없음).
//   앱 인벤터  work.stats {components, sensors[], blocks, types{}}      → 센서 수, 앱 개발 요소(컴포넌트 종류) 수
//   AI 실험실  ai_projects {labels[], counts.train{}, evals.rN.pct}     → 데이터 수집(레이블 수·레이블별 사진 수), 정확도
//   스크래치   scratch_projects.json                                    → 변수·연산자·반복·조건·중첩, 스프라이트 수
//   확인 항목  criteria[i].checks[] (앱 과제)                            → 선생님이 체크한 개수 → "N개 충족" 수준
//   코랩·서술·시험은 자동 확인이 없다(선생님이 고름).

const KNUM = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6 };
const numOf = s => (/^\d+$/.test(s) ? Number(s) : KNUM[s]);
const NUM = '(\\d+|한|두|세|네|다섯|여섯)\\s*(?:개|가지)';

// 수준 설명의 개수 조건: "N개 이상" / "N개 이하" / "N개(충족)" / "두 가지 이상". 없으면 null.
export function countCond(desc) {
  const d = String(desc || '');
  let m = d.match(new RegExp(NUM + '\\s*이상'));
  if (m) return { min: numOf(m[1]) };
  m = d.match(new RegExp(NUM + '\\s*(?:이하|미만)'));
  if (m) return /미만/.test(m[0]) ? { max: numOf(m[1]) - 1 } : { max: numOf(m[1]) };
  m = d.match(new RegExp(NUM));
  if (m) return { eq: numOf(m[1]) };
  return null;
}
const fits = (c, n) => c && (c.min != null ? n >= c.min : c.max != null ? n <= c.max : n === c.eq);

// 개수 n 에 맞는 수준 번호(점수 높은 것부터 본다). 맞는 게 없으면 null.
export function levelForCount(levels, n) {
  if (!Array.isArray(levels) || n == null) return null;
  const order = levels.map((l, i) => i).sort((a, b) => Number(levels[b].score) - Number(levels[a].score));
  for (const i of order) if (fits(countCond(levels[i].desc), n)) return i;
  return null;
}

// 정확도 수준: "80% 이상", "60% 이상 80% 미만", "60% 미만". %가 없는 수준(만들지 못함)은 평가가 없을 때.
export function levelForPct(levels, pct) {
  if (!Array.isArray(levels)) return null;
  const withPct = levels.map((l, i) => ({ i, d: String(l.desc || '') }));
  if (pct == null) { const n = withPct.find(x => !/%/.test(x.d)); return n ? n.i : null; }
  for (const { i, d } of withPct) {
    if (!/%/.test(d)) continue;
    const lo = d.match(/(\d+)\s*%\s*이상/), hi = d.match(/(\d+)\s*%\s*미만/);
    if ((!lo || pct >= Number(lo[1])) && (!hi || pct < Number(hi[1]))) return i;
  }
  return null;
}

// ── 스크래치 project.json 세기 ──
const LOOPS = new Set(['control_repeat', 'control_forever', 'control_repeat_until', 'control_while', 'control_for_each']);
const IFS = new Set(['control_if', 'control_if_else']);
const CTRL = new Set([...LOOPS, ...IFS]);
export function scratchStats(json) {
  const p = typeof json === 'string' ? JSON.parse(json) : json;
  const targets = Array.isArray(p?.targets) ? p.targets : [];
  const vars = new Map(), ops = new Set();
  let loops = 0, ifs = 0, nested = 0, blocks = 0, procLoop = false, turnDivide = false;
  for (const t of targets) {
    const bs = t.blocks || {};
    for (const [bid, b] of Object.entries(bs)) {
      if (Array.isArray(b)) { if (b[0] === 12) vars.set(b[2] || b[1], b[1]); continue; } // 맨 위에 떠 있는 변수 블록
      if (!b?.opcode) continue;
      if (b.shadow) continue;
      blocks++;
      const v = b.fields?.VARIABLE; if (Array.isArray(v)) vars.set(v[1] || v[0], v[0]);
      for (const inp of Object.values(b.inputs || {})) for (const x of inp.slice(1)) if (Array.isArray(x) && x[0] === 12) vars.set(x[2] || x[1], x[1]);
      if (b.opcode.startsWith('operator_')) ops.add(b.opcode.slice(9));
      if (LOOPS.has(b.opcode)) loops++;
      if (IFS.has(b.opcode)) ifs++;
      // 도형펜슬 같은 과제: ⓐ 함수(정의하기) 안의 반복, ⓑ 반복 안 돌기 블록의 각도에 나누기(360 ÷ 변의 개수)
      if (LOOPS.has(b.opcode) && topOf(bs, bid)?.opcode === 'procedures_definition') procLoop = true;
      if (/^motion_turn(right|left)$/.test(b.opcode) && inLoop(bs, bid) && hasOp(bs, b.inputs?.DEGREES, 'operator_divide')) turnDivide = true;
      if (CTRL.has(b.opcode)) {
        // 위로 올라가며 나를 감싼(C자 안에 든) 반복·조건이 있는지: 부모의 next 가 나면 이어 붙은 것, 아니면 안에 든 것
        let c = b, cid = bid, guard = 0;
        while (c?.parent && guard++ < 500) {
          const pid = c.parent, par = bs[pid];
          if (!par) break;
          if (par.next !== cid && CTRL.has(par.opcode)) { nested++; break; }
          c = par; cid = pid;
        }
      }
    }
  }
  return { sprites: targets.filter(t => !t.isStage).length, blocks, variables: [...vars.values()], operators: [...ops], loops, ifs, nested, procLoop, turnDivide };
}
// 스크립트 맨 위 블록
function topOf(bs, id) { let b = bs[id], g = 0; while (b?.parent && bs[b.parent] && g++ < 500) b = bs[b.parent]; return b; }
// 반복 블록의 C자 안에 들었는가(이어 붙은 것 말고)
function inLoop(bs, id) {
  let cid = id, b = bs[id], g = 0;
  while (b?.parent && g++ < 500) { const par = bs[b.parent]; if (!par) return false; if (par.next !== cid && LOOPS.has(par.opcode)) return true; cid = b.parent; b = par; }
  return false;
}
// 입력 칸 안(아래로)에 그 블록이 있는가
function hasOp(bs, input, opcode, g = 0) {
  if (!Array.isArray(input) || g > 50) return false;
  return input.slice(1).some(x => typeof x === 'string' && bs[x] && (bs[x].opcode === opcode || Object.values(bs[x].inputs || {}).some(i => hasOp(bs, i, opcode, g + 1))));
}

// ── 앱 인벤터 .aia(zip) 읽기: 화면(.scm)에 놓인 센서와 블록(.bky)에서 쓰는 센서 ──
// 실행기(kakainfo.com/kaka/aia/run.html)의 센서 목록과 같다.
export const AIA_SENSORS = new Set(['AccelerometerSensor', 'BarcodeScanner', 'Barometer', 'Clock', 'GyroscopeSensor', 'Hygrometer', 'LightSensor', 'LocationSensor', 'MagneticFieldSensor', 'NearField', 'OrientationSensor', 'Pedometer', 'ProximitySensor', 'Thermometer']);
// zip 안의 글 파일 중 keep(이름) 이 참인 것만 → { 이름: 글 }. 압축 방식은 0(그대로)·8(deflate)만.
export async function unzipText(bytes, keep) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let e = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('zip 이 아님');
  const n = dv.getUint16(e + 10, true), dec = new TextDecoder();
  let p = dv.getUint32(e + 16, true);
  const out = {};
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (!keep(name) || (method !== 0 && method !== 8)) continue;
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = u.subarray(start, start + size);
    out[name] = method === 0 ? dec.decode(raw)
      : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  return out;
}
// .scm·.bky 글 → { placed: [화면에 놓은 센서 종류], used: [블록에서 쓰는 센서 종류] }
export function aiaSensorUse(files) {
  const placed = new Set(), used = new Set();
  const walk = c => { if (!c) return; if (AIA_SENSORS.has(c.$Type)) placed.add(c.$Type); (c.$Components || []).forEach(walk); };
  for (const [name, text] of Object.entries(files)) {
    if (name.endsWith('.scm')) { try { walk(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).Properties); } catch { /* 깨진 화면 파일 */ } }
    if (name.endsWith('.bky')) for (const m of text.matchAll(/<mutation\b[^>]*\bcomponent_type="(\w+)"/g)) if (AIA_SENSORS.has(m[1])) used.add(m[1]);
  }
  return { placed: [...placed].sort(), used: [...used].sort() };
}
export const readAiaUse = async bytes => aiaSensorUse(await unzipText(bytes, n => /\.(scm|bky)$/.test(n)));

const OP_KO = { add: '+', subtract: '−', multiply: '×', divide: '÷', gt: '>', lt: '<', equals: '=', and: '그리고', or: '또는', not: '아니다', join: '결합', random: '난수', mod: '나머지', round: '반올림', mathop: '수학 함수', letter_of: '글자', length: '길이', contains: '포함' };
const ARRANGE = /Arrangement$/;

// 평가 요소가 어떤 자동 확인을 쓰는지(이름·수준 설명으로). 맞는 게 없으면 null(선생님이 고름).
export function ruleOf(criterion, srcTypes) {
  const label = String(criterion?.label || ''), lv = (criterion?.levels || []).map(l => l.desc).join(' ');
  if (Array.isArray(criterion?.checks) && criterion.checks.length) return 'checks';
  const has = t => srcTypes.includes(t);
  if (has('ailab')) {
    if (/데이터\s*수집/.test(label)) return 'ai-data';
    if (/%/.test(lv) && /정확도/.test(lv + label)) return 'ai-acc';
  }
  if (has('work')) {
    if (/센서/.test(label)) return 'app-sensor';
    if (/개발.*요소|앱.*요소/.test(label)) return 'app-parts';
    if (/중첩/.test(label)) return /ⓐ/.test(lv) ? 'sc-ab' : 'sc-nest';
    if (/변수/.test(label)) return 'sc-var';
    if (/연산/.test(label)) return 'sc-op';
    if (/반복|조건|선택/.test(label)) return 'sc-ctrl';
    if (/오브젝트|스프라이트/.test(label)) return 'sc-sprite';
  }
  return null;
}

// 도구 하나의 요약(제출물 창 맨 위에 보임)
export function summaryOf(data) {
  const out = [];
  if (data?.app) {
    const s = data.app;
    out.push({ item: '앱', pass: true, note: `${s.app || ''} · 화면 ${s.screens || 0} · 컴포넌트 ${s.components || 0} · 블록 ${s.blocks || 0}` });
  }
  if (data?.scratch) {
    const s = data.scratch;
    out.push({ item: '스크래치', pass: true, note: `스프라이트 ${s.sprites} · 블록 ${s.blocks} · 변수 ${s.variables.length} · 연산자 ${s.operators.length}가지 · 반복 ${s.loops} · 조건 ${s.ifs} · 중첩 ${s.nested}` });
  }
  if (data?.ai) {
    const { project: p, last } = data.ai;
    out.push({ item: 'AI 실험실', pass: !!p, note: p ? `${p.topic || '주제 없음'} · 레이블 ${(p.labels || []).length}개 · 정확도 ${last?.pct != null ? last.pct + '%' : '평가 안 함'}` : '모둠·프로젝트 없음' });
  }
  return out;
}

// 평가 요소 하나 자동 확인 → { rule, checks:[{item,pass,note}], suggest: 수준 번호|null }
// data = { app: work.stats, scratch: scratchStats(), ai: {project, last}, ticks: [체크한 checks 번호] }
export function autoCrit(criterion, rule, data) {
  const levels = criterion?.levels || [];
  const r = (checks, suggest) => ({ rule, checks, suggest: suggest ?? null });
  if (!rule) return r([], null);
  if (rule === 'checks') {
    const t = new Set(data?.ticks || []);
    const checks = criterion.checks.map((c, i) => ({ item: c, pass: t.has(i), note: '' }));
    return r(checks, data?.ticks ? levelForCount(levels, t.size) : null);
  }
  if (rule.startsWith('app-')) {
    const s = data?.app;
    if (!s) return r([{ item: '앱', pass: false, note: '제출한 .aia 가 없음' }], null);
    if (rule === 'app-sensor') {
      const placed = s.sensors || [], n = placed.length;
      if (!Array.isArray(s.usedSensors)) return r([
        { item: `센서 ${n}개`, pass: n > 0, note: placed.join(', ') },
        { item: '블록에서 쓰는지', pass: null, note: n ? '.aia 를 못 읽음 — 실행해 보고 확인' : '' },
      ], levelForCount(levels, n));
      // .aia 블록까지 읽은 경우: 블록에서 쓰는 센서 수로. 놓기만 하고 안 쓰면 "놓기만" 수준
      const used = s.usedSensors, idle = placed.filter(t => !used.includes(t));
      const onlyPlaced = levels.findIndex(l => !countCond(l.desc) && /놓기만|안\s*씀|쓰지\s*않/.test(l.desc || ''));
      const sug = !used.length && n && onlyPlaced >= 0 ? onlyPlaced : levelForCount(levels, used.length);
      return r([
        { item: `블록에서 쓰는 센서 ${used.length}개`, pass: used.length > 0, note: used.join(', ') },
        ...(idle.length ? [{ item: `놓기만 한 센서 ${idle.length}개`, pass: false, note: idle.join(', ') }] : []),
      ], sug);
    }
    const kinds = Object.keys(s.types || {}).filter(k => !ARRANGE.test(k));
    return r([{ item: `요소 ${kinds.length}가지`, pass: kinds.length > 0, note: kinds.join(', ') + ' (배치 빼고, 컴포넌트 종류)' }], levelForCount(levels, kinds.length));
  }
  if (rule.startsWith('ai-')) {
    const p = data?.ai?.project, last = data?.ai?.last;
    if (rule === 'ai-acc') {
      if (!p) return r([{ item: '프로젝트', pass: false, note: '모둠·프로젝트 없음' }], levelForPct(levels, null));
      const pct = last?.pct ?? null;
      return r([
        { item: `정확도 ${pct != null ? pct + '%' : '평가 안 함'}`, pass: pct != null, note: last ? `테스트 ${last.correct ?? '?'}/${last.total ?? '?'} (마지막 평가)` : '④ 평가를 안 함' },
        { item: '프로그램 작동', pass: p.published ? true : null, note: p.published ? '웹앱 공개함' : '공개 안 함 — 확인 필요' },
      ], levelForPct(levels, pct));
    }
    // 데이터 수집: 맨 위 수준 설명에서 "레이블 N개", "M장" 을 읽는다
    const top = String([...levels].sort((a, b) => b.score - a.score)[0]?.desc || '');
    const needL = Number(top.match(/레이블\s*(\d+)\s*개/)?.[1] || 0), needP = Number(top.match(/(\d+)\s*장/)?.[1] || 0);
    if (!p) return r([{ item: '프로젝트', pass: false, note: '모둠·프로젝트 없음' }], levels.length ? levels.length - 1 : null);
    const train = p.counts?.train || {}, labels = p.labels || [];
    const per = labels.map(l => ({ name: l.name || '', n: Number(train[l.id]) || 0 }));
    const total = per.reduce((s, x) => s + x.n, 0);
    const okL = labels.length >= needL, okP = per.length > 0 && per.every(x => x.n >= needP);
    const order = levels.map((l, i) => i).sort((a, b) => levels[b].score - levels[a].score);
    const suggest = !total ? order[order.length - 1] : okL && okP ? order[0] : order[1];
    return r([
      { item: `레이블 ${labels.length}개`, pass: okL, note: needL ? `${needL}개 이상` : '' },
      { item: `레이블마다 ${needP || '?'}장 이상`, pass: okP, note: per.map(x => `${x.name} ${x.n}`).join(', ') || '사진 없음' },
      { item: '사진이 레이블에 맞는지', pass: null, note: '자동으로 못 봄 — 제출물에서 확인' },
    ], suggest ?? null);
  }
  // 스크래치
  const s = data?.scratch;
  if (!s) return r([{ item: '스크래치', pass: false, note: '저장한 작품이 없음' }], null);
  const topNeed = () => { const c = levels.map(l => countCond(l.desc)).find(c => c?.min != null || c?.eq != null); return c ? (c.min ?? c.eq) : 1; };
  const one = (item, n, note) => { const need = topNeed(); return r([{ item: `${item} ${n}`, pass: n >= need, note }], levelForCount(levels, n)); };
  if (rule === 'sc-var') return one('변수', s.variables.length, s.variables.join(', '));
  if (rule === 'sc-op') return one('연산자(가지)', s.operators.length, s.operators.map(o => OP_KO[o] || o).join(' '));
  if (rule === 'sc-sprite') return one('스프라이트', s.sprites, '');
  if (rule === 'sc-ab') {
    // 수준(점수 높은 순): ⓐⓑ 모두 / 하나만 / 반복은 썼지만 둘 다 못함 / 반복을 안 씀
    const order = levels.map((l, i) => i).sort((a, b) => levels[b].score - levels[a].score), k = (s.procLoop ? 1 : 0) + (s.turnDivide ? 1 : 0);
    return r([
      { item: 'ⓐ 함수 안에 반복', pass: s.procLoop, note: '' },
      { item: 'ⓑ 반복 안 돌기에 나누기', pass: s.turnDivide, note: '360 ÷ 변의 개수인지는 작품에서 확인' },
      { item: `반복 ${s.loops}`, pass: s.loops > 0, note: '' },
    ], order[k === 2 ? 0 : k === 1 ? 1 : s.loops ? 2 : 3] ?? null);
  }
  if (rule === 'sc-nest') return one('중첩', s.nested, `반복 ${s.loops} · 조건 ${s.ifs} — 반복·조건 안에 든 반복·조건 수`);
  // 반복과 조건: 둘 다 있어야 통과
  return r([
    { item: `반복 ${s.loops}`, pass: s.loops > 0, note: '' },
    { item: `조건 ${s.ifs}`, pass: s.ifs > 0, note: '' },
    { item: `중첩 ${s.nested}`, pass: s.nested > 0, note: '' },
  ], levelForCount(levels, (s.loops > 0) + (s.ifs > 0)));
}

// 평가 전체: criteria 마다 autoCrit. srcTypes = 출처 종류 목록.
export function autoAll(assess, srcTypes, data) {
  return (assess?.criteria || []).map((c, i) => autoCrit(c, ruleOf(c, srcTypes), { ...data, ticks: data?.ticks?.[i] }));
}
export const hasAuto = (assess, srcTypes) => (assess?.criteria || []).some(c => ruleOf(c, srcTypes));

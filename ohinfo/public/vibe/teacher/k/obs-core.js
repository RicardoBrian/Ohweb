// 관찰 기록 공통(화면 없음) — PLATFORM-DESIGN §5.3·§8.21. k/obs.html·k/setuk.html·테스트가 같이 쓴다.
export const DEFAULT_TAGS = ['스스로 해결', '친구를 도움', '끝까지 고침', '좋은 질문', '설명을 잘함', '협력', '창의적', '집중이 흐트러짐'];

// 학기: score.html 과 같은 'YYYY-S'. 8월~ = 2학기, 1~2월은 지난해 2학기(겨울방학·종업 전).
export function termOf(ms = Date.now()) {
  const d = new Date(ms + 9 * 3600000), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  return m >= 8 ? `${y}-2` : m <= 2 ? `${y - 1}-2` : `${y}-1`;
}
// 한국 날짜 'YYYY-MM-DD'
export const dayOf = (ms = Date.now()) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
export const dayLabel = day => { const [, m, d] = String(day).split('-'); return `${+m}월 ${+d}일`; };

// 관찰 기간(정의적 능력 평가): 오늘이 start~end 안이고, 반이 정해져 있으면 그 반만.
export function periodNow(periods, classKey, ms = Date.now()) {
  const t = dayOf(ms);
  return (periods || []).find(p => p && p.start && p.end && p.start <= t && t <= p.end && (!(p.classKeys || []).length || p.classKeys.includes(classKey))) || null;
}

// 자리판: 저장한 자리 배치(seat_plans 한 개)의 교실 모양을 칸 배열로. seats.html seatIndex 와 같은 번호 매기기.
// → { cols, cells:[{no, sid}|null], rest:[sid…] } (rest = 이 반 학생인데 자리가 없는 학생)
export function seatLayout(plan, studentIds) {
  const ids = new Set(studentIds);
  if (!plan?.room?.cells) return { cols: 0, cells: [], rest: [...studentIds] };
  const { rows, cols, cells, order } = { rows: +plan.room.rows || 1, cols: +plan.room.cols || 1, cells: String(plan.room.cells), order: plan.room.order };
  const noByCell = new Array(rows * cols).fill(0); let n = 0;
  const visit = (r, c) => { const i = r * cols + c; if (cells[i] === 's') noByCell[i] = ++n; };
  if (order === 'col') { for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) visit(r, c); }
  else for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) visit(r, order === 'snake' && r % 2 ? cols - 1 - k : k);
  const sidByNo = {}; (plan.seats || []).forEach(s => { if (ids.has(s.sid)) sidByNo[s.no] = s.sid; });
  const used = new Set(Object.values(sidByNo));
  const out = noByCell.map(no => no ? { no, sid: sidByNo[no] || null } : null);
  return { cols, cells: out, rest: studentIds.filter(id => !used.has(id)) };
}

// 세특 근거로 쓸 관찰: 그 학기, 과목이 적혀 있으면 같은 과목만. 오래된 것부터.
export function obsForSetuk(list, term, subject) {
  return (list || []).filter(o => o.term === term && (!o.subject || !subject || o.subject === subject)).sort((a, b) => (a.at || 0) - (b.at || 0));
}
export const obsText = o => [(o.tags || []).join(', '), o.text].filter(x => String(x || '').trim()).join(' — ');

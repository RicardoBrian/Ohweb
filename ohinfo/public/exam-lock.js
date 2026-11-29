// 시험 시간 잠금 — 선생님이 배정에 시험 시간(시작~끝)을 걸어 두면, 그 시간 동안
// 대상 반 학생은 어느 학생 화면을 열어도 시험 화면(/exam.html)으로 간다.
// 제출한 뒤에도 끝나는 시각까지는 그대로다. 판단은 서버(/api/exam action:lock)가
// 하고, 여기서는 그 답을 잠깐(없음 20초) 기억해 화면마다 묻는 횟수를 줄인다.
// 서버가 안 되면 막지 않는다(시험 때문에 수업 화면이 멈추면 안 된다).
// PLATFORM-DESIGN §8.32
import { loadSession, authReady } from '/session.js';

const KEY = 'ohinfo_examlock';
const NONE_TTL = 20 * 1000;
const POLL = 60 * 1000;
const EXAM = '/exam.html';
const onExam = () => location.pathname === EXAM || location.pathname === '/exam';

function readCache(sid) {
  try {
    const c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (!c || c.sid !== sid) return null;
    if (c.lock) return c.lock.endAt > Date.now() ? c : null;
    return Date.now() - c.at < NONE_TTL ? c : null;
  } catch { return null; }
}
const writeCache = (sid, lock) => { try { sessionStorage.setItem(KEY, JSON.stringify({ sid, lock, at: Date.now() })); } catch {} };

export async function fetchLock(sid) {
  await authReady();
  const { auth } = await import('/firebase-config.js');
  if (!auth.currentUser) return null;
  const res = await fetch('/api/exam', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'lock', idToken: await auth.currentUser.getIdToken(), studentDocId: sid }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.error) throw new Error(d.error || 'HTTP ' + res.status);
  // 서버 시계 기준 끝 시각을 이 기기 시계로 옮긴다.
  const skew = d.serverNow ? Date.now() - d.serverNow : 0;
  const lock = d.lock ? { ...d.lock, endAt: d.lock.endAt + skew } : null;
  writeCache(sid, lock);
  return lock;
}

// 지금 잠겨 있는지(캐시 먼저). 시험 화면이 대기 문구를 그릴 때도 쓴다.
export async function currentLock({ fresh = false } = {}) {
  const s = loadSession();
  if (!s?.id || s.isMaster) return null;
  const c = !fresh && readCache(s.id);
  if (c) return c.lock;
  try { return await fetchLock(s.id); } catch { return null; }
}

function go() { if (!onExam()) location.replace(EXAM); }

// 학생 화면에서 부른다: 잠겨 있으면 시험 화면으로, 아니면 1분마다 다시 본다.
export function guardExamLock() {
  if (onExam()) return;
  const s = loadSession();
  if (!s?.id || s.isMaster) return;
  const c = readCache(s.id);
  if (c?.lock) { go(); return; }
  const check = () => currentLock({ fresh: true }).then(l => { if (l) go(); });
  if (!c) check();
  setInterval(() => { if (document.visibilityState === 'visible') check(); }, POLL);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !readCache(s.id)) check(); });
}

guardExamLock();

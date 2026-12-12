// AI 실험실(학생) — 시작(입구). ailab.js 를 나눈 것(2026-12-12): 동작은 그대로. 전체 설명은 ailab.js 머리말.
import { db } from './firebase-config.js';
import { getDocs, collection, query, where } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { loadSession, verifyStudentAuth, authReady, clearSession } from './session.js';
import * as C from './ai-core.js?v=202611290001';
import { onStrayDrop } from './ai-image.js?v=202611290001';
import { $, S, members, t, toast } from './ai-lab-state.js?v=202612120001';
import { applyStaticText, render, screen } from './ai-lab-views.js?v=202612120001';
import { chooseAsg } from './ai-lab-data.js?v=202612120001';
import { bindEvents, showChooser } from './ai-lab-actions.js?v=202612120001';

// ── 시작 ──
async function start() {
  if (localStorage.getItem('dark') === '1') document.body.classList.add('dark');
  applyStaticText();
  bindEvents();
  const session = loadSession();
  if (!session) { location.href = 'index.html'; return; }
  S.session = session; S.me = session.id;
  $('navName').textContent = session.name || '';
  verifyStudentAuth(session).then(fresh => { if (fresh) { S.session = fresh; $('navName').textContent = fresh.name || ''; } });
  await authReady();
  screen(t('loading'), '');
  let list = [];
  try {
    const snap = await getDocs(query(collection(db, 'ai_assignments'), where('status', '==', 'ON')));
    list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) { console.error(e); return screen(t('error'), e.code || e.message); }
  const mine = list.filter(a => (!a.schoolName || a.schoolName === session.schoolName)
    && (!a.grade || C.nv(a.grade) === C.nv(session.grade)) && (!a.class || C.nv(a.class) === C.nv(session.class)));
  // 마스터 계정은 열린 수업이 전부 보인다 — 그중 내가 모둠에 들어 있는 수업을 먼저 고른다.
  const inPair = new Set();
  try {
    const ps = await getDocs(query(collection(db, 'ai_pairs'), where('members', 'array-contains', S.me)));
    ps.docs.forEach(d => inPair.add(d.data().asId));
  } catch (e) { console.warn('pairs', e.code); }
  const all = session.isMaster ? list : mine;
  // 새로 연 수업부터(옛 수업이 켜져 있어도 이번 수업이 먼저 보이게 — 2026-11-16 1-1 수행평가 때 옛 수업으로 들어감)
  const newest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  const withPair = all.filter(a => inPair.has(a.id)).sort(newest);
  S.asgs = [...withPair, ...all.filter(a => !inPair.has(a.id)).sort(newest)];
  S.inPair = inPair;
  if (!S.asgs.length) { S.asg = { status: 'OFF' }; return render(); }
  // kaká 차시의 AI 실험실 블록 [열기] → ailab.html?as=수업ID 로 그 수업을 바로 연다(들어갈 수 있는 수업일 때만)
  const want = new URLSearchParams(location.search).get('as');
  const asked = want && S.asgs.find(a => a.id === want);
  if (asked) return chooseAsg(asked);
  // 차시에서 고른 수업이 아직 꺼져 있으면 다른 수업으로 몰래 넘기지 않는다(넘기면 그 수업에 작업이 쌓이고, 기억해서 다음에도 그리로 감)
  if (want && !session.isMaster) { S.asg = { status: 'OFF', notOpen: true }; return render(); }
  const pool = withPair.length ? withPair : S.asgs;
  const saved = pool.find(a => a.id === sessionStorage.getItem('ailab_as'));
  // 지난번에 고른 수업(이 탭)은 그것이 가장 새 수업일 때만 바로 연다 — 옛 수업을 기억해 이번 수업을 놓치지 않게
  if (pool.length === 1 || saved === pool[0]) return chooseAsg(pool[0]);
  showChooser();
}


onStrayDrop(() => toast(t('dropInside'), 'warn'));
$('logoutBtn').addEventListener('click', () => { clearSession(); location.href = 'index.html'; });
start();


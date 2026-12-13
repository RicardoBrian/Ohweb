// 수업일지 — 컴시간 시간표 위에 반별 수업 기록·진도를 남긴다.
// 데이터(Firestore, ohweb-93062):
//   classlog_users/{uid}                 프로필(학교·컴시간 교사 번호·승인 상태)
//   classlog_users/{uid}/logs/{id}        일지 한 칸. id = 날짜_교시_학년-반
//   classlog_users/{uid}/plans/{id}       진도 계획(학년·과목별 단원·차시 목록). id = 학년_과목
//   classlog_users/{uid}/extras/{id}      직접 추가한 수업(보강·교환)
// 시간표는 /api/comci 가 준다(GitHub Actions 가 컴시간에서 받아 둔 것을 해석 — Firestore에 저장하지 않음).

// Firebase SDK(수백 KB)는 첫 화면을 그린 뒤에 받는다 — 앱을 켜면 저장해 둔 시간표가 먼저 보이고(bootFromCache),
// SDK 는 그동안 index.html 의 modulepreload 로 이미 받는 중이다. SDK 를 쓰는 곳은 sdkReady 뒤에서만 실행된다.
let auth, db, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged;
let doc, setDoc, updateDoc, deleteDoc, addDoc, collection, onSnapshot, serverTimestamp, query, orderBy, limit, getDoc, increment, runTransaction, where;
const GS = 'https://www.gstatic.com/firebasejs/10.12.2/';
const sdkReady = (async () => {
  const [cfg, A, F] = await Promise.all([import('./firebase-config.js'), import(GS + 'firebase-auth.js'), import(GS + 'firebase-firestore.js')]);
  ({ auth, db } = cfg);
  ({ GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } = A);
  ({ doc, setDoc, updateDoc, deleteDoc, addDoc, collection, onSnapshot, serverTimestamp, query, orderBy, limit, getDoc, increment, runTransaction, where } = F);
})();

const ADMIN_EMAIL = 'qjatjr7575@gmail.com';
// 출석 관리(별도 사이트·별도 Firebase)는 데이터를 합치지 않고 링크로만 연결한다. 통합(내년 다음 학기)할 때 여기부터 바꾼다.
const ATTEND_URL = 'https://attend.gwansan.com';
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const STATUS = { normal: '정상', makeup: '보강', self: '자습', cancel: '결강' };
const KIND = { makeup: '보강', swap: '교환', etc: '기타' };

const S = {
  user: null, profile: null, admin: false,
  logs: new Map(), plans: new Map(), extras: new Map(), users: [], kaka: { courses: [], lessons: [] },
  weeks: [], times: [], tt: new Map(), ttLoading: new Map(), ttFail: new Set(), curWeek: null, ttDebug: null,
  view: 'today', date: todayISO(), week: null,
  progressKey: null, planKey: null, adminFilter: 'pending',
  unsub: [], profileUnsub: null, live: false, fromCache: false,
  classCount: [], homeroom: [], teachers: [], clsMode: 'class', tchr: null, cls: null, clsTT: new Map(), stale: new Set(), feedback: [], fbAt: 0,
};

/* ───────── 공통 ───────── */
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 사파리 사생활 보호 모드 등 */ } },
};
// 학년은 칸 바탕, 과목은 이름 앞 점 — 배경(푸른 라벤더)과 어울리게 같은 차가운 계열에서 채도를 낮춘다.
// 색 값(색조)만 CSS 변수로 넘기고, 채도·밝기·농도는 ohlog.css 가 라이트/다크에 맞게 정한다.
const GRADE_HUE = { 1: 198, 2: 228, 3: 268 };                     // 청회색 → 남색 → 연보라
const SUBJ_HUES = [214, 160, 346, 36, 262, 184, 300, 22];        // 슬레이트·세이지·로즈·샌드·라벤더·틸·모브·테라코타(모두 탁한 톤)
function subjectHue(name) { let h = 0; for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return SUBJ_HUES[h % SUBJ_HUES.length]; }
const tone = (l) => `--gh:${GRADE_HUE[l.grade] ?? 268};--sh:${subjectHue(l.subject)}`;
const isPhone = () => matchMedia('(max-width: 899px)').matches;
const defaultView = () => (isPhone() ? 'week' : 'today'); // 폰(홈 화면 앱)에서는 처음에 시간표
// 글자 크기(설정) — rem 으로 된 글자가 전부 같이 변한다
const applyFs = (v) => document.documentElement.style.setProperty('--fs', v);
applyFs(store.get('classlog-fs') || '1');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return todayISO(new Date(y, m - 1, d + n));
}
const dow = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const dateLabel = (iso) => `${md(iso)}(${DAYS[dow(iso)]})`;
const classKey = (l) => `${l.grade}-${l.cls}|${l.subject}`;
const classLabel = (l) => `${l.grade}-${l.cls}`;
const planId = (grade, subject) => `${grade}_${String(subject).replace(/[\/.#\[\]\s]/g, '_')}`;
const logId = (l) => `${l.date}_${l.period}_${l.grade}-${l.cls}`;
const timeOf = (p) => { const t = S.times[p - 1]; const m = t && String(t).match(/\((.*?)\)/); return m ? m[1] : ''; };
const userRef = () => doc(db, 'classlog_users', S.user.uid);
const sub = (name) => collection(db, 'classlog_users', S.user.uid, name);

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}
function ask(title, msg, okLabel = '확인') {
  return new Promise((res) => {
    $('askTitle').textContent = title; $('askMsg').textContent = msg; $('askYes').textContent = okLabel;
    const m = $('askModal'); m.classList.add('show');
    const done = (v) => { m.classList.remove('show'); $('askYes').onclick = $('askNo').onclick = null; res(v); };
    $('askYes').onclick = () => done(true); $('askNo').onclick = () => done(false);
  });
}
// 컴시간 오류는 영어 코드·긴 줄 대신 짧은 한국어로 (원문은 콘솔에)
function ttError(e) {
  console.warn('[comci]', e);
  const raw = String(e?.message || e);
  const first = raw.split('\n').map((x) => x.trim()).filter(Boolean).at(-1) || raw; // 맨 마지막 줄이 가장 구체적인 원인
  const msg = e?.diag?.recheck ? '컴시간 주소가 바뀌어 새 주소를 찾는 중이에요. 1~2분 뒤 자동으로 다시 받아요(그동안은 저장해 둔 시간표).'
    : e?.diag?.unregistered ? '우리 학교 시간표를 컴시간에서 처음 받는 중이에요. 1~3분 뒤 자동으로 나타나요.'
    : /컴시간 접속 실패|시간표 저장소|못 찾음|HTTP 5\d\d|HTTP 424|Failed to fetch|Timeout|aborted|NetworkError|Load failed/i.test(raw)
    ? '컴시간이 지금 응답하지 않아요. 저장해 둔 시간표를 보여드려요. 잠시 뒤 다시 눌러주세요.'
    : `시간표를 불러오지 못했어요: ${raw.split('\n')[0]}`;
  return S.admin ? `${msg} [${first.slice(0, 110)}]` : msg; // 관리자에게는 원인을 짧게 덧붙인다
}
async function api(qs) {
  const r = await fetch('/api/comci?' + qs);
  const d = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (d.error) { const err = new Error(d.error); err.diag = d.diag; err.status = r.status; throw err; }
  return d;
}
function show(screen) {
  for (const id of ['screenBoot', 'screenLogin', 'screenOnboard', 'screenPending']) $(id).classList.toggle('show', id === screen);
  $('app').classList.toggle('hidden', screen !== 'app');
}

/* ───────── 다크 모드(ohweb과 같은 방식) ───────── */
// 화면 모드: 기본은 기기(폰·PC) 설정을 따르고, 설정에서 라이트/다크로 고정할 수 있다
const themeMode = () => store.get('classlog-theme') || 'auto';
function applyTheme() {
  const m = themeMode();
  document.body.classList.toggle('dark', m === 'dark' || (m === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches));
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

/* ───────── 새 버전 감지 ─────────
   홈 화면 앱(iOS)은 새로고침 동작이 없고 메모리에서 되살아나기만 해서, 새로 배포해도 옛 화면이 남는다.
   /api/version 의 값이 처음 열 때와 달라지면 스스로 새로 불러온다(작성 중이면 알림줄만). */
let CODE_V = null, PENDING_V = null, updating = false;
if (location.search.includes('v=')) history.replaceState(null, '', location.pathname + location.hash); // 새로고침 때 붙인 ?v= 정리
async function fetchVersion() { return (await (await fetch('/api/version', { cache: 'no-store' })).json()).v; }
// 지금 띄운 화면의 버전: 폰에 보관한 화면 파일(서비스 워커가 이 화면을 준 그 파일)로 /api/version 과 같은 방식으로 계산한다.
// 예전에는 켠 뒤 1.5초에 받은 서버 값을 '내 버전'으로 삼아서, 옛 보관본으로 열렸는데 서버가 이미 새 버전이면
// 스스로 최신이라고 여겨 '앱 업데이트 확인'을 눌러야 바뀌었다. 뒤에서 보관본이 바뀌기 전에 읽도록 바로 시작한다.
const VERSION_FILES = ['/', '/app.js', '/ohlog.css', '/theme.css', '/admin-sky.css', '/firebase-config.js']; // functions/api/version.js 와 같은 순서
const RUN_V = (async () => {
  if (!navigator.serviceWorker?.controller || !self.caches || !crypto.subtle) return null; // 인터넷에서 바로 받은 화면은 그 자체가 최신
  const parts = await Promise.all(VERSION_FILES.map(async (f) => { const r = await caches.match(f); return r ? new Uint8Array(await r.arrayBuffer()) : null; }));
  if (parts.some((p) => !p)) return null;
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  const dig = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
  return [...dig.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
})().catch(() => null);
const busy = () => document.querySelector('.modal-overlay.show') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
function reloadFresh(v) {
  updating = true;
  const sw = navigator.serviceWorker?.controller;
  if (!sw) { location.replace(`${location.pathname}?v=${v}${location.hash}`); return; } // 주소가 달라서 캐시 없이 새로 받는다
  // 화면 파일을 폰에 보관하는 경우: 보관본부터 새로 받게 하고(최대 8초) 다시 연다
  const ch = new MessageChannel();
  const done = () => location.reload();
  const t = setTimeout(done, 8000);
  ch.port1.onmessage = () => { clearTimeout(t); done(); };
  sw.postMessage({ type: 'refresh' }, [ch.port2]);
}
// 서비스 워커(sw.js): 화면 파일을 폰에 보관해 켤 때 바로 뜨게 한다. 뒤에서 새 버전을 받으면 'updated' 를 알려 준다.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[sw]', e));
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type !== 'updated' || updating) return;
    if (!busy()) { updating = true; location.reload(); } else $('updateBar').classList.remove('hidden');
  });
}
async function checkUpdate(manual = false) {
  if (updating) return;
  navigator.serviceWorker?.controller?.postMessage({ type: 'check' }); // 보관한 화면 파일도 뒤에서 새 버전 확인
  try {
    const v = await fetchVersion();
    if (!v) throw new Error('no version');
    if (CODE_V == null) {
      CODE_V = (await RUN_V) || v;
      // 같은 버전 때문에 이미 한 번 다시 열었는데도 다르면(계산이 어긋나는 기기) 되풀이하지 않고 지금 것을 기준으로 삼는다
      if (CODE_V !== v && store.get('classlog:reloaded-for') === v) CODE_V = v;
    }
    if (v === CODE_V) { if (manual) toast('최신 버전이에요'); return; }
    PENDING_V = v;
    store.set('classlog:reloaded-for', v);
    if (manual || !busy()) reloadFresh(v); else $('updateBar').classList.remove('hidden');
  } catch { if (manual) toast('확인하지 못했어요. 연결을 확인해 주세요'); }
}
$('updateBar').onclick = () => reloadFresh(PENDING_V);
setTimeout(checkUpdate, 1500); // 켜자마자 다른 요청과 겹치지 않게 첫 화면 뒤에 기준 버전을 기록
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
addEventListener('pageshow', (e) => { if (e.persisted) checkUpdate(); });
addEventListener('online', () => checkUpdate());
setInterval(() => { if (document.visibilityState === 'visible') checkUpdate(); }, 10 * 60 * 1000);

/* ───────── 로그인·프로필 ───────── */
$('loginBtn').onclick = async () => {
  await sdkReady;
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) { if (e.code !== 'auth/popup-closed-by-user') toast('로그인 실패: ' + (e.code || e.message)); }
};
async function logout() { await sdkReady; store.set('classlog:last', ''); await signOut(auth); }

sdkReady.then(() => onAuthStateChanged(auth, (user) => {
  S.profileUnsub?.(); S.profileUnsub = null;
  stopApp();
  S.user = user;
  S.admin = !!user && user.email === ADMIN_EMAIL;
  document.body.classList.toggle('is-admin', S.admin);
  if (!user) { store.set('classlog:last', ''); S.profile = null; S.fromCache = false; show('screenLogin'); return; }
  S.profileUnsub = onSnapshot(userRef(), (snap) => {
    const before = S.profile;
    S.profile = snap.exists() ? snap.data() : null;
    route(before);
  }, (e) => { toast('프로필을 못 읽음: ' + e.code); show('screenLogin'); });
}));

// 지난번에 승인돼 있던 계정이면, 로그인 확인·Firestore 를 기다리지 않고 저장해 둔 시간표부터 바로 그린다.
// 일지 데이터(✓ 표시 등)는 연결되는 대로 채워지고, 그 전에는 쓰기를 막는다(S.live).
function bootFromCache() {
  try {
    const c = JSON.parse(store.get('classlog:last') || 'null');
    if (!c?.user || c.profile?.status !== 'approved') return false;
    S.user = c.user; S.admin = c.user.email === ADMIN_EMAIL; S.profile = c.profile;
    if (!restoreTt()) { S.profile = null; S.user = null; return false; }
    S.fromCache = true;
    document.body.classList.toggle('is-admin', S.admin);
    show('app'); buildMenu(); fillIcons(); fillCredit();
    go(location.hash.slice(1) || defaultView(), true);
    return true;
  } catch { return false; }
}

// 프로필 상태에 맞는 화면으로
// 개인정보 처리방침 버전(privacy.html 시행일). 바꾸면 모두에게 다시 동의를 받는다.
const PRIVACY_VER = '2026-11-04';
const privacyFields = () => ({ privacyVersion: PRIVACY_VER, privacyAgreedAt: serverTimestamp() });
function route(before) {
  const p = S.profile;
  if (S.forceOnboard || !p) { startOnboard(); return; }
  // 이미 가입한 선생님: 동의 기록이 없으면 한 번 받는다
  if (p.privacyVersion !== PRIVACY_VER && store.get('classlog:privacy') !== PRIVACY_VER + ':' + S.user.uid) {
    $('privacyModal').classList.add('show');
    $('privacyYes').onclick = async () => {
      $('privacyYes').disabled = true;
      await sdkReady;
      try { await setDoc(userRef(), { ...privacyFields(), updatedAt: serverTimestamp() }, { merge: true }); }
      catch (e) { console.warn('[동의 저장 실패]', e); store.set('classlog:privacy', PRIVACY_VER + ':' + S.user.uid); } // 저장이 막혀도(규칙 게시 전) 쓰는 건 막지 않는다
      $('privacyYes').disabled = false;
      $('privacyModal').classList.remove('show');
      p.privacyVersion = PRIVACY_VER;
      route(before);
    };
    return;
  }
  if (p.status !== 'approved') {
    stopApp();
    $('pendTitle').textContent = p.status === 'rejected' ? '승인되지 않았어요' : '승인 대기 중';
    $('pendSub').textContent = `${p.schoolName} · ${p.teacherName}`;
    $('pendMsg').textContent = p.status === 'rejected'
      ? '관리자가 신청을 거절했어요. 학교·이름을 다시 확인해 주세요.'
      : '관리자가 승인하면 바로 쓸 수 있어요. 이 화면은 승인되면 자동으로 바뀌어요.';
    show('screenPending');
    return;
  }
  const changed = S.fromCache || !before || before.status !== 'approved' || before.schoolCode !== p.schoolCode || before.teacherId !== p.teacherId;
  S.fromCache = false;
  if (changed) startApp(); else renderAll();
}

/* ───────── 가입 신청(학교·이름 고르기) ───────── */
const OB = { school: null, teachers: [] };
function startOnboard() {
  stopApp();
  OB.school = null;
  $('obSchool').classList.remove('hidden'); $('obTeacher').classList.add('hidden');
  $('obSchools').innerHTML = ''; $('obQuery').value = S.profile?.schoolName || '';
  $('obAddMsg').textContent = ''; $('obAdd').disabled = false;
  $('obCancel').classList.toggle('hidden', !S.profile);
  steps(1);
  show('screenOnboard');
}
function steps(n) { ['st1', 'st2', 'st3'].forEach((id, i) => $(id).classList.toggle('on', i < n)); }
$('obCancel').onclick = () => { S.forceOnboard = false; route(null); };
$('obQuery').onkeydown = (e) => { if (e.key === 'Enter') $('obSearch').click(); };
$('obSearch').onclick = async () => {
  const q = $('obQuery').value.trim();
  if (!q) return;
  $('obSchools').innerHTML = '<div class="spinner"></div>';
  try {
    const d = await api('q=' + encodeURIComponent(q));
    $('obSchools').innerHTML = d.schools.length
      ? d.schools.map((s, i) => `<button class="pick-item" data-i="${i}"><b>${esc(s.name)}</b><span class="muted small">${esc(s.region)}</span></button>`).join('')
      : '<div class="empty-state">등록된 학교 중에 없어요. 이름을 줄여서 다시 찾거나, 아래에서 학교 코드로 추가해 주세요.</div>';
    if (!d.schools.length) { $('obAddBox').open = true; if (!$('obAddName').value) $('obAddName').value = q; }
    $('obSchools').querySelectorAll('.pick-item').forEach((b) => (b.onclick = () => pickSchool(d.schools[b.dataset.i])));
  } catch (e) {
    $('obSchools').innerHTML = `<div class="empty-state">학교 목록을 못 불러왔어요: ${esc(e.message)}</div>`;
  }
};
// 목록에 없는 학교: 이름+코드로 등록 → GitHub Actions 가 그 학교 시간표를 받아 오면(1~3분) 이어서 진행
const OB_POLL = window.__obPoll || [20000, 15000]; // 처음 기다림·다시 확인 간격(ms). 테스트는 짧게 바꾼다
$('obAddCode').onkeydown = (e) => { if (e.key === 'Enter') $('obAdd').click(); };
$('obAdd').onclick = async () => {
  const name = $('obAddName').value.trim(), code = $('obAddCode').value.trim();
  const msg = (t) => { $('obAddMsg').textContent = t; };
  if (name.length < 2) return msg('학교 이름을 적어 주세요.');
  if (!/^\d{1,8}$/.test(code)) return msg('학교 코드는 숫자예요(예: 43917).');
  $('obAdd').disabled = true;
  const done = (s) => { $('obAdd').disabled = false; msg(''); pickSchool(s); };
  const asSchool = (d) => ({ region: d.school?.region || '', name: d.school?.name || name, sccode: Number(code) });
  let prevFail = null; // 이번 등록 전에 남아 있던 실패 기록(그것과 다른 실패만 이번 결과로 본다)
  try { return done(asSchool(await api(`code=${code}`))); } // 이미 등록된 학교
  catch (e) {
    if (!e.diag?.unregistered && !e.diag?.registerFailed) { $('obAdd').disabled = false; return msg('확인 실패: ' + e.message); }
    prevFail = e.diag?.at || null;
  }
  try {
    const r = await fetch('/api/comci-sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name }) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) { $('obAdd').disabled = false; return msg('추가 요청 실패: ' + (j.error || r.status)); }
  } catch (e) { $('obAdd').disabled = false; return msg('추가 요청 실패: ' + e.message); }
  const t0 = Date.now();
  let tries = 0;
  const tick = async () => {
    tries++;
    const sec = Math.round((Date.now() - t0) / 1000);
    msg(`컴시간에서 ${name} 시간표를 받는 중이에요… ${sec}초 (보통 1~3분)`);
    try { return done(asSchool(await api(`code=${code}&fresh=1`))); }
    catch (e) {
      if (e.diag?.registerFailed && e.diag.at !== prevFail) { $('obAdd').disabled = false; return msg(`${e.message} — 학교 이름과 코드를 다시 확인해 주세요.`); }
      if (tries > 24) { $('obAdd').disabled = false; return msg('시간이 오래 걸려요. 잠시 뒤 다시 [추가]를 눌러 주세요.'); }
    }
    setTimeout(tick, OB_POLL[1]);
  };
  setTimeout(tick, OB_POLL[0]);
  msg(`컴시간에서 ${name} 시간표를 받는 중이에요… (보통 1~3분)`);
};
async function pickSchool(s) {
  OB.school = s; steps(2);
  $('obSchool').classList.add('hidden'); $('obTeacher').classList.remove('hidden');
  $('obSchoolName').textContent = `${s.region} ${s.name}`;
  $('obTeacherSel').innerHTML = '<option>불러오는 중…</option>'; $('obPreview').innerHTML = ''; $('obSubmit').disabled = true;
  try {
    const d = await api(`code=${s.sccode}`);
    OB.teachers = d.teachers;
    $('obTeacherSel').innerHTML = '<option value="">이름을 고르세요</option>' +
      d.teachers.map((t) => `<option value="${t.id}">${esc(tLabel(t))}</option>`).join('');
    if (S.profile?.schoolCode === s.sccode) { $('obTeacherSel').value = S.profile.teacherId; previewTeacher(); }
  } catch (e) {
    $('obTeacherSel').innerHTML = `<option>불러오기 실패: ${esc(e.message)}</option>`;
  }
}
$('obBack').onclick = () => { steps(1); $('obSchool').classList.remove('hidden'); $('obTeacher').classList.add('hidden'); };
$('obTeacherSel').onchange = previewTeacher;
$('obAgree').onchange = () => { $('obSubmit').disabled = !Number($('obTeacherSel').value) || !$('obAgree').checked; };
async function previewTeacher() {
  const id = Number($('obTeacherSel').value);
  $('obSubmit').disabled = !id || !$('obAgree').checked;
  if (!id) { $('obPreview').innerHTML = ''; return; }
  steps(3);
  $('obPreview').innerHTML = '<div class="spinner"></div>';
  try {
    const d = await api(`code=${OB.school.sccode}&teacher=${id}`);
    S.times = d.times;
    $('obPreview').innerHTML = d.lessons.length
      ? `<div class="week-scroll">${weekTable(d.lessons.map(fromComci), d.weeks.find((w) => w.r === d.week)?.start, { preview: true })}</div>`
      : '<div class="empty-state">이번 주 수업이 없어요.</div>';
  } catch (e) {
    $('obPreview').innerHTML = `<div class="empty-state">시간표를 못 불러옴: ${esc(e.message)}</div>`;
  }
}
$('obSubmit').onclick = async () => {
  await sdkReady;
  const id = Number($('obTeacherSel').value);
  const t = OB.teachers.find((x) => x.id === id);
  if (!t || !OB.school) return;
  const p = S.profile;
  const same = p && p.schoolCode === OB.school.sccode && p.teacherId === id;
  const data = {
    email: S.user.email,
    name: S.user.displayName || '',
    schoolCode: OB.school.sccode, schoolName: OB.school.name, region: OB.school.region || '',
    teacherId: id, teacherName: t.name,
    // 관리자 본인은 바로 승인. 이미 승인된 사람이 같은 이름을 다시 고르면 그대로 둔다.
    status: S.admin || (same && p.status === 'approved') ? 'approved' : 'pending',
    ...privacyFields(),
    updatedAt: serverTimestamp(),
  };
  if (!p) data.createdAt = serverTimestamp();
  $('obSubmit').disabled = true;
  try {
    await setDoc(userRef(), data, { merge: true });
    S.forceOnboard = false;
    toast(data.status === 'approved' ? '저장했어요' : '신청했어요. 승인을 기다려 주세요.');
    route(null);
  } catch (e) {
    toast('저장 실패: ' + e.code); $('obSubmit').disabled = false;
  }
};
$('pendChange').onclick = () => { S.forceOnboard = true; startOnboard(); };
$('setChange').onclick = async () => {
  if (!S.admin && !(await ask('학교·이름 바꾸기', '바꾸면 관리자가 다시 승인할 때까지 일지를 쓸 수 없어요. 계속할까요?', '바꾸기'))) return;
  S.forceOnboard = true; startOnboard();
};

/* ───────── 앱 시작·종료 ───────── */
function stopApp() {
  S.unsub.forEach((u) => u()); S.unsub = [];
  S.live = false;
  S.logs.clear(); S.plans.clear(); S.extras.clear(); S.tt.clear(); S.ttLoading.clear(); S.ttFail.clear(); S.clsTT.clear(); S.stale.clear(); S.users = []; S.feedback = []; S.usage = null; S.kaka = { courses: [], lessons: [] };
  S.weeks = []; S.curWeek = null; S.week = null;
}
async function startApp() {
  stopApp();
  const p0 = S.profile;
  store.set('classlog:last', JSON.stringify({
    user: { uid: S.user.uid, email: S.user.email, displayName: S.user.displayName || '' },
    profile: { status: p0.status, schoolCode: p0.schoolCode, schoolName: p0.schoolName, region: p0.region || '', teacherId: p0.teacherId, teacherName: p0.teacherName },
  }));
  show('app');
  buildMenu(); fillIcons(); fillCredit();
  const live = (name, map) => onSnapshot(sub(name), (snap) => {
    map.clear(); snap.forEach((d) => map.set(d.id, { id: d.id, ...d.data() }));
    if (name === 'logs' && !S.live) { S.live = true; track(S.view); } // 일지가 도착한 뒤에야 쓰기 허용(덮어쓰기 방지)
    renderAll();
  }, (e) => toast(`${name} 읽기 실패: ${e.code}`));
  S.unsub.push(live('logs', S.logs), live('plans', S.plans), live('extras', S.extras));
  if (S.admin) watchKaka();
  if (S.admin) {
    checkComciSync();
    S.unsub.push(onSnapshot(collection(db, 'classlog_users'), (snap) => {
      S.users = snap.docs.map((d) => ({ uid: d.id, ...d.data() })); renderAdmin(); buildMenu();
    }, (e) => toast('사용자 목록 실패: ' + e.code)));
    S.unsub.push(onSnapshot(query(collection(db, 'classlog_feedback'), orderBy('createdAt', 'desc'), limit(30)), (snap) => {
      S.feedback = snap.docs.map((d) => ({ id: d.id, ...d.data() })); renderAdmin();
    }, () => {}));
  }
  // 지난번 시간표를 먼저 보여주고(홈 화면 앱처럼 바로 열림), 뒤에서 새로 받아 바꾼다
  const cached = restoreTt();
  go(location.hash.slice(1) || defaultView(), true);
  if (cached) renderAll();
  try { await loadWeek(null); } catch (e) { toast(ttError(e)); reportComciFailure(e); applyFallback(); }
  // 주말이면 다음 주(다가오는 월요일이 든 주)를 먼저 보여준다.
  // 컴시간은 일요일에 이미 다음 주를 '이번 주'로 주기도 해서, 이번 주 + 1 로 세면 2주 뒤가 나온다 → 날짜로 찾는다.
  if ([0, 6].includes(dow(todayISO()))) {
    const mon = mondayOf(addDays(todayISO(), 2));
    const nx = S.weeks.find((w) => !w.arch && w.start && w.start <= mon && mon < addDays(w.start, 7));
    if (nx) { S.week = nx.r; S.date = mon; }
  }
  renderAll();
  for (const r of [...S.stale]) loadWeek(r, true).then(renderAll).catch(() => {});
}

// 시간표 보관(localStorage): 컴시간이 느리거나 끊겨도 마지막 시간표가 바로 보이게
const ttKey = () => `classlog:tt:${S.profile.schoolCode}:${S.profile.teacherId}`;
function saveTt() {
  store.set(ttKey(), JSON.stringify({ weeks: S.weeks.filter((w) => !w.arch), times: S.times, cur: S.curWeek, classCount: S.classCount, homeroom: S.homeroom, teachers: S.teachers, debug: S.ttDebug,
    tt: Object.fromEntries([...S.tt].filter(([r]) => r >= 0)) }));
}
// 지난 주 보관: 컴시간은 지난 주를 주지 않는다 → 받아 본 주의 내 시간표를 기기에 남겨 두고(최근 12주)
// 주 목록 앞에 '저장본'으로 붙인다. 번호(r)는 음수로 따로 둬서 컴시간 주 번호와 섞이지 않게 한다.
const archKey = () => `classlog:arch:${S.profile.schoolCode}:${S.profile.teacherId}`;
function mergeArchive() {
  let a = {};
  try { a = JSON.parse(store.get(archKey()) || '{}') || {}; } catch {}
  if (!S.fallbackFrom) for (const w of S.weeks) if (w.start && !w.arch && w.r >= 0 && S.tt.get(w.r)?.length) a[w.start] = S.tt.get(w.r);
  const keep = Object.keys(a).sort().slice(-12);
  a = Object.fromEntries(keep.map((k) => [k, a[k]]));
  store.set(archKey(), JSON.stringify(a));
  for (const w of S.weeks) if (w.arch) S.tt.delete(w.r);
  S.weeks = S.weeks.filter((w) => !w.arch);
  const first = S.weeks.map((w) => w.start).filter(Boolean).sort()[0];
  const old = keep.filter((k) => !first || k < first);
  const arch = old.map((k, i) => ({ r: i - old.length, label: k, start: k, arch: true }));
  arch.forEach((w) => S.tt.set(w.r, a[w.start]));
  S.weeks = [...arch, ...S.weeks];
}
function restoreTt() {
  try {
    const c = JSON.parse(store.get(ttKey()) || 'null');
    if (!c?.tt) return false;
    S.weeks = c.weeks || []; S.times = c.times || []; S.curWeek = c.cur ?? null; S.week = S.week ?? c.cur ?? null;
    S.classCount = c.classCount || []; S.homeroom = c.homeroom || []; S.teachers = c.teachers || []; S.ttDebug = c.debug || null;
    for (const [r, v] of Object.entries(c.tt)) { if (Number(r) < 0) continue; S.tt.set(Number(r), v); S.stale.add(Number(r)); }
    mergeArchive();
    return S.tt.size > 0;
  } catch { return false; }
}

// 컴시간 한 주. r=null 이면 '오늘이 속한 주'
// 같은 주를 동시에 여러 번 부르지 않고, 실패한 주는 다시 부르지 않는다(화면이 무한히 재요청하지 않게).
function loadWeek(r, force) {
  if (r != null && S.tt.has(r) && !force) return Promise.resolve(r);
  const key = r ?? 'now';
  if (S.ttLoading.has(key)) return S.ttLoading.get(key);
  const p = S.profile;
  const job = api(`code=${p.schoolCode}&teacher=${p.teacherId}` + (r != null ? `&week=${r}` : '') + (force ? '&fresh=1' : ''))
    .then((d) => {
      S.ttStale = !!d.stale;
      if (S.fallbackFrom) { S.fallbackFrom = null; S.tt.delete(0); }
      S.weeks = d.weeks; S.times = d.times; S.ttDebug = d.debug; S.classCount = d.classCount || []; S.homeroom = d.homeroom || []; S.teachers = d.teachers || [];
      S.tt.set(r ?? d.week, d.lessons.map(fromComci));
      S.ttFail.delete(r ?? d.week); S.stale.delete(r ?? d.week);
      mergeArchive();
      if (!S.weeks.some((w) => w.r === S.week)) S.week = S.curWeek ?? d.week; // (대체 시간표 주 등) 없어진 주를 보고 있었으면 이번 주로
      saveTt();
      // '오늘이 속한 주'는 week 를 안 주고 받았을 때만 알 수 있다(다른 주를 받은 응답으로 정하면 안 됨)
      if (r == null) S.curWeek = d.week;
      if (S.week == null) S.week = S.curWeek ?? d.week;
      return d.week;
    })
    .catch((e) => { if (r != null) S.ttFail.add(r); throw e; })
    .finally(() => S.ttLoading.delete(key));
  S.ttLoading.set(key, job);
  return job;
}
// ── 컴시간이 안 될 때 ──
// ① 최근에 받아 둔 주(기기 보관)의 시간표를 이번 주 날짜에 맞춰 보여준다(시간표는 대개 매주 같다). 화면에 그렇다고 알린다.
const mondayOf = (iso) => addDays(iso, -((dow(iso) + 6) % 7));
function applyFallback() {
  const today = todayISO();
  const w = weekOf(today);
  if (w && S.tt.get(w.r)?.length) return; // 이번 주 시간표가 이미 있으면 그대로
  const base = S.weeks.filter((x) => x.start && S.tt.get(x.r)?.length).sort((a, b) => b.start.localeCompare(a.start))[0];
  if (!base) return;
  const mon = mondayOf([0, 6].includes(dow(today)) ? addDays(today, 2) : today); // 주말이면 다음 주
  S.tt.set(0, S.tt.get(base.r).map((l) => ({ ...l, date: addDays(mon, l.day - 1), changed: false })));
  S.weeks = [{ r: 0, label: `${md(mon)} ~ ${md(addDays(mon, 5))}`, start: mon }];
  S.curWeek = S.week = 0; S.date = [0, 6].includes(dow(today)) ? mon : today;
  S.fallbackFrom = base.start;
  mergeArchive();
  renderAll();
}
const fallbackNote = () => (S.fallbackFrom
  ? `<p class="fallback-note">컴시간에 연결할 수 없어 <b>${md(S.fallbackFrom)} 주</b> 시간표를 이번 주에 맞춰 보여드려요. 바뀐 수업은 반영되지 않았을 수 있어요.</p>` : '');
// ② 무엇이 실패했는지(서버가 받은 컴시간 페이지 모양 포함) 관리자 텔레그램으로 자동 보고한다 — 하루 한 번, 기기마다.
// 컴시간이 접속 주소를 바꾼 직후면 서버가 자동 확인을 돌려 둔다(diag.recheck) → 1~2분 뒤 알아서 다시 받는다.
// 세 번(약 7분) 다시 받아도 안 되면 그때 보고한다.
let recheckTimer = null, recheckN = 0;
function scheduleRecheck() {
  if (recheckN >= 3) { recheckN = 0; return false; }
  clearTimeout(recheckTimer);
  recheckTimer = setTimeout(async () => {
    recheckN++;
    try {
      await loadWeek(null, true);
      recheckN = 0; S.ttFail.clear(); S.clsTT.clear();
      toast('컴시간의 새 주소로 시간표를 다시 받았어요'); renderAll();
    } catch (err) { reportComciFailure(err); }
  }, [90, 120, 180][recheckN] * 1000);
  return true;
}
// 승인된 선생님인데 학교 시간표가 저장소에 없으면(수집 방식이 바뀌기 전 가입 등) 가입 화면의 '학교 코드로 추가'와 같은
// 등록을 프로필의 학교 코드·이름으로 대신 요청하고, 나올 때까지(최대 약 4분) 뒤에서 다시 받아 본다. 실패할 때만 보고한다.
let regTry = 0;
const REG_POLL = window.__regPoll || [30000, 20000]; // 처음 기다림·다시 확인 간격(ms). 테스트는 짧게 바꾼다
async function autoRegister() {
  const p = S.profile;
  if (regTry || !p?.schoolCode || !p.schoolName) return false;
  regTry = 1;
  try {
    const r = await fetch('/api/comci-sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: String(p.schoolCode), name: p.schoolName }) });
    if (!(await r.json().catch(() => ({}))).ok) { regTry = 0; return false; }
  } catch { regTry = 0; return false; }
  const tick = async () => {
    try {
      await loadWeek(null, true);
      regTry = 0; S.ttFail.clear(); S.clsTT.clear();
      toast('우리 학교 시간표를 받았어요'); renderAll();
    } catch (err) {
      if (err?.diag?.unregistered && regTry++ < 12) return setTimeout(tick, REG_POLL[1]);
      regTry = 0; reportComciFailure(err, true);
    }
  };
  setTimeout(tick, REG_POLL[0]);
  return true;
}
async function reportComciFailure(e, noRegister) {
  if (!e?.status) return; // 서버가 컴시간 실패를 알려준 경우만(폰이 잠깐 오프라인인 건 보고하지 않음)
  if (e?.diag?.recheck && scheduleRecheck()) return;
  if (e?.diag?.unregistered && !noRegister && (regTry || (await autoRegister()))) return;
  try {
    const day = todayISO();
    if (store.get('classlog:comci-report') === day) return;
    store.set('classlog:comci-report', day);
    await sdkReady;
    const p = S.profile;
    const text = (`[자동 진단] 시간표 불러오기 실패\n${String(e?.message || e).slice(0, 300)}\n`
      + `진단: ${JSON.stringify(e?.diag || { status: e?.status })}`).slice(0, 1000);
    await addDoc(collection(db, 'classlog_feedback'), {
      uid: S.user.uid, email: S.user.email, teacherName: p.teacherName, schoolName: p.schoolName,
      kind: 'bug', text, view: 'auto', ua: navigator.userAgent.slice(0, 160), createdAt: serverTimestamp(),
    });
    gasNotify({ studentName: `[수업일지 자동 진단] ${p.teacherName}`, school: p.schoolName, grade: '', class: '', number: '', preview: text,
    }).catch(() => {});
  } catch (err) { console.warn('[comci 자동 보고 실패]', err); }
}
const needWeek = (w) => w && !S.tt.has(w.r) && !S.ttFail.has(w.r);
const fromComci = (x) => ({
  date: x.date, day: x.day, period: x.period, grade: x.grade, cls: x.class,
  subject: x.subjectName, changed: x.changed, room: x.room, src: 'comci',
});
function weekOf(date) {
  return S.weeks.find((w) => w.start && date >= w.start && date <= addDays(w.start, 6));
}

// 날짜의 수업 칸: 컴시간 + 직접 추가 + (시간표에 없는 날의) 일지
function slotsFor(date) {
  const w = weekOf(date);
  const out = [];
  if (w && S.tt.has(w.r)) out.push(...S.tt.get(w.r).filter((l) => l.date === date));
  for (const x of S.extras.values()) if (x.date === date) out.push({ ...x, src: 'extra', extraId: x.id });
  const have = new Set(out.map(logId));
  for (const l of S.logs.values()) if (l.date === date && !have.has(l.id)) out.push({ date, period: l.period, grade: l.grade, cls: l.cls, subject: l.subject, src: 'log' });
  return out.sort((a, b) => a.period - b.period || a.grade - b.grade || a.cls - b.cls);
}
// 내가 맡은 반(학년-반|과목) — 시간표·추가 수업·일지에서 모은다
// 사용자 설정: 과목 순서(subjectOrder)와 진도 계획을 안 쓰는 과목(noPlan). plans 컬렉션의 '_prefs' 문서에 저장한다.
const PREFS_ID = '_prefs';
const prefs = () => S.plans.get(PREFS_ID) || {};
const planDocs = () => [...S.plans.values()].filter((p) => p.id !== PREFS_ID && Array.isArray(p.items));
const myHomeroom = () => {
  const h = prefs().homeroom;
  if (h?.grade && h?.cls) return { grade: h.grade, cls: h.cls, manual: true };
  const c = S.homeroom[0]; // 컴시간 '담임' 표에서 찾은 반(추측이라 직접 등록이 우선)
  return c ? { grade: c.grade, cls: c.class } : null;
};
async function saveHomeroom(h) {
  await sdkReady;
  try {
    await setDoc(doc(sub('plans'), PREFS_ID), { homeroom: h, updatedAt: serverTimestamp() }, { merge: true });
    toast(h ? '내 학급으로 설정했어요' : '내 학급 지정을 풀었어요');
  } catch (e) { toast('저장 실패: ' + e.code); }
}
const noPlan = (subject) => (prefs().noPlan || []).includes(subject);
const subjIdx = (subject) => { const i = (prefs().subjectOrder || []).indexOf(subject); return i < 0 ? 1000 : i; };
const bySubject = (a, b) => subjIdx(a.subject) - subjIdx(b.subject) || a.subject.localeCompare(b.subject);
function myClasses() {
  const m = new Map();
  const add = (l) => { if (l.subject) m.set(classKey(l), { grade: l.grade, cls: l.cls, subject: l.subject }); };
  for (const ls of S.tt.values()) ls.forEach(add);
  S.extras.forEach(add); S.logs.forEach(add);
  return [...m.values()].sort((a, b) => bySubject(a, b) || a.grade - b.grade || a.cls - b.cls);
}
const ord = (l) => l.date + String(l.period).padStart(2, '0');
const logsOf = (k) => [...S.logs.values()].filter((l) => classKey(l) === k).sort((a, b) => ord(b).localeCompare(ord(a)));
// kaká(kakainfo.com 수업 플랫폼) 과목의 차시 = 진도 계획(§8.25). 만든 사람(오범석) 계정만 — 관리자 규칙으로만 읽힌다.
// 차시 번호는 '단원-차시'(예: 2-1) — ohweb/public/k/k.js orderLessons 와 같은 방식.
let kakaLessonsUnsub = null;
function watchKaka() {
  S.unsub.push(onSnapshot(query(collection(db, 'courses'), where('status', '==', 'active')), (snap) => {
    S.kaka.courses = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const ids = S.kaka.courses.filter((c) => c.schoolName === S.profile?.schoolName).map((c) => c.id).slice(0, 30);
    kakaLessonsUnsub?.(); kakaLessonsUnsub = null;
    if (!ids.length) { S.kaka.lessons = []; return renderAll(); }
    kakaLessonsUnsub = onSnapshot(query(collection(db, 'course_lessons'), where('courseId', 'in', ids)), (ls) => {
      S.kaka.lessons = ls.docs.map((d) => ({ id: d.id, ...d.data() })); renderAll();
    }, () => {});
  }, () => {}));
  S.unsub.push(() => { kakaLessonsUnsub?.(); kakaLessonsUnsub = null; });
}
const nvGC = (v) => String(v ?? '').replace(/학년|반/g, '').trim();
function kakaPlan(grade) {
  const c = S.kaka.courses.filter((x) => x.schoolName === S.profile?.schoolName && nvGC(x.grade) === String(grade))
    .sort((a, b) => (b.year - a.year) || (b.semester - a.semester))[0];
  if (!c) return null;
  const uIdx = Object.fromEntries((c.units || []).map((u, i) => [u.id, i]));
  const seen = {};
  const items = S.kaka.lessons.filter((l) => l.courseId === c.id)
    .sort((a, b) => ((uIdx[a.unitId] ?? 1e9) - (uIdx[b.unitId] ?? 1e9)) || ((a.order || 0) - (b.order || 0)))
    .map((l) => {
      const u = uIdx[l.unitId]; seen[u] = (seen[u] || 0) + 1;
      return { id: 'k:' + l.id, unit: c.units?.[u]?.name || '', title: `${u == null ? '' : u + 1}-${seen[u]} ${l.name}`, kaka: true, openTo: l.openTo || [] };
    });
  return items.length ? { course: c, items } : null;
}
// 진도 계획 = kaká 차시(있으면 먼저) + 여기서 만든 계획표. 계획 화면에서 고치는 것은 여기서 만든 계획표뿐(S.plans).
const planOf = (grade, subject) => {
  const own = S.plans.get(planId(grade, subject)), k = S.admin ? kakaPlan(grade) : null;
  if (!k) return own;
  return { ...(own || {}), kaka: k.course, items: [...k.items, ...(own?.items || [])] };
};

// 반의 진도 = 계획표에서 기록된 가장 뒤 차시
function progressOf(k, grade, subject) {
  const plan = planOf(grade, subject);
  if (!plan?.items?.length) return null;
  const done = new Map();
  for (const l of S.logs.values()) if (classKey(l) === k && l.planItem && l.status !== 'cancel') {
    const prev = done.get(l.planItem);
    if (!prev || l.date < prev) done.set(l.planItem, l.date);
  }
  let last = -1;
  plan.items.forEach((it, i) => { if (done.has(it.id)) last = i; });
  // kaká 차시를 아직 한 번도 일지에 안 골랐으면: kaká 에서 그 반에 마지막으로 연 차시를 '다음'으로 권한다
  if (last < 0 && plan.kaka) {
    const cls = k.split('|')[0].split('-')[1];
    const open = plan.items.findLastIndex((it) => it.kaka && it.openTo.includes(cls));
    if (open >= 0) return { plan, done, last, next: plan.items[open] };
  }
  return { plan, done, last, next: plan.items[last + 1] || null };
}

/* ───────── 메뉴·화면 이동 ───────── */
const MENU = [
  ['수업', [['today', '오늘 수업', 'sun'], ['week', '시간표', 'calendar'], ['class', '학급·교사 시간표', 'people'], ['progress', '반별 진도', 'chart']]],
  ['관리', [['plan', '진도 계획', 'list'], ['export', '내보내기', 'download'], ['settings', '설정', 'gear'], ['admin', '승인 관리', 'check', true]]],
];
// 폰 하단 탭: 시간표가 맨 앞(처음 열면 시간표). 진도 계획·내보내기는 설정의 바로가기에서도 열 수 있다
const TABS = [['week', '시간표', 'calendar'], ['today', '오늘', 'sun'], ['progress', '진도', 'chart'], ['class', '학급', 'people'], ['settings', '설정', 'gear']];
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4 19.5h16"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.3 14H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9 4.6V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3Z"/>',
  check: '<circle cx="12" cy="12" r="8.5"/><path d="m8 12.2 2.7 2.7L16.2 9"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M14.8 19c.2-2.3 1.9-4 3.9-4.3"/>',
  clipboard: '<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3.3" width="6" height="3.2" rx="1"/><path d="M8 12h8M8 16h6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  doc: '<path d="M7 3.5h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M14 3.5V8h4M8.5 13h7M8.5 16.5H13"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21h4"/>',
  chat: '<path d="M4 5.5h16a1 1 0 0 1 1 1V16a1 1 0 0 1-1 1H9l-4.5 4V17H4a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1Z"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
  text: '<path d="M4 19 9.5 5 15 19M6 14h7M16.5 19l2.5-6 2.5 6M17.4 17h3.2"/>',
  ig: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.6" cy="7.4" r=".6"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
  shield: '<path d="M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
};
const icon = (n, s) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
// 카드 머리글: 아이콘 + 제목 + 한 줄 설명 (+ 오른쪽 버튼) — 상자마다 역할이 보이게
const ch = (ic, title, desc = '', right = '') => `<h2><span class="icon">${icon(ic, 17)}</span><span class="ttl">${title}${desc ? `<small>${desc}</small>` : ''}</span>${right ? `<span class="right">${right}</span>` : ''}</h2>`;
function fillIcons() { document.querySelectorAll('[data-ic]').forEach((el) => { el.innerHTML = icon(el.dataset.ic, 17); }); }
// 저작권·문의 푸터: 문구는 저작권만, 인스타·메일·피드백은 아이콘만(이름은 aria-label·title)
function fillCredit() {
  document.querySelectorAll('.credit-slot').forEach((el) => {
    el.innerHTML = `<div>© ${new Date().getFullYear()} 관산중학교 오범석 · 수업일지</div><div class="links">
      <a href="https://instagram.com/nosuk.beom" target="_blank" rel="noopener" aria-label="인스타그램 @nosuk.beom" title="인스타그램 @nosuk.beom">${icon('ig', 18)}</a>
      <a href="mailto:qjatjr7575@gmail.com" aria-label="메일 qjatjr7575@gmail.com" title="메일 qjatjr7575@gmail.com">${icon('mail', 18)}</a>
      <a href="privacy.html" target="_blank" rel="noopener" aria-label="개인정보 처리방침" title="개인정보 처리방침">${icon('shield', 18)}</a>
      ${el.dataset.fb ? `<button type="button" class="link-btn" data-act="feedback" aria-label="피드백 남기기" title="피드백 남기기">${icon('chat', 18)}</button>` : ''}</div>`;
  });
}
function buildMenu() {
  const pending = S.users.filter((u) => u.status === 'pending').length;
  $('sideMenu').innerHTML = MENU.map(([head, items]) => `<div class="side-head">${head}</div>` + items.map(([id, label, ic, adminOnly]) =>
    `<button type="button" class="side-item${adminOnly ? ' admin-only' : ''}" data-go="${id}">${icon(ic, 18)}${label}${id === 'admin' && (pending || S.sync?.warn) ? ` <span class="badge off" style="margin-left:auto">${pending || '!'}</span>` : ''}</button>`).join('')).join('');
  // 출석 관리(별도 사이트)는 설정 앞에 외부 링크 탭으로 — 누르면 새 창(홈 화면 앱에서는 Safari 시트)으로 열린다
  const tab = ([id, label, ic]) => `<button type="button" class="tab" data-go="${id}">${icon(ic, 22)}${label}</button>`;
  $('tabbar').innerHTML = TABS.slice(0, -1).map(tab).join('')
    + `<a class="tab" href="${ATTEND_URL}" target="_blank" rel="noopener">${icon('check', 22)}출석</a>` + tab(TABS.at(-1));
  $('sideMenu').insertAdjacentHTML('beforeend', `<div class="side-head">연결</div><a class="side-item" href="${ATTEND_URL}" target="_blank" rel="noopener">${icon('check', 18)}출석 관리<span class="ext">↗</span></a>`);
  document.querySelectorAll('.admin-link').forEach((el) => el.classList.toggle('hidden', !S.admin));
  markMenu();
}
function markMenu() {
  document.querySelectorAll('[data-go].side-item, [data-go].tab').forEach((b) => b.classList.toggle('on', b.dataset.go === S.view || (b.classList.contains('tab') && b.dataset.go === 'progress' && S.view === 'plan')));
  document.querySelectorAll('[data-pp-seg] button').forEach((b) => b.classList.toggle('on', b.dataset.pp === S.view)); // 진도 현황 | 진도 계획
}
function go(view, replace) {
  if (!$('sec-' + view) || (view === 'admin' && !S.admin)) view = defaultView();
  if (view === 'class' && S.view !== 'class') { S.cls = null; S.clsMode = 'class'; } // 탭을 열면 내 학급이 제일 먼저
  S.view = view;
  document.querySelectorAll('.section').forEach((s) => s.classList.toggle('active', s.id === 'sec-' + view));
  const title = { today: '오늘 수업', week: '시간표', class: '학급·교사 시간표', progress: '반별 진도', plan: '진도 계획', export: '내보내기', settings: '설정', admin: '승인 관리' }[view];
  $('navTitle').textContent = title;
  if (replace) history.replaceState(null, '', '#' + view); else history.pushState(null, '', '#' + view);
  markMenu();
  renderView();
  window.scrollTo(0, 0);
  track(view);
}
window.addEventListener('popstate', () => { if (!$('app').classList.contains('hidden')) go(location.hash.slice(1) || defaultView(), true); });

function renderAll() { if ($('app').classList.contains('hidden')) return; buildMenu(); renderView(); relocateLogs(); }

// 시간표가 바뀌어 미리 써 둔 일지가 시간표에 없는 칸에 남으면(그 칸이 다른 반 수업이 되면 한 칸에 둘이 겹쳐 화면이 깨졌다)
// 그 반·과목의 다음 수업(일지 없는 칸)으로 옮긴다. 오늘 이후 일지만, 컴시간에서 새로 받은 주만 믿는다(기기 보관본·저장본·대체 시간표는 안 씀).
const moving = new Set();
let relocating = false;
const freshWeek = (w) => !!w && !w.arch && S.tt.has(w.r) && !S.stale.has(w.r) && !S.ttStale && !S.fallbackFrom;
const after = (x, l) => x.date > l.date || (x.date === l.date && x.period > l.period);
async function relocateLogs() {
  if (relocating || !S.live || !S.weeks.length) return;
  relocating = true;
  try {
    const today = todayISO();
    for (const l of [...S.logs.values()]) {
      if (moving.has(l.id) || !l.date || l.date < today || !l.period) continue;
      const w = weekOf(l.date); if (!freshWeek(w)) continue;
      const here = S.tt.get(w.r).some((x) => logId(x) === l.id) || [...S.extras.values()].some((x) => logId(x) === l.id);
      if (here) continue;
      const next = S.weeks.filter(freshWeek).flatMap((x) => S.tt.get(x.r))
        .filter((x) => String(x.grade) === String(l.grade) && String(x.cls) === String(l.cls) && x.subject === l.subject && after(x, l) && !S.logs.has(logId(x)))
        .sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period)[0];
      if (!next) { // 다음 주를 아직 안 받았으면 받아 보고 다시
        const nw = S.weeks.find((x) => !x.arch && w.start && x.start > w.start && needWeek(x));
        if (nw) loadWeek(nw.r).then(renderAll).catch(() => {});
        continue;
      }
      moving.add(l.id);
      await sdkReady;
      const from = doc(sub('logs'), l.id), to = doc(sub('logs'), logId(next));
      try {
        // 폰·PC 가 함께 열려 있거나 새로고침 도중이어도 한 번만 옮기도록: 서버에서 원래 일지가 아직 있고 갈 칸이 비어 있을 때만
        const done = await runTransaction(db, async (tx) => {
          const [a, b] = [await tx.get(from), await tx.get(to)];
          if (!a.exists() || b.exists()) return false;
          tx.set(to, { ...a.data(), date: next.date, period: next.period, movedFrom: l.id, updatedAt: serverTimestamp() });
          tx.delete(from);
          return true;
        });
        if (!done) { moving.delete(l.id); continue; }
        toast(`시간표가 바뀌어 ${md(l.date)} ${l.period}교시 ${classLabel(l)} 일지를 ${md(next.date)} ${next.period}교시로 옮겼어요`);
      } catch (e) { moving.delete(l.id); console.warn('일지 옮기기 실패', e); }
    }
  } finally { relocating = false; }
}
function renderView() {
  ({ today: renderToday, week: renderWeek, class: renderClass, progress: renderProgress, plan: renderPlan, export: renderExport, settings: renderSettings, admin: renderAdmin })[S.view]?.();
}

/* ───────── 오늘 ───────── */
async function renderToday() {
  const date = S.date;
  $('todayDate').value = date;
  $('todayTitle').textContent = date === todayISO() ? '오늘 수업' : `${dateLabel(date)} 수업`;
  $('navTitle').textContent = $('todayTitle').textContent; // 폰에서는 상단 가운데 제목이 이 화면의 제목
  const w = weekOf(date);
  if (needWeek(w)) {
    $('todayList').innerHTML = '<div class="spinner"></div>';
    try { await loadWeek(w.r); } catch (e) { toast(ttError(e)); }
    if (S.date === date && S.view === 'today') renderToday();
    return;
  }
  renderTodaySide();
  const slots = slotsFor(date);
  const written = slots.filter((s) => S.logs.has(logId(s))).length;
  $('todayCount').textContent = slots.length ? `수업 ${slots.length} · 작성 ${written}` : '수업';
  $('todayNote').innerHTML = S.fallbackFrom ? fallbackNote() : !S.weeks.length ? ''
    : !w ? '<p class="muted small" style="margin-bottom:8px">컴시간에 이 날짜 시간표가 없어요(컴시간은 이번 주·다음 주 정도만 보여줘요). 기록한 수업과 직접 추가한 수업만 보여요.</p>' : '';
  if (!slots.length) {
    $('todayList').innerHTML = `<div class="empty-state">${[0, 6].includes(dow(date)) ? '주말이에요.' : '수업이 없어요.'}</div>`;
    return;
  }
  const nowP = date === todayISO() ? currentPeriod() : 0;
  $('todayList').innerHTML = slots.map((s, i) => {
    const log = S.logs.get(logId(s));
    const prog = progressOf(classKey(s), s.grade, s.subject);
    const what = log ? [planTitle(log), log.content].filter(Boolean).join(' · ') || '작성함'
      : prog?.next ? `다음 차시: ${prog.next.title}` : '아직 안 썼어요';
    return `<div class="lesson ${s.period === nowP ? 'now' : ''}" style="${tone(s)}" data-slot="${i}" role="button" tabindex="0">
      <div class="per"><b>${s.period}</b><small>${esc(timeOf(s.period))}</small></div>
      <div style="min-width:0">
        <div class="who">${esc(classLabel(s))} <span class="subj">${esc(s.subject)}</span>
          ${s.period === nowP ? '<span class="badge now-badge">지금</span>' : ''}${s.changed ? '<span class="badge warn">변경</span>' : ''}${s.src === 'extra' ? `<span class="badge on">${KIND[s.kind] || '추가'}</span>` : ''}
          ${log && log.status !== 'normal' ? `<span class="badge muted">${STATUS[log.status]}</span>` : ''}${s.room ? `<span class="muted small">${esc(s.room)}</span>` : ''}</div>
        <div class="what ${log ? 'has' : ''}">${esc(what)}</div>
      </div>
      <div>${log ? '<span class="badge ok">작성</span>' : '<span class="badge muted">미작성</span>'}</div>
    </div>`;
  }).join('');
  $('todayList').querySelectorAll('.lesson').forEach((el) => (el.onclick = () => openLog(slots[el.dataset.slot])));
}
// 이번 주(오늘까지) 아직 안 쓴 수업 + 반마다 지금 진도
function renderTodaySide() {
  const today = todayISO();
  const w = weekOf(today);
  const back = [];
  if (w && S.tt.has(w.r)) for (let d = 0; d < 5; d++) {
    const date = addDays(w.start, d);
    if (date > today) break;
    back.push(...slotsFor(date).filter((s) => !S.logs.has(logId(s))));
  }
  $('backlogCount').textContent = back.length ? `${back.length}건` : '';
  $('todayBacklog').innerHTML = back.length
    ? '<div class="mini-list">' + back.map((s, i) => `<button type="button" class="mini-item" data-b="${i}"><b>${esc(classLabel(s))}</b><span class="grow">${esc(s.subject)}</span><small>${dateLabel(s.date)} ${s.period}교시</small></button>`).join('') + '</div>'
    : `<p class="muted small">${w ? '이번 주 수업 일지를 모두 썼어요.' : '시간표를 불러오는 중이에요.'}</p>`;
  $('todayBacklog').querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => openLog(back[b.dataset.b])));
  const mine = myClasses();
  $('todayProg').innerHTML = mine.length ? '<div class="mini-list">' + mine.map((c) => {
    const k = classKey(c);
    const prog = progressOf(k, c.grade, c.subject);
    const last = logsOf(k).find((l) => l.status !== 'cancel');
    const now = prog ? (prog.last >= 0 ? `${prog.plan.items[prog.last].title} (${prog.last + 1}/${prog.plan.items.length})` : '시작 전') : last ? planTitle(last) || last.content || '기록 있음' : '기록 없음';
    return `<button type="button" class="mini-item" data-k="${esc(k)}"><b>${esc(classLabel(c))}</b><span class="grow">${esc(now)}</span><small>${esc(c.subject)}</small></button>`;
  }).join('') + '</div>' + (S.live && !planDocs().length && myClasses().some((c) => !noPlan(c.subject)) ? '<button type="button" class="btn sm" data-go="plan" style="margin-top:12px">진도 계획 만들기</button>' : '') : '<p class="muted small">맡은 반이 아직 없어요.</p>';
  $('todayProg').querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { S.progressKey = b.dataset.k; go('progress'); }));
}
// 진도 표시: 직접 적은(또는 목록에서 고른) 글자가 먼저, 없으면 계획표의 차시 이름
function planTitle(log) {
  if (log.unit) return log.unit;
  if (!log.planItem) return '';
  return planOf(log.grade, log.subject)?.items?.find((x) => x.id === log.planItem)?.title || '';
}
// 지금이 몇 교시인지(교시별 시작 시각에서 50분)
function currentPeriod() {
  const d = new Date(); const now = d.getHours() * 60 + d.getMinutes();
  for (let p = 1; p <= S.times.length; p++) {
    const m = timeOf(p).match(/(\d+):(\d+)/); if (!m) continue;
    const st = Number(m[1]) * 60 + Number(m[2]);
    if (now >= st && now < st + 50) return p;
  }
  return 0;
}
$('todayList').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('lesson')) { e.preventDefault(); e.target.click(); } });
$('todayDate').onchange = (e) => { if (e.target.value) { S.date = e.target.value; renderToday(); } };

/* ───────── 주간 ───────── */
// 주 선택(내 시간표·학급 시간표가 같은 주를 본다): 이전·다음 버튼과 목록
function syncWeekControls() {
  // 폰에서 잘리지 않게 "10/26 ~ 10/31" 짧은 모양으로
  const opts = S.weeks.map((w) => `<option value="${w.r}">${w.start ? `${md(w.start)} ~ ${md(addDays(w.start, 5))}` : esc(w.label)}${w.r === S.curWeek ? ' · 이번 주' : ''}${w.arch ? ' · 저장본' : ''}</option>`).join('');
  for (const id of ['weekSel', 'clsWeekSel']) { $(id).innerHTML = opts; if (S.week != null) $(id).value = S.week; }
  const i = S.weeks.findIndex((w) => w.r === S.week);
  document.querySelectorAll('[data-act="wk"]').forEach((b) => {
    const n = Number(b.dataset.n);
    b.disabled = n === -1 ? i <= 0 : n === 1 ? i < 0 || i >= S.weeks.length - 1 : S.week === S.curWeek;
  });
}
async function renderWeek() {
  syncWeekControls();
  if (!S.weeks.length) { $('weekGrid').innerHTML = '<div class="spinner"></div>'; return; }
  const w = S.weeks.find((x) => x.r === S.week) || S.weeks.find((x) => x.r === S.curWeek) || S.weeks.find((x) => !x.arch) || S.weeks[0];
  if (needWeek(w)) {
    $('weekGrid').innerHTML = '<div class="spinner"></div>';
    try { await loadWeek(w.r); } catch (e) { toast(ttError(e)); }
    if (S.view === 'week') renderWeek();
    return;
  }
  const slots = [];
  for (let d = 0; d < 5; d++) slots.push(...slotsFor(addDays(w.start, d)));
  $('weekGrid').innerHTML = fallbackNote() + weekTable(slots, w.start);
  $('weekGrid').querySelectorAll('.slot').forEach((b) => (b.onclick = () => openLog(slots[b.dataset.i])));
}
for (const id of ['weekSel', 'clsWeekSel']) $(id).onchange = (e) => { S.week = Number(e.target.value); renderView(); };

// 요일×교시 표. preview: 가입 화면 미리보기(누를 수 없음). cell: 칸 모양을 바꿀 때(학급 시간표)
function weekTable(slots, start, { preview, cell } = {}) {
  const maxP = Math.max(6, ...slots.map((s) => s.period), S.times.length ? Math.min(S.times.length, 7) : 0);
  const today = todayISO();
  let h = '<table class="week-grid"><tr><th></th>';
  for (let d = 0; d < 5; d++) {
    const date = start ? addDays(start, d) : null;
    h += `<th class="${date === today ? 'today' : ''}">${DAYS[d + 1]}${date ? `<small>${md(date)}</small>` : ''}</th>`;
  }
  h += '</tr>';
  for (let p = 1; p <= maxP; p++) {
    h += `<tr><td class="per">${p}<small>${esc(timeOf(p))}</small></td>`;
    for (let d = 1; d <= 5; d++) {
      const date = start ? addDays(start, d - 1) : null;
      const here = slots.map((s, i) => [s, i]).filter(([s]) => s.period === p && (date ? s.date === date : s.day === d));
      h += `<td class="${date && date === today ? 'tdy' : ''}">` + here.map(([s, i]) => cell ? cell(s, i) : ownCell(s, i, preview)).join('') + '</td>';
    }
    h += '</tr>';
  }
  return h + '</table>';
}
function ownCell(s, i, preview) {
  const log = preview ? null : S.logs.get(logId(s));
  const cls = ['slot', log ? 'done' : '', s.changed ? 'chg' : '', s.src === 'extra' ? 'extra' : '', log?.status === 'cancel' ? 'off' : ''].join(' ');
  const note = log ? planTitle(log) || log.content || '' : '';
  return `<button type="button" class="${cls}" data-i="${i}" style="${tone(s)}${preview ? ';cursor:default' : ''}" ${preview ? 'disabled' : ''}><b>${esc(classLabel(s))}</b><small>${esc(s.subject)}</small>${note ? `<i>${esc(note)}</i>` : ''}</button>`;
}

/* ───────── 학급·교사 시간표(보기 전용) ───────── */
// 학급별: 담임이 반 시간표를 확인 / 교사별: 다른 선생님 수업 확인. 칸은 div 라서 눌러도 일지가 열리지 않는다(일지는 내 수업만).
const tLabel = (t) => `${t.name}${t.subjects?.length ? ` · ${t.subjects.join('·')}` : ''}`;
async function renderClass() {
  syncWeekControls();
  const cc = S.classCount;
  if (!cc.length || !S.weeks.length) { $('clsGrid').innerHTML = '<div class="spinner"></div>'; return; }
  const teacherMode = S.clsMode === 'teacher';
  $('clsMode').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === (teacherMode ? 'teacher' : 'class')));
  for (const id of ['clsGrade', 'clsNum']) $(id).classList.toggle('hidden', teacherMode);
  $('clsTeacher').classList.toggle('hidden', !teacherMode);
  const w = S.weeks.find((x) => x.r === S.week) || S.weeks.find((x) => x.r === S.curWeek) || S.weeks.find((x) => !x.arch) || S.weeks[0];
  if (w.arch) { $('clsGrid').innerHTML = '<div class="card"><div class="empty-state">지난 주 저장본에는 내 시간표만 있어요.<br>학급·교사 시간표는 컴시간이 주는 주(이번 주부터)만 볼 수 있어요.</div></div>'; return; }
  let key, qs, title, badge = '', sub;
  if (teacherMode) {
    if (!S.teachers.length) { $('clsGrid').innerHTML = '<div class="spinner"></div>'; return; }
    if (!S.tchr || !S.teachers.some((t) => t.id === S.tchr)) S.tchr = (S.teachers.find((t) => t.id !== S.profile.teacherId) || S.teachers[0]).id;
    $('clsTeacher').innerHTML = S.teachers.map((t) => `<option value="${t.id}">${esc(tLabel(t))}${t.id === S.profile.teacherId ? ' (나)' : ''}</option>`).join('');
    $('clsTeacher').value = S.tchr;
    const t = S.teachers.find((x) => x.id === S.tchr);
    title = `${t.name} 선생님 시간표`; sub = `${t.subjects.join('·') || '담당 과목 없음'} · 반·과목 (컴시간 기준)`;
    badge = t.id === S.profile.teacherId ? '<span class="badge on">나 · 일지는 ‘시간표’에서</span>' : '<span class="badge muted">보기 전용</span>';
    key = `${w.r}|t${t.id}`; qs = `code=${S.profile.schoolCode}&week=${w.r}&teacher=${t.id}`;
  } else {
    if (!S.cls) {
      const hr = myHomeroom(), mine = myClasses()[0];
      S.cls = hr ? { grade: hr.grade, cls: hr.cls } : mine ? { grade: mine.grade, cls: mine.cls } : { grade: 1, cls: 1 };
    }
    const grades = []; for (let g = 1; g < cc.length; g++) if (cc[g] > 0) grades.push(g);
    if (!grades.includes(S.cls.grade)) S.cls = { grade: grades[0] || 1, cls: 1 };
    S.cls.cls = Math.min(Math.max(S.cls.cls, 1), cc[S.cls.grade] || 1);
    $('clsGrade').innerHTML = grades.map((g) => `<option value="${g}">${g}학년</option>`).join('');
    $('clsGrade').value = S.cls.grade;
    $('clsNum').innerHTML = Array.from({ length: cc[S.cls.grade] || 1 }, (_, i) => `<option value="${i + 1}">${i + 1}반</option>`).join('');
    $('clsNum').value = S.cls.cls;
    const { grade, cls } = S.cls;
    title = `${grade}학년 ${cls}반 시간표`; sub = '과목 · 선생님 (컴시간 기준)';
    const hr = myHomeroom();
    badge = hr && hr.grade === grade && hr.cls === cls ? '<span class="badge on">내 학급</span>' : '<button type="button" class="btn sm" data-act="set-homeroom">내 학급으로 설정</button>';
    key = `${w.r}|${grade}-${cls}`; qs = `code=${S.profile.schoolCode}&week=${w.r}&grade=${grade}&class=${cls}`;
  }
  $('clsTitle').textContent = title; $('clsSub').textContent = sub; $('clsBadge').innerHTML = badge;
  if (!S.clsTT.has(key)) {
    $('clsGrid').innerHTML = '<div class="spinner"></div>';
    try {
      const d = await api(qs);
      S.clsTT.set(key, (teacherMode ? d.lessons : d.classLessons) || []);
    } catch (e) { $('clsGrid').innerHTML = `<div class="empty-state">불러오지 못했어요: ${esc(e.message)}</div>`; return; }
    if (S.view === 'class') renderClass();
    return;
  }
  const lessons = S.clsTT.get(key);
  $('clsGrid').innerHTML = lessons.length ? weekTable(lessons, w.start, {
    cell: teacherMode
      ? (l) => `<div class="slot ro ${l.changed ? 'chg' : ''}" style="--gh:${GRADE_HUE[l.grade] ?? 268};--sh:${subjectHue(l.subjectName)}"><b>${l.grade}-${l.class}</b><small>${esc(l.subjectName)}${l.room ? ` · ${esc(l.room)}` : ''}</small></div>`
      : (l) => `<div class="slot ro bysubj ${l.changed ? 'chg' : ''} ${l.teacher === S.profile.teacherId ? 'mine' : ''}" style="--gh:${subjectHue(l.subjectName)};--sh:${subjectHue(l.subjectName)}"><b>${esc(l.subjectName)}</b><small>${esc(l.teacherName)}${l.room ? ` · ${esc(l.room)}` : ''}</small></div>`,
  }) : '<div class="empty-state">이 주에는 수업이 없어요.</div>';
}
$('clsGrade').onchange = (e) => { S.cls = { grade: Number(e.target.value), cls: 1 }; renderClass(); };
$('clsNum').onchange = (e) => { S.cls = { ...S.cls, cls: Number(e.target.value) }; renderClass(); };
$('clsTeacher').onchange = (e) => { S.tchr = Number(e.target.value); renderClass(); };
$('clsMode').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.clsMode = b.dataset.v; renderClass(); };

/* ───────── 일지 쓰기 ───────── */
// 진도는 '직접 적기'가 기본. ▾ 를 누르면 계획표·이전에 쓴 진도에서 골라 채운다.
let LM = null;        // 지금 열린 칸
let LM_SNAP = '';     // 열었을 때 입력 상태(닫을 때 바뀌었는지 확인)
let LM_PICK = null;   // 목록에서 고른 계획 차시 { id, title } — 글자를 안 고쳤을 때만 계획표와 연결
let LM_NEXT = null;   // 같은 날 다음 미작성 수업
const lmState = () => JSON.stringify([segVal('lmStatus'), $('lmUnit').value, $('lmContent').value, $('lmHomework').value, $('lmNote').value]);

function openLog(slot) {
  if (!S.live) { toast('일지를 불러오는 중이에요. 잠시만요'); return; }
  LM = slot;
  const id = logId(slot);
  const log = S.logs.get(id);
  const k = classKey(slot);
  closeCombos();
  $('lmTitle').textContent = `${classLabel(slot)} · ${slot.subject}`;
  $('lmSub').textContent = `${dateLabel(slot.date)} ${slot.period}교시${timeOf(slot.period) ? ` (${timeOf(slot.period)})` : ''}${slot.changed ? ' · 변경된 수업' : ''}${slot.src === 'extra' ? ` · ${KIND[slot.kind] || '직접 추가'}` : ''}`;
  // 같은 반 바로 전 기록
  const prev = logsOf(k).find((l) => l.id !== id && ord(l) < ord(slot));
  $('lmPrev').innerHTML = prev
    ? `<div class="inset" style="margin-bottom:14px"><div class="muted small" style="font-weight:700">지난 수업 · ${dateLabel(prev.date)} ${prev.period}교시</div>
       <div style="font-weight:700;margin-top:2px">${esc(planTitle(prev) || '(진도 미기록)')}</div>${prev.content ? `<div class="small" style="white-space:pre-wrap;margin-top:2px">${esc(prev.content)}</div>` : ''}${prev.homework ? `<div class="muted small" style="margin-top:2px">과제: ${esc(prev.homework)}</div>` : ''}</div>`
    : '';
  setSeg('lmStatus', log?.status || (slot.src === 'extra' && slot.kind === 'makeup' ? 'makeup' : 'normal'));
  $('lmUnit').value = log ? planTitle(log) : '';
  LM_PICK = log?.planItem ? { id: log.planItem, title: planTitle(log) } : null;
  $('lmContent').value = log?.content || '';
  $('lmHomework').value = log?.homework || '';
  $('lmNote').value = log?.note || '';
  updateSuggest();
  const day = slotsFor(slot.date);
  LM_NEXT = day.slice(day.findIndex((x) => logId(x) === id) + 1).find((x) => !S.logs.has(logId(x))) || null;
  $('lmSaveNext').classList.toggle('hidden', !LM_NEXT);
  $('lmDelete').classList.toggle('hidden', !log && slot.src !== 'extra');
  $('lmDelete').textContent = log ? '일지 삭제' : '추가한 수업 삭제';
  $('logModal').classList.add('show');
  LM_SNAP = lmState();
}
// 비어 있고 계획표가 있으면 '다음 차시' 한 줄만 작게 권한다(누를 때만 채움)
function updateSuggest() {
  const el = $('lmSuggest');
  const prog = LM && progressOf(classKey(LM), LM.grade, LM.subject);
  if (prog?.next && !$('lmUnit').value.trim()) {
    el.innerHTML = `<button type="button" class="suggest">다음 차시 · <span>${esc(prog.next.title)}</span></button>`;
    el.firstChild.onclick = () => { $('lmUnit').value = prog.next.title; LM_PICK = { id: prog.next.id, title: prog.next.title }; updateSuggest(); };
  } else el.innerHTML = '';
}
$('lmUnit').addEventListener('input', updateSuggest);

function closeCombos() { document.querySelectorAll('.combo-menu').forEach((m) => m.classList.add('hidden')); }
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.combo')) closeCombos(); });
function toggleCombo(menuId, html) {
  const m = $(menuId);
  const willOpen = m.classList.contains('hidden');
  closeCombos();
  if (!willOpen) return;
  m.innerHTML = html; m.classList.remove('hidden');
  m.scrollIntoView({ block: 'nearest' });
}
// 진도 목록: ① 계획표(다음 차시 강조·한 날짜 표시) ② 이 학년·과목에서 이전에 쓴 진도
function unitMenuHtml(slot) {
  const k = classKey(slot);
  const plan = planOf(slot.grade, slot.subject);
  const prog = progressOf(k, slot.grade, slot.subject);
  let h = '';
  if (plan?.items?.length) {
    let unit = null, src = null;
    for (const it of plan.items) {
      if (!!it.kaka !== src) { src = !!it.kaka; unit = null; h += `<div class="combo-sec">${src ? `kaká 차시에서 고르기 · ${esc(plan.kaka?.name || '')}` : '진도 계획표에서 고르기'}</div>`; }
      if (it.unit !== unit) { unit = it.unit; h += `<div class="combo-grp">${esc(unit || '단원 없음')}</div>`; }
      const d = prog?.done.get(it.id), isNext = prog?.next?.id === it.id;
      h += `<button type="button" class="combo-opt ${isNext ? 'next' : ''} ${d ? 'done' : ''}" data-plan="${esc(it.id)}" data-text="${esc(it.title)}"><span class="tx">${esc(it.title)}</span><small>${isNext ? '다음 차시' : d ? `✓ ${md(d)}` : ''}</small></button>`;
    }
  }
  const seen = new Set(), prev = [];
  for (const l of [...S.logs.values()].filter((x) => x.grade === slot.grade && x.subject === slot.subject && x.id !== logId(slot)).sort((a, b) => ord(b).localeCompare(ord(a)))) {
    const t = planTitle(l);
    if (!t || seen.has(t)) continue;
    seen.add(t); prev.push({ t, plan: l.planItem || '', from: `${classLabel(l)} · ${md(l.date)}` });
    if (prev.length >= 10) break;
  }
  if (prev.length) {
    h += '<div class="combo-sec">이전에 쓴 진도</div>';
    for (const p of prev) h += `<button type="button" class="combo-opt" data-plan="${esc(p.plan)}" data-text="${esc(p.t)}"><span class="tx">${esc(p.t)}</span><small>${esc(p.from)}</small></button>`;
  }
  const hasPlan = !!S.plans.get(planId(slot.grade, slot.subject))?.items?.length;
  if (noPlan(slot.subject) && !hasPlan) return h || '<div class="combo-empty">직접 적으면 다음부터 여기에 나타나요.</div>';
  return (h || '<div class="combo-empty">아직 고를 항목이 없어요. 직접 적으면 다음부터 여기에 나타나요.</div>')
    + `<button type="button" class="combo-opt go-plan" data-go-plan="1"><span class="tx">${slot.grade}학년 ${esc(slot.subject)} 진도 계획 ${hasPlan ? '고치기' : '만들기'} →</span></button>`;
}
function contentMenuHtml(slot) {
  const k = classKey(slot);
  const seen = new Set(), rows = [];
  const logs = [...S.logs.values()].filter((x) => x.grade === slot.grade && x.subject === slot.subject && x.id !== logId(slot) && x.content)
    .sort((a, b) => (classKey(b) === k) - (classKey(a) === k) || ord(b).localeCompare(ord(a)));
  for (const l of logs) { if (seen.has(l.content)) continue; seen.add(l.content); rows.push(l); if (rows.length >= 8) break; }
  return rows.length
    ? '<div class="combo-sec">이전에 쓴 수업 내용</div>' + rows.map((l) => `<button type="button" class="combo-opt" data-text="${esc(l.content)}"><span class="tx">${esc(l.content)}</span><small>${esc(classLabel(l))} · ${md(l.date)}</small></button>`).join('')
    : '<div class="combo-empty">이 학년·과목에서 쓴 수업 내용이 아직 없어요.</div>';
}
$('lmUnitBtn').onclick = () => toggleCombo('lmUnitMenu', unitMenuHtml(LM));
$('lmContentBtn').onclick = () => toggleCombo('lmContentMenu', contentMenuHtml(LM));
$('lmUnitMenu').onclick = async (e) => {
  const b = e.target.closest('.combo-opt'); if (!b) return;
  if (b.dataset.goPlan) { // 일지 화면에서 바로 이 학년·과목의 계획 화면으로
    const key = planId(LM.grade, LM.subject);
    await tryCloseLog();
    if (!LM) { S.planKey = key; go('plan'); }
    return;
  }
  $('lmUnit').value = b.dataset.text; LM_PICK = b.dataset.plan ? { id: b.dataset.plan, title: b.dataset.text } : null;
  closeCombos(); updateSuggest();
};
$('lmContentMenu').onclick = (e) => {
  const b = e.target.closest('.combo-opt'); if (!b) return;
  const cur = $('lmContent').value.trim();
  $('lmContent').value = cur ? `${cur}\n${b.dataset.text}` : b.dataset.text;
  closeCombos();
};

function setSeg(id, v) { $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); }
const segVal = (id) => $(id).querySelector('button.on')?.dataset.v;
for (const id of ['lmStatus', 'exKind', 'fbKind']) $(id).onclick = (e) => { const b = e.target.closest('button'); if (b) setSeg(id, b.dataset.v); };
const closeLog = () => { $('logModal').classList.remove('show'); closeCombos(); LM = null; };
// 쓰던 내용이 있으면 닫기 전에 한 번 묻는다(실수로 바깥을 눌러도 안 날아가게)
async function tryCloseLog() {
  if (LM && lmState() !== LM_SNAP && !(await ask('저장하지 않고 닫을까요?', '쓰던 내용이 사라져요.', '닫기'))) return;
  closeLog();
}
$('lmCancel').onclick = tryCloseLog;
$('logModal').addEventListener('mousedown', (e) => { if (e.target === $('logModal')) tryCloseLog(); });
// 진도로 kaká 차시를 고른 일지를 저장하면(관리자 계정만, PLATFORM-DESIGN §8.48)
//  ① 그 반에 그 차시를 공개(이미 열렸으면 그대로, 닫지는 않음)
//  ② 그 반 학생 첫 화면 = 일지에 마지막으로 적은 차시: course_lessons.logAt.{반} = '날짜|교시|저장 시각'(학생 서버 today 가 가장 늦은 것을 고름)
// 2026-11-30 사용자: 노트를 먼저 써 두고, 수업일지에서 고른 차시가 그 반 학생이 들어가자마자 보이게(미리 만든 다른 차시가 있어도).
async function openKaka(data) {
  if (!S.admin || !String(data.planItem).startsWith('k:') || data.status === 'cancel') return '';
  const l = S.kaka.lessons.find((x) => 'k:' + x.id === data.planItem), cls = nvGC(data.cls);
  const c = l && S.kaka.courses.find((x) => x.id === l.courseId);
  if (!l || !cls || !(c?.classes || []).map(nvGC).includes(cls)) return '';
  const opening = !(l.openTo || []).includes(cls);
  const upd = { ['logAt.' + cls]: `${data.date}|${String(data.period).padStart(2, '0')}|${Date.now()}` };
  if (opening) Object.assign(upd, { openTo: [...new Set([...(l.openTo || []), cls])], updatedAt: serverTimestamp() });
  try {
    await updateDoc(doc(db, 'course_lessons', l.id), upd);
    return opening ? `저장했어요 · ${classLabel(data)} 학생에게 kaká 차시를 공개했어요` : '';
  } catch (e) { return '저장했어요 · kaká 차시 공개 실패: ' + e.code; }
}
async function saveLog() {
  await sdkReady;
  if (!LM) return false;
  const s = LM, unit = $('lmUnit').value.trim();
  const data = {
    date: s.date, period: s.period, grade: s.grade, cls: s.cls, subject: s.subject,
    status: segVal('lmStatus') || 'normal',
    planItem: LM_PICK && LM_PICK.title === unit ? LM_PICK.id : '',
    unit, content: $('lmContent').value.trim(),
    homework: $('lmHomework').value.trim(), note: $('lmNote').value.trim(),
    updatedAt: serverTimestamp(),
  };
  $('lmSave').disabled = $('lmSaveNext').disabled = true;
  try { await setDoc(doc(sub('logs'), logId(s)), data); toast((await openKaka(data)) || '저장했어요'); track('save'); return true; }
  catch (e) { toast('저장 실패: ' + e.code); return false; }
  finally { $('lmSave').disabled = $('lmSaveNext').disabled = false; }
}
$('lmSave').onclick = async () => { if (await saveLog()) closeLog(); };
$('lmSaveNext').onclick = async () => { const nx = LM_NEXT; if (await saveLog()) { closeLog(); if (nx) openLog(nx); } };
$('lmDelete').onclick = async () => {
  await sdkReady;
  if (!LM) return;
  const s = LM;
  const log = S.logs.get(logId(s));
  if (log) {
    if (!(await ask('일지 삭제', `${dateLabel(s.date)} ${s.period}교시 ${classLabel(s)} 일지를 지울까요?`, '삭제'))) return;
    await deleteDoc(doc(sub('logs'), logId(s))).catch((e) => toast('삭제 실패: ' + e.code));
  } else if (s.src === 'extra') {
    if (!(await ask('수업 삭제', '직접 추가한 이 수업을 지울까요?', '삭제'))) return;
    await deleteDoc(doc(sub('extras'), s.extraId)).catch((e) => toast('삭제 실패: ' + e.code));
  }
  closeLog(); toast('지웠어요');
};
for (const m of ['extraModal', 'fbModal']) $(m).addEventListener('mousedown', (e) => { if (e.target === $(m)) $(m).classList.remove('show'); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('askModal').classList.contains('show')) return;
  if ($('logModal').classList.contains('show')) { tryCloseLog(); return; }
  document.querySelectorAll('.modal-overlay.show').forEach((m) => m.classList.remove('show'));
});

/* ───────── 수업 직접 추가 ───────── */
function openExtra() {
  $('exDate').value = S.date; $('exPeriod').value = 1;
  const mine = myClasses();
  $('subjectList').innerHTML = [...new Set(mine.map((c) => c.subject))].map((s) => `<option value="${esc(s)}">`).join('');
  if (mine[0]) { $('exGrade').value = mine[0].grade; $('exCls').value = mine[0].cls; $('exSubject').value = mine[0].subject; }
  setSeg('exKind', 'makeup');
  $('extraModal').classList.add('show');
}
$('exCancel').onclick = () => $('extraModal').classList.remove('show');
$('exSave').onclick = async () => {
  await sdkReady;
  const data = {
    date: $('exDate').value, period: Number($('exPeriod').value), grade: Number($('exGrade').value), cls: Number($('exCls').value),
    subject: $('exSubject').value.trim(), kind: segVal('exKind') || 'etc', createdAt: serverTimestamp(),
  };
  if (!data.date || !(data.period > 0) || !(data.grade > 0) || !(data.cls > 0) || !data.subject) { toast('날짜·교시·학년·반·과목을 채워주세요'); return; }
  try { await addDoc(sub('extras'), data); $('extraModal').classList.remove('show'); toast('추가했어요'); }
  catch (e) { toast('추가 실패: ' + e.code); }
};

/* ───────── 반별 진도 ───────── */
function renderProgress() {
  const mine = myClasses();
  if (!mine.length) { $('classCards').innerHTML = '<div class="empty-state">시간표를 불러오는 중이거나 맡은 수업이 없어요.</div>'; $('progressDetail').innerHTML = $('progressMatrix').innerHTML = ''; return; }
  if (!S.progressKey || !mine.some((c) => classKey(c) === S.progressKey)) S.progressKey = classKey(mine[0]);
  let subject = null;
  $('classCards').innerHTML = mine.map((c) => {
    const k = classKey(c);
    const logs = logsOf(k);
    const prog = progressOf(k, c.grade, c.subject);
    const last = logs.find((l) => l.status !== 'cancel');
    const head = c.subject !== subject ? `${subject !== null ? '</div>' : ''}<div class="muted small" style="font-weight:700;margin:${subject !== null ? 16 : 0}px 0 8px">${esc(c.subject)}</div><div class="class-cards">` : '';
    subject = c.subject;
    const pct = prog ? Math.round(((prog.last + 1) / prog.plan.items.length) * 100) : 0;
    return head + `<button type="button" class="class-card ${k === S.progressKey ? 'on' : ''}" style="${tone(c)}" data-k="${esc(k)}">
      <div class="t">${esc(classLabel(c))}<small>${esc(c.subject)}</small></div>
      <div class="u">${esc(prog ? (prog.last >= 0 ? prog.plan.items[prog.last].title : '아직 시작 전') : last ? planTitle(last) || last.content || '기록 있음' : '기록 없음')}</div>
      <div class="m">기록 ${logs.length}회${last ? ` · 마지막 ${dateLabel(last.date)}` : ''}${prog ? ` · ${prog.last + 1}/${prog.plan.items.length}차시` : ''}</div>
      ${prog ? `<div class="bar"><span style="width:${pct}%"></span></div>` : ''}
    </button>`;
  }).join('') + '</div>';
  $('classCards').querySelectorAll('.class-card').forEach((b) => (b.onclick = () => { S.progressKey = b.dataset.k; renderProgress(); }));

  const cur = mine.find((c) => classKey(c) === S.progressKey);
  const logs = logsOf(S.progressKey);
  const plan = planOf(cur.grade, cur.subject);
  const peers = mine.filter((c) => c.grade === cur.grade && c.subject === cur.subject);
  let html = `<div class="card">${ch('clipboard', `${esc(classLabel(cur))} ${esc(cur.subject)} 수업 기록`, '날짜순 · 눌러서 고칠 수 있어요', '<button class="btn sm" data-act="export-class">내보내기</button>')}`;
  html += logs.length ? '<div class="timeline">' + logs.map((l) => `<div class="tl-item" data-id="${esc(l.id)}">
      <div class="d">${dateLabel(l.date)}<small>${l.period}교시${l.status !== 'normal' ? ` · ${STATUS[l.status]}` : ''}</small></div>
      <div><div class="u">${esc(planTitle(l) || '(진도 미기록)')}</div>${l.content ? `<div class="c">${esc(l.content)}</div>` : ''}
      ${l.homework || l.note ? `<div class="n">${l.homework ? `과제: ${esc(l.homework)}` : ''}${l.homework && l.note ? ' · ' : ''}${l.note ? `특이사항: ${esc(l.note)}` : ''}</div>` : ''}</div>
    </div>`).join('') + '</div>' : '<div class="empty-state">아직 기록이 없어요. 오늘 수업이나 주간 시간표에서 칸을 눌러 적어보세요.</div>';
  html += '</div>';

  $('progressDetail').innerHTML = html;
  // 같은 학년·과목 반끼리 계획표 대비 진도 비교(넓은 화면에서는 오른쪽 칸)
  html = `<div class="card">${ch('chart', `${cur.grade}학년 ${esc(cur.subject)} 반별 진도 비교`, '반마다 어느 차시까지 했는지', `<button class="btn sm" data-go-plan="${esc(planId(cur.grade, cur.subject))}">${plan ? '계획 고치기' : '계획 만들기'}</button>`)}`;
  if (plan?.items?.length) {
    const progs = peers.map((c) => progressOf(classKey(c), c.grade, c.subject));
    html += '<div class="matrix-wrap"><table class="matrix"><tr><th class="item">차시</th>' + peers.map((c) => `<th>${esc(classLabel(c))}</th>`).join('') + '</tr>';
    let unit = null;
    plan.items.forEach((it, i) => {
      if (it.unit !== unit) { unit = it.unit; html += `<tr><td class="unit" colspan="${peers.length + 1}">${esc(unit || '')}</td></tr>`; }
      html += `<tr><td class="item">${esc(it.title)}</td>` + progs.map((p) => {
        const d = p.done.get(it.id);
        return `<td class="${p.last === i ? 'here' : ''}">${d ? `<span class="ck">✓<small>${md(d)}</small></span>` : ''}</td>`;
      }).join('') + '</tr>';
    });
    html += '</table></div>';
  } else {
    html += '<p class="muted small">진도 계획(단원·차시 목록)을 만들면 반마다 어디까지 나갔는지 표로 비교할 수 있어요.</p>';
  }
  $('progressMatrix').innerHTML = html + '</div>';
  $('progressDetail').querySelectorAll('.tl-item').forEach((el) => (el.onclick = () => {
    const l = S.logs.get(el.dataset.id);
    openLog({ date: l.date, period: l.period, grade: l.grade, cls: l.cls, subject: l.subject, src: 'log' });
  }));
  $('progressMatrix').querySelector('[data-go-plan]')?.addEventListener('click', (e) => { S.planKey = e.currentTarget.dataset.goPlan; go('plan'); });
}

/* ───────── 진도 계획 ───────── */
let PLAN_DRAFT = null; // { id, grade, subject, items }
function planTargets() {
  const m = new Map();
  for (const c of myClasses()) m.set(planId(c.grade, c.subject), { grade: c.grade, subject: c.subject });
  for (const p of planDocs()) m.set(p.id, { grade: p.grade, subject: p.subject });
  // 설정한 과목 순서대로, '진도 계획 안 씀'인 과목(스클 등)은 목록에서 뺀다
  return [...m.entries()].filter(([, t]) => !noPlan(t.subject)).sort((a, b) => bySubject(a[1], b[1]) || a[1].grade - b[1].grade);
}
function renderPlan() {
  if (!S.live) { $('planBody').innerHTML = '<div class="card"><div class="spinner"></div></div>'; $('planSide').innerHTML = ''; return; }
  const targets = planTargets();
  if (!targets.length) { $('planSel').innerHTML = ''; $('planSide').innerHTML = ''; $('planBody').innerHTML = '<div class="card"><div class="empty-state">진도 계획을 쓰는 과목이 없어요.<br>시간표를 불러오는 중이거나, 과목을 모두 ‘안 씀’으로 해 둔 상태예요.<div style="margin-top:12px"><button class="btn sm" data-act="order">과목 순서·사용 설정</button></div></div></div>'; return; }
  S.planKey ??= store.get('classlog-plankey'); // 지난번에 보던 과목을 기억
  if (!S.planKey || !targets.some(([id]) => id === S.planKey)) S.planKey = targets[0][0];
  $('planSel').innerHTML = targets.map(([id, t]) => `<option value="${esc(id)}">${t.grade}학년 ${esc(t.subject)}${S.plans.get(id)?.items?.length ? ` (${S.plans.get(id).items.length}차시)` : ''}</option>`).join('');
  $('planSel').value = S.planKey;
  if (!PLAN_DRAFT || PLAN_DRAFT.id !== S.planKey) {
    const t = targets.find(([id]) => id === S.planKey)[1];
    const saved = S.plans.get(S.planKey);
    PLAN_DRAFT = { id: S.planKey, grade: t.grade, subject: t.subject, items: (saved?.items || []).map((x) => ({ ...x })), dirty: false };
  }
  drawPlan();
}
// 연속한 같은 단원끼리 묶는다 → [{ unit, idx: [항목 번호…] }]
function planGroups(items) {
  const gs = [];
  items.forEach((it, i) => {
    if (!gs.length || gs.at(-1).unit !== it.unit) gs.push({ unit: it.unit, idx: [] });
    gs.at(-1).idx.push(i);
  });
  return gs;
}
function drawPlan() {
  const P = PLAN_DRAFT;
  $('sec-plan').classList.toggle('plan-empty', !P.items.length); // 폰: 차시가 없으면 '여러 줄 붙여넣기'를 맨 위로
  const used = new Set([...S.logs.values()].filter((l) => l.planItem).map((l) => l.planItem));
  const groups = planGroups(P.items);
  $('planBody').innerHTML = `
    <div class="card">
      ${ch('list', `${P.grade}학년 ${esc(P.subject)} 차시 목록`, '단원 이름 아래에 차시를 적어요', `${P.dirty ? '<span class="badge warn">저장 안 됨</span>' : ''}<button class="btn accent sm" id="planSave" ${P.dirty ? '' : 'disabled'}>저장</button>`)}
      ${P.items.length ? '' : '<p class="muted small" style="margin-bottom:12px">아직 차시가 없어요. 단원을 추가하거나, 아래 "여러 줄 붙여넣기"로 한 번에 넣으세요.</p>'}
      ${groups.map((g, gi) => `
        <div class="plan-unit">
          <input class="inp unit-name" data-g="${gi}" value="${esc(g.unit)}" placeholder="단원 이름 (예: 2. 일차방정식)">
        </div>
        <div class="plan-rows">${g.idx.map((i, k) => `
          <div class="plan-row" data-i="${i}">
            <span class="no">${i + 1}</span>
            <input class="inp" data-f="title" value="${esc(P.items[i].title)}" placeholder="차시 내용">
            <span class="acts"><button data-a="up" title="위로" ${k === 0 ? 'disabled' : ''}>↑</button><button data-a="down" title="아래로" ${k === g.idx.length - 1 ? 'disabled' : ''}>↓</button><button data-a="del" ${used.has(P.items[i].id) ? 'disabled title="일지에 쓰인 차시는 못 지워요"' : 'title="삭제"'}>✕</button></span>
          </div>`).join('')}
        </div>
        <button class="btn ghost sm plan-add" data-g="${gi}">+ 이 단원에 차시 추가</button>`).join('')}
      <div class="row" style="margin-top:14px"><button class="btn sm" id="planAddUnit">+ 단원 추가</button></div>
    </div>`;
  if (!$('planBulk')) $('planSide').innerHTML = `
    <div class="card">
      ${ch('doc', '여러 줄 붙여넣기', '많은 차시를 한 번에 넣을 때')}
      <p class="muted small" style="margin-bottom:10px"><b>#</b>으로 시작하는 줄은 단원, 나머지는 그 단원의 차시예요.</p>
      <textarea class="inp" id="planBulk" style="min-height:140px" placeholder="# 1. 문자와 식&#10;문자의 사용&#10;식의 값&#10;# 2. 일차방정식&#10;등식의 성질"></textarea>
      <div class="modal-actions"><button class="btn" id="planBulkAdd">목록 뒤에 추가</button></div>
    </div>`;
  const dirty = () => { P.dirty = true; drawPlan(); };
  const markDirty = () => {
    if (P.dirty) return;
    P.dirty = true;
    const b = $('planSave'); b.disabled = false; b.insertAdjacentHTML('beforebegin', '<span class="badge warn">저장 안 됨</span>');
  };
  $('planBody').querySelectorAll('.plan-row input').forEach((inp) => (inp.oninput = () => {
    P.items[inp.closest('.plan-row').dataset.i].title = inp.value; markDirty();
  }));
  // 단원 이름을 고치면 그 묶음의 차시 모두에 반영(다시 그리지 않아 입력 중 커서 유지)
  $('planBody').querySelectorAll('.unit-name').forEach((inp) => (inp.oninput = () => {
    for (const i of groups[inp.dataset.g].idx) P.items[i].unit = inp.value;
    markDirty();
  }));
  $('planBody').querySelectorAll('.unit-name').forEach((inp) => (inp.onchange = () => drawPlan()));
  $('planBody').querySelectorAll('.plan-row .acts button').forEach((b) => (b.onclick = () => {
    const i = Number(b.closest('.plan-row').dataset.i);
    if (b.dataset.a === 'del') P.items.splice(i, 1);
    if (b.dataset.a === 'up') [P.items[i - 1], P.items[i]] = [P.items[i], P.items[i - 1]];
    if (b.dataset.a === 'down') [P.items[i + 1], P.items[i]] = [P.items[i], P.items[i + 1]];
    dirty();
  }));
  $('planBody').querySelectorAll('.plan-add').forEach((b) => (b.onclick = () => {
    const g = groups[b.dataset.g];
    P.items.splice(g.idx.at(-1) + 1, 0, { id: newId(), unit: g.unit, title: '' });
    dirty();
  }));
  $('planAddUnit').onclick = () => { P.items.push({ id: newId(), unit: `${groups.length + 1}단원`, title: '' }); dirty(); };
  $('planBulkAdd').onclick = () => {
    let unit = P.items.at(-1)?.unit || '';
    for (const raw of $('planBulk').value.split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('#')) unit = line.replace(/^#+\s*/, '');
      else P.items.push({ id: newId(), unit, title: line });
    }
    $('planBulk').value = '';
    dirty();
  };
  $('planSave').onclick = async () => {
    await sdkReady;
    const items = P.items.map((x) => ({ id: x.id, unit: x.unit.trim(), title: x.title.trim() })).filter((x) => x.title);
    try {
      await setDoc(doc(sub('plans'), P.id), { grade: P.grade, subject: P.subject, items, updatedAt: serverTimestamp() });
      P.items = items; P.dirty = false; toast('계획을 저장했어요'); drawPlan();
    } catch (e) { toast('저장 실패: ' + e.code); }
  };
}
const newId = () => Math.random().toString(36).slice(2, 10);
$('planSel').onchange = async (e) => {
  if (PLAN_DRAFT?.dirty && !(await ask('저장 안 한 변경', '저장하지 않은 차시 목록이 있어요. 버리고 넘어갈까요?', '버리기'))) { e.target.value = S.planKey; return; }
  S.planKey = e.target.value; store.set('classlog-plankey', S.planKey); PLAN_DRAFT = null; if ($('planBulk')) $('planBulk').value = ''; renderPlan();
};

/* ───────── 과목 순서·진도 계획 사용 설정 ───────── */
let OD = null; // { order: [과목…], off: Set(과목) }
function openOrder() {
  const subjects = [...new Set(myClasses().map((c) => c.subject))]; // myClasses 가 이미 설정한 순서(없으면 가나다)로 정렬해 줌
  OD = { order: subjects, off: new Set(prefs().noPlan || []) };
  drawOrder();
  $('orderModal').classList.add('show');
}
function drawOrder() {
  const grades = (sub) => [...new Set(myClasses().filter((c) => c.subject === sub).map((c) => c.grade))].sort().join('·') + '학년';
  $('orderList').innerHTML = OD.order.map((sub, i) => `<div class="order-row" data-i="${i}">
    <span class="mv"><button type="button" data-mv="-1" aria-label="위로" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" data-mv="1" aria-label="아래로" ${i === OD.order.length - 1 ? 'disabled' : ''}>↓</button></span>
    <span class="nm"><b>${esc(sub)}</b><small>${esc(grades(sub))}</small></span>
    <label class="ios-switch" title="진도 계획 사용"><input type="checkbox" ${OD.off.has(sub) ? '' : 'checked'}><span></span></label>
  </div>`).join('') || '<div class="empty-state">시간표를 불러오면 과목이 나와요.</div>';
}
$('orderList').onclick = (e) => {
  const b = e.target.closest('[data-mv]'); if (!b) return;
  const i = Number(b.closest('.order-row').dataset.i), j = i + Number(b.dataset.mv);
  if (j < 0 || j >= OD.order.length) return;
  [OD.order[i], OD.order[j]] = [OD.order[j], OD.order[i]];
  drawOrder();
};
$('orderList').onchange = (e) => {
  const row = e.target.closest('.order-row'); if (!row) return;
  const sub = OD.order[Number(row.dataset.i)];
  if (e.target.checked) OD.off.delete(sub); else OD.off.add(sub);
};
$('orderCancel').onclick = () => $('orderModal').classList.remove('show');
$('orderSave').onclick = async () => {
  await sdkReady;
  $('orderSave').disabled = true;
  try {
    await setDoc(doc(sub('plans'), PREFS_ID), { subjectOrder: OD.order, noPlan: [...OD.off], updatedAt: serverTimestamp() }, { merge: true });
    $('orderModal').classList.remove('show'); toast('순서를 저장했어요');
    PLAN_DRAFT = null; S.planKey = null; // 새 순서의 맨 위 과목으로
  } catch (e) { toast('저장 실패: ' + e.code); }
  $('orderSave').disabled = false;
};
$('orderModal').addEventListener('mousedown', (e) => { if (e.target === $('orderModal')) $('orderModal').classList.remove('show'); });

/* ───────── 내보내기 ───────── */
function exportRows() {
  const from = $('exFrom').value, to = $('exTo').value, k = $('exClass').value;
  return [...S.logs.values()]
    .filter((l) => (!from || l.date >= from) && (!to || l.date <= to) && (!k || classKey(l) === k))
    .sort((a, b) => ord(a).localeCompare(ord(b)) || a.grade - b.grade || a.cls - b.cls);
}
function renderExport() {
  if (!$('exFrom').value) { const t = todayISO(); $('exFrom').value = t.slice(0, 8) + '01'; $('exTo').value = t; }
  const cur = $('exClass').value;
  $('exClass').innerHTML = '<option value="">모든 반</option>' + myClasses().map((c) => `<option value="${esc(classKey(c))}">${esc(classLabel(c))} ${esc(c.subject)}</option>`).join('');
  $('exClass').value = cur;
  const rows = exportRows();
  const label = $('exClass').value ? $('exClass').selectedOptions[0].textContent : '모든 반';
  $('exTitle').textContent = `${S.profile.teacherName} 수업일지 · ${label} · ${$('exFrom').value} ~ ${$('exTo').value} (${rows.length}건)`;
  $('exTable').innerHTML = rows.length ? `<table class="export-table"><tr><th>날짜</th><th>교시</th><th>반</th><th>과목</th><th>상태</th><th>진도</th><th>수업 내용</th><th>과제</th><th>특이사항</th></tr>${
    rows.map((l) => `<tr><td>${dateLabel(l.date)}</td><td>${l.period}</td><td>${esc(classLabel(l))}</td><td>${esc(l.subject)}</td><td>${STATUS[l.status] || ''}</td><td>${esc(planTitle(l))}</td><td class="pre">${esc(l.content)}</td><td>${esc(l.homework)}</td><td class="pre">${esc(l.note)}</td></tr>`).join('')
  }</table>` : '<div class="empty-state">이 기간에 기록이 없어요.</div>';
}
for (const id of ['exFrom', 'exTo', 'exClass']) $(id).onchange = renderExport;
function downloadCsv() {
  const rows = exportRows();
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['날짜', '요일', '교시', '학년', '반', '과목', '상태', '진도', '단원·차시(직접)', '수업 내용', '과제', '특이사항']]
    .concat(rows.map((l) => [l.date, DAYS[dow(l.date)], l.period, l.grade, l.cls, l.subject, STATUS[l.status] || '', planTitle(l), l.unit, l.content, l.homework, l.note]));
  const blob = new Blob(['﻿' + lines.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `수업일지_${$('exFrom').value}_${$('exTo').value}.csv`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ───────── 설정 ───────── */
function renderSettings() {
  const p = S.profile;
  $('setInfo').innerHTML = `<div class="pick-list">
    <div class="pick-item" style="cursor:default"><span class="muted small" style="width:70px">계정</span>${esc(S.user.email)}</div>
    <div class="pick-item" style="cursor:default"><span class="muted small" style="width:70px">학교</span>${esc(p.region)} ${esc(p.schoolName)}</div>
    <div class="pick-item" style="cursor:default"><span class="muted small" style="width:70px">이름</span>${esc(p.teacherName)} <span class="muted small">(컴시간 ${p.teacherId}번)</span></div>
  </div>`;
  const d = S.ttDebug;
  $('ttDebugBox').classList.toggle('hidden', !(S.admin && d)); // 개발용 진단은 관리자에게만, 접어서
  $('ttDebug').textContent = d ? `해석: ${d.mode} · 분리 ${d.sep} · 겹침 ${d.clashes} · 전체 수업 ${d.cells}칸 · 담임표 ${d.homeroom}` : '';
  // 내 학급: 학년·반을 고르면 바로 저장
  const cc = S.classCount, h = prefs().homeroom;
  $('hrGrade').innerHTML = '<option value="">지정 안 함</option>' + cc.map((n, g) => (g > 0 && n > 0 ? `<option value="${g}">${g}학년</option>` : '')).join('');
  $('hrGrade').value = h?.grade ?? '';
  $('hrNum').classList.toggle('hidden', !h?.grade);
  if (h?.grade) { $('hrNum').innerHTML = Array.from({ length: cc[h.grade] || 1 }, (_, i) => `<option value="${i + 1}">${i + 1}반</option>`).join(''); $('hrNum').value = h.cls; }
  const auto = !h && S.homeroom[0];
  $('hrHint').textContent = auto ? `컴시간에서 담임 반(${auto.grade}학년 ${auto.class}반)을 찾아 임시로 쓰고 있어요. 맞지 않으면 직접 지정해 주세요.` : '학급·교사 시간표 탭을 열면 이 학급이 제일 먼저 나와요.';
  const tm = themeMode();
  $('themeSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === tm));
  const fs = store.get('classlog-fs') || '1';
  $('fsSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === fs));
  renderInstall();
}
// 홈 화면 추가: 안드로이드·PC 크롬은 브라우저의 설치 창을 버튼 하나로 띄운다(beforeinstallprompt).
// 아이폰은 웹페이지가 직접 추가할 수 없어서(애플 제한) 버튼을 누르면 공유 → 홈 화면에 추가 두 단계를 보여준다.
let installEvt = null;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
function renderInstall() {
  $('installCard').classList.toggle('hidden', isStandalone() || !(installEvt || isIOS()));
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; renderInstall(); });
addEventListener('appinstalled', () => { installEvt = null; renderInstall(); toast('홈 화면에 추가했어요'); });
async function doInstall() {
  if (installEvt) {
    const e = installEvt;
    installEvt = null;
    // 설치 창은 이벤트마다 한 번만 띄울 수 있다. 취소하면 브라우저가 나중에 다시 줄 때 버튼이 돌아온다.
    await e.prompt().catch(() => {});
    await e.userChoice.catch(() => {});
    renderInstall();
    return;
  }
  $('iosSteps').classList.remove('hidden');
  $('installBtn').classList.add('hidden');
}
$('hrGrade').onchange = (e) => saveHomeroom(e.target.value ? { grade: Number(e.target.value), cls: 1 } : null);
$('hrNum').onchange = (e) => saveHomeroom({ grade: Number($('hrGrade').value), cls: Number(e.target.value) });
$('themeSeg').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; store.set('classlog-theme', b.dataset.v); applyTheme(); renderSettings(); };
$('fsSeg').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; store.set('classlog-fs', b.dataset.v); applyFs(b.dataset.v); renderSettings(); };

/* ───────── 컴시간 자동 확인(GitHub Actions) 상태 — 관리자만 ───────── */
// 꺼지거나(60일 무변경 등) 멈추거나 실패하면: 승인 관리 메뉴에 표시 + 알림 + 텔레그램(하루 한 번)
S.sync = null;
async function checkComciSync() {
  try {
    const r = await fetch('/api/comci-sync', { cache: 'no-store' });
    S.sync = await r.json();
  } catch { return; }
  renderSync(); buildMenu();
  if (!S.sync.warn) return;
  toast('⚠ ' + S.sync.warn + ' — 승인 관리에서 확인');
  const day = todayISO();
  if (store.get('classlog:sync-warn') === day) return;
  store.set('classlog:sync-warn', day);
  gasNotify({ studentName: '[수업일지 경고] 컴시간 자동 확인', school: '', grade: '', class: '', number: '',
    preview: S.sync.warn + '\n앱 → 승인 관리 → "지금 다시 확인"을 누르면 다시 켜고 실행해요.',
  }).catch(() => {});
}
function renderSync() {
  const box = $('syncBox'); const s = S.sync;
  if (!box || !s) return;
  const when = (iso) => { if (!iso) return '없음'; const d = new Date(iso); return `${md(todayISO(d))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const res = { success: '성공', failure: '실패', cancelled: '취소' }[s.lastRun?.conclusion] || (s.lastRun?.status === 'completed' ? s.lastRun?.conclusion : '진행 중');
  box.innerHTML = (s.warn ? `<div class="badge off" style="margin-bottom:6px">⚠ ${esc(s.warn)}</div>` : '<div class="badge ok" style="margin-bottom:6px">정상</div>')
    + `<div>마지막 확인: ${s.lastRun ? `${when(s.lastRun.at)} · ${esc(res)}` : '없음'}${s.lastRun?.url ? ` · <a href="${esc(s.lastRun.url)}" target="_blank" rel="noopener">기록</a>` : ''}</div>`
    + `<div>등록된 학교: ${s.schools ?? '-'}곳</div>`
    + (s.token ? '' : '<div>Cloudflare 환경 변수 GITHUB_TOKEN 이 없어 "지금 다시 확인"을 쓸 수 없어요</div>');
}

/* ───────── 사용 기록 ───────── */
// 선생님이 어느 날 어떤 화면을 열었고 일지를 몇 번 저장했는지 plans/_usage 한 문서에 남긴다
//   { days: { '2026-11-24': { today: true, week: true, save: 3 } } }  → 관리자 '승인 관리'의 '사용 기록'에서 본다.
// plans 컬렉션에 두는 건 Firestore 규칙을 바꾸지 않고 바로 쓰기 위해서다(본인 쓰기·관리자 읽기가 이미 허용됨).
// 관리자 자신의 사용은 남기지 않는다. 같은 날 같은 화면은 한 번만 쓴다.
const USAGE_ID = '_usage';
const USAGE_VIEWS = { today: '오늘', week: '시간표', class: '학급·교사', progress: '진도', plan: '계획', export: '내보내기', settings: '설정' };
const usageSent = new Set();
function track(what) {
  if (!S.user || S.admin || !S.live || S.profile?.status !== 'approved') return;
  if (what !== 'save' && !USAGE_VIEWS[what]) return;
  const day = todayISO();
  if (what !== 'save') {
    if (usageSent.has(day + what) || S.plans.get(USAGE_ID)?.days?.[day]?.[what]) return;
    usageSent.add(day + what);
  }
  setDoc(doc(sub('plans'), USAGE_ID), { days: { [day]: { [what]: what === 'save' ? increment(1) : true } }, updatedAt: serverTimestamp() }, { merge: true })
    .catch((e) => { usageSent.delete(day + what); console.warn('[사용 기록]', e.code || e); });
}

// 관리자: 승인된 선생님마다 _usage 를 한 번 읽어 둔다(화면을 열 때·새로고침 버튼).
S.usage = null; S.usageDay = '';
async function loadUsage() {
  await sdkReady;
  const users = S.users.filter((u) => u.status === 'approved' && u.email !== ADMIN_EMAIL);
  const got = await Promise.all(users.map((u) => getDoc(doc(db, 'classlog_users', u.uid, 'plans', USAGE_ID))
    .then((d) => [u.uid, d.exists() ? d.data().days || {} : {}]).catch(() => [u.uid, null])));
  S.usage = new Map(got);
  renderUsage();
}
function renderUsage() {
  const box = $('usageBox');
  if (!box) return;
  if (!S.usage) { box.innerHTML = '<div class="muted small">불러오는 중…</div>'; return; }
  const day = S.usageDay || todayISO();
  const users = S.users.filter((u) => S.usage.has(u.uid));
  const name = (u) => `${esc(u.teacherName)} <span class="muted small">${esc(u.schoolName)}</span>`;
  const viewsOf = (d) => Object.keys(USAGE_VIEWS).filter((k) => d?.[k]).map((k) => USAGE_VIEWS[k]);
  const used = users.filter((u) => { const d = S.usage.get(u.uid)?.[day]; return d && (viewsOf(d).length || d.save); });
  const unused = users.filter((u) => !used.includes(u));
  // 최근 30일: 선생님별 사용일수·저장 수, 화면별로 쓴 선생님 수
  const from = todayISO(new Date(Date.now() - 29 * 864e5));
  const perView = Object.fromEntries(Object.keys(USAGE_VIEWS).map((k) => [k, new Set()]));
  const perUser = users.map((u) => {
    const days = Object.entries(S.usage.get(u.uid) || {}).filter(([d]) => d >= from && d <= todayISO());
    let save = 0;
    for (const [, d] of days) { save += Number(d.save) || 0; for (const k of Object.keys(USAGE_VIEWS)) if (d[k]) perView[k].add(u.uid); }
    return { u, days: days.length, save };
  }).sort((a, b) => b.days - a.days || b.save - a.save);
  box.innerHTML = `
    <div class="row" style="gap:8px;align-items:center;margin-bottom:8px">
      <input type="date" class="inp" id="usageDate" value="${day}" max="${todayISO()}" style="max-width:170px">
      <span class="muted small">이날 쓴 선생님 ${used.length}명 / 승인 ${users.length}명</span>
    </div>
    ${used.length ? used.map((u) => { const d = S.usage.get(u.uid)[day]; return `<div class="user-row"><div style="min-width:0"><div class="nm">${name(u)}</div>
      <div class="em">${viewsOf(d).join(' · ') || '-'}${d.save ? ` · 일지 저장 ${d.save}번` : ''}</div></div></div>`; }).join('') : '<div class="empty-state">이날 쓴 선생님이 없어요.</div>'}
    ${unused.length ? `<div class="muted small" style="margin-top:6px">안 쓴 선생님: ${unused.map((u) => esc(u.teacherName)).join(', ')}</div>` : ''}
    <h3 style="margin:14px 0 6px;font-size:0.95rem">최근 30일</h3>
    <div class="muted small" style="margin-bottom:6px">화면별로 쓴 선생님 수: ${Object.entries(USAGE_VIEWS).map(([k, l]) => `${l} ${perView[k].size}`).join(' · ')}</div>
    ${perUser.map(({ u, days, save }) => `<div class="user-row"><div style="min-width:0"><div class="nm">${name(u)}</div>
      <div class="em">${days}일 사용 · 일지 저장 ${save}번</div></div></div>`).join('')}
    <div class="muted small" style="margin-top:6px">2026-11-24 부터 기록해요. 관리자 본인 사용은 빼요.</div>`;
  $('usageDate').onchange = (e) => { S.usageDay = e.target.value; renderUsage(); };
}

/* ───────── 승인 관리(관리자) ───────── */
const FB_KIND = { idea: '기능 제안', ux: '불편한 점', bug: '오류 신고', etc: '기타' };
function renderAdmin() {
  if (!S.admin || S.view !== 'admin') return;
  renderSync();
  if (!S.usage && !S.usageLoading && S.users.length) { S.usageLoading = true; loadUsage().finally(() => { S.usageLoading = false; }); }
  renderUsage();
  $('adminFeedback').innerHTML = S.feedback.length ? S.feedback.map((f) => `<div class="user-row"><div style="min-width:0">
    <div class="nm">${esc(FB_KIND[f.kind] || '기타')} <span class="muted small" style="font-weight:500">${esc(f.teacherName)} · ${esc(f.schoolName)}${f.createdAt?.toDate ? ` · ${md(todayISO(f.createdAt.toDate()))}` : ''}</span></div>
    <div style="white-space:pre-wrap;font-size:0.92rem;margin-top:2px">${esc(f.text)}</div></div></div>`).join('') : '<div class="empty-state">아직 받은 피드백이 없어요.</div>';
  const f = S.adminFilter;
  const list = S.users.filter((u) => f === 'all' || u.status === f)
    .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
  const badge = { pending: '<span class="badge warn">대기</span>', approved: '<span class="badge ok">승인</span>', rejected: '<span class="badge off">거절</span>' };
  $('adminList').innerHTML = list.length ? list.map((u) => `<div class="user-row">
    <div style="min-width:0"><div class="nm">${esc(u.teacherName)} ${badge[u.status] || ''} <span class="muted small">${esc(u.name)}</span></div>
      <div class="em">${esc(u.email)} · ${esc(u.region)} ${esc(u.schoolName)} (컴시간 ${u.teacherId}번)</div></div>
    <div class="row">
      ${u.status !== 'approved' ? `<button class="btn accent sm" data-uid="${esc(u.uid)}" data-s="approved">승인</button>` : ''}
      ${u.status === 'pending' ? `<button class="btn danger sm" data-uid="${esc(u.uid)}" data-s="rejected">거절</button>` : ''}
      ${u.status === 'approved' && u.uid !== S.user.uid ? `<button class="btn sm" data-uid="${esc(u.uid)}" data-s="pending">승인 취소</button>` : ''}
    </div></div>`).join('') : '<div class="empty-state">해당하는 선생님이 없어요.</div>';
  $('adminList').querySelectorAll('[data-uid]').forEach((b) => (b.onclick = async () => {
    await sdkReady;
    const data = { status: b.dataset.s, updatedAt: serverTimestamp() };
    if (b.dataset.s === 'approved') data.approvedAt = serverTimestamp();
    try { await updateDoc(doc(db, 'classlog_users', b.dataset.uid), data); toast('바꿨어요'); }
    catch (e) { toast('실패: ' + e.code); }
  }));
}
$('adminSeg').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return;
  S.adminFilter = b.dataset.f;
  $('adminSeg').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  renderAdmin();
};

/* ───────── 피드백(질문방과 같은 Apps Script → 텔레그램 알림) ───────── */
// ohinfo 질문방(qna.html)이 쓰는 웹앱을 그대로 쓴다. 알림이 실패해도 Firestore 에는 남는다.
const GAS_URL = 'https://script.google.com/macros/s/AKfycbzepbMXVCYAwoBcmFbmWQWRes1bSGfvhVHKGFNX6VHanVy-1mirxLkyHlROp0-agBX2/exec';
// 알림 보내기: 비밀 값 대신 로그인 토큰(Apps Script 가 확인). 로그인 전이면 조용히 건너뜀.
async function gasNotify(payload) {
  await sdkReady;
  if (!auth.currentUser) return;
  const idToken = await auth.currentUser.getIdToken();
  return fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ idToken, action: 'notify', ...payload }) });
}
function openFeedback() {
  if (S.profile?.status !== 'approved') { toast('승인된 뒤에 보낼 수 있어요'); return; }
  $('fbText').value = ''; $('fbCount').textContent = '0'; setSeg('fbKind', 'idea');
  $('fbModal').classList.add('show');
}
$('fbText').addEventListener('input', () => { $('fbCount').textContent = String($('fbText').value.length); });
$('fbCancel').onclick = () => $('fbModal').classList.remove('show');
$('fbSend').onclick = async () => {
  await sdkReady;
  const text = $('fbText').value.trim();
  if (!text) { toast('내용을 적어주세요'); return; }
  if (Date.now() - S.fbAt < 15000) { toast('잠시 뒤에 다시 보내주세요'); return; }
  const kind = segVal('fbKind') || 'etc', p = S.profile;
  $('fbSend').disabled = true;
  try {
    await addDoc(collection(db, 'classlog_feedback'), {
      uid: S.user.uid, email: S.user.email, teacherName: p.teacherName, schoolName: p.schoolName,
      kind, text, view: S.view, ua: navigator.userAgent.slice(0, 160), createdAt: serverTimestamp(),
    });
    gasNotify({
      studentName: `[수업일지 ${FB_KIND[kind]}] ${p.teacherName}`, school: p.schoolName, grade: '', class: '', number: '',
      preview: `${text}\n— ${p.teacherName} (${p.schoolName}, ${S.user.email})`,
    }).catch(() => {}); // 알림 실패는 조용히(기록은 이미 저장됨)
    S.fbAt = Date.now();
    $('fbModal').classList.remove('show'); toast('보냈어요. 고맙습니다!');
  } catch (e) { toast('보내기 실패: ' + e.code); }
  $('fbSend').disabled = false;
};

/* ───────── 버튼 공통 처리 ───────── */
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-home]')) { e.preventDefault(); go(defaultView()); return; }
  const pp = e.target.closest('[data-pp]');
  if (pp) { go(pp.dataset.pp); return; }
  const goBtn = e.target.closest('[data-go]');
  if (goBtn) { go(goBtn.dataset.go); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const act = a.dataset.act;
  if (act === 'logout') logout();
  else if (act === 'day') { const n = Number(a.dataset.n); S.date = n ? addDays(S.date, n) : todayISO(); renderToday(); }
  else if (act === 'add-extra') openExtra();
  else if (act === 'feedback') openFeedback();
  else if (act === 'check-update') checkUpdate(true);
  else if (act === 'usage-reload') { S.usage = null; renderUsage(); loadUsage().catch((e) => toast('사용 기록을 못 읽음: ' + (e.code || e.message))); }
  else if (act === 'install') doInstall();
  else if (act === 'order') openOrder();
  else if (act === 'set-homeroom') saveHomeroom({ grade: S.cls.grade, cls: S.cls.cls });
  else if (act === 'wk') {
    const n = Number(a.dataset.n), i = S.weeks.findIndex((w) => w.r === S.week);
    S.week = n === 0 ? S.curWeek : S.weeks[i + n]?.r ?? S.week;
    renderView();
  }
  else if (act === 'csv') downloadCsv();
  else if (act === 'print') window.print();
  else if (act === 'export-class') { go('export'); $('exClass').value = S.progressKey; $('exFrom').value = ''; renderExport(); }
  else if (act === 'comci-sync') {
    e.target.closest('button')?.setAttribute('disabled', '');
    try {
      const r = await fetch('/api/comci-sync', { method: 'POST' });
      const j = await r.json();
      toast(j.ok ? `${j.enabled ? '꺼져 있던 자동 수집을 다시 켜고 ' : ''}지금 시간표 받기를 시작했어요(학교 수에 따라 몇 분 걸려요)` : j.error);
    } catch (err) { toast('실패: ' + err.message); }
    e.target.closest('button')?.removeAttribute('disabled');
    setTimeout(checkComciSync, 90000);
  }
  else if (act === 'reload-tt') {
    // 저장본(지난 주)은 r 이 음수라 서버가 'week 형식이 아님'으로 거절한다 → 컴시간이 주는 이번 주를 새로 받는다
    const cur = S.week ?? S.curWeek;
    const r = cur != null && cur < 0 ? S.curWeek : cur;
    S.ttFail.clear(); S.clsTT.clear(); // 화면의 시간표는 지우지 않는다 — 받기에 실패해도 보던 시간표가 남게
    $('ttRefresh')?.setAttribute('disabled', '');
    try {
      await loadWeek(r, true);
      toast(S.ttStale ? '컴시간이 응답하지 않아 마지막으로 받아 둔 시간표를 보여드려요' : '시간표를 컴시간에서 새로 받았어요');
    } catch (err) { toast(ttError(err)); reportComciFailure(err); applyFallback(); }
    $('ttRefresh')?.removeAttribute('disabled');
    renderAll();
  }
});

fillIcons(); fillCredit();
if (!bootFromCache()) show('screenBoot'); // 저장해 둔 게 없으면(처음·로그아웃) 로그인 확인이 끝날 때까지 잠깐 스플래시

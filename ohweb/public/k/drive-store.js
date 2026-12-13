// 교사 구글 드라이브에 그림·파일 저장 (PLATFORM-DESIGN §9.7). 비밀 없이, 교사 로그인(구글)이 준 접근 권한으로 브라우저가 드라이브에 직접 쓴다.
// 범위는 drive.file(이 앱이 만든 파일만) — 교사 드라이브의 다른 파일은 볼 수 없다. 파일은 `kakainfo/` 폴더에 두고 "링크가 있는 사람 보기".
// window.kImageStore = { save(blob, 파일명) → https 그림 주소, ready(), connect() } 로 꽂아 차시 편집기 가져오기가 쓴다.
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
export const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const FOLDER = 'kakainfo';
const KEY = 'kaka_drive_token';

export function createDriveStore({ getToken, fetchImpl = (...a) => fetch(...a), onExpired = () => {} }) {
  let folderId = null;
  const call = async (url, init = {}) => {
    const t = getToken();
    if (!t) throw Object.assign(new Error('드라이브가 연결되지 않았습니다. 연결 단추를 먼저 누르세요.'), { code: 'no-token' });
    const r = await fetchImpl(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${t}` } });
    if (r.status === 401) { onExpired(); throw Object.assign(new Error('드라이브 연결이 끝났습니다. 다시 연결하세요.'), { code: 'expired' }); }
    if (!r.ok) { let m = ''; try { m = (await r.json()).error?.message || ''; } catch {} throw Object.assign(new Error(`드라이브 오류 ${r.status} ${m}`.trim()), { code: 'drive-' + r.status }); }
    const txt = await r.text(); // 지우기(DELETE)는 내용 없는 204 로 답한다
    return txt ? JSON.parse(txt) : {};
  };
  async function folder() {
    if (folderId) return folderId;
    const q = encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const found = await call(`${API}/files?q=${q}&fields=files(id)&spaces=drive`);
    if (found.files?.[0]) return (folderId = found.files[0].id);
    const made = await call(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }) });
    return (folderId = made.id);
  }
  async function put(blob, name, { share = true } = {}) {
    const parent = await folder();
    const meta = JSON.stringify({ name, parents: [parent] });
    const form = new FormData();
    form.append('metadata', new Blob([meta], { type: 'application/json' }));
    form.append('file', blob);
    const f = await call(`${UP}/files?uploadType=multipart&fields=id,name,size`, { method: 'POST', body: form });
    if (share) await call(`${API}/files/${f.id}/permissions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' }) });
    return f;
  }
  return {
    put,
    async save(blob, name) { const f = await put(blob, name); return `https://lh3.googleusercontent.com/d/${f.id}`; },
    async remove(id) { await call(`${API}/files/${id}`, { method: 'DELETE' }).catch(e => { if (e.code !== 'drive-404') throw e; }); },
    // 연결 점검: 폴더 만들고 시험 파일 올렸다 지운다. 남은 용량(바이트)도 돌려줌
    async check() {
      const f = await put(new Blob(['kakainfo'], { type: 'text/plain' }), '연결확인.txt', { share: false });
      await call(`${API}/files/${f.id}`, { method: 'DELETE' });
      const about = await call(`${API}/about?fields=storageQuota`);
      const q = about.storageQuota || {};
      return { ok: true, limit: q.limit ? Number(q.limit) : null, used: Number(q.usage || 0) };
    },
  };
}

// ── 브라우저: 구글 로그인 팝업으로 접근 권한을 받아 한 시간쯤 보관(탭을 닫으면 사라짐) ──
const readTok = () => { try { const j = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return j && j.exp > Date.now() ? j.t : null; } catch { return null; } };
export async function connectDrive(auth) {
  const { GoogleAuthProvider, signInWithPopup } = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js');
  const p = new GoogleAuthProvider(); p.addScope(SCOPE);
  const res = await signInWithPopup(auth, p);
  const cred = GoogleAuthProvider.credentialFromResult(res);
  if (!cred?.accessToken) throw new Error('드라이브 접근 권한을 받지 못했습니다.');
  sessionStorage.setItem(KEY, JSON.stringify({ t: cred.accessToken, exp: Date.now() + 50 * 60 * 1000 }));
  return res.user?.email || '';
}
export function installDriveStore(auth) {
  const s = createDriveStore({ getToken: readTok, onExpired: () => sessionStorage.removeItem(KEY) });
  window.kImageStore = { save: (b, n) => s.save(b, n), ready: () => !!readTok(), connect: () => connectDrive(auth), check: () => s.check(), put: s.put, remove: s.remove };
  return window.kImageStore;
}

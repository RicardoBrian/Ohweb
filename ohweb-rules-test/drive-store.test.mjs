// k/drive-store.js 단위 시험(가짜 fetch): 폴더 찾기/만들기, 올리기+공유, 그림 주소, 만료, 연결 점검.
import assert from 'node:assert/strict';
import { createDriveStore } from '../ohweb/public/k/drive-store.js';
const log = []; let folderExists = false, status = 200;
const fake = async (url, init = {}) => {
  log.push({ url, method: init.method || 'GET', auth: init.headers?.Authorization });
  if (status !== 200) return { ok: false, status, text: async () => JSON.stringify({ error: { message: 'x' } }), json: async () => ({ error: { message: 'x' } }) };
  const j = o => ({ ok: true, status: 200, text: async () => JSON.stringify(o) });
  const empty = () => ({ ok: true, status: 204, text: async () => '' });
  if (url.includes('/files?q=')) return j({ files: folderExists ? [{ id: 'F1' }] : [] });
  if (url.includes('/upload/drive/v3/files')) return j({ id: 'IMG1', name: 'a.jpg', size: '3' });
  if (url.includes('/permissions')) return j({ id: 'p' });
  if (url.includes('/about')) return j({ storageQuota: { limit: '214748364800', usage: '1000' } });
  if (init.method === 'DELETE') return empty(); // 실제 드라이브처럼 내용 없는 204
  if (url.includes('/files?fields=id')) return j({ id: 'F-new' });
  return j({});
};
let tok = 'T';
const s = createDriveStore({ getToken: () => tok, fetchImpl: fake, onExpired: () => { tok = null; } });
// 1) 폴더 없으면 만들고, 올리고, 링크 공유, 그림 주소 돌려줌
assert.equal(await s.save(new Blob(['x']), 'a.jpg'), 'https://lh3.googleusercontent.com/d/IMG1');
assert.deepEqual(log.map(x => x.method + ' ' + x.url.replace(/\?.*/, '').replace(/.*googleapis\.com/, '')), ['GET /drive/v3/files', 'POST /drive/v3/files', 'POST /upload/drive/v3/files', 'POST /drive/v3/files/IMG1/permissions']);
assert.ok(log.every(x => x.auth === 'Bearer T'), '모든 요청에 접근 권한이 붙는다');
// 2) 폴더는 한 번만 찾는다
const n = log.length; await s.save(new Blob(['y']), 'b.jpg'); assert.equal(log.length - n, 2, '두 번째부터는 올리기+공유 2번만');
// 3) 연결 점검: 올리고 지우고 용량
const c = await s.check(); assert.deepEqual(c, { ok: true, limit: 214748364800, used: 1000 });
assert.ok(log.some(x => x.method === 'DELETE'));
// 4) 권한 없음/만료
tok = null; await assert.rejects(s.save(new Blob(['z']), 'c.jpg'), e => e.code === 'no-token');
tok = 'T'; status = 401; await assert.rejects(s.save(new Blob(['z']), 'c.jpg'), e => e.code === 'expired'); assert.equal(tok, null, '만료되면 보관한 권한을 지운다');
tok = 'T'; status = 403; await assert.rejects(s.save(new Blob(['z']), 'c.jpg'), e => e.code === 'drive-403');
console.log('전부 통과 (drive-store 8)');

// 데이터 통로(kaka/db.js) — 지금은 모든 교사가 내 DB 하나를 받고, 교사 DB 를 따로 붙이면 그 DB 를 받는다.
import { initDb, rosterDb, teacherDb, teacherAuth, registerTeacher } from '../ohinfo/public/kaka/db.js';
import { dbFor } from '../ohinfo/lib/student-api.js';
import assert from 'node:assert/strict';
const ok = (n, f) => { try { f(); console.log('✅', n); } catch (e) { console.log('❌', n, e.message); process.exitCode = 1; } };
ok('initDb 전에는 알려 준다', () => assert.throws(() => rosterDb(), /initDb/));
const mine = { id: 'mine' }, myAuth = { id: 'auth' }; initDb({ db: mine, auth: myAuth });
ok('명렬 DB 는 내 DB', () => assert.equal(rosterDb(), mine));
ok('교사를 안 붙였으면 모두 내 DB', () => { assert.equal(teacherDb('a@b.c'), mine); assert.equal(teacherDb(), mine); assert.equal(teacherAuth('a@b.c'), myAuth); });
const other = { id: 'other' }, otherAuth = { id: 'otherAuth' }; registerTeacher('Kim@School.kr', { db: other, auth: otherAuth });
ok('붙인 교사는 대소문자 상관없이 자기 DB·로그인', () => { assert.equal(teacherDb('kim@school.kr'), other); assert.equal(teacherAuth('KIM@school.kr'), otherAuth); assert.equal(teacherDb('a@b.c'), mine); });
try { assert.equal(await dbFor({}, 't'), null); console.log('✅ 서버 dbFor 는 설정 없으면 null(openDb 와 같음)'); } catch (e) { console.log('❌ dbFor', e.message); process.exitCode = 1; }

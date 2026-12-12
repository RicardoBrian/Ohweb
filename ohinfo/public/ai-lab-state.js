// AI 실험실(학생) — 화면이 함께 쓰는 상태·도움 함수. ailab.js 를 나눈 것(2026-12-12): 동작은 그대로. 전체 설명은 ailab.js 머리말.
import { db, auth } from './firebase-config.js';
import { doc, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { escHtml } from './escape.js';
import * as C from './ai-core.js?v=202611290001';
import { makeT, getLang } from './ai-i18n.js?v=202612120001';
import { Uploader, deviceId } from './ai-drive.js?v=202611290001';
import { causeHtml, cols, draftOr, isMine, namesOf, nextBtn, ownerChips, ownerTag, ratingHtml, schedule, screen, tipsHtml } from './ai-lab-views.js?v=202612120001';
import { sync } from './ai-lab-data.js?v=202612120001';
import { actions } from './ai-lab-actions.js?v=202612120001';

export const E = escHtml;
export const $ = id => document.getElementById(id);

// ── 상태 ──
export const S = {
  session: null, me: '', lang: getLang(), t: null,
  asgs: [], asg: null, pair: null, project: null, pid: '',
  images: [], imagesReady: false, appDoc: null,
  viewStep: 0, tab: 'project', s3tab: '', board: [],
  labels: null, labelsDirty: false,                // ① 대표가 고치는 중인 레이블
  drafts: {},                                      // 입력 중인 글(서버 값이 덮어쓰지 않게)
  training: null,                                  // ③ 이 PC에서 하는 학습 진행 상황(대표)
  evalRun: null, tryOne: null, previewLabel: 0,
  busy: {}, bannerFor: 0,
  dev: {},                                         // 이 기기에만 있는 카메라 사진 { id: { thumb, evalImg } }
};
S.t = makeT(S.lang);
export const t = (k, v) => S.t(k, v);
export let unsub = { asg: null, pair: null, project: null, images: null, board: null, app: null, fb: null };

export const uploader = new Uploader({
  getToken: () => auth.currentUser.getIdToken(),
  writeRecord: item => setDoc(doc(db, 'ai_projects', item.pid, 'images', item.id), {
    labelId: item.labelId, kind: item.kind, owner: item.owner, thumb: item.thumb, fp: item.fp || '',
    driveId: item.driveId || '', ...(item.kind === 'test' ? { evalImg: item.evalImg } : {}),
    w: item.w || 0, h: item.h || 0, small: !!item.small, createdAt: serverTimestamp(),
  }),
  onChange: () => schedule(),
  onDrop: (item, code) => toast(code === 'auth' ? t('error') + ' (auth)' : t('notImage'), 'warn'),
});

// ── 도움 함수 ──
// 선생님이 배정에서 "수업 제목을 모둠 주제로"를 켰으면 그 제목이 주제(학생은 바꾸지 못함)
export const lockedTopic = () => (S.asg && S.asg.lockTopic ? String(S.asg.title || '').trim().slice(0, 40) : '');
// 결과물: 선생님이 배정에서 고른다. app = 웹앱, code = 블록 코딩, both = 둘 다(예전 배정은 값이 없어 둘 다)
export const outMode = () => (S.asg && ['app', 'code', 'both'].includes(S.asg.output) ? S.asg.output : 'both');
export const codeUrl = () => new URL(`aicode.html?id=${encodeURIComponent(S.pid)}`, location.href).href;
export const isLeader = () => !!(S.pair && S.pair.leaderId === S.me);
export const members = () => (S.pair && S.pair.members) || [];
export const nameOf = id => (S.pair && S.pair.memberNames && S.pair.memberNames[id]) || id;
export const leaderName = () => nameOf(S.pair && S.pair.leaderId);
export const pref = () => doc(db, 'ai_projects', S.pid);
export const labelsOf = () => (S.project && S.project.labels) || [];
export const minTrain = () => (S.asg && S.asg.minPerLabel) || C.DEFAULT_MIN_PER_LABEL;
export const minTest = () => (S.asg && S.asg.minTestPerLabel) || C.DEFAULT_MIN_TEST_PER_LABEL;
export const maxLabels = () => Math.min((S.asg && S.asg.maxLabels) || C.DEFAULT_MAX_LABELS, C.MAX_LABELS_HARD);
// 사진 모으는 방법(선생님이 배정에서 정함): search(구글 이미지) · draw(그리기) · camera(카메라). 없으면 지금처럼 검색만.
export const sources = () => (S.asg && Array.isArray(S.asg.sources) && S.asg.sources.length ? S.asg.sources : ['search']);
// 카메라 사진은 기본으로 찍은 기기에만 둔다(사람 얼굴). 선생님이 '올리기 허용'을 켜면 지금처럼 드라이브로.
export const camLocal = () => sources().includes('camera') && !(S.asg && S.asg.cameraUpload);
export const DEV = deviceId();
// 표 데이터(CSV) 활동: 선생님이 배정에서 고른다. 화면 ①~④는 ai-table.js가 그린다(그때만 불러온다).
export const isTable = () => !!(S.asg && S.asg.kind === 'table');
let TB = null, _tbLoading = null;
export const TBon = () => (isTable() && TB ? TB : null);
export function loadTable() {
  if (_tbLoading) return _tbLoading;
  _tbLoading = import('./ai-table.js?v=202611290001').then(M => {
    TB = M.makeTable({
      S, E, t: (k, v) => t(k, v), $, C, isLeader, members, nameOf, leaderName, pref, safeUpdate, schedule, toast, nextBtn, draftOr, cols, lockedTopic,
      ratingHtml, causeHtml, debounce, serverTimestamp, go: n => actions.step(n),
    });
    sync(); schedule();
  }).catch(e => { console.error(e); _tbLoading = null; screen(t('error'), e.message); });
  return _tbLoading;
}
// 문장(텍스트) 분류 활동: ①·⑤는 이미지 화면 그대로, ②~④는 ai-text.js가 그린다(그때만 불러온다).
export const isText = () => !!(S.asg && S.asg.kind === 'text');
let TX = null, _txLoading = null;
export const TXon = () => (isText() && TX ? TX : null);
export function loadText() {
  if (_txLoading) return _txLoading;
  _txLoading = import('./ai-text.js?v=202611290001').then(M => {
    TX = M.makeText({
      S, E, t: (k, v) => t(k, v), $, C, isLeader, members, leaderName, pref, safeUpdate, schedule, toast, nextBtn, tipsHtml, cols,
      ratingHtml, causeHtml, serverTimestamp, setDoc, deleteDoc, doc, db, labelsOf, imgs, isMine, ownerTag, ownerChips, namesOf, minTrain, minTest, ms,
    });
    schedule();
  }).catch(e => { console.error(e); _txLoading = null; screen(t('error'), e.message); });
  return _txLoading;
}
// 문장 활동의 ① 안내 문구(없으면 이미지 문구)
export const tk = k => (isText() ? 'x_' + k : k);
// 단계 이름: 표 데이터는 ②가 "데이터 살펴보기"
export const stepName = n => t(isTable() && n === 2 ? 'ts2' : 's' + n);
// 이 기기에만 있는 사진의 미리보기·평가용 그림(Firestore 기록에는 그림이 없다)
export const thumbOf = im => (im.local ? ((S.dev[im.id] && S.dev[im.id].thumb) || '') : im.thumb);
export const imgs = (kind, labelId) => S.images.filter(i => i.kind === kind && (!labelId || i.labelId === labelId));
export const ms = ts => (ts && ts.toMillis ? ts.toMillis() : (typeof ts === 'number' ? ts : 0));
// Cloudflare는 /ailab.html을 /ailab로 바꿔 보여 주므로 경로를 직접 자르지 않고 상대 주소로 만든다.
export const appUrl = () => new URL(`aiapp.html?id=${encodeURIComponent(S.pid)}`, location.href).href;

export function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3100);
}

export async function safeUpdate(ref, data) {
  try { await updateDoc(ref, data); return true; }
  catch (e) { console.error(e); toast(t('error') + ': ' + (e.code || e.message), 'err'); return false; }
}

export const timers = {};
export function debounce(key, fn, ms = 600) {
  clearTimeout(timers[key]);
  timers[key] = setTimeout(fn, ms);
}


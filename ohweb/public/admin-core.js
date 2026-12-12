// 시험 관리(admin.html) — 공통(유틸·번역·토스트·확인창). admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { buildPaddletDropdowns } from './admin-legacy.js?v=20261212b';
import { initExamSection } from './admin-exam.js?v=20261212b';

  // 앱 목록 정의
  export const APPS = [
    { id: 'ohdlet', name: '정보 게시판', icon: 'ic-board' },
    { id: 'exam',   name: '시험',    icon: 'ic-clipboard' },
    { id: 'form',   name: '설문지 만들기', icon: 'ic-chart' },
    { id: 'ai',     name: 'AI 실험실', icon: 'ic-ai' },
    { id: 'score',  name: '시험 점수 확인', icon: 'ic-check' },
  ];

      let confirmCallback = null;
  
  // 학년/반 정규화 + appSettings 키 (home.html과 동일 규칙)
  export const nv = v => String(v||'').replace(/학년|년급|학|반|班|кл\./g,'').trim();
  export const appKey = (school, grade, cls) => `${String(school||'').replace(/\//g,'_')}__g${nv(grade)}__c${nv(cls)}`;

  // ── 유틸 ──
  export function showLoading(v) { document.getElementById('loadingOverlay').style.display = v ? 'flex' : 'none'; }

  // ── 번역 (Netlify Function 경유) ──
  export async function translateTexts(texts, targetLang) {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts, targetLang, sourceLang: 'ko' })
    });
    const data = await res.json();
    if (!res.ok || data.error || !data.translations) throw new Error(data.error || `HTTP ${res.status}`);
    return data.translations.map(t => t.text);
  }
  // name/desc/ex 를 zh/ru/en 으로 번역해 {nameZh,nameRu,nameEn,descZh,...,exZh,...} 반환
  // (언어별로 개별 실패해도 나머지는 살린다 — 실패한 언어만 빈 값)
  // columns(칼럼형 게시판의 칼럼 이름)도 같이 번역해 columnsZh/Ru/En 으로 돌려준다.
  export async function translateClassFields(name, desc, ex, columns = []) {
    const out = { nameZh:'', nameRu:'', nameEn:'', descZh:'', descRu:'', descEn:'', exZh:'', exRu:'', exEn:'', columnsZh:[], columnsRu:[], columnsEn:[] };
    if (!name && !desc && !ex && !columns.length) return out;
    const langs = [['zh-cn','Zh'], ['ru','Ru'], ['en','En']];
    const settled = await Promise.allSettled(langs.map(([code]) => translateTexts([name || '', desc || '', ex || '', ...columns], code)));
    langs.forEach(([, sfx], i) => {
      if (settled[i].status === 'fulfilled') {
        const [n, d, e, ...cols] = settled[i].value;
        out['name'+sfx] = n || ''; out['desc'+sfx] = d || ''; out['ex'+sfx] = e || '';
        out['columns'+sfx] = cols.length === columns.length ? cols.map(c => c || '') : [];
      } else {
        console.error('translateClassFields:', sfx, settled[i].reason);
      }
    });
    return out;
  }

  // ms: 읽는 데 오래 걸리는 안내(설정이 뭐가 틀렸는지 같은 것)는 길게 띄운다.
  export function toast(msg, type = '', ms = 2800) {
    const el = document.getElementById('toast');
    el.className = `toast ${type}`;
    el.innerText = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), ms);
  }

  // okLabel을 주면 위험하지 않은 확인(파란 버튼)으로, 없으면 기존처럼 빨간 "삭제" 버튼.
  export function confirmDialog(title, msg, cb, okLabel) {
    const okBtn = document.getElementById('confirmOkBtn');
    okBtn.innerText = okLabel || '삭제';
    okBtn.className = okLabel ? 'btn accent' : 'btn danger';
    document.getElementById('confirmTitle').innerText = title;
    document.getElementById('confirmMsg').innerText = msg;
    confirmCallback = cb;
    document.getElementById('confirmModal').classList.add('show');
  }

  window.confirmOk = () => { document.getElementById('confirmModal').classList.remove('show'); if (confirmCallback) confirmCallback(); };
  window.confirmCancel = () => { document.getElementById('confirmModal').classList.remove('show'); };

  // ── 섹션 진입 시 firebase 데이터 로딩 (네비 자체는 위 일반 스크립트가 담당) ──
  window.onSectionShow = (name) => {
    if (name === 'students') window.loadStudents();
    if (name === 'paddlet') { window.loadAdminList(); buildPaddletDropdowns(); }
    if (name === 'exam') initExamSection();
    if (name === 'apps') { window.loadAppStudents(); }
  };


  // ── 다크모드 초기화 / 토글 ──
    

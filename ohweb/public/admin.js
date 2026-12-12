// 시험 관리 — 시작(입구): 로그인 확인·다크모드·초기화처럼 불러오자마자 실행되는 코드는 모두 여기 둠(다른 파일이 모두 준비된 뒤 실행). admin.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import './admin-state.js?v=20261212a';
import './admin-core.js?v=20261212a';
import { init } from './admin-people.js?v=20261212a';
import './admin-legacy.js?v=20261212a';
import './admin-exam.js?v=20261212a';
import './admin-assign.js?v=20261212a';
import './admin-live.js?v=20261212a';
import './admin-grade.js?v=20261212a';

await window.AdminAuth.ready;
if (!window.AdminAuth.isValid()) {
    window.location.href = 'index.html';
  }
if (localStorage.getItem('dark') === '1') document.body.classList.add('dark');
document.getElementById('darkToggleBtn')?.addEventListener('click', () => {   // kaká 머리글에는 없음
    document.body.classList.toggle('dark');
    localStorage.setItem('dark', document.body.classList.contains('dark') ? '1' : '0');
  });
init();

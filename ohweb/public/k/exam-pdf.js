// 시험 결과 PDF(브라우저 인쇄로 저장): 학생마다 한 장 — 문항·학생 답(외국어는 한국어 번역)·정답·획득 점수·피드백.
// admin.html 결과 조회(admin-live.js exportResultsPDF)와 과목 화면 결과(k/exam-result.js)가 같이 쓴다(PLATFORM-DESIGN §8.54 조각 15).
import { collection, getDocs, doc, query, where, orderBy, getDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { attachAnswersFrom, ensureAnswerKo } from './exam-grade-core.js?v=1225';

const escHtml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// selected: exam_progress 문서 배열(각각 asId·studentId 또는 id=asId_studentId). 새 창을 먼저 열어 두므로(팝업 차단 방지) 클릭 직후 불러야 한다.
export async function exportResultsPdf(db, selected, { fallbackAsId = '' } = {}) {
  const win = window.open('', '_blank');
  if (win) win.document.write('<p style="font-family:sans-serif;padding:24px">결과를 불러오는 중…</p>');
  try {
    const examId = selected[0].examId;
    const examSnap = await getDoc(doc(db, 'exams', examId));
    const examTitle = examSnap.exists() ? (examSnap.data().title || '') : '';
    let qSnap;
    try { qSnap = await getDocs(query(collection(db, 'exam_questions'), where('examId', '==', examId), orderBy('order', 'asc'))); }
    catch (e) { qSnap = await getDocs(query(collection(db, 'exam_questions'), where('examId', '==', examId))); }
    // 채점/검토 화면은 정답을 보여줘야 하므로 exam_answers를 다시 합친다.
    const questions = await attachAnswersFrom(db, qSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0)));
      const typeLabel = { mc:'객관식', sa:'주관식', essay:'서술형', code:'코딩' };

      const pages = [];
      for (const p of selected) {
        const resSnap = await getDocs(query(collection(db,'exam_results'), where('asId','==',p.asId || fallbackAsId), where('studentId','==',(p._studentId || p.studentId || p.id.split('_').slice(1).join('_')))));
        const items = resSnap.docs.map(d=>({docId:d.id,...d.data()})).sort((a,b)=>(a.qIdx||0)-(b.qIdx||0));
        await ensureAnswerKo(db, items);
        const rows = items.map((r,ri) => {
          // questionId가 있으면 그걸로 찾는다 — 제출 뒤에 문항 순서를 바꿨으면 번호(qIdx)는 어긋난다.
          const q = (r.questionId && questions.find(qq=>qq.id===r.questionId)) || questions[r.qIdx] || {};
          let correctAnswerHtml;
          if (q.type === 'mc') {
            correctAnswerHtml = escHtml(q.options && q.options[parseInt(q.answer)] !== undefined ? `${parseInt(q.answer)+1}번. ${q.options[parseInt(q.answer)]}` : (q.answer??''));
          } else if (q.type === 'code') {
            correctAnswerHtml = (q.testCases && q.testCases.length)
              ? q.testCases.map((tc,ti)=>`<div style="margin-top:2px;">#${ti+1} 입력: <code>${escHtml(tc.input||'')}</code> → 출력: <code>${escHtml(tc.expected||'')}</code></div>`).join('')
              : '(테스트케이스 없음 — 코드 채점은 실행 결과로 판단)';
          } else {
            correctAnswerHtml = escHtml(q.answer||'');
          }
          const isCode = (r.type||q.type) === 'code';
          const rType = r.type||q.type;
          const typeColor = isCode ? '#7c4dff' : rType==='sa' ? '#22c55e' : rType==='essay' ? '#f59e0b' : '#2a5ce6';
          const answerBlock = isCode
            ? `<div style="background:#1a1f2e;color:#dde2f0;border-radius:10px;padding:14px 16px;margin-bottom:12px;overflow-x:auto;"><b style="color:#9aa4c0;font-size:0.82rem;">학생 답:</b><pre style="margin:8px 0 0;white-space:pre;font-family:'SF Mono',Consolas,monospace;font-size:0.86rem;line-height:1.6;">${escHtml(r.value||'(미답)')}</pre></div>`
            : `<div style="font-size:0.92rem;background:#f7f8fb;border-radius:10px;padding:12px 14px;margin-bottom:12px;white-space:pre-wrap;word-break:break-word;line-height:1.6;"><b>학생 답:</b> ${escHtml(r.value||'(미답)')}${r.valueKo ? `<br><span style="color:#555;"><b>한국어 번역:</b> ${escHtml(r.valueKo)}</span>` : ''}</div>`;
          return `
            <div style="border:1px solid #eaeaf0;border-radius:14px;padding:20px 22px;margin-bottom:16px;box-shadow:0 1px 3px rgba(0,0,0,0.04);break-inside:avoid;">
              <div style="font-size:0.8rem;font-weight:800;color:${typeColor};margin-bottom:8px;letter-spacing:-0.01em;">Q${(r.qIdx??ri)+1}. ${escHtml(typeLabel[r.type||q.type]||'')} · 배점 ${r.maxScore??q.points??0}점</div>
              <div style="font-weight:800;font-size:1.02rem;margin-bottom:6px;letter-spacing:-0.01em;">${escHtml(q.title||r.title||'')}</div>
              ${(r.content||q.content) ? `<div style="font-size:0.92rem;color:#444;margin-bottom:14px;white-space:pre-wrap;line-height:1.6;">${escHtml(r.content||q.content)}</div>` : ''}
              ${answerBlock}
              <div style="font-size:0.86rem;color:#555;margin-bottom:10px;line-height:1.7;"><b style="color:#333;">정답:</b> ${correctAnswerHtml}</div>
              <div style="font-size:0.9rem;font-weight:800;color:${(r.score||0)>=(r.maxScore||0)&&(r.maxScore||0)>0?'#1a8a3f':'#c0392b'};">획득 점수: ${r.score??0} / ${r.maxScore??0}</div>
              ${r.feedback ? `<div style="font-size:0.8rem;color:#999;margin-top:6px;">피드백: ${escHtml(r.feedback)}</div>` : ''}
            </div>`;
        }).join('');
        pages.push(`
          <div style="page-break-after:always;padding:40px 0;font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#1a1a1a;">
            <div style="max-width:760px;margin:0 auto;padding:0 24px;">
              <h1 style="font-size:1.5rem;font-weight:900;margin:0 0 6px;letter-spacing:-0.02em;">${escHtml(examTitle)}</h1>
              <div style="font-size:0.92rem;color:#666;margin-bottom:26px;">${escHtml(p.grade||'-')}학년 ${escHtml(p.class||'-')}반 ${escHtml(p.num||'-')}번 ${escHtml(p.name||'')} · 총점 ${p.totalScore??'-'} / ${p.totalPoints??'-'}</div>
              ${rows || '<div style="color:#999;">채점 결과가 없습니다.</div>'}
            </div>
          </div>`);
      }
            if (!win) throw new Error('팝업이 막혔어요. 이 사이트의 팝업을 허용해 주세요.');
      win.document.open(); win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escHtml(examTitle)} 결과</title>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
        <style>
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; color-adjust: exact; }
          @media print { body { margin:0; } }
          body { margin:0; background:#fff; }
        </style>
        </head><body>${pages.join('')}</body></html>`);
      win.document.close();
      setTimeout(() => win.print(), 600);
  } catch (e) { win?.close(); throw e; }
}

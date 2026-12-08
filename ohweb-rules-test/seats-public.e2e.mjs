// 공개용 자리 바꾸기(ohinfo/public/자리바꾸기.html) e2e — DB·로그인 없음, 브라우저 저장만.
// 명렬표 붙여넣기 → 교실 만들기 → 뽑기(테마마다) → 빠르게 모두 → 새로 고침해도 유지 → PDF 내려받기
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ROOT = new URL('../ohinfo/public', import.meta.url).pathname;
const NM = new URL('./node_modules', import.meta.url).pathname;
const SHOT = process.env.SHOT_DIR;
let fails = 0;
const ok = (label, cond, extra = '') => { if (cond) console.log('✅ ' + label); else { fails++; console.log('❌ ' + label + (extra ? ' — ' + extra : '')); } };

// 관리자 판과 같은 연출 파일이어야 한다
ok('seats-themes.js 가 관리자 판과 같음', readFileSync(path.join(ROOT, 'seats-themes.js'), 'utf8') === readFileSync(new URL('../ohweb/public/seats-themes.js', import.meta.url), 'utf8'));

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.extname(p)) p += '.html'; // Cloudflare Pages 처럼 .html 없이도 연다
  try { const body = readFileSync(path.join(ROOT, p)); res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(8096);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1, acceptDownloads: true });
await ctx.route('**/*', route => {
  const u = route.request().url();
  if (u.includes('cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js')) return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(NM, 'html2canvas/dist/html2canvas.min.js')) });
  if (u.includes('cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')) return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(NM, 'jspdf/dist/jspdf.umd.min.js')) });
  if (u.includes('cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js')) return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(NM, 'xlsx/dist/xlsx.full.min.js')) });
  if (u.startsWith('http://localhost:')) return route.continue();
  return route.abort();
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
const settled = () => page.waitForFunction(() => !document.querySelector('.tok') && !document.querySelector('#btnFire').disabled || document.querySelector('#leftCount').textContent === '0', null, { timeout: 15000 });

try {
  await page.goto('http://localhost:8096/' + encodeURIComponent('자리바꾸기'));
  await page.waitForSelector('#rsText', { timeout: 10000 });
  ok('처음 열면 명렬표 창', true);
  // 양식 내려받기 → 이름 채워 불러오기
  const [tpl] = await Promise.all([page.waitForEvent('download'), page.click('#rsTplCsv')]);
  const tplText = readFileSync(await tpl.path(), 'utf8');
  ok('CSV 양식 내려받기 (작성법 포함)', tpl.suggestedFilename() === '명렬표_양식.csv' && tplText.startsWith('\uFEFF# 작성법') && tplText.includes('번호,이름,앞에서 줄,왼쪽에서 열') && tplText.includes('\r\n30,,,') && tplText.includes('교사 기준') , tpl.suggestedFilename());
  const [tx] = await Promise.all([page.waitForEvent('download'), page.click('#rsTpl')]);
  const txPath = await tx.path();
  const xb = readFileSync(txPath);
  ok('엑셀 양식 내려받기 (xlsx)', tx.suggestedFilename() === '명렬표_양식.xlsx' && xb.subarray(0, 2).toString() === 'PK', tx.suggestedFilename());
  const XL = (await import('xlsx')).default;
  const wbx = XL.read(xb), rowsx = XL.utils.sheet_to_json(wbx.Sheets['명렬표'], { header: 1, defval: '' });
  ok('엑셀 양식 머리줄·작성법', rowsx[0].slice(0, 4).join('|') === '번호|이름|앞에서 줄|왼쪽에서 열' && String(rowsx[3][5]).includes('교사'), JSON.stringify(rowsx[0]));
  // 엑셀 양식에 이름·줄·열을 채워 올리기
  rowsx[1][1] = '김하늘'; rowsx[2][1] = '이도윤'; rowsx[2][2] = 1; rowsx[2][3] = 1;
  const wb2 = XL.utils.book_new(); XL.utils.book_append_sheet(wb2, XL.utils.aoa_to_sheet(rowsx), '명렬표');
  await page.setInputFiles('#rsFile', { name: '명렬표.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(XL.write(wb2, { type: 'buffer', bookType: 'xlsx' })) });
  await page.waitForFunction(() => document.querySelector('#rsCount').textContent.startsWith('2명 인식됨'));
  ok('엑셀 파일 불러오기 (줄·열 인식)', (await page.textContent('#rsCount')).includes('자리 고정 1명'), await page.textContent('#rsCount'));
  const filledCsv = tplText.replace('\r\n1,,,', '\r\n1,김하늘,,').replace('\r\n2,,,', '\r\n2,이도윤,,');
  await page.setInputFiles('#rsFile', { name: '명렬표.csv', mimeType: 'text/csv', buffer: Buffer.from(filledCsv, 'utf8') });
  await page.waitForFunction(() => document.querySelector('#rsCount').textContent === '2명 인식됨');
  ok('채운 CSV 양식 불러오기 (빈 줄 건너뜀)', true);
  // 엑셀에서 복사한 것처럼: 머리줄 + 탭, 학번 칸이 섞인 줄, 번호 없는 줄
  await page.fill('#rsName', '2학년 3반');
  await page.fill('#rsText', '번호\t이름\n1\t김하늘\n2\t이도윤\n3 박서연\n4,최지호\n5\t20305\t정하린\n6 강민준\n7 조수아\n8 윤지우\n9 장서준\n10 임예린');
  ok('10명 인식', (await page.textContent('#rsCount')) === '10명 인식됨', await page.textContent('#rsCount'));
  await page.click('#rsSave');
  // 교실이 없으니 교실 창이 이어서 뜬다
  await page.waitForSelector('#edGrid .ed-cell', { timeout: 5000 });
  await page.click('[data-preset="0"]');
  await page.fill('#edRows', '2'); // 12자리
  await page.click('#edSave');
  await page.waitForSelector('.seatgrid .seat');
  ok('자리 12개', await page.locator('.seat').count() === 12);
  ok('반 선택에 2학년 3반 (10명)', (await page.textContent('#selClass')).includes('2학년 3반 (10명)'));
  ok('정하린 번호 5 (학번 칸 무시)', (await page.textContent('#roster')).includes('5정하린'));

  for (const th of ['cannon', 'gacha', 'crane', 'card', 'swipe', 'balloon']) {
    const before = await page.locator('.seat.filled').count();
    await page.selectOption('#selTheme', th);
    await page.click('#btnFire');
    await page.waitForFunction(n => document.querySelectorAll('.seat.filled').length === n + 1 && !document.querySelector('.tok'), before, { timeout: 15000 });
    await settled();
    ok(`테마 ${th}`, (await page.locator('.seat.filled').count()) === before + 1);
  }
  await page.click('#btnAll');
  await page.waitForFunction(() => document.querySelector('#leftCount').textContent === '0' && !document.querySelector('.tok') && document.querySelector('#btnAll span').textContent === '빠르게 모두' && !document.querySelector('#btnReset').disabled, null, { timeout: 20000 });
  const filled = await page.evaluate(() => [...document.querySelectorAll('.seat.filled')].map(s => +s.dataset.no).sort((a, b) => a - b));
  ok('1~10번 자리 순서대로', JSON.stringify(filled) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), JSON.stringify(filled));
  const seat1 = await page.textContent('.seat[data-no="1"] .sname');

  // 새로 고침해도 그대로
  await page.reload();
  await page.waitForSelector('.seat.filled');
  ok('새로 고침 뒤 배치 유지', (await page.locator('.seat.filled').count()) === 10 && (await page.textContent('.seat[data-no="1"] .sname')) === seat1);
  if (SHOT) await page.screenshot({ path: SHOT + '/public-done.png' });

  // PDF
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('#btnPdf')]);
  if (SHOT) await dl.saveAs(SHOT + '/public.pdf');
  const file = await dl.path(), head = readFileSync(file).subarray(0, 5).toString();
  ok('PDF 내려받기', head === '%PDF-' && dl.suggestedFilename().includes('2학년 3반_자리배치_'), dl.suggestedFilename() + ' ' + head);
  ok('PDF 뒤 화면 원래대로', await page.evaluate(() => !document.body.classList.contains('pdf-mode')));

  // 명렬표 고치기: 한 명 추가해도 기존 배치는 유지
  await page.click('#btnEditRoster');
  await page.fill('#rsText', (await page.inputValue('#rsText')) + '\n11 한유나');
  await page.click('#rsSave');
  await page.waitForFunction(() => !document.querySelector('#modal').classList.contains('open'));
  ok('명렬표 고친 뒤 배치 유지', (await page.locator('.seat.filled').count()) === 10 && (await page.textContent('#leftCount')) === '1');

  // 자리 고정: 줄+열 = 그 자리, 열만/줄만 = 그 안에서 무작위, 없는 자리는 알림. 줄은 앞에서, 열은 교사 기준 왼쪽에서.
  await page.click('#btnNewRoster');
  await page.fill('#rsName', '고정반');
  await page.fill('#rsText', '번호\t이름\t앞에서 줄\t왼쪽에서 열\n1\t가나\t2\t1\n2\t다라\t1\t\n3\t마바\t\t1\n4\t사아\t\t\n5\t자차\t\t\n6\t하하\t9\t1');
  ok('줄·열 머리줄 인식', (await page.textContent('#rsCount')).includes('6명 인식됨 · 자리 고정 4명'), await page.textContent('#rsCount'));
  await page.click('#rsSave');
  await page.waitForFunction(() => !document.querySelector('#modal').classList.contains('open'));
  const seatName = n => page.textContent(`.seat[data-no="${n}"] .sname`).catch(() => '');
  ok('고정 학생이 처음부터 앉아 있지 않음(티 안 남)', (await page.locator('.seat.filled').count()) === 0 && (await page.locator('.seat.manual').count()) === 0 && (await page.textContent('#leftCount')) === '6');
  const lt = await page.textContent('#toast'); ok('저장 알림에 하하(줄 9) 안내', lt.includes('하하'), lt);
  // 여러 번 뽑아도 결과가 같다: 줄2+열1 → 12번 가나, 열1 → 6번 마바, 줄1 → 1~5번 다라
  for (let round = 0; round < 3; round++) {
    await page.click('#btnAll');
    await page.waitForFunction(() => document.querySelector('#leftCount').textContent === '0' && !document.querySelector('.tok') && document.querySelector('#btnAll span').textContent === '빠르게 모두', null, { timeout: 20000 });
    const dr = await page.evaluate(() => [...document.querySelectorAll('.seat.filled')].filter(e => e.textContent.includes('다라')).map(e => +e.dataset.no));
    ok(`뽑기 ${round + 1}: 가나 12번 · 마바 6번 · 다라 앞줄`, (await seatName(12)) === '가나' && (await seatName(6)) === '마바' && dr.length === 1 && dr[0] >= 1 && dr[0] <= 5 && (await page.locator('.seat.filled').count()) === 6 && (await page.locator('.seat.manual').count()) === 0, JSON.stringify(dr));
    await page.click('#btnReset'); await page.click('#mResetAll');
    ok(`다시 하기 ${round + 1}: 비어 있음`, (await page.locator('.seat.filled').count()) === 0);
  }
  // 한 번씩 뽑을 때도 고정 학생이 6번·12번 차례에만 나온다(6번은 다섯 번째 이후)
  for (let i = 0; i < 6; i++) { await page.click('#btnFire'); await page.waitForFunction(n => document.querySelectorAll('.seat.filled').length === n && !document.querySelector('.tok'), i + 1, { timeout: 15000 }); await settled(); }
  ok('한 번씩 뽑아도 고정 자리 유지', (await seatName(12)) === '가나' && (await seatName(6)) === '마바');

  await page.setViewportSize({ width: 390, height: 844 });
  ok('모바일 가로 넘침 없음', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
  if (SHOT) await page.screenshot({ path: SHOT + '/public-mobile.png', fullPage: true });
  ok('콘솔 오류 없음', !errors.length, errors.join(' | '));
} catch (e) {
  fails++; console.log('❌ 예외: ' + e.message);
  if (SHOT) await page.screenshot({ path: SHOT + '/public-error.png' }).catch(() => {});
  if (errors.length) console.log(errors.join('\n'));
}
await browser.close(); srv.close();
console.log(fails ? `\n실패 ${fails}건` : '\n전부 통과'); process.exit(fails ? 1 : 0);

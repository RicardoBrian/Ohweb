// 견본용 가짜 명렬표와 교실(손으로 쓴 파일 — build.py 가 덮어쓰지 않는다). 처음 열 때만 넣고, 고친 것은 그대로 둔다.
(function () {
  if (localStorage.getItem('seats_rosters')) return;
  const names = '김하늘 이바다 박서준 최은비 정도윤 한지우 강민서 조하린 윤시우 장예나 임건우 오수아 서준호 신유나 권지호 황다은 안태윤 송채원 류현우 홍소율 전재민 고은서 문성준 양지안 손우진 배나연 백승호 허다인'.split(' ');
  localStorage.setItem('seats_rosters', JSON.stringify([{ id: 'demo1', name: '1학년 1반 (견본)', students: names.map((name, i) => ({ id: 'd' + (i + 1), number: String(i + 1), name })) }]));
  localStorage.setItem('seats_rooms', JSON.stringify([
    { id: 'room1', name: '교실', rows: 5, cols: 8, cells: 'ss.ss.ss'.repeat(5), order: 'row' },
    { id: 'room2', name: '컴퓨터실', rows: 5, cols: 9, cells: 'ssss.ssss'.repeat(5), order: 'row' },
  ]));
})();

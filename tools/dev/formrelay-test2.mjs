// 사전 폼과 같은 구조(학교급 → 쪽 이동, 표 문항, 서술형)로 선생님 계정에 만든 시험 폼에 응답 한 건. 진짜 폼엔 보내지 않는다.
import { buildBody, submitToGoogle } from '../../ohinfo/lib/formrelay.js';
const spec = { form: 'https://docs.google.com/forms/d/e/1FAIpQLSffCil_bf8WygDyD_utjo0K09HcAb_cQKaRazyNhmdR8k97_w/formResponse', pageHistory: '0,2,3,4',
  info: { level: 982301811 }, subject: '', rows: [{ entry: 1091469527 }, { entry: 942769330 }, { entry: 2116481683 }], longs: [{ entry: 612197397 }] };
const scale = ['1 전혀 그렇지 않다', '2 그렇지 않다', '3 보통이다', '4 그렇다', '5 매우 그렇다'];
const body = buildBody(spec, { schoolName: '테스트중학교', grade: '1', class: '9', number: 99 }, { rows: [4, 2, 5], longs: ['[시험2] 쪽 이동 확인용'] }, scale);
console.log(body.toString());
console.log(await submitToGoogle(spec, body));

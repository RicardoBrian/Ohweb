// 설문 넘기기 시험: 선생님 구글 계정으로 만든 공개 시험 폼(테스트용 설문)에 응답 한 건을 실제로 보낸다. 진짜 설문 폼엔 보내지 않는다.
//   node tools/dev/formrelay-test.mjs
import { buildBody, submitToGoogle } from '../../ohinfo/lib/formrelay.js';
const spec = { form: 'https://docs.google.com/forms/d/e/1FAIpQLSdaI6U_2r_UGAlsU0jN6qgRSGzyvplyZfiCsgQM_an6u4p1oQ/formResponse',
  info: { school: 1231589743, level: 898243970, grade: 1131037536, class: 553730320 }, subject: '', rows: [{ entry: 2122481303 }, { entry: 1896849688 }], longs: [{ entry: 1818948722 }] };
const scale = ['전혀 그렇지 않다', '그렇지 않다', '보통이다', '그렇다', '매우 그렇다'];
const body = buildBody(spec, { schoolName: '테스트중학교', grade: '1', class: '9', number: 99 }, { rows: [4, 2], longs: ['[시험] 번역된 한국어 답 확인용'] }, scale);
console.log(body.toString());
console.log(await submitToGoogle(spec, body));

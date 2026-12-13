#!/usr/bin/env bash
# kaká 테스트 묶음을 차례로 돌리고 한 줄씩만 보여 준다(실패한 줄은 다 보여 준다).
# 사용: npm run test:kaka-all
export LC_ALL=en_US.UTF-8 LANG=en_US.UTF-8
cd "$(dirname "$0")"; node build-fbcdn.mjs >/dev/null; fail=0
node notion-import.test.mjs >/dev/null && echo "✅ notion-import" || { echo "❌ notion-import"; fail=1; }
node notion-redirect.test.mjs >/dev/null && echo "✅ notion-redirect" || { echo "❌ notion-redirect"; fail=1; }
node notion-tools.test.mjs >/dev/null && echo "✅ notion-tools" || { echo "❌ notion-tools"; fail=1; }
node lesson-slides.test.mjs >/dev/null && echo "✅ lesson-slides" || { echo "❌ lesson-slides"; fail=1; }
node import-plan.test.mjs >/dev/null && echo "✅ import-plan" || { echo "❌ import-plan"; fail=1; }
node db-channel.test.mjs >/dev/null && echo "✅ db-channel" || { echo "❌ db-channel"; fail=1; }
node teacher-link.test.mjs >/dev/null && echo "✅ teacher-link" || { echo "❌ teacher-link"; fail=1; }
node drive-store.test.mjs >/dev/null && echo "✅ drive-store" || { echo "❌ drive-store"; fail=1; }
for t in teacher-api; do
  out=$(npx firebase emulators:exec --only firestore,auth --project ohweb-93062 "node $t.test.mjs" 2>&1)
  if grep -qE "^❌" <<<"$out"; then fail=1; echo "❌ $t"; grep -E "^❌" <<<"$out" | sed 's/^/   /'; else echo "✅ $t — $(grep -c '^✅' <<<"$out") checks"; fi
done
out=$(npx firebase emulators:exec --only firestore --project teacher-x "node teacher-rules.test.mjs" 2>&1)
if grep -qE "^❌" <<<"$out"; then fail=1; echo "❌ teacher-rules"; else echo "✅ teacher-rules — $(grep -c '^✅' <<<"$out") checks"; fi
for t in ohdlet admin exam-course kaka-exam kaka-exam-grade kaka-exam-question kaka-exam-live kaka-exam-assign kaka-course kaka-doc kaka-student kaka-python kaka-flow kaka-scratch kaka-tools kaka-ailab kaka-present kaka-move kaka-obs kaka-assess kaka-assess-tools kaka-record kaka-grade kaka-assessblock kaka-absent kaka-sheet; do
  out=$(npx firebase emulators:exec --only firestore,auth --project ohweb-93062 "node $t.e2e.mjs" 2>&1)
  n=$(grep -c "^✅" <<<"$out" || true)
  if grep -qE "^❌|실패" <<<"$out"; then fail=1; echo "❌ $t — $n passed"; grep -E "^❌" <<<"$out" | sed 's/^/   /'; else echo "✅ $t — $n checks"; fi
done
exit $fail

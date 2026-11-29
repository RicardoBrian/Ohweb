#!/usr/bin/env bash
# 맥 AI 채점 워커를 최신 main 으로 다시 띄운다. 워커는 사용자 작업 폴더(~/code/Ohweb, 커밋 안 한 작업이 있음)가 아니라
# 전용 사본 ~/code/Ohweb-worker(origin/main 을 그대로 꺼낸 git worktree)에서 돈다. tools/ai-grading 을 고쳐 합친 뒤 실행.
set -euo pipefail
MAIN="$HOME/code/Ohweb"; W="$HOME/code/Ohweb-worker"
git -C "$MAIN" fetch -q origin main
if [ -d "$W" ]; then git -C "$W" checkout -q --detach origin/main; else git -C "$MAIN" worktree add -q --detach "$W" origin/main; fi
bash "$W/tools/ai-grading/install.sh" >/dev/null
echo "워커 갱신: $(git -C "$W" log -1 --format='%h %s' | cut -c1-70)"

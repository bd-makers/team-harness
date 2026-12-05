---
description: ".claude/rules → .cursor/rules 미러 재생성(단방향) + post-commit·pre-push 훅 재설치 (--no-hooks: 미러만)"
phase: Maintenance
---

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/harness-team.mjs" sync
```

하는 일은 둘뿐이다: `.claude/rules/*.md`를 `.cursor/rules/*.mdc`로 미러(원본이 사라진 미러는 정리)하고
git post-commit·pre-push 훅을 재설치한다. symlink를 만들지 않으며, 에이전트 파일(`AGENTS.md`/`CLAUDE.md`) 갱신은
`/harness-init` 재실행이 담당한다.

훅 관리자(lefthook·husky 등)가 pr-check를 자기 설정으로 돌리는 저장소에서는 훅을 건드리지 않고 미러만 갱신한다 —
플래그 없는 sync는 관리자 훅 맨 위에도 블록을 넣어 검사가 두 번 돈다(README pre-push 절).

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/harness-team.mjs" sync --no-hooks
```

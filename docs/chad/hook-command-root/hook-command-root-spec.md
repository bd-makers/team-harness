# hook-command-root — Spec

## 목적 / 요구사항

템플릿이 셸 훅을 `./.claude/hooks/x.sh`로 배선해, 세션이 `cd`로 프로젝트 루트를 벗어나면 훅이 exit 127(non-blocking)로 실패한다.
위험 명령 차단·커밋 게이트가 빠진 채 명령이 실행된다(다운스트림 한 곳에서 실측).
세션의 현재 폴더와 무관하게 훅이 실행되고, 게이트는 현재 작업 트리를 검사해야 한다. 기존 설치본에도 중복 배선 없이 도달해야 한다.

## 범위 (In / Out)

- **In**: 템플릿 셸 훅 6개의 command, 훅이 부르는 CLI 명령(`gate commit`·`gate format`·`boundary checkpoint`·`session-context`)의 대상 폴더, `init`·`migrate`의 옛 경로 변환, `doctor`의 배선 인식
- **Out**: 그 밖의 CLI 명령의 대상 폴더 — 훅이 부르지 않아 이 결함과 무관하다
- **Out**: 사용자가 직접 쓴 훅 command 변환 — 의도를 알 수 없다. 정확히 옛 템플릿 형태만 바꾼다

## 원천 검토 (R1)

- 없음 — 다운스트림 세션 기록과 재현으로 확인한 결함

## 설계 / 접근

- 훅 경로: `"${CLAUDE_PROJECT_DIR}/.claude/hooks/x.sh"` (기존 `observe-tools.mjs`와 같은 형태)
- 대상 폴더: 현재 폴더에서 위로 가장 가까운 표식 파일(`gate`는 `gates.json`, 나머지는 `active.json`). git 작업 트리 안에서만 찾고, 없으면 종전처럼 현재 폴더다.
  - `CLAUDE_PROJECT_DIR`은 쓰지 않는다 — 세션 도중 worktree로 들어가면 시작 폴더에 남아 다른 트리를 검사한다.
  - git 루트를 쓰지 않는다 — git 저장소의 하위 폴더에 하네스를 설치한 프로젝트에서 게이트가 꺼진다.
- 기존 설치: `upgradeHookPaths`가 템플릿이 배선하는 스크립트의 옛 형태만 바꾼다. `args`가 있는 훅은 셸 없이 실행돼 따옴표가 파일명이 되므로 건너뛴다. `init`은 병합 전에, `migrate`는 별도 단계로 부른다.

## Ontology

- **훅 스크립트 위치**: `CLAUDE_PROJECT_DIR` 기준. **검사 대상 트리**: 현재 폴더 기준. 둘은 다를 수 있다.

## Ambiguity 자가진단

- [x] **Goal 명확도** (40%) — 현재 폴더와 무관하게 훅이 실행되고 현재 트리를 검사한다
- [x] **Constraint 명확도** (30%) — 사용자 커스터마이즈 보존, 중복 배선 없음
- [x] **Success 기준** (30%) — 하위 폴더·worktree 훅 테스트 통과, 옛 설치본의 init 병합 결과가 템플릿과 같음
- [x] **Context 명확도** (brownfield 한정) — harness.mjs, migrate.mjs, bin, 템플릿 settings.json
- [x] **Ambiguity ≤ 0.2** — 위 항목 가중합 ≥ 0.8

## 참고

- 다운스트림이 같은 결함을 임시 배선으로 먼저 막았다(plan 「참고」)

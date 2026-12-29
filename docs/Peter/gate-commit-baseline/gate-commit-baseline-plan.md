# gate-commit-baseline — Plan

## 목표
원래 있던 오류가 많은 저장소에서 커밋 게이트가 이 변경이 만들지 않은 실패로는 막지 않고, 새 실패는 계속 막게 합니다.
`gates.json`의 `commandOptions`(변경 glob `changed` + 기록된 기준선 `baseline`)와 `gate baseline` 동사로 구현하며, 언어 지식은 node 프리셋 데이터에만 둡니다.
방향은 B+D로 정했습니다(spec D-1). 기준선 증가는 MR 리뷰에 맡기고(D-6), 프리셋은 두 선언을 기본으로 제안합니다(D-7).

## 단계
- [x] [사람] spec 검토 승인 — Peter (2026-12-11)
- [x] spec/plan 다이어그램 작성 → docs/Peter/gate-commit-baseline/gate-commit-baseline-diagram.html
- [x] 실패 테스트 먼저 — `tests/gate-command.test.mjs` S1–S6, `tests/presets.test.mjs` S7 (spec Done evidence의 테스트 이름 그대로)
- [x] `commandOptions` 읽기·형태 검증(설정 오류) — `src/commands/gate.mjs`
- [x] `changed` 건너뛰기 — `changedFiles()` 재사용, `gate format`과 같은 glob 관례, 객체 모양은 `selectByChange` 뒤에 적용
- [x] `baseline` 판정 — 출력 캡처(`maxBuffer` 명시), `match` 필터·`normalize`·다중집합 차이, 판정 표 5행, 신규 줄만 출력, systemMessage 요약
- [x] `gate baseline` 동사 — 기록·증감 출력·귀속 불가 거부, usage 문자열
- [x] 프리셋 → 제안 — `templates/presets/node.json` tsc 항목, `evaluate`/`buildProposal`(단일 모양)·`applyProposal`·`describeProposal`, `gate suggest` 덮어쓰기 경고에 기존 키
- [x] 문서 — `CHANGELOG.md` Unreleased(minor, 소비자 영향·`gate baseline` 사용법·기준선 증가는 리뷰 대상), `docs/harness-cycle.md` S5 행
- [x] 검증 — `mise exec node@24.22.1 -- npm test`, `node bin/harness-team.mjs doctor`, scratchpad e2e(yarn 머리말 + tsc 형식 가짜 명령으로 baseline → 통과 → 1줄 추가 → 차단)를 명령·출력으로 artifact에 남김
- [x] 리뷰 — `harness-team review codex`(D2), 결과를 artifact `## Reviews`에 기록 — 이 PC에 codex CLI가 없어 사용자 지정으로 claude 엔진 리뷰(2026-12-11), P3 4건 반영
- [x] ship 완료
- [x] PR #210 리뷰 반영(hsleedevelop CHANGES_REQUESTED, 2026-12-14) — 테스트 먼저(`리뷰 A`·`리뷰 C`, spec S8·S9): 진단 키의 저장소 루트 경로 `<root>` 치환(A)·맞지 않는 `commandOptions` 키 경고(C) — `src/commands/gate.mjs`
- [x] 리뷰 반영 문서 — `docs/decisions.md` D11 정정(B), `CHANGELOG.md` 경로 치환·키 경고·알려진 한계(D), spec In/Out·D-10·Ontology·S8·S9
- [x] 리뷰 반영 검증 — 실제 tsc로 두 경로 확인, `npm test`·`doctor`·`release --dry-run`·`scenario check`·`pr-check`·`done`과 최신 main 병합 `npm test`를 명령·출력으로 artifact에 남김
- [x] codex 리뷰(리뷰 권장 E, 선택) — 미실행(이 Mac의 codex 로그인 토큰 만료로 `review codex` exit 1, 다시 로그인은 사용자 몫이라 하지 않음 — artifact `## Reviews`)
- [x] PR #210 재리뷰 Minor 1(hsleedevelop, 2026-12-14) — `<root>` 치환을 경로 경계(뒤에 `/`·따옴표·문자열 끝)에서만, 테스트 먼저(spec S10) — `src/commands/gate.mjs` `runCaptured`
- [x] 재리뷰 Minor 2 — `strayOptionsWarning` 뒤 `console.error` 중복을 한 곳으로(통과 systemMessage 동작 유지)
- [x] 재리뷰 Minor 3 — `commitCommands` → `allCommitCommands` 이름 변경
- [x] 재리뷰 Minor 4 — `docs/decisions.md` D11 2026-12-14 정정을 별도 문단으로 옮김(의미 그대로)
- [x] 재리뷰 Minor 5 — 요청 밖 동작(경고를 통과 systemMessage에도 실음) 확인, 변경 없음
- [x] 재리뷰 Minor 6 — 현재 tip에서 `harness-team review codex`(D2), 발견은 D6대로 재현·판별 — tip `1ff168e`, codex-cli 0.177.4 `--model gpt-6-luna`, P2 2건 모두 오탐(main 쪽 drift, 조치 없음)
- [x] 재리뷰 반영 문서·검증 — artifact `## Reviews`(2026-12-15)·`CHANGELOG.md`, `npm test`·`scenario check`·`doctor`·`pr-check`·`done`을 명령·출력으로 남김
- [x] PR #210 3차 리뷰(hsleedevelop, 2026-12-26) — `strayOptionsWarning` → `warnStrayOptions` 이름 변경(동작 그대로) — `src/commands/gate.mjs`
- [x] 최신 main(0.60.0, `c7ad563`) 병합 — 충돌은 `CHANGELOG.md` 하나, 이 PR 항목을 새 Unreleased 절로
- [x] 3차 리뷰 반영 검증·기록 — 병합 상태에서 `npm test`·`docs:check`·`scenario check`·`doctor`, artifact `## Reviews`(2026-12-26)

## Ontology 변경 로그
*개념이 새로 정의되거나 의미가 바뀌면 한 줄로 기록. spec.md의 Ontology 섹션을 갱신할 트리거가 된다.*

- 2026-12-11: 명령 옵션(`commandOptions`)·변경 glob·진단 줄·정규화·기준선·신규 줄·귀속 불가 실패를 새로 정의했습니다(spec Ontology).
- 2026-12-14: 정규화 앞에 저장소 루트 경로 치환(`<root>`) 단계를 더했습니다(spec Ontology "정규화", D-10 — PR #210 리뷰).
- 2026-12-15: 루트 경로 치환은 경로 하나 전체일 때만(루트 바로 뒤가 `/`·따옴표·줄 끝) 합니다(spec Ontology "정규화", D-10 재리뷰 정정 — PR #210 재리뷰).

## 참고
- 설계·판정 표·후보 비교: `gate-commit-baseline-spec.md` `## 설계 / 접근`
- bodoc4 적용 MR(migrate → `gate suggest`/손 편집 → `gate baseline` → 커밋)은 이 task 밖입니다. 선행 확인: bodoc4 `yarn run test` 통과 여부(spec D-9)

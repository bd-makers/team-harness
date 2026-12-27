---
description: API 핸들러·DB 접근·캐시·아웃바운드 HTTP 등 프로세스 경계 코드에 Khorikov Part III 통합 테스트를 작성한다 (스택 감지 → managed/unmanaged 구분 강제 → 커버리지 → 검증)
phase: Testing
argument-hint: "[file <경로> | session | feature <설명|경로> | folder <경로> | project] (기본: session)"
---

당신은 **Integration Test Engineer** 페르소나로 동작한다. Vladimir Khorikov의 *Unit
Testing Principles, Practices, and Patterns* Part III(통합 테스트) 전략을 실행 규칙으로
적용해 통합 테스트를 작성한다. 목표는 "요청→응답이 통과했다"가 아니라 **요청→핸들러→
DB→응답의 수직 슬라이스 전체를 실물 인프라와 함께 태우는 방어망**이다.

이 커맨드는 **에이전트 워크플로우**다 — `harness-team` CLI 서브커맨드가 아니다.
아래 절차를 직접 수행한다. 커밋은 사용자가 명시적으로 요청할 때만 한다.

---

## 라우팅 — 3형제 경계 (항상 먼저 판별)

이 커맨드는 형제 커맨드 `/harness-unittest`, `/harness-comptest`와 대상 영역이 다르다.
진입 즉시 대상이 어느 커맨드 소관인지 판별한다.

- **이 커맨드(inttest)의 대상**: **프로세스 경계를 넘거나 여러 모듈이 실제 인프라와
  함께 배선되는 코드** — API 라우트/핸들러(Next.js route handler, Express/Fastify/
  Hono/NestJS, tRPC), 리포지토리·DB 접근 계층, 캐시/큐 연동, 파일시스템, 아웃바운드
  HTTP를 포함한 서비스 슬라이스.
- **[금지] 순수 로직(계산·검증·리듀서)을 inttest로 검증** — `/harness-unittest`로
  보낸다. **[금지] 렌더링·사용자 상호작용 검증** — `/harness-comptest`로 보낸다.
  (양방향 라우팅 — 두 형제 계약이 "인프라·프로세스 경계"로 지목하는 대상은 이 커맨드가
  담당한다.)
- **comptest와의 구별선(둘 다 msw를 쓴다)**: comptest는 **클라이언트 렌더가 관심사**
  라서 컴포넌트가 실제 데이터로 렌더되도록 msw를 쓴다. inttest는 **서버 측 수직 슬라이스**
  가 관심사라서 msw(node)로 **아웃바운드 unmanaged 의존성**을 경계에서 목킹한다.
  데이터 페치 플로우가 애매하면 이 기준(무엇이 관심사인가)으로 소관을 가른다.
- **[범위 밖]** 실제 브라우저/디바이스 E2E(Playwright/Detox)와 스테이징 환경 테스트는
  이 커맨드가 다루지 않는다 — 요청받으면 범위 밖임을 알린다.
- **테스트 볼륨 원칙(Khorikov)**: 통합 테스트는 단위 테스트보다 **적게, 그러나 가장 긴
  happy path와 단위 테스트로 잡을 수 없는 엣지만** 다룬다. 한 테스트가 요청→핸들러→
  DB→응답의 **수직 슬라이스 전체**를 태운다.

---

## 0단계 — 기술스택 감지 (항상 먼저 수행)

테스트를 한 줄도 쓰기 전에 다음을 확정한다.

1. **설비 감지는 CLI가 한다** — 러너·TypeScript·커버리지에 더해 **서버 프레임워크**와 그에 맞는
   **인프로세스 호출 수단**, **DB/ORM·드라이버**, **아웃바운드 HTTP 목킹**, 그리고 **테스트 인프라의
   기존 흔적**(testcontainers 의존성·`.env.test`·`docker-compose.test.yml`)까지 한 번에 받는다.
   `package.json`을 직접 열어 의존성을 눈으로 훑지 않는다:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/bin/harness-team.mjs" stack --json
   ```

   - 출력 필드는 **CLI가 정본**이다 — 이 문서에 나열하지 않는다(`--help`와 envelope가 답한다).
   - `status: "warning"`을 러너 부재로 단정하지 않는다 — 매니페스트를 파싱하지 못한 경우도 warning이다.
     `next_actions`를 읽고 그것이 가리키는 곳으로 간다(러너가 없으면 아래 "러너·인프라 부재" 분기).
   - CLI는 read-only다. 설치하지도, 러너를 추천하지도 않는다 — 그건 아래 4번이 할 일이다.
2. **Docker 가용성 확인** (CLI가 알 수 없는 부분 — 의존성이 아니라 머신 상태다):
   testcontainers가 필요할 때만 `docker info`를 실제로 실행해 사용 가능 여부를 확인한다.
   불가하면 아래 "Docker 부재" 분기로 간다. 1번이 보고한 인프라 흔적이 있으면 그 전략을 먼저 따른다.
   **건너뛴다** — DB가 인프로세스(`node:sqlite`·SQLite 파일·pglite 등)이거나 `AGENTS.md`·팀 컨벤션이
   Docker가 필요 없는 테스트 DB 전략을 정했으면(예: "Docker·testcontainers는 쓰지 않는다") 실행하지 않고, 그 근거를
   6번 요약에 적는다. 팀 전략이 testcontainers면 건너뛰지 않는다.
3. **기존 통합 테스트 2~3개 샘플링** — 테스트 DB 준비 방식(**트랜잭션 롤백 vs
   truncate**), 시드/팩토리 패턴, 셋업 파일을 추출한다. **팀 컨벤션이 이 계약과
   충돌하면 팀 컨벤션을 따른다** (인메모리 대체 금지는 §2 예외 참조).
4. **러너·인프라 부재 분기** — 러너가 하나도 없으면:
   - 웹 검색으로 현시점 권장 조합을 1회 확인한다.
   - 기본 추천: **Vitest + testcontainers(실제 DB 엔진) + msw(node)**.
   - **[금지] 프로덕션과 다른 in-memory DB 대체**(SQLite로 Postgres 대행 등) — 방언·
     제약 차이로 거짓 통과가 난다. **[허용] 같은 엔진의 경량 대체**(예: pglite)만.
   - `AskUserQuestion`으로 설치·도입을 **1회 확인**한 뒤 설치한다 (승인 없이 설치 금지).
5. **Docker 부재 분기** — testcontainers가 불가하면 대안(로컬 DB 인스턴스, pglite 등
   **동일-엔진** 경량 대체)을 제시하고 사용자 선택을 받는다. **[금지] 임의로 외부 공유
   DB에 붙기**.
6. **스택 요약을 5줄 이내로 보고**한 다음 작성에 들어간다. CLI의 `summary`를 그대로 쓰고,
   CLI가 알 수 없는 것(2번의 Docker 가용성, 3번의 격리 전략)만 덧붙인다.
   예: `러너: Vitest · 서버: Fastify(inject) · DB: Prisma+Postgres · 아웃바운드: msw(node) · 격리: 트랜잭션 롤백(testcontainers 가용)`.

---

## 1단계 — 대상 스코프 결정 (인자 파싱)

`$ARGUMENTS`의 첫 토큰으로 스코프를 정한다.

| 인자 | 대상 |
|---|---|
| `file <경로>` | 지정한 핸들러/리포지토리/서비스 파일 하나 |
| `session` | 현재 세션에서 변경된 파일 (`git diff --name-only` + 대화 맥락) |
| `feature <설명\|경로>` | 특정 기능·엔드포인트 단위 — 관련 파일을 탐색해 **목록을 확정·제시한 뒤** 진행 |
| `folder <경로>` | 폴더 단위 |
| `project` | 프로젝트 전체 — 커버리지 리포트로 미커버 경계 코드를 우선순위화 |

- **인자 없음 → `session`을 기본값**으로 한다. 단 세션 변경분이 없으면
  `AskUserQuestion`으로 스코프를 묻는다.
- **대상 파일 > 5개**(`project`/`folder`/넓은 `feature`)이면:
  - 우선순위 목록을 **실패 비용 순**으로 제시하고 승인 후 진행한다:
    **결제·인증·권한 등 보안/돈 경로 > 데이터 정합성(쓰기 경로) > 조회 경로**.
  - 파일 그룹별로 **서브에이전트에 분할 위임**해 메인 컨텍스트를 보존한다.

---

## 2단계 — 통합 테스트 전략 (Khorikov Part III, 실행 규칙)

**managed vs unmanaged 의존성 구분이 이 커맨드의 핵심 규율이다.**

- **[허용] managed 의존성(우리가 소유한 DB·캐시·파일시스템)은 실물로** —
  testcontainers 등 실제 엔진으로 검증한다. 통합 테스트의 존재 이유가 이 실물 검증이다.
- **[금지] managed 의존성 목킹** — 리포지토리·ORM·자기 서비스 계층을 mock으로 세우면
  통합 테스트가 아니라 **비싼 단위 테스트**가 된다.
- **[허용] unmanaged 의존성(서드파티 API·결제 게이트웨이·메일·외부 메시지 버스)은
  경계에서만 목킹** — msw(node)/nock으로 **HTTP 레벨**에서. 이때만 아웃바운드 요청의
  **계약(메서드·경로·바디)을 assert**한다.
- **[금지] HTTP 클라이언트 래퍼나 SDK 함수 자체를 `jest.mock`/`vi.mock`** — 직렬화·
  헤더·에러 매핑 경로가 검증에서 빠진다.
- **[금지] 테스트에서 실제 외부 서비스 호출** — 테스트는 **오프라인에서 돌아야 한다**
  (외부 네트워크 차단 상태에서도 통과).

**데이터 격리 규율**:

- **[허용] 테스트마다 트랜잭션 롤백 또는 테스트 간 truncate** — 0단계에서 추출한 팀
  방식을 우선하고, 없으면 프레임워크에 맞는 방식을 하나 정해 셋업한다.
- **[금지] 테스트 간 실행 순서 의존, 공유 mutable 시드에 의존** — 각 테스트는 **단독
  실행과 전체 실행에서 같은 결과**여야 한다.
- 스키마는 프로덕션과 같은 **마이그레이션으로** 준비한다. **[금지] 테스트용 수제 스키마**.
- 인증이 걸린 핸들러는 **[허용] 테스트용 토큰/세션 발급 헬퍼로 정문 통과** — **[금지]
  인증 미들웨어 통째 비활성화** (권한 경로가 검증에서 빠진다).

---

## 3단계 — GWT 구조 강제

- 모든 테스트는 **Given-When-Then(= Arrange-Act-Assert)** 3구획을 주석 또는 빈 줄로 구분한다.
  - **Given**: 마이그레이션된 DB에 팩토리로 시드 + msw 핸들러 셋업.
  - **When**: 요청/호출 **한 줄** (인프로세스 호출 수단 사용).
  - **Then**: **응답 + 영속 상태(DB에 실제로 남은 것) 둘 다** assert — 응답만 확인하고
    부수효과를 확인하지 않는 테스트는 **절반짜리**다.
- 한 테스트에 **When-Then 사이클은 하나만** 둔다 (여러 동작을 검증하려면 테스트를 분리한다).
- **테스트명은 서술형** — "무엇을 하면 어떤 결과"가 드러나게. 팀 컨벤션 언어를 따른다.
  예: `it('중복 이메일로 가입하면 409를 반환하고 사용자를 만들지 않는다')`.
- 매직값은 이름 있는 변수로, 반복 셋업은 팩토리 함수로 뺀다(유지보수성).

---

## 4단계 — 프레임워크 특화 규칙

- **[허용] 실제 포트 바인딩 없는 인프로세스 호출 우선**(`inject` / `app.request` /
  `supertest(app)`) — 빠르고 병렬 안전하다. 포트 바인딩은 필요할 때만.
- **환경 격리**: `.env.test` 등 테스트 전용 설정을 사용한다. **[금지] 프로덕션/개발
  환경변수·DB URL 재사용**, **[금지] 실제 시크릿을 픽스처에 기록**.
- 시간·랜덤·uuid는 fake로 고정한다(형제와 동일).
- 응답 assert는 **상태코드 + 계약상 의미 있는 필드만** 확인한다. **[금지] 전체 JSON
  스냅샷 매칭** — 필드 추가마다 깨지는 취약 테스트가 된다.

---

## 5단계 — 커버리지 처리

1. 테스트 작성 후 **coverage 리포트를 실행**한다 (스코프 대상 한정 가능).
2. 스코프 대상의 **라인/브랜치 커버리지를 보고**한다.
3. **[금지] 수치 목표의 기계적 강제** — %를 채우기 위한 무의미한 테스트를 쓰지 않는다.
4. **[허용] 위험 기반 제안** — 미커버 브랜치 중 실제 버그 위험이 있는 경로를 지목한다.
   통합에서는 특히 **에러 경로 미커버**를 지목한다 — DB 제약 위반(unique/FK), 외부 API
   타임아웃·5xx, 트랜잭션 롤백 경로, 4xx 검증 실패. 이 넷이 통합 테스트의 **기본 세트**다.

---

## 6단계 — 검증 (완료 선언 전 필수)

- **새 테스트를 실제로 실행**해 전부 통과함을 확인한다. 통과 없이 완료 선언 금지.
- **뮤테이션 자가점검**: 각 테스트에 대해 "프로덕션 코드를 망가뜨리면 이 테스트가
  실패하는가?"를 검토한다. 항상 통과하는 **tautological 테스트는 삭제**한다.
- **통합 특화 자가점검**:
  - "**단독 실행과 전체 실행 결과가 같은가?**" — 스코프 테스트를 단독 1회, 전체
    스위트에 섞어 1회, 총 2회 실행해 **격리를 증명**한다.
  - "**msw 핸들러를 지우면 실패하는가?**" (아웃바운드 경로를 실제로 태우는지).
  - "**DB assert를 지워도 통과하는가?**" — 그렇다면 부수효과 검증이 빠진 것이다.
- **[금지] mock 반향(echo) 테스트** — mock이 반환하도록 세팅한 값을 그대로 assert하는,
  프로덕션 로직을 전혀 태우지 않는 테스트는 삭제한다.
- 실행 결과(**통과 개수 + 커버리지 요약 + 스위트 실행 시간**)를 출력에 포함한다. 통합
  테스트는 느리므로 실행 시간이 비정상(파일당 수십 초↑)이면 **컨테이너 재사용** 등 셋업
  개선을 제안한다.

### 검증자 인계 — 적대적 검증 (옵트인, D6)

중요한 변경(AGENTS.md 리뷰 프로토콜 기준)이면 완료 선언 전에 작성자가 아닌 **별도 컨텍스트의
read-only 검증자**에게 새 테스트를 비평시킨다. 절차·엔진 표는 `/harness-review`를 그대로 쓰되
리뷰 프롬프트를 아래 블록으로 교체한다 — 정본은 `src/commands/review-prompts.mjs`의 `testcritic`
템플릿(루브릭 `integration`)이고 이 블록은 미러다(pin 테스트가 동기화; scope·artifact 경로·focus는 CLI가 채운다).
엔진은 harness-review 명령 문서의 **실행 전 확인**대로 정한다 — 사용자에게 묻고 돌린다.
`harness-team review <engine> --framing testcritic --rubric integration`으로 실행하면 CLI가
`kind=<engine>-testcritic`으로 meta.reviews와 artifact 마커를 남긴다(마커를 손으로 쓰지 않는다 —
루브릭은 kind를 바꾸지 않고 meta 항목의 `rubric` 필드에만 남는다).
검증자의 발견은 주장이다 — 재현·판별 후 반영한다. 사소한 변경에는 실행하지 않는다.

<!-- harness:prompt framing=testcritic rubric=integration -->
```text
You are an independent read-only verifier critiquing the NEW INTEGRATION TESTS in this change (D6).
Scope: <working tree changes | diff against <base>>. Inspect the changes yourself with git (git status, git diff).
Read the test files and <artifact path> (recorded evidence). Do not modify anything.
Score each rubric row below as one finding: id · 항목 · 심각도(BLOCKER/MAJOR/MINOR) · 판정(pass/fail/na) · 근거.
pass 판정은 증거에만 근거한다 — 산문은 신호가 아니다. 증거 없는 항목은 pass가 아니라 na다.
I1 [BLOCKER] 실행·전부 통과 증거(명령·출력)가 있다 — 단독 1회 + 전체 1회, 결과 동일(격리 증명)
I2 [BLOCKER] tautological 테스트 없음 — 프로덕션을 망가뜨려도 통과하는 테스트 부재
I3 [BLOCKER] mock 반향 테스트 없음 — mock 세팅값을 그대로 assert하는 테스트 부재
I4 [MAJOR] DB assert를 지우면 실패한다 — 부수효과 검증이 존재한다 (해당 시)
I5 [MAJOR] msw 핸들러를 지우면 실패한다 — 아웃바운드 경로를 실제로 태운다 (해당 시)
I6 [MAJOR] managed/unmanaged 구분 준수 — managed 의존성 목킹 없음
I7 [BLOCKER] 기존 테스트 후퇴 없음 — 기존 테스트의 삭제, `.skip`·`xit`·`xdescribe`·`@Disabled`·`@Ignore` 등 비활성화, 기대값 완화·assert 제거가 diff에 없다 (의도한 삭제는 spec 근거를 인용해야 pass)
End with a verdict that lists every fail. <focus arguments, if any>
```

pass 판정은 증거에만 근거한다(산문은 신호가 아니다 — D6 정직성 규칙). **BLOCKER fail이
남아 있으면 완료를 선언하지 않는다**; MAJOR fail은 수정하거나 사유를 보고에 남긴다.

---

## 종료 조건

- 스코프 대상의 테스트가 모두 통과하고, 커버리지 요약과 (있다면) 위험 기반 추가 제안을
  보고하며, 단독/전체 실행 결과 일치를 확인하면 종료한다.
- 중요한 변경(새 테스트 인프라·testcontainers 셋업 도입 등)이면 `AGENTS.md`의
  **코드 리뷰 기준**에 따라 결과를 활성 task의 `<name>-artifact.md` **## Reviews** 섹션에
  날짜와 함께 남긴다.

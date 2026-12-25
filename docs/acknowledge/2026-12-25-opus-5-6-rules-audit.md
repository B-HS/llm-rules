# Opus 5.6 기준 룰 점검 — Claude Code · Codex · OpenCode (2026-12-25)

- 요청: 세 에디션의 룰을 전체적으로 점검한다. 특히 Claude Code 는 Opus 5.6 공식 지침을 찾아, 지금 룰에서 고도화하거나 고칠 것이 있는지 검토한다.
- 상태: 2026-12-25 에 먼저 고칠 5건과 결정 5건, 이어서 영향이 큰 19건을 적용했다([10절](#10-결정-기록-2026-12-25)). 1~9절은 적용 전의 점검 결과다. 나머지 46건은 영향이 작아 보류했다.
- 대상: 커밋 `5dba4fc` 의 코어, 도메인 규칙, hook · 권한 · 커맨드 · Skill · 에이전트, 설치기, 안내 문서. Pi 는 점검하지 않았다. 네 에디션이 문구를 맞춰야 하는 곳은 고칠 때 Pi 도 함께 바꾼다.

## 회신 방법

- "전부 추천대로" 한마디로 모두 적용할 수 있다.
- 다르게 정할 것만 "결정 3 은 B안, 24번 제외" 처럼 적는다.

---

## 1. 결론

고칠 것이 있다. 룰 문장보다 룰을 강제하는 쪽에 문제가 많다.

- Opus 5.6 공식 지침은 [Prompting Claude Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6) 이다. API 를 직접 부르는 앱을 위한 문서라서, 실린 문구를 Claude Code 에 넣을 필요는 없다고 적혀 있다.
- 지금 룰의 문장은 이 지침과 대체로 맞는다. 모델과 Claude Code 의 변화 때문에 고칠 문장은 코어 3곳(14 · 16 · 17)과 출력 스타일 2곳(15)이다.
- 영향이 큰 문제 13건은 권한 규칙 · hook · 점검 커맨드 · 코드 예시 · 설치기에 있다(3절). 막는다고 적은 것을 막지 못하거나, 시키는 대로 하면 실패한다.
- 나머지 65건은 에디션별로 4절에, 사용자가 정할 16건은 5절에 있다.

점검은 영역 17개로 나눠 공식 문서 · 소스와 대조했고, 발견마다 다른 검토자가 근거를 다시 확인했다. 발견 181건 가운데 1건을 기각했다. 사실로 확인했지만 바꾸지 않기로 한 것은 6절에 적었고, 나머지는 겹치는 것을 합쳐 78개 항목으로 정리했다. 표의 "확인" 칸은 아래 뜻이다.

| 표기 | 뜻 |
| --- | --- |
| 재현 | 명령 · 빌드 · hook 이나 규칙 판정기를 실행해 같은 결과를 봤다 |
| 대조 | 공식 문서나 소스, 레포의 다른 문서와 맞춰 봤다 |
| 정적 | 코드와 정규식만 읽고 판정했다 |

위치는 `docs/` 를 뺀 경로다. `scripts/` 와 `README.md` 는 레포 루트 기준이다. 도메인 규칙의 줄 번호는 Claude Code 에디션 기준이고, 다른 에디션에서는 6~10줄 앞에 있다.

---

## 2. Opus 5.6 공식 지침과 지금 룰

| 공식 지침 | 지금 룰 | 조치 |
| --- | --- | --- |
| effort 는 기본값 `medium` 에서 시작해 여러 단계를 비교한다. 같은 단계라도 생각하는 양이 Opus 5.5 와 다르다 | 설치기가 메인을 Fable · `high` 로, Sonnet 에이전트 10개를 `high` 로 고정한다 | 결정 1 · 2 |
| 계획을 말하기 전에 도구부터 부를 수 있다. 시작 전에 할 일을 말하고 단계가 바뀔 때 알리라고 적으면 고쳐진다 | 출력 스타일이 "계획 예고로 시작하지 않는다" 고 적어 반대로 이끈다. "몇 번마다 알린다" 는 Fable 용 문구다 | 결정 4 |
| 필요 이상으로 확인을 구할 수 있다 | 코어가 멈추고 묻는 경우를 목록으로 한정한다 | 방향은 맞다. 목록에서 빠진 예외만 정리한다(17) |
| 문체 규칙을 글자 그대로 따른다. 문법까지 줄이게 하는 낡은 간결화 규칙은 지운다 | 간결화 규칙은 응답에만 걸려 있고, 문법을 줄이라는 문장은 없다 | 없음 |
| 지시에 강조를 쌓지 않는다. 더 나은 답을 얻으려고 위임하지 않는다 ([Best practices](https://code.claude.com/docs/en/best-practices)) | 코어에는 없다. 도메인 문서에 "빠짐없이", reviewer 설명문에 "위임하세요" 가 남아 있다 | 35 · 68 |
| 예외가 없어야 하는 규칙은 문장이 아니라 거부 규칙이나 hook 으로 강제한다 (같은 문서) | 장치는 있지만 흔한 형태를 놓치거나 조용히 꺼진다 | 1~6 · 19~25 |
| Claude Code 2.1.354 부터 Opus 5.6 이 대부분 요금제의 기본 모델이다. Fable 은 어떤 요금제에서도 기본이 아니다 ([Model configuration](https://code.claude.com/docs/en/model-config)) | 안내 문서와 설치기가 메인을 Fable 로 적는다 | 결정 1 |

---

## 3. 먼저 고칠 것

### 3.1 적힌 대로 막지 못하거나 잘못 막는 장치

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 1 | `claudecode/assets/settings.json:25,46-49` · `codex/assets/rules/llm-rules.rules:8,15` · `opencode/assets/opencode.json:15-17` | 옵션을 뒤에 붙인 `git push origin main --force` 는 Claude Code 와 Codex 에서, `git push origin +main` 은 세 에디션 모두에서 승인 없이 실행된다. 원격 브랜치 삭제(`git push origin --delete <브랜치>`)도 세 에디션에서 그대로 실행된다. Claude Code 는 일반 push 허용 규칙이 먼저 맞아 auto 모드의 기본 차단까지 건너뛴다 | Claude Code 와 OpenCode 는 `--force` · `-f` · `-uf` · `+브랜치` · `--mirror` 를 뒤에 붙여도 거부한다. Codex 는 앞에서부터 비교하는 규칙만 있어 자주 쓰는 원격과 기본 브랜치 조합을 거부로 넓힌다(결정 6). 원격 브랜치 삭제는 세 에디션 모두 묻게 한다. `git -C <경로> push`, `git push origin :브랜치`, 따옴표로 감싼 `"+main"` 처럼 에디션에 따라 규칙이 잡지 못하는 형태는 QA 문서에 적고 룰 문장으로 금지한다 | 재현(Codex · OpenCode), 대조(Claude Code) |
| 2 | `claudecode/assets/settings.json:37,39,42` | 새 환경변수는 `.env.example` 에 적으라고 하면서(`core.md:84`), 같은 설치본의 `.env.*` 거부 규칙이 그 파일의 읽기와 편집을 막는다 | `.env.*` 규칙 뒤에 `Read(!.env.example)` · `Edit(!.env.example)` 를 둔다. 예외는 같은 설정 파일 안에서만 통하므로, 글로벌과 프로젝트에 모두 설치했으면 둘 다 다시 설치해야 한다 | 대조(공식 규칙), 재현(같은 문법의 gitignore 판정) |
| 3 | `claudecode/assets/hooks/scan-secrets.sh:24-26` · `codex/assets/hooks/scan-secrets.sh:31-33` · `opencode/assets/plugin/index.ts:27-29,81-93` | `sk-` 다음에 `ant-` · `proj-` 가 오는 키, `github_pat_` 토큰, `ASIA` 로 시작하는 AWS 임시 키를 잡지 못한다. 셸 hook 은 64KB 가 넘는 내용의 앞쪽 일치도 놓친다. OpenCode 는 지우는 글까지 검사해, 코드에 박힌 키를 없애는 편집을 막는다 | Pi 를 포함한 네 에디션에 같은 패턴을 쓴다. 셸은 파이프 대신 here-string 으로 검사하고, OpenCode 와 Pi 는 새로 넣는 글만 검사한다 | 정적(패턴 · OpenCode), 재현(64KB, 시크릿이 아닌 문자열) |
| 4 | `claudecode/assets/hooks/lint-edit.sh:19,27,33` · `codex/assets/hooks/lint-edit.sh:22,28-29` · `opencode/assets/plugin/index.ts:157` | 바뀐 줄이 아니라 파일 전체를 검사한다. 옆 줄만 고쳐도 기존 `useMemo` 를 고치라고 막고, Prettier 설정이 없는 프로젝트에서는 파일을 통째로 다시 포맷한다. "요청된 변경만 한다"(`core.md:52`)와 반대다. 반대로 64KB 가 넘는 파일에서는 앞쪽 위반을 놓친다 | 이번에 새로 넣은 줄만 here-string 으로 검사하고, Prettier 는 설정 파일이 있을 때만 실행한다. 설정은 있지만 아직 포맷되지 않은 파일은 지금처럼 편집할 때 전체가 정렬된다 | 재현 |
| 5 | `opencode/assets/plugin/index.ts:88,160` | 편집 뒤 lint 피드백이 모델에게 한 번도 전달되지 않는다. 플러그인은 도구 결과가 문자열이라고 가정하지만 실제로는 배열이다 | 배열에 피드백을 덧붙이고, GPT 모델이 쓰는 `patch` 입력도 읽는다. 4번과 같은 커밋으로 적용해야 기존 코드까지 지적하지 않는다 | 재현(플러그인만 실행), 대조(v2.4.3 소스) |
| 6 | `codex/rules/security.md:17` · `claudecode/rules/security.md:23` · `opencode/rules/security.md:17` | `.env` 와 키 파일을 권한과 hook 이 막는다고 적었지만 실제 범위는 더 좁다. Codex 에는 `.env` 를 읽거나 쓰는 것을 막는 장치가 없다. Claude Code 에는 키 파일 거부 규칙이 없고, `.env` 도 세션을 시작한 폴더 아래만 막는다. OpenCode 는 `cat .env` · `grep` 과 키 파일 편집을 막지 않는다 | Claude Code 에는 시작 폴더와 관계없이 맞는 `.env` 규칙과 키 파일 규칙을, OpenCode 에는 키 파일 편집 규칙을 더한다. 세 문서에는 실제로 막는 범위만 적는다(Codex 는 결정 15) | 재현(Codex · OpenCode), 대조(Claude Code) |

### 3.2 시키는 대로 하면 실패하는 자산과 예시

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 7 | `claudecode/assets/commands/audit-conventions.md:15,21` | 타입 오류가 하나라도 있으면 `/llm-rules:audit-conventions` 전체가 중단돼, 정작 위반이 있을 때 점검하지 못한다. 반대로 루트 `tsconfig.json` 이 `references` 만 가진 프로젝트에서는 아무것도 검사하지 않고 통과로 끝난다. 로컬 `tsc` 가 없으면 묻지 않고 패키지를 내려받는다 | 실패해도 결과를 남기고 이어 가게 하고, 내려받기를 없앤다. 프로젝트에 `typecheck` 스크립트가 있으면 그 결과를 기준으로 한다 | 재현(기본 · auto 모드) |
| 8 | `claudecode/assets/agents/research-worker.md:4,15` · `implementation-worker.md:4,15` | 공식 문서를 조사하라고 하면서 웹 도구를 주지 않아 할 수 없다 | `WebFetch` · `WebSearch` 를 더한다 | 대조 |
| 9 | `claudecode/rules/query.md:62,85,122` | 쿼리 파일에 `'use client'` 를 붙이라는 규칙과 서버 프리페치 규칙을 함께 지키면, 빌드는 통과하고 요청할 때 500 이 난다 | 쿼리 파일에는 붙이지 않고 hook 을 쓰는 컴포넌트에 붙인다. 반대로 판정하는 점검 커맨드 · Skill · reviewer 도 고친다 | 재현(Next.js 16.4.6) |
| 10 | `claudecode/rules/query.md:25,31` | Provider 예시가 `QueryClient` 를 모듈 상수로 만들어, 서버 렌더링에서 한 사용자의 데이터가 다른 사용자의 화면에 나온다 | 서버에서는 요청마다 새로 만들고 브라우저에서만 재사용하는 예시로 바꾼다 | 재현(Next.js 16.4.6) |
| 11 | `claudecode/rules/backend.md:251,265` | 미들웨어에서 `createAppError` 를 던지면 401 이 아니라 500 이 된다. `Error` 가 아닌 객체라 Hono 의 `onError` 가 받지 못한다 | `Error` 인스턴스로 만들고, `withErrorHandling` 과 `app.onError` 가 같은 변환 함수를 쓴다. 이 함수는 Hono 의 `HTTPException` 도 같은 에러 모양으로 바꾼다 | 재현(Hono 4.12.23) |

### 3.3 사용자 설정을 바꾸는 설치기

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 12 | `scripts/install-claude-code.ts:296-297` · `claudecode/assets/settings.json:3-4` · `claudecode/index.md:39,70` | 메인을 Fable `high` 로 둔 2026-09-15 결정에 따라, 재설치할 때마다 사용자가 고른 메인 모델이 Fable 로 바뀐다. 요금제에 따라 Fable 은 사용량 크레딧으로 따로 청구될 수 있다. `high` 고정은 글로벌 설치에서는 최근 모델에 무시되고, 프로젝트 설치에서는 사용자가 저장한 더 높은 단계를 낮춘다 | 결정 1 | 재현(모델), 대조(effort · 청구) |
| 13 | `scripts/lib/install-kit.ts:100,151` · `scripts/install-claude-code.ts:208` | 이름이 같은 사용자 에이전트 파일(예: `security-reviewer.md`)과 `prepare-new.md` 를 백업 없이 덮어쓴다. 설정 파일의 `.bak` 도 내용이 바뀐 두 번째 설치에서 덮여, 설치 전 원본이 사라진다 | 내용이 다르면 백업한다. 처음 원본은 `.bak` 에 두고 그 뒤 백업은 `.bak.prev` 에 둔다 | 재현 |

---

## 4. 나머지 항목

### 4.1 Claude Code — 코어와 출력 스타일

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 14 | `claudecode/rules/core.md:11` | Claude Code 에는 코어와 반대인 안내가 내장되어 있다. 요청할 때만 커밋하고, 기본 브랜치면 브랜치부터 만들고, 요청이 없으면 계획 · 결정 문서를 만들지 말라고 한다. auto 모드에서는 작업 중 드러난 다른 버그도 고치고 전체 테스트를 돌리라고 한다. 코어는 실행환경 지시를 컨벤션보다 위에 두므로, 어느 쪽을 따를지가 모델 판단에 달린다 | 결정 3 | 대조 |
| 15 | `claudecode/assets/output-styles/llm-rules.md:11,16` | "계획 예고로 시작하지 않는다" 에 범위가 없어 작업 시작 메시지에도 걸린다. "몇 번마다 알린다" 는 Fable 용 문구라, Opus 5.6 지침이 말하는 때(단계 전환, 계획 변경, 오래 걸리는 명령)와 맞지 않는다 | 결정 4 | 대조 |
| 16 | `claudecode/rules/core.md:66` | 사용자가 ultracode 를 켜면 Claude Code 는 큰 작업마다 workflow 를 쓰게 하는데, 코어는 커맨드 호출이나 요청 문구가 있을 때만 나누라고 한다. Codex 의 Ultra 도 같다(`codex/rules/core.md:77`) | 결정 5 | 대조 |
| 17 | `claudecode/rules/core.md:19` | 묻는 경우를 아래 목록으로 한정한다고 적고, 13 · 26 · 74행은 목록에 없는 질문을 시킨다. auto 모드의 내장 안내는 되도록 묻지 말라고 한다 | "아래 항목과, 이 컨벤션이나 프로젝트 룰이 묻는다고 적은 경우로 한정한다" 로 바꾸고, auto 모드의 기준을 적는다(결정 7) | 대조 |
| 18 | `claudecode/rules/core.md:32` 다음 | `docs/acknowledge` · `docs/feedback` · `docs/memory` 는 자동으로 로드되지 않는데 읽으라는 지시가 없다. 새 세션이 이미 정한 것을 다시 묻거나 어길 수 있다 | 작업을 시작할 때 파일 이름을 훑고 관련 문서만 읽으라는 한 줄을 네 에디션 코어에 넣는다 | 대조 |

### 4.2 Claude Code — hook 과 권한

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 19 | `claudecode/assets/settings.json:59,71,83` | 설치 경로에 공백이 있으면 hook 3개가 모두 실행되지 않는다. 시크릿 검사 없이 편집이 진행되고, 터미널 기록에 실패 알림만 남는다 | 명령 경로를 따옴표로 감싼다 | 재현 |
| 20 | `claudecode/assets/hooks/scan-secrets.sh:7` · `codex/assets/hooks/scan-secrets.sh:4` | `jq` 가 없으면 검사 없이 편집이 통과하고 알림도 없다. hook 이 실패하거나 시간을 넘겨도 편집은 진행된다 | 결정 8 | 재현 |
| 21 | `claudecode/assets/hooks/lint-edit.sh:63` · `codex/assets/hooks/lint-edit.sh:58` | `function` 키워드, default export, 코드 주석 같은 경고가 사용자 화면에만 나오고 모델에게 가지 않는다 | 모델이 받는 `additionalContext` 로 보낸다. 4번과 같은 커밋으로 적용해야 기존 코드까지 알리지 않는다 | 대조 |
| 22 | `claudecode/assets/hooks/lint-edit.sh:14,33-48` · `codex/assets/hooks/lint-edit.sh:9,38-46` · `opencode/assets/plugin/index.ts:24,58-63` | 놓치는 것: `export function` · `async function`, `useMemo<T>(`, `.mjs` · `.cjs`, JSDoc 이 하나라도 있는 파일의 주석, Codex 에서는 모든 코드 주석과 이름을 바꾼 파일. 잘못 잡는 것: 문서 예시 그대로인 `lib/env.ts` · `db/index.ts`, `next.config.ts` 같은 설정 파일, 서버 경로의 테스트 파일, `mail-service/` 처럼 이름이 `service` 로 끝나는 폴더 | 세 에디션이 같은 판정을 쓰게 맞추고 셸 hook 의 동작 테스트를 만든다 | 재현 |
| 23 | `claudecode/assets/settings.json:44-45` · `codex/assets/rules/llm-rules.rules:1` · `opencode/assets/opencode.json:14` | Claude Code 에서 `git add .env.local` 이나 하위 폴더의 `.env` 는 허용 규칙에 맞아 바로 실행된다. Codex 와 OpenCode 에는 `git add .env` 를 막는 규칙이 없다. `rm -fr` 은 세 에디션 모두 막지 않는다 | 흔한 표기를 거부 목록에 더한다. 45번에서 Codex 의 `git add` 를 허용할 때 `.env` 계열 거부를 함께 넣는다 | 재현(Codex · OpenCode 의 `rm`), 대조 |
| 24 | `claudecode/assets/settings.json:79` | 세션을 포크하면 진행 중인 작업을 알려 주는 hook 이 실행되지 않는다 | matcher 에 `fork` 를 더한다. Codex 에는 이미 있다 | 대조 |
| 25 | `claudecode/assets/settings.json:13-14` | `bunx` 전체 허용은 auto 모드에서 이미 무시되고, 다른 모드에서는 아무 패키지나 묻지 않고 실행하게 한다. `bun` 전체 허용도 `bun add` · `bun x` 를 포함한다 | 결정 13 | 대조 |

### 4.3 Claude Code — 커맨드

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 26 | `claudecode/assets/commands/audit-conventions.md:17,26,30-39` | 포맷 검사가 지정한 경로를 무시하고, Prettier 의 `[error]` 줄을 걸러 실패가 통과처럼 보인다. 코어가 금지한 `any` · `enum` 을 찾지 않는다 | 받은 경로를 검사하고 오류를 그대로 보인다. `any` 와 `enum` 선언을 수정 대상에 더한다. 나머지 패턴과 예외는 22번에서 고친 hook 과 맞춘다 | 재현 |
| 27 | `claudecode/assets/commands/audit-query.md:19,24,29,37` | 검색 명령 4개가 `rg` 에 없는 파일 형식 `tsx` 를 써서 모두 오류로 끝난다 | `--type tsx` 를 지운다. `--type ts` 가 `.tsx` 를 포함한다 | 재현 |
| 28 | `claudecode/assets/commands/audit-fsd.md:37-38` | 순환 검사가 지정한 경로를 무시하고 `npx` 로 패키지를 내려받는다. 순환을 찾아도 "미설치" 라고 나오고, 레포에 없는 문서를 근거로 든다 | 설치된 `madge` 가 있을 때만 받은 경로로 실행한다. alias import 를 따라가도록 `--ts-config` 를 넘기고, 근거를 `fsd.md` §2 로 고친다 | 재현(경로), 대조 |
| 29 | `claudecode/assets/commands/verify.md:10-13` | 커밋이 없는 저장소에서는 커맨드가 중단된다. 새 파일 · Python · 설정 · 문서만 바뀐 작업은 검증할 것이 없다며 끝낸다 | 추적되지 않은 파일까지 목록에 넣고, 바뀐 파일 종류에 맞는 가장 작은 검사를 고르게 한다 | 재현 |
| 30 | `claudecode/assets/commands/verify.md:27,46` | 요청이 없어도 서브에이전트에 맡기라고 하고, 검사가 실패하면 고치지 않고 멈추라고 해서 코어와 반대다 | 애매한 점은 직접 판정한다. 구현 중이면 원인을 고치고 그 검사만 다시 실행한다 | 대조 |
| 31 | `claudecode/assets/commands/save-docs.md:15,30,35,59` | 분류에 `feedback` · `quality-assurance` 가 없고, 코어가 묻지 말라고 한 기록을 사용자에게 묻고 멈춘다 | 두 분류를 더하고, 애매하면 가까운 곳에 기록한 뒤 이유를 보고한다. 두 분류는 고유한 형식이 있으므로 "3부를 반드시 포함한다"(35행)에서 뺀다 | 대조 |
| 32 | `claudecode/assets/commands/prepare-new.md:45,59,102,139` | 이번 세션과 무관한 문서까지 docs 전체의 모든 주장을 코드와 대조한다. 인계 문서는 요청할 때만 커밋해, 다른 기기나 worktree 에서 이어받을 수 없다 | 결정 9 | 대조 |

### 4.4 Claude Code — 에이전트와 workflow

에이전트 파일은 `claudecode/assets/agents/`, 커맨드는 `claudecode/assets/commands/` 에 있다.

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 33 | reviewer 7종의 4행 | 읽기 전용이라고 하면서 Bash 가 있어 파일 수정과 커밋이 막히지 않는다 | `Read, Grep, Glob` 만 준다. Bash 를 빼면 macOS 에서도 Grep · Glob 이 제공된다. 검토할 파일 목록은 부르는 쪽이 넘긴다 | 대조 |
| 34 | `implementation-worker.md:13` · `verification-worker.md:13` · `edge-case-verification-worker.md:13` · `workflow.md:36-45` | 작업자가 요구하는 "적용 규칙" 과 "사용자 영향" 이 workflow 커맨드의 전달 항목에 없다. 빠진 정보가 있으면 멈추라고 되어 있어, 지시대로 맡겨도 되돌아와 다시 맡겨야 할 수 있다 | 빠진 정보는 레포에서 찾아 채우고 가정을 보고하게 한다. 소유 파일 밖은 지금처럼 고치지 않는다. OpenCode 의 같은 파일도 함께 고친다 | 대조 |
| 35 | reviewer 7종의 3행 | 설명문이 조건에 맞으면 맡기라고 적어, 요청이 있을 때만 맡기라는 코어와 어긋난다 | 끝 문장을 "사용자가 다중 에이전트 진행을 요청했거나 이 에이전트를 지정했을 때 쓴다" 로 통일한다. OpenCode 의 같은 파일도 함께 고친다 | 대조 |
| 36 | `type-utility-reviewer.md:38,47` · `desktop-security-reviewer.md:26-27,37` · `backend-convention-reviewer.md:40` · `tanstack-query-reviewer.md:32` · `convention-reviewer.md:11,50,74` | 판정 기준이 룰과 반대이거나 룰에 없다. DTO 입력 타입을 손으로 유지, `sandbox: false` 를 조건부 허용, 문서 예시인 `getEnv()` 를 위반 처리, `gcTime >= staleTime` 요구, 남은 위반을 "hook 이 잡았다" 며 보고하지 않음. Tauri 1 의 `allowlist` 처럼 없어진 설정도 기준으로 삼는다 | 규칙 문서와 같게 고치고, Tauri 2 는 `src-tauri/capabilities/` 를 보게 한다. OpenCode 의 같은 파일도 함께 고친다 | 대조 |
| 37 | `fsd-dependency-reviewer.md:39-44,64` · `audit-fsd.md:25` | 룰이 금지한 이모지가 표에 있고, "그럴 전망이면" 미리 공통화하라고 적어 2회 이상 규칙과 어긋난다 | 표를 `fsd.md` 와 같은 O · X 로 바꾸고 실제로 두 곳에서 쓸 때만 옮기게 한다. OpenCode 도 같다 | 대조 |
| 38 | `security-reviewer` · `convention-reviewer` · `backend-convention-reviewer` · `fsd-dependency-reviewer` 의 점검 목록 | 업로드 검증, rate limit, `useEffect` 용도, 매직넘버, 트랜잭션, barrel 금지가 hook 에도 reviewer 에도 없다 | 목록에 더하고, 목록에 없는 규칙도 기준 문서로 판정하라고 적는다. OpenCode 도 같다. 업로드 검증과 rate limit 은 Codex 의 `security-reviewer.toml` 에도 없으므로 함께 더한다 | 대조 |
| 39 | `claudecode/assets/commands/workflow.md:9-30` | Workflow 도구와 Agent 도구 중 무엇을 쓸지, 에이전트 이름을 지정하라는 말이 없다. 이름을 빠뜨리면 작업자가 메인과 같은 모델 · effort 로 실행돼 비용이 커진다 | "실행 방식" 절을 더한다 | 대조 |
| 40 | Sonnet 에이전트 10개의 6행 | 모두 `high` 로 고정되어 있다. 지금 Sonnet 은 `medium` 에서 시작하라고 안내가 바뀌었다 | 결정 2 | 대조 |

### 4.5 Claude Code — opencode · agy 위임

위임 Skill 은 `claudecode/assets/skills/` 에 있다.

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 41 | `llm-rules-delegate/scripts/opencode.ts:724` | opencode 2.4.3 의 `rg` 위치를 찾지 못해, `rg` 로 찾으라는 안내대로 하면 첫 검색이 실패한다 | 두 버전의 위치를 모두 찾고, 없으면 `grep` · `find` 를 쓰라고 안내한다 | 재현 |
| 42 | `llm-rules-delegate/scripts/opencode.ts:43,352` | 모델만 바꾸면 변형 `max` 가 그대로 붙어, `max` 가 없는 모델은 실행되지 않는다 | 모델을 바꾸면 변형을 비우고, 필요하면 따로 지정하게 한다 | 재현(생성된 모델 이름), 대조 |
| 43 | `llm-rules-delegate/SKILL.md:43,115` · `claudecode/delegate.md` 의 문제 해결 · `llm-rules-delegate/scripts/` 의 `opencode.ts:1311-1313` · `agy.ts:1013-1015` · `rules.ts:40-41` | auto 모드에서는 에이전트 프롬프트에 적은 동의가 인정되지 않는다는 안내가 없다. 스크립트를 직접 실행하면 로그인 실패도 "사후 검사 실패"(종료 코드 2)로 끝난다. 코어의 절 제목이 바뀌면 그 절이 말없이 빠진다 | 안내를 더하고, CLI 실패를 따로 구분하고, 절을 찾지 못하면 멈춘다 | 대조 |

### 4.6 Codex

Skill 은 `codex/assets/skills/` 에 있다.

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 44 | `scripts/install-codex.ts:27` · `codex/index.md:5` | 하위 작업 모델이 이전 세대로 분류된 GPT-6.1 Sol 이다. 공식 권장은 GPT-6.2 Sol 이고 CLI 0.171.0 부터 목록에 있다. 0.175.0 보다 낮은 CLI 에서는 셸로 실행한 `apply_patch` 에 시크릿 차단과 lint hook 이 걸리지 않는다. 이 머신의 CLI 는 0.155.1 이다 | 슬러그를 올리고, 안내 문서에 최소 버전 0.175.0 을 적고, CLI 가 낮으면 설치기가 경고한다 | 대조 |
| 45 | `codex/assets/rules/llm-rules.rules:15` | `git add` 허용 규칙이 없어, 기본 샌드박스에서는 승인 없이 커밋한다는 약속이 첫 단계에서 막힌다. 커밋 메시지를 heredoc 이나 `$(...)` 로 넘기면 이미 있는 commit 허용 규칙도 적용되지 않는다 | `git add` 를 허용하고, 커밋 본문은 `-m` 을 나눠 쓰라고 코어에 적는다. 전체 스테이징 금지는 지금처럼 문장으로 둔다 | 재현(`git add`), 대조 |
| 46 | `codex/rules/core.md:19` | CLI 0.176.0 부터 Skill 설명이 모델에게 보이지 않는다. 코어도 이름만 적어 언제 쓰는지 알 수 없다 | 코어에 상황별 Skill 표를 둔다 | 대조 |
| 47 | `llm-rules-verify/SKILL.md:16` · `llm-rules-subagent-workflow/SKILL.md:22` · `llm-rules-audit-conventions/SKILL.md:8,14` · `llm-rules-save-docs/SKILL.md:13` | 요청이 없어도 위임한다. Astra 를 쓸 기준이 없다. 규칙 문서 5개를 모두 먼저 읽게 하고 `any` · `enum` 을 찾지 않는다. 지적 기록의 형식이 코어와 다르다 | 위임 · 문서 읽기 · 금지 패턴 · 기록 형식은 코어와 맞춘다. workflow Skill 에는 여러 서비스에 걸친 어려운 조사에 Astra 를 쓴다는 한 줄을 더한다. 뒤의 두 Skill 은 OpenCode 도 같다 | 대조 |
| 48 | `codex/index.md:36` · `scripts/install-codex.ts:103` | 32KiB 한도는 프로젝트의 `AGENTS.md` 에만 적용되는데 전역 파일과 합산한다고 적었다 | 설명과 경고 문구를 고친다 | 재현 |
| 49 | `codex/rules/core.md:42` · `codex/rules/git.md:31` | 결정이 하나면 객관식으로 물으라고 하지만, Codex 기본 모드의 지시는 본문에 객관식 질문을 쓰지 말라고 한다 | "한 문장으로 묻고 추천안을 적는다" 로 바꾼다. `git.md` 는 Codex · OpenCode · Pi 가 같아야 하므로 함께 고친다 | 재현 |
| 50 | `codex/index.md:30` 다음 | CLI 0.180.0 부터 `git merge` · `git rebase` 의 승인 요청을 사람이 아니라 자동 검토가 처리할 수 있다 | 직접 확인하려면 `approvals_reviewer = "user"` 를 두라고 안내한다 | 대조 |

### 4.7 OpenCode

Skill 은 `opencode/assets/skills/` 에 있다.

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 51 | `opencode/assets/opencode.json:3-17` · `scripts/install-opencode.ts:109-114` | 전역 거부 규칙이 프로젝트 설정의 허용 한 줄로 풀린다. `.env.example` 편집 허용은 편집이 금지된 plan · explore 에이전트의 제한까지 푼다. 이미 있는 규칙은 순서를 고치지 않아 설치 뒤에도 `.env` 읽기가 열려 있을 수 있다 | 파일 접근 거부는 `policies` 로 옮기고, force push 와 `rm -rf` 거부는 지금 자리에 두면서 `policies` 에도 넣는다. 글로벌 설치에서는 프로젝트가 풀 수 없고, `--project` 설치에서는 그 레포의 설정이 우선한다. 설치기는 이전 버전이 넣은 읽기 · 편집 규칙과 정확히 같은 것만 지운다. 사용자가 적어 둔 `.env` 예외는 `policies` 로 직접 옮겨야 하므로 안내한다 | 재현 |
| 52 | `opencode/assets/plugin/index.ts:163-165` | 진행 중인 작업을 요청마다 시스템 프롬프트에 넣어, 체크리스트를 고칠 때마다 대화 전체의 프롬프트 캐시가 깨진다 | 세션 지침 API 로 옮기고, 실패해도 사용자 입력을 막지 않게 한다 | 대조 |
| 53 | `opencode/assets/agents/*.md:4` | 다른 subagent 실행과 사용자 질문을 막지 않는다. 2.6.0 부터는 편집이 금지된 reviewer 가 다른 에이전트를 띄워 편집 · 커밋할 수 있다. `git -C <경로> commit` 도 통과한다 | 두 동작과 `git -C` 형태를 거부한다. 셸로는 파일을 고칠 수 있으므로 "편집 불가" 는 "편집 도구 거부" 로 고쳐 적는다 | 재현(2.4.3 의 권한 판정), 대조(2.6.0) |
| 54 | `opencode/index.md:32` · `opencode/rules/core.md:23` | `CLAUDE.md` 를 읽지 않는다고 적었지만, 2.3.1 부터 `AGENTS.md` 가 없는 폴더에서는 읽는다. 그래서 `CLAUDE.md` 만 있던 프로젝트에 `--project` 로 설치하면 새 `AGENTS.md` 때문에 기존 `CLAUDE.md` 가 읽히지 않는다 | 사실대로 고치고 프로젝트 룰 목록에 `CLAUDE.md` 를 넣는다. 계속 쓰려면 프로젝트 설정의 `instructions` 에 `CLAUDE.md` 를 더하라고 안내한다 | 재현 |
| 55 | `opencode/index.md:10,34-56` · `opencode/assets/commands/*.md:5` · `llm-rules-audit-backend-domain/SKILL.md:17` · `claudecode/assets/skills/llm-rules-delegate/SKILL.md:1-4` | 감사 커맨드에 인자가 없을 때 범위가 Skill 과 다르다. Codex 식 에이전트 이름을 안내한다. Claude Code 전용 위임 Skill 이 OpenCode 목록에 나온다. 플러그인 확인 명령은 처음 실행하면 비어 보인다. `OPENCODE_DISABLE_PROJECT_CONFIG` 를 켠 셸에서는 레포의 `AGENTS.md` 와 `--project` 설치가 적용되지 않는다 | 위임 Skill 의 머리말에 `opencode/autoinvoke: false` 를 넣고, 나머지는 문구를 고치거나 조건을 안내한다 | 재현 · 대조 |

### 4.8 도메인 규칙

위치는 `claudecode/rules/` 기준이다. 예시 코드 블록은 네 에디션이 같아야 테스트를 통과하므로 Pi 까지 함께 바꾼다. 62번의 글롭만 Claude Code 에디션에 해당한다.

백엔드 · 데스크톱

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 56 | `backend.md:258` | `isAppError` 가 `code` · `message` · `statusCode` 를 모두 가진 외부 SDK 에러까지 우리 에러로 보고, 그 메시지와 상태 코드를 그대로 내보낸다 | `ERROR_CODE` 에 있는 코드인지로 판정한다. 11번과 같은 커밋으로 바꾼다 | 재현 |
| 57 | `backend.md:158,170,183` | 검증에 실패한 응답이 문서가 정한 에러 모양과 다르고, 운영 환경에서도 입력값과 상세 이슈를 돌려준다. 깨진 JSON 은 평문 400 으로 나간다. 상세 조회 예시는 경로 파라미터를 검증하지 않는다. `hono-openapi/zod` 경로는 1.0.0 부터 없다 | 공용 검증 hook 과 `param` 검증을 예시에 넣고 import 경로를 고친다. 깨진 JSON 은 11번의 변환 함수가 처리한다 | 재현(깨진 JSON), 대조 |
| 58 | `backend.md:475` | `NODE_ENV` 를 빠뜨리고 배포하면 API 문서와 에러 상세가 운영 환경에 열린다 | 기본값을 `production` 으로 바꾸고, 개발 스크립트에 `NODE_ENV=development` 를 적게 한다 | 정적 |
| 59 | `backend.md:265,358,483,489` | `new Error` 를 예외 없이 금지하는데 `getEnv()` 예시가 그것을 던진다. `process.env` 는 싱글톤 안에서 허용한다고 적혀 있지만, hook 이 `getEnv()` · `getDb()` 예시와 도구 설정 파일을 막는다 | `new Error` 의 예외는 `lib/env.ts` 하나로, `process.env` 의 예외는 `lib/env.ts` · `db/index.ts` · 도구 설정 파일로 적고 hook 도 같게 맞춘다 | 재현 |
| 60 | `backend.md:302,397` | `withAdmin` 예시는 타입 오류가 나고, 트랜잭션 예시는 태그가 없는 글을 저장할 때 예외를 던진다 | 인자 타입을 적고, 태그가 없으면 먼저 반환한다 | 재현(타입), 대조(Drizzle 소스) |
| 61 | `desktop.md:50-53,62-64,70-74` | IPC 를 보낸 쪽을 검증하라는 항목이 없다. IPC 타입 예시의 데이터가 `unknown` 이다. Tauri 절은 규칙이 아니라 "채운다" 는 메모이고 없어진 `allowlist` 를 적는다 | 발신자 origin 검증과 `webSecurity` 유지를 더하고, 예시 타입을 구체화하고, Tauri 2 의 capabilities 기준으로 다시 쓴다 | 대조 |
| 62 | `backend.md:3-4` · `desktop.md:3-6` · `frontend.md:4` · `fsd.md:4` · `security.md:3-4` · `query.md:3-6` 의 `paths` | 필요한 파일에 로드되지 않는다(`lib/with-auth.ts`, `src/main/index.ts`, `app/providers.tsx`, Python 파일의 보안 규칙). 무관한 파일에는 로드된다(NestJS 의 `services/`, 백엔드의 `service/shared/`) | 글롭을 고치고, 머리말에 적용 대상을 적는다. 글롭은 Claude Code 에만 있고 머리말 문장은 네 에디션에 같게 넣는다 | 재현(글롭 라이브러리) |

프론트엔드 · 공통

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 63 | `query.md:116,122-143` · `frontend.md:219` | 프리페치 예시는 Cache Components 를 켠 Next.js 에서 빌드가 실패한다. `prefetchQuery` 는 폐기 예정이다. Next.js 16 의 `revalidateTag` 는 인자 하나로 부르면 타입 오류가 난다 | 예시를 Suspense 안에서 기다리는 형태와 새 API 로 바꾸고, 공식 패턴인 `.catch(noop)` 을 `common.md` §3.2 의 예외로 적는다. Server Action 에서는 `updateTag` 를 쓰게 한다. 이전 버전용 문구도 남긴다 | 재현 |
| 64 | `frontend.md:208-212` | 서버용과 클라이언트용 fetch 헬퍼를 한 파일에 두고 `next/headers` 를 맨 위에서 import 하면 빌드가 실패한다. 파일을 나눠도 프리페치가 부르는 `clientFetch` 는 쿠키를 전달하지 않는다 | 서버에서 실행될 때만 함수 안에서 `next/headers` 를 불러오는 헬퍼로 바꾼다 | 재현 |
| 65 | `frontend.md:115` | `@vitejs/plugin-react` 6 부터, 예전 방식으로 켠 React Compiler 는 경고 없이 꺼진 채 빌드된다 | 새 설정 방식을 적고, 5 이하는 기존 방식을 유지한다고 적는다 | 재현 |
| 66 | `frontend.md:246-255` | `z.coerce` 나 `.default()` 가 있으면 `useForm<z.infer<...>>` 는 타입 오류가 난다. `watch()` 를 쓰면 React Compiler 가 그 컴포넌트를 건너뛴다. shadcn/ui 의 `Form` 은 새 스타일에서 파일이 없는 빈 항목이다 | 제네릭을 빼고 추론에 맡긴다. `useWatch` 와 `Field` 를 쓰게 한다 | 재현 |
| 67 | `common.md:35,53` | `prettier.config.js` 예시는 `"type": "module"` 프로젝트에서 읽히지 않는다. hook 이 출력을 버려 포맷이 안 된 것도 알 수 없다 | 파일 이름을 `prettier.config.cjs` 로 바꾼다 | 재현 |
| 68 | `common.md:169,208,256,277` · `comments.md:59` · `frontend.md:150` · `fsd.md:20,30,145` | 작은 낡은 내용과 빠진 예외다. `interface` 선언 병합, 원본이 없는 타입, 설정 파일의 default export, 잘못된 절 번호 두 곳, 폐기 예정인 `FormEvent`, Next.js 에서 `pages/` 폴더를 만들면 안 된다는 점 | 문장마다 예외나 새 이름을 적는다 | 재현 · 대조 |
| 69 | `frontend.md:69-70,94-95,111,115` · `core.md:101` | 전면 금지가 기존 코드의 메모이제이션에도 걸린다. 함수를 hook 보다 먼저 쓰라는 순서를 지키면, 아래에서 선언한 hook 결과(`mutate` · `t` 등)를 쓰는 핸들러를 React Compiler 가 최적화하지 못한다 | 결정 11. 정한 기준은 네 에디션의 코어, `convention-reviewer`, 컨벤션 점검 커맨드와 Skill 에도 똑같이 적용한다 | 재현 |
| 70 | `fsd.md:34,47,57,118` · `frontend.md:30` | page 에서 `shared` 를 쓸 수 없다는 문장과 쓸 수 있다는 표가 같은 문서에 있다. reviewer 도 둘 다 적고 있다 | 결정 12 | 대조 |
| 71 | `fsd.md:9` · `frontend.md:18` · `common.md:53` · `security.md:72` · `core.md:90,101` | 구조나 도구가 다른 기존 프로젝트에도 FSD, 지정 라이브러리, Prettier 설정 생성, 의존성 최신화를 조건 없이 시킨다. 요청된 변경만 하고 기존 스타일을 따르라는 코어 52행과 어긋난다 | 결정 10 | 재현(Prettier), 대조 |
| 72 | `frontend.md:228` | shadcn/ui 의 기본 기반이 Base UI 로 바뀌어, 옵션 없이 초기화하면 Radix UI 를 쓴다는 룰과 어긋난다 | 결정 14 | 대조 |
| 73 | `security.md:72` | 항상 최신 버전을 설치하면 갓 배포된 악성 패키지를 거르지 못한다 | 결정 16 | 대조 |

### 4.9 설치 · 문서 · 테스트

| # | 위치 | 문제 | 고칠 내용 | 확인 |
| --- | --- | --- | --- | --- |
| 74 | `scripts/install-claude-code.ts:36,262` · `scripts/install-codex.ts:32` | 새 권한 규칙을 항상 맨 뒤에 붙여, 다음 버전에서 규칙을 더하면 `.env.example` 예외가 기존 사용자에게만 다시 막힌다. 없앤 규칙은 남는다. 새 hook 이름을 상수에 빠뜨리면 재설치마다 중복 등록된다 | 템플릿 규칙을 순서대로 앞에, 사용자 규칙을 뒤에 둔다. 없앤 규칙은 목록으로 지운다. hook 이름은 자산 폴더에서 읽는다 | 재현 |
| 75 | `README.md:9,27` · `claudecode/index.md:13,61,82` · `codex/index.md` · `opencode/index.md` | 빠진 안내가 있다. 프로필마다 따로 설치해야 한다(2.1.347 부터 `~/.claude` 의 룰을 읽지 않는다). 같은 저장소에 두 에디션을 `--project` 로 설치하면 `AGENTS.md` 에는 마지막 것만 남고, `CLAUDE.md` 가 없으면 Claude Code 도 그 파일을 읽는다. 위치를 고르려면 `--global` 도 빼야 한다. 최소 버전이 없다. `keep-coding-instructions` 는 최근 모델에서 효과가 없다 | 문서마다 한두 줄씩 더한다. 둘 이상의 에디션을 함께 쓰면 `--global` 로 설치하라고 적고, 확인 절차에 `/status` 를 넣는다 | 대조 |
| 76 | `README.md:35` 다음 | 업데이트 방법이 없다. 재설치만으로 끝나지 않는 일이 세 가지다. Codex 는 정의가 바뀐 hook 을 `/hooks` 에서 다시 승인할 때까지 실행하지 않아 그동안 시크릿 검사가 멈춘다. 프로젝트에 따로 설치한 곳은 그곳도 다시 설치해야 한다. `--sol-model` 같은 옵션으로 바꾼 모델은 옵션 없이 재설치하면 기본값으로 돌아간다 | "업데이트" 절을 만들어 이 세 가지를 적는다 | 재현(모델 옵션), 대조 |
| 77 | `scripts/rule-parity.test.ts:93-109` · `scripts/guards.test.ts:66-76` | 에디션 비교가 제목과 코드 블록만 봐서 문장이나 Skill 이 어긋나도 통과한다. OpenCode 플러그인 테스트는 실제와 다른 입력을 써서 5번 문제를 놓쳤다. 셸 hook 은 동작 테스트가 없다 | 본문과 공통 Skill 을 비교하고, 실제 입력 모양으로 바꾸고, 셸 hook 테스트를 만든다 | 재현 |
| 78 | `quality-assurance/2026-09-15-autonomy-verification-response.md:26-33` · `quality-assurance/2026-11-15-provider-editions.md:23,26,40` | force push 를 보류한 이유는 이제 Codex 에만 맞다. 룰 로드 항목은 이번에 서브에이전트에서 확인됐고, 메인 세션의 `/context all` 화면은 아직 보지 않았다 | 해소된 것과 남은 것을 나눠 적는다. `/doctor prompt-audit` 는 수정 직후에 실행한다 | 대조 |

---

## 5. 결정 필요

추천안을 먼저 적었다. 괄호 안은 관련 항목 번호다.

### 지금 쓰는 방식이 달라지는 결정

1. **메인 모델과 effort 를 고정할까** (12)
    - A안(추천): 고정하지 않는다. 메인을 Fable `high` 로 둔 2026-09-15 결정을 바꾼다. 예전 설치기가 넣은 그 쌍만 지우고 알린다. 적용 뒤 메인은 `/model` 로 고른 모델이고, 고른 것이 없으면 계정 기본 모델이다(Pro · Max · Team 은 Opus 5.6, Enterprise 는 Opus 5.5). effort 는 `/effort` 로 저장한 값이나 기본값 `medium` 이다. Codex 는 2026-09-18 에 같은 방식으로 바꿨다.
    - B안: `opus` 로 고정한다. 재설치할 때 사용자가 고른 모델을 덮는 것은 지금과 같다.
    - C안: 지금처럼 Fable 로 고정한다. 글로벌 설치에서는 `high` 가 무시되어 실제로는 `medium` 으로 실행된다.
2. **서브에이전트 effort** (40)
    - A안(추천): 구현 · 조사는 `medium`, 검증 · reviewer 는 `high` 로 둔다. 하위 작업을 모두 `high` 로 둔 2026-09-15 결정을 바꾼다. 버그 수정이나 여러 모듈에 걸친 구현은 `high` 로 지정해 부르라고 `workflow.md` 에 적는다. 적지 않으면 메인이 알아서 올린다고 기대하기 어렵다. 품질과 비용 차이는 재지 않았다.
    - B안: 모두 `high` 로 둔다.
3. **내장 작업 안내와 코어가 다를 때** (14)
    - A안(추천): 코어의 우선순위 문장만 고친다. 내장 안내는 제한이 아니라 기본값이고, 커밋 · 계획 문서 · 다른 버그 수정 · 전체 테스트처럼 이 컨벤션이 다르게 정한 것은 이 컨벤션을 따른다고 적는다.
    - B안: 여기에 더해 설정으로 내장 Git 안내를 끈다. 세션을 시작할 때 받는 git 상태 요약도 함께 사라진다.
4. **진행 알림** (15)
    - A안(추천): 첫 줄 규칙은 턴을 끝내는 메시지에만 적용한다. 작업 전에 할 일을 한 줄로 말하고, 단계나 계획이 바뀔 때와 도구 호출이 길게 이어질 때 알린다. 공식 문서는 이런 문구가 출력 토큰을 Opus 5.6 에서 약 10%, Fable 5.2 에서 약 20% 늘린다고 적는다.
    - B안: 지금처럼 둔다.
5. **ultracode 와 Codex Ultra 를 다중 에이전트 요청으로 볼까** (16)
    - A안(추천): 사용자가 켰으면 요청한 것으로 본다.
    - B안: 지금처럼 커맨드 호출이나 요청 문구가 있을 때만 나눈다.
6. **Codex 의 force push** (1)
    - A안(추천): 권한 규칙만 넓힌다. `origin` · `upstream` 의 `main` · `master` · `develop` · `HEAD` 로 가는 흔한 형태를 막는다. 기능 브랜치의 `--force` 와 `+브랜치` 는 지금처럼 승인 없이 실행되고, 막는 것은 룰 문장뿐이다.
    - B안: force push 만 막는 hook 을 다시 넣는다. guard hook 을 없앤 2026-09-15 결정에 예외가 생기고, 메시지에 그 명령을 적은 일반 커밋이 막힐 수 있다.
7. **auto 모드에서의 질문** (17)
    - A안(추천): 결과를 바꾸는 모호성은 auto 모드에서도 묻는다. 2026-11-15 문서의 결과물 계약 5번(실질적 모호성은 한 번에 모아 묻는다)을 auto 모드에도 적용하는 안이다. 자리를 비운 동안 질문에서 멈출 수 있다.
    - B안: auto 모드에서는 되돌리기 어려운 작업만 묻는다. 나머지는 가장 합리적인 해석으로 진행하고 무엇을 가정했는지 보고한다.
8. **시크릿 hook 이 실패할 때** (20)
    - A안(추천): 편집은 진행하고, 검사하지 못했다는 알림을 띄운다.
    - B안: 편집을 막는다. `jq` 가 없는 환경에서는 설치할 때까지 모든 편집이 막힌다.
9. **`/prepare-new`** (32)
    - A안(추천): 이번 세션이 닿은 문서만 코드와 대조하고, 끝나면 문서를 커밋 · 푸시한다. docs 전체를 대조하는 지금 절차는 사용자가 직접 준 스펙이므로, 그 스펙을 바꾸는 안이다. 커밋하지 않은 코드는 파일 목록만 `HANDOFF.md` 에 남는다. 새 세션이 시작하기 전에 확인을 받는 절차는 그대로 둔다.
    - B안: A안에 더해 그 확인도 네 에디션에서 없앤다.
    - C안: 지금처럼 docs 전체를 대조하고 커밋은 요청할 때만 한다. 2026-09-15 자동 커밋 결정의 예외로 기록한다.

### 세부 선택

10. **기존 프로젝트 예외** (71)
    - A안(추천): FSD 구조, 프론트엔드 도구, Prettier 설정 생성은 신규 프로젝트와 이미 그렇게 쓰는 프로젝트에만 적용한다. 의존성은 새로 추가할 때 최신 버전을 쓰고, 이미 설치된 것은 요청이 있거나 작업에 필요할 때만 올린다.
    - B안: 모든 프로젝트에 적용한다.
11. **`useMemo` 금지와 본문 순서** (4 · 69)
    - A안(추천): 금지는 새로 쓰는 코드에만 적용하고, 컴파일러로 해결되지 않는 참조 고정은 예외로 둔다. 핸들러가 쓰는 hook 결과는 핸들러보다 먼저 선언하게 한다. React Compiler 가 없는 기존 프로젝트에서는 도입할지 먼저 묻는다. 모든 React 프로젝트에서 켠다는 2026-07-10 결정을 이 경우에만 바꾼다.
    - B안: A안에 더해 본문 순서 자체를 `useRef`, `useState`, 값을 돌려주는 hook, 함수 · 로직, `useEffect` 로 바꾼다.
    - C안: 지금처럼 둔다.
12. **page 에서 `shared` 참조** (70)
    - A안(추천): 허용한다. 참조 표와 점검 커맨드가 이미 이 기준이다.
    - B안: 금지하고 표를 고친다.
13. **`bun` · `bunx` 전체 허용** (25)
    - A안(추천): 허용 목록에서 빼고 `bun install`, `bun run dev` · `build` · `typecheck` · `lint`, `bun test`, `bunx tsc --noEmit` 만 남긴다. 나머지는 기본 모드에서 승인 창이 뜨고, auto 모드에서는 안전 판정을 거친다. 이미 설치된 두 규칙도 지우며, 사용자가 직접 넣은 같은 규칙과 구분하지 못한다.
    - B안: 지금처럼 둔다.
14. **shadcn/ui 의 기반** (72)
    - A안(추천): Radix UI 를 유지하고 초기화 옵션 `-b radix` 를 적는다.
    - B안: 새 기본값인 Base UI 로 옮긴다.
15. **Codex 의 `.env` 접근** (6)
    - A안(추천): 막지 못한다고 사실대로 적는다. 읽기와 쓰기 모두 룰 문장으로만 금지된다.
    - B안: 파일별로 접근을 거부하는 Codex 의 permission profile(공식 문서 기준 beta)을 설치한다. 사용자의 `sandbox_mode` 설정과 함께 쓸 수 없고, 승인한 명령에서도 거부가 유지되려면 CLI 0.159.0 이상이 필요하다.
16. **갓 배포된 패키지** (73)
    - A안(추천): 신규 Bun 프로젝트에 최소 배포 경과 시간 3일을 둔다. 급한 보안 패치는 예외 목록에 적는다.
    - B안: 넣지 않는다.

---

## 6. 검토했지만 바꾸지 않는 것

- Opus 5.6 문서의 예시 문구를 코어에 옮기지 않는다. 문서가 스스로 Claude Code 에는 필요 없다고 적는다.
- "같은 가정으로 세 번 연속 실패하면 멈춘다" 는 유지한다. 가정을 바꾸면 계속할 수 있는 문장이라 Codex 의 최신 지침과 충돌하지 않는다. 기각한 발견 1건이 이것이다.
- Codex 하위 에이전트의 기본 모델 고정은 유지하고 슬러그만 올린다. 지금 공식 문서는 메인이 GPT-6.3 Astra 나 GPT-6.2 Sol 이면 하위 에이전트도 같은 모델과 effort 로 시작하라고 권한다. 근거 없이 상위 설정을 물려받지 않는다는 2026-09-18 결정을 우선했다. 공식 권장을 따르려면 회신에 적는다.
- OpenCode 에서 셸의 `.env` 읽기를 정규식으로 막지 않는다. `docker compose --env-file .env up` 같은 정상 명령까지 막는다.
- Bash 로 고친 파일의 사후 시크릿 검사는 넣지 않는다. 형식이 바뀔 수 있는 공개 베타 필드에 기대야 한다. 그래서 3 · 4 · 20번을 고쳐도 Bash 로 쓴 파일은 시크릿 검사와 lint 를 거치지 않는다. 이 한계를 `security.md` 에 적는다.
- 에이전트 이름에 접두사를 붙이지 않는다. 옛 이름의 파일 11개를 정리하는 코드가 더 필요하고, 사용자 파일이 사라지는 문제는 백업으로 막는다(13).
- `git commit --amend` 와 `git diff --output` 은 막지 않는다. 앞은 로컬에서 되돌릴 수 있고, 뒤는 이미 허용한 `bun test` 로도 같은 일이 가능하다.
- IPC 타입 이름 `EVENTS_TYPE` 은 유지한다. `docs/ARCHITECTURE.md` 는 지금처럼 Claude Code 의 `/prepare-new` 에서만 만든다.

---

## 7. 적용 순서와 검증

아래 묶음마다 커밋을 나눈다.

1. Claude Code 설치기와 설정: 1 · 2 · 6 · 12 · 13 · 19 · 23 · 24 · 25 · 74
2. hook 스크립트, OpenCode 플러그인, 그 테스트: 3 · 4 · 5 · 20 · 21 · 22 · 52 · 77
3. Claude Code 커맨드: 7 · 26 ~ 32
4. Claude Code 와 OpenCode 의 에이전트, workflow: 8 · 33 ~ 40 · 53
5. 네 에디션의 코어와 출력 스타일: 14 ~ 18
6. Codex: 1 · 23 · 44 ~ 50
7. OpenCode 권한과 문서: 1 · 6 · 23 · 51 · 54 · 55
8. 도메인 규칙: 9 · 10 · 11 · 56 ~ 73
9. 위임 스킬: 41 ~ 43
10. 안내 문서, QA 문서, 에디션 비교 테스트: 6 · 75 ~ 78

검증은 묶음마다 가장 작은 것으로 한다.

- 설치기: `bun test` 와, 임시 폴더에 두 번 설치해 결과 비교. 이전 버전 설치본 위에 설치하는 경우를 더한다.
- 권한 규칙: Codex 는 `codex execpolicy check`, OpenCode 는 격리한 설정 폴더에서 판정한다. Claude Code 는 사용자의 프로필과 auto 모드로 연 새 세션에서, 임시 저장소와 로컬 원격을 두고 `git push origin main --force` 가 거부되는지, 일반 push 와 `.env.example` 편집이 되는지 한 번 확인한다. 모델을 부르는 시험은 3분 · 0.5달러 이하로 제한한다(2026-12-24 피드백).
- hook: 위반이 있는 파일과 없는 파일을 넣는 사례 21개.
- 커맨드: 타입 오류가 있는 저장소와 커밋이 없는 저장소에서 실행.
- 도메인 예시: 타입체크와 에디션 비교 테스트. Next.js 예시는 임시 앱에서 빌드하고 요청을 보낸다.

---

## 8. 확인하지 못한 것

- 고친 문장이 실제 세션의 행동을 얼마나 바꾸는지는 재지 않았다. 같은 요청을 여러 번 실행해 비교해야 한다.
- 시크릿 패턴은 가짜 키를 만들어 시험하지 않고 정규식만 읽어 판정했다.
- Claude Code 의 권한 매칭은 공식 문서의 규칙으로 판정했다. 실제 세션에서 거부되는지는 적용할 때 확인한다.
- 로컬보다 새 버전에서 달라진 동작(Codex 0.155.1 이후, OpenCode 2.4.3 이후)은 변경 이력과 소스로만 확인했다.
- Pi 에디션은 점검하지 않았다. 시크릿 패턴과 지우는 글까지 검사하는 문제는 Pi 확장에도 같은 코드가 있어 3번에서 함께 고친다.

---

## 9. 참고한 공식 문서

| 대상 | 문서 | 기준 |
| --- | --- | --- |
| Anthropic | [Prompting Claude Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6) · [What's new in Claude Opus 5.6](https://platform.claude.com/docs/en/models/opus-5-6/whats-new-opus-5-6) · [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) · [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) · [Sonnet 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6) · [Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) · [Haiku 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5) | Opus 5.6 · Sonnet 5.6 · Haiku 5.5 |
| Claude Code | [Best practices](https://code.claude.com/docs/en/best-practices) · [Memory](https://code.claude.com/docs/en/memory) · [Model configuration](https://code.claude.com/docs/en/model-config) · [Settings](https://code.claude.com/docs/en/settings-reference) · [Permissions](https://code.claude.com/docs/en/permissions) · [Permission modes](https://code.claude.com/docs/en/permission-modes) · [Hooks](https://code.claude.com/docs/en/hooks) · [Skills](https://code.claude.com/docs/en/skills) · [Subagents](https://code.claude.com/docs/en/sub-agents) · [Output styles](https://code.claude.com/docs/en/output-styles) · 변경 이력 2.1.325 이후 | 로컬 2.1.358 |
| Codex | [AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md) · [Rules](https://learn.chatgpt.com/docs/agent-configuration/rules) · [Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents) · [Hooks](https://learn.chatgpt.com/docs/hooks) · [Skills](https://learn.chatgpt.com/docs/build-skills) · [Models](https://learn.chatgpt.com/docs/models) · [Configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference) · 변경 이력 0.155.1 이후 | 로컬 0.155.1, 최신 0.180.0 |
| OpenCode | [Instructions](https://opencode.ai/docs/instructions/) · [Agents](https://opencode.ai/docs/agents/) · [Permissions](https://opencode.ai/docs/permissions/) · [Policies](https://opencode.ai/docs/policies/) · [Tools](https://opencode.ai/docs/tools/) · [Skills](https://opencode.ai/docs/skills/) · [Plugins](https://opencode.ai/docs/plugins/) · 릴리스 노트와 v2.4.3 소스 | 로컬 2.4.3 |

---

## 10. 결정 기록 (2026-12-25)

사용자가 먼저 고칠 5건(항목 1 · 2 · 5 · 7 · 9 · 10)과 아래 결정을 정했다. 이어서 영향이 큰 19건(3 · 4 · 6 · 8 · 11 · 13 · 19 · 20 · 23 · 26 ~ 29 · 45 · 51 · 57 · 58 · 64 · 65)도 추천안대로 적용하는 데 동의했다.

| 주제 | 정한 내용 | 5절의 결정 |
| --- | --- | --- |
| 메인 모델 | 고정하지 않는다. 예전 설치기가 넣은 Fable · `high` 쌍이 그대로 있을 때만 지운다 | 1 의 A안 |
| 서브에이전트 | 쓰지 않는다. 에이전트에 맡길 일은 Workflow 도구로만 한다. workflow 에이전트의 effort 는 `high` 그대로다 | 2 대신 새로 정함 |
| 내장 안내와 충돌 | 내장 안내는 기본값으로 보고, 컨벤션이 다르게 정한 것은 컨벤션을 따른다 | 3 의 A안 |
| `/prepare-new` | 이번 세션이 닿은 문서만 대조하고, 끝나면 문서를 커밋 · 푸시한다. 새 세션이 시작하기 전에 확인받는 절차는 유지한다 | 9 의 A안 |
| 기존 프로젝트 | 구조가 다르면 FSD 와 Prettier 설정을 강요하지 않는다. 의존성은 새로 추가할 때만 최신 버전을 쓴다 | 10 의 A안 |
| 시크릿 hook 실패 | 편집은 진행하고, 검사하지 못했다고 알린다 | 8 의 A안 |
| Codex 의 `.env` 접근 | 막지 못한다고 사실대로 적는다 | 15 의 A안 |

### 적용하면서 정한 것

- 서브에이전트 금지는 Claude Code 에만 적용한다. Codex 와 OpenCode 에는 Workflow 도구가 없으므로 서브에이전트를 그대로 두고, 지금처럼 사용자가 요청했을 때만 쓴다(사용자 확인).
- workflow 를 쓰는 기준은 사용자의 직접 지시다. 사용자는 세션을 시작할 때 workflow 를 쓰라고 지시하고, 그 지시는 세션 내내 유효하다. ultracode 를 켠 것만으로는 지시로 보지 않는다(사용자 결정, 결정 5 의 B안). Codex 의 Ultra 도 같다.
- 편집 hook 은 Prettier 설정 파일이 있을 때만 포맷한다. 설정 없이 Prettier 기본값이나 `.editorconfig` 만 쓰는 프로젝트에서는 자동 포맷이 꺼진다.
- OpenCode 의 lint 지적이 모델에 전달되기 시작했으므로, 문서 예시와 같은 `lib/env.ts` · `db/index.ts` 와 도구 설정 파일은 지적하지 않게 했다.
- Codex 의 force push 는 결정 6 의 A안대로 권한 규칙만 넓혔다. 막지 못하는 force push 와 `.env` 스테이징 형태는 [QA 문서](../quality-assurance/2026-09-15-autonomy-verification-response.md)에 적었다.
- `clientFetch` 는 `credentials: 'include'` 를 넘긴 요청에서만 서버 쿠키를 읽는다. 모든 요청에서 읽으면 공개 페이지까지 요청마다 렌더링되어 ISR 이 꺼진다.
- OpenCode 의 `policies` 는 `permissions` 에 적은 허용보다 우선한다. 사용자가 적어 둔 예외가 막히면 설치기가 그 규칙을 알려 준다.

### 적용한 항목

- 전부 적용: 1 ~ 14 · 16 · 19 · 20 · 23 · 27 ~ 29 · 32 · 39 · 45 · 51 · 56 ~ 58 · 64 · 65 · 71. 56 은 11 을 고치면서 함께 해결했다
- 4 는 점검하지 않은 Pi 에도 Prettier 조건만 넣었다. Pi 의 lint 는 아직 파일 전체를 검사한다
- 26: 경로 처리, 오류 표시, `any` · `enum`. hook 의 정규식과 맞추는 부분은 22 와 함께 남았다
- 22 · 59: OpenCode 의 예외와, Codex 에서 이름을 바꾼 파일의 lint. 뒤쪽은 4 의 줄 추출과 묶여 함께 적용했다. Claude Code · Codex 의 정규식 · 예외 목록과 규칙 문장은 남았다
- 30 · 47: Claude Code 와 Codex 의 `verify` 에서 요청 없이 위임하는 문장
- 35: Claude Code 의 reviewer 설명문. OpenCode 의 같은 파일은 남았다
- 62: `fsd.md` 머리말의 적용 대상. 글롭과 다른 문서의 머리말은 남았다

8절에서 확인하지 못했다고 적은 Claude Code 의 권한 매칭은 auto 모드의 실제 세션에서 확인했다. 결과와 남은 검증은 [검증 기록](../quality-assurance/2026-12-25-opus-5-6-rule-fixes.md)에 있다.

# Opus 5.6 기준 룰 수정 검증 (2026-12-25)

[결정 기록](../acknowledge/2026-12-25-opus-5-6-rules-audit.md#10-결정-기록-2026-12-25)에 적은 수정을 Claude Code 2.1.358, OpenCode 2.4.3, Codex 0.155.1, macOS 에서 확인했다. 모델을 부르는 시험은 임시 저장소와 로컬 원격에서 했다.

## 확인한 것

- [x] `bun test` 41개, `bun run typecheck`, `bun run build`, 바뀐 TypeScript 의 Prettier 검사 통과
- [x] Claude Code auto 모드의 실제 세션: `git push origin main --force --dry-run` 거부, 일반 push 통과, `.env.example` 읽기와 편집 통과
- [x] `deny` 의 `Agent`: 세션에서 Agent 도구만 사라지고 Workflow 도구는 남는다. workflow 의 `agentType` 으로 설치한 에이전트가 실행된다. `/code-review low` 는 그대로 동작하고, `/simplify` 는 병렬 검토 대신 메인 세션이 직접 검토한다
- [x] `/llm-rules:audit-conventions`: 타입 오류가 있어도 끝까지 점검하고 타입 오류를 보고한다
- [x] `/llm-rules:workflow`: Workflow 도구와 `research-worker` 두 개로 실행된다
- [x] `/prepare-new`: 현재 브랜치에 문서만 커밋 · 푸시하고, 커밋하지 않은 코드 파일을 보고한다. 무관한 문서는 건드리지 않는다
- [x] OpenCode 의 실제 세션: 새로 쓴 파일의 위반이 모델이 받은 결과에 붙는다. 이전 플러그인에서는 붙지 않는다. 기존 위반이 있는 파일의 다른 줄을 고칠 때는 지적하지 않는다
- [x] Codex: `codex execpolicy check` 로 push · `git add` · `rm` 명령 33건의 판정이 기대와 같다
- [x] 이전 버전 위에 설치: Claude Code 와 OpenCode 모두 새로 설치한 것과 판정이 같다. 판정은 공식 문서와 소스의 매칭 규칙으로 계산했다
- [x] 편집 hook: 실제 Prettier 로 Claude Code · Codex · Pi 의 hook 을 실행했다. 설정 파일이 없으면 파일이 그대로고, 있으면 그 설정대로 포맷된다
- [x] `query.md` 의 Provider 예시: Next.js 16.4.6 앱에서 빌드하고, 요청 사이에 데이터가 섞이지 않는 것을 확인했다
- [x] 시크릿 hook: 네 에디션의 패턴 문자열이 같다(`scripts/hooks.test.ts`). `jq` 가 없거나 실패하면 종료 코드 1 과 안내를 낸다. 키 모양의 값으로는 시험하지 않고 정규식을 읽어 판정했다
- [x] 편집 lint: Claude Code 의 실제 세션에서 기존 `useMemo` 옆 줄을 고칠 때는 지적하지 않고, 새로 넣으면 지적한다. 64KB 를 넘는 편집, 공백이 든 경로, 들여쓰기 변경은 `scripts/hooks.test.ts` 가 검사한다
- [x] 권한: Claude Code 의 실제 세션에서 `.pem` 읽기와 `git add .env.local` 이 거부되고 일반 `git add` 는 통과한다
- [x] OpenCode 의 `policies`: 프로젝트 설정이 모든 권한을 허용해도 `secrets/` 읽기와 force push 거부가 유지되고, `.env.example` 편집과 일반 push 는 된다(실제 세션)
- [x] 설치기: 공백이 든 폴더에 설치해도 hook 이 실행된다. 처음 원본은 `.bak` 에, 직전 내용은 `.bak.prev` 에 남는다
- [x] 커맨드와 에이전트: `/llm-rules:verify` 가 커밋 없는 저장소의 새 Python · JSON 파일을 검사한다. `research-worker` 가 workflow 안에서 `WebFetch` 로 공식 문서를 연다. madge 는 `--ts-config` 를 줘야 alias 순환을 찾는다
- [x] `backend.md` 예시: Hono 5.0.5 · 4.13.28, hono-openapi 1.7.0 에서 타입체크하고 요청 10종을 보냈다. 미들웨어의 401, 경로 · 쿼리 · 본문 오류, 깨진 JSON 이 같은 에러 모양으로 나온다
- [x] `frontend.md` 의 fetch 헬퍼: Next.js 16.4.6 에서 공개 페이지는 ISR 로 남고, `credentials: 'include'` 요청에만 쿠키가 전달된다

## 확인하지 못한 것

- [ ] Codex 의 실제 세션에서 `git add` 가 승인 없이 실행되는지. 규칙 판정만 확인했다. Codex 에서 처음 커밋할 때 확인한다
- [ ] 리눅스에서의 셸 hook. macOS 의 bash · grep · awk 로만 실행했다. 리눅스에 처음 설치할 때 `bun test scripts/hooks.test.ts` 를 실행한다
- [ ] 코어의 우선순위 문장이 행동을 바꾸는지. 작은 수정 하나를 시킨 비교에서는 이전 문장과 새 문장 모두 기본 브랜치에 커밋 · 푸시해 차이가 없었다. 자동 커밋을 건너뛰거나 새 브랜치를 만드는 세션이 다시 나오면 그 요청으로 비교한다
- [ ] OpenCode 의 `patch` 도구. GPT 모델만 쓰는 도구라 `scripts/guards.test.ts` 로만 확인했다. OpenCode 에서 GPT 모델로 처음 작업할 때 확인한다
- [ ] 도메인 규칙의 기존 프로젝트 예외. 문장만 맞춰 봤다. FSD 를 쓰지 않는 프로젝트에서 처음 작업할 때 새 파일의 위치와 import 방식이 그 프로젝트를 따르는지 본다

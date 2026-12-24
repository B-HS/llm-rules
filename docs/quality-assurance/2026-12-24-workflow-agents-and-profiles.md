# workflow 에이전트와 프로필별 설치 검증 (2026-12-24)

Claude Code 2.1.358, opencode 2.5.1, macOS 에서 확인했다.

## 확인한 것

- [x] `bun test` 28개, `bun run typecheck`, `bun run build`, `claude plugin test` 3개, mod 엔진 타입 기준 `tsc` 통과
- [x] 가짜 CLI 로 전체 경로 확인: 병렬 실행, `schema` 출력, 잘못된 `read` 경로의 실패 이유, 중단했을 때 CLI 가 SIGTERM 을 받고 끝나는 것
- [x] 실제 CLI 로 확인: 공개 README 를 읽고 요약하는 작업을 workflow 에서 병렬 실행. opencode 8초, agy 49초에 성공했고 두 에이전트의 Claude 토큰은 0
- [x] 권한을 주지 않으면 도구 호출이 거부되고 외부 CLI 가 실행되지 않는 것(`tool.run` 탐침)
- [x] 출력이 없는 실행을 10분 동안 workflow 가 정지로 처리하지 않는 것. 이 시험은 `claude -p` 의 백그라운드 대기 상한(10분)에서 끝나 그 뒤는 보지 못했다
- [x] 설치기가 `~/.claude` 와 `~/claude-personal` 을 찾고, 번호 선택 · `--profile` · `--all-profiles` · 입력 없는 실행이 맞는 프로필에 설치하는 것
- [x] 홈과 위임 페이지를 데스크톱 너비로, 홈을 모바일 너비로 스크린샷 확인

## 테스트 부채

- [ ] 대화형 터미널의 workflow 창 화면. 진행 이벤트의 행 이름 · 상태 · 결과는 `claude -p` 로 확인했다. 설치 뒤 위임 문서의 테스트 프롬프트로 확인한다
- [ ] 10분을 넘는 실제 위임이 끝까지 가는지. 대화형 세션에서 긴 작업을 처음 맡길 때 확인한다
- [ ] auto 모드의 권한 판정. 기본 모드에서 허용 · 거부만 확인했다
- [ ] 여러 도메인 규칙이 함께 들어가는 큰 코드 초안 작업의 결과 품질

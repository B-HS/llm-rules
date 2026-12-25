# 자율 Git·검증 예산·응답 규칙 검증

## 대상

- 일반 `git commit`·`git push`의 프로젝트 승인·차단기 제거
- Codex Luna xhigh·Claude Code Haiku xhigh 엣지 검증 worker 추가
- 위험비례 최소 검증, 성공 결과 재사용, 특수 엣지케이스 테스트 부채 계약
- 다음 행동·현재 상태·구체적 결과 중심의 응답 규칙

## 검증 결과

- [x] 양쪽 installer 회귀 테스트 — 2개 테스트, 69개 assertion 성공
- [x] Codex JSON·TOML·활성 hook 3개와 Claude Code JSON·agent frontmatter·활성 hook 3개 파싱 성공
- [x] 양쪽 global `--all --dry-run`과 범위 diff 검사 성공
- [x] 변경 TypeScript·TSX·Markdown Prettier 검사와 원격 shell installer `bash -n` 성공
- [x] `BASE_PATH=/llm-rules/ bun run build` — 23개 정적 경로 생성 성공
- [x] `git diff --check` 성공
- [x] 글로벌 Codex·Claude Code 재설치 — guard 4개 제거, Git guard handler 없음, agent 각 11개 확인

## 검증 예산 결정

`bun run typecheck`는 별도로 실행하지 않았습니다. 변경된 installer TypeScript는 실제 installer를 실행하는 회귀 테스트와 dry-run으로, TSX는 프로덕션 정적 빌드로 직접 검증했습니다. 같은 입력과 환경에서 성공한 검사를 다시 실행하지 않았고, 설치기 병합 수정 뒤에는 직접 영향받는 회귀 테스트만 한 번 실행했습니다.

## 테스트 부채

### 권한 규칙이 잡지 못하는 force push 와 원격 브랜치 삭제

- 갱신: 2026-12-25. Claude Code 와 OpenCode 는 와일드카드 규칙으로 옵션을 뒤에 붙인 형태까지 막는다. Codex 는 앞에서부터 비교하는 규칙만 있어 자주 쓰는 형태만 막는다.
- 남는 형태
    - Claude Code: 따옴표로 감싼 `"+main"`, `-vf` 처럼 다른 짧은 옵션과 묶인 `f`, `git push origin :브랜치`. 일반 push 허용 규칙에 걸려 그대로 실행된다. `git -C <경로> push --force` 는 맞는 규칙이 없어 권한 모드가 정한다. auto 모드의 분류기는 force push 를 기본으로 막는다.
    - Codex: `main` · `master` · `develop` · `HEAD` 가 아닌 브랜치 뒤의 force 옵션과 `+브랜치`, `origin` · `upstream` 이 아닌 원격, `--force-with-lease=<값>`, `git push -v origin main --force` 처럼 다른 옵션이 먼저 오는 형태, `git push origin :브랜치`, `main` · `master` · `develop` · `HEAD` 가 아닌 브랜치 뒤의 `--delete` · `-d`, `git push -u origin -d <브랜치>` 처럼 다른 옵션이 먼저 오는 삭제. 일반 push 허용 규칙에 걸려 그대로 실행된다. `git -C <경로> push --force` 는 맞는 규칙이 없어 샌드박스와 승인 정책을 따른다.
    - OpenCode: `-vf`, `git -C <경로> push`, `/usr/bin/git`, `bash -c` 로 부르는 형태. 프로젝트 설정이 shell 을 모두 허용하면 원격 브랜치 삭제 확인은 풀리고, 전역에 설치한 force push 거부는 유지된다.
- 막지 않기로 한 것: `git commit --amend` 는 로컬에서 되돌릴 수 있고, 이미 push 한 커밋이면 force push 금지에서 멈춘다.
- 현재 방어: 룰 문장이 모든 형태를 금지한다. 원격의 브랜치 보호는 사용자가 따로 설정한 브랜치에만 효과가 있다.
- 최소 재현: `codex execpolicy check --pretty --rules docs/codex/assets/rules/llm-rules.rules -- git push origin feature/x --force` 가 `allow` 를 낸다. Claude Code 와 OpenCode 의 판정은 `scripts/permissions.test.ts` 가 검사한다.
- 보류 이유: Codex 에서 나머지를 막으려면 사용자가 제거하도록 지정한 Git guard hook 을 다시 넣어야 한다.
- 재개 조건: Codex 의 `prefix_rule` 이 임의 인자 위치를 지원하거나, 사용자가 force 전용 hook 을 승인하거나, 위 형태로 실제 force push 가 한 번이라도 일어났을 때

### Codex 권한 규칙이 잡지 못하는 .env 스테이징

- 추가: 2026-12-25. `git add` 를 허용하면서 `.env` 계열 거부를 함께 넣었지만, `prefix_rule` 은 앞에서부터 비교하고 경로 와일드카드가 없다.
- 남는 형태: `git add apps/web/.env` 처럼 하위 폴더에 있는 파일, `git add src/a.ts .env` 처럼 두 번째 인자부터 나오는 파일, 목록에 없는 이름. `git add` 허용 규칙에 걸려 그대로 실행된다. Claude Code 와 OpenCode 는 와일드카드로 막는다.
- 현재 방어: `.gitignore`, 키 파일을 커밋하지 않는다는 룰 문장, 커밋 전 staged diff 확인
- 재개 조건: `prefix_rule` 이 임의 인자 위치나 경로 패턴을 지원하거나, 이 형태로 `.env` 가 한 번이라도 커밋됐을 때

## 공식 기준

- OpenAI GPT-5.6 Luna 모델 문서의 `xhigh` reasoning 지원
- Claude Code subagent 문서의 `haiku` model과 `effort: xhigh` frontmatter 지원
- Claude Code model configuration 문서의 모델 alias·effort 동작

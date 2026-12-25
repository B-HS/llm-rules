# Claude Code 에디션

Claude Code 전용으로 다시 쓴 룰과 네이티브 자산이다. 다른 에디션과 결과물(코드·문서·커밋·응답)은 같고, 전달 방식과 작업 과정은 Anthropic 권장에 맞췄다.

## 설치

```bash
bun run install-claude-code --global --all
bun run install-claude-code --project --all
bun run install-claude-code --global --all --dry-run
```

`--global` 은 홈 폴더 바로 아래에서 Claude 프로필을 찾아 어디에 설치할지 묻는다. 프로필이 둘 이상이면 번호를 입력해야 설치를 시작한다. 회사 · 개인 계정을 `CLAUDE_CONFIG_DIR` 로 나눠 쓰면 프로필마다 고를 수 있다.

| 명령 | 설치 위치 |
| --- | --- |
| `--global` | 찾은 프로필 중에서 고른다. 입력을 받을 수 없거나 `-y` 면 현재 프로필(`CLAUDE_CONFIG_DIR`, 없으면 `~/.claude`) |
| `--profile <이름 또는 경로>` | 지정한 프로필. 여러 번 줄 수 있다. 예: `--profile .claude --profile claude-personal` |
| `--all-profiles` | 찾은 모든 프로필 |
| `--project` | 현재 프로젝트의 `.claude` |

`.claude.json` 이 있거나 `settings.json` 과 `projects/` 가 함께 있는 폴더를 프로필로 본다. 홈 폴더 밖의 프로필은 `--profile <경로>` 로 지정한다.

클론 없이 설치하려면 아래 명령을 쓴다. Bun 이 필요하다.

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/B-HS/llm-rules/main/install-files/install.sh)" llm-rules claude-code --global --all
```

## 구성

| 항목 | 설치 위치 | 역할 |
| --- | --- | --- |
| `rules` | `~/.claude/rules/llm-rules/` | 상시 로드되는 [코어](./rules/core.md)와 경로 범위 도메인 규칙 8개 |
| `output-style` | `~/.claude/output-styles/llm-rules.md` | 응답 형식. `settings.json` 의 `outputStyle` 로 활성화 |
| `commands` | `~/.claude/commands/llm-rules/` · `prepare-new.md` | `/llm-rules:process` · `save-docs` · `log-feedback` · `verify` · `audit-*` · `workflow`, `/prepare-new` |
| `agents` | `~/.claude/agents/` | Workflow 스크립트의 `agentType` 으로 쓰는 작업자 4종과 reviewer 7종 |
| `hooks` | `~/.claude/hooks/llm-rules/` | 시크릿 차단, 편집 후 lint, 진행 중인 PROCESS 작업 주입 |
| `settings` | `~/.claude/settings.json` | 권한, hook 연결, 커밋 서명 제거. 메인 모델과 effort 는 바꾸지 않는다 |
| `skills` | `~/.claude/skills/llm-rules-delegate/` | opencode · agy 위임 스킬과 실행 스크립트. 권한을 좁힌 설정과 macOS 샌드박스에서 외부 모델을 실행한다 |
| `mods` | `~/.claude/skills/llm-rules-agents/` | opencode · agy 를 workflow 에이전트로 등록한다 |

표의 `~/.claude` 는 기본 프로필 기준이다. 다른 프로필에 설치하면 그 폴더 아래에 같은 구조로 놓인다.

설치기는 사용자 소유 파일을 보존한다. `deny` 에 직접 적은 `Read(!.env.local)` 같은 예외는 `//` 로 시작하는 규칙을 풀지 못한다. 계속 쓰려면 설치한 뒤 `settings.json` 에서 해당하는 `Read(//**/...)` 줄을 지운다. 다시 설치하면 그 줄이 돌아온다. `settings.json` 은 병합하고, `agents/` 에는 파일 단위로만 복사하며, `skills/` 에서는 이 에디션이 설치하는 폴더만 교체한다. 설정과 `agents/` 의 파일은 바뀔 때 처음 내용을 `.bak` 에, 그 뒤에는 직전 내용을 `.bak.prev` 에 백업한다. 이전 버전이 만든 `CLAUDE.md` 의 `@import` 블록, `~/.claude/convention/`, 현황 창 mod(`llm-rules-watch`)는 정리한다.

## opencode · agy 위임

사용자가 opencode 나 agy 에 검색 · 초안 작업을 맡기라고 하면 `llm-rules-agents:opencode` · `llm-rules-agents:agy` 에이전트로 실행한다. workflow 창에서 다른 에이전트와 함께 보인다. 사용법, 권한, 문제 해결은 [opencode · agy 위임](./delegate.md)에 있다.

위임 모델 슬러그는 `scripts/install-claude-code.ts` 의 기본값을 쓰고, 설치할 때 `--opencode-model <slug>` · `--agy-model <slug>` 로 바꾼다.

## 이 에디션에서 달라진 것

| 변경 | 근거 |
| --- | --- |
| 전문 11개를 `@import` 하던 구조를 200줄 이하 코어와 `paths:` 규칙으로 전환 | CLAUDE.md 는 200줄 이하가 권장이고 import 는 컨텍스트 비용을 줄이지 않는다. 일부 코드에만 해당하는 규칙은 경로 범위 규칙으로 둔다 ([Memory](https://code.claude.com/docs/en/memory)) |
| 강조 표현과 금지 목록 반복을 제거하고 이유를 붙인 평서문으로 재작성 | 강조를 쌓으면 규칙을 과적용한다 ([Best practices](https://code.claude.com/docs/en/best-practices)). Fable 은 `never` 를 절대 규칙으로 받아들인다 ([Prompting Claude Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2)) |
| workflow 질문 게이트를 없애고 `/llm-rules:workflow` 호출이나 명시 요청으로 전환 | 불필요한 승인 대기와 상시 위임 지시는 제거 대상이다 (같은 문서 "Approvals" · "Review prompts and harnesses") |
| 직렬 작업의 강제 위임 삭제, 위임 조건과 비용 명시 | 같은 작업을 넘긴다고 답이 좋아지지 않는다 ([Best practices](https://code.claude.com/docs/en/best-practices) "Know what subagents cost") |
| 서브에이전트(Agent 도구)를 권한으로 막고 다중 에이전트는 Workflow 도구로만 진행 | 사용자 결정(2026-12-25). `deny` 의 `Agent` 는 도구 자체를 없애고 Workflow 의 `agentType` 에는 영향이 없다 ([Subagents](https://code.claude.com/docs/en/sub-agents)). 내장 커맨드 가운데 `/simplify` 는 병렬 검토 대신 메인 세션이 직접 검토하고, 작업마다 서브에이전트를 띄우는 `/batch` 는 쓸 수 없다 |
| 응답 형식을 output style 단일 출처로 이동, `keep-coding-instructions: true` 추가 | 응답 역할·어조·형식은 output style 이 담당한다 ([Output styles](https://code.claude.com/docs/en/output-styles)) |
| 보조 판정 작업자를 Haiku `high` 로 조정 | Haiku 의 `xhigh` 는 이득이 확인된 경우에만 쓴다 ([Prompting Claude Haiku 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5)) |
| SessionStart hook 은 진행 중인 PROCESS 작업만 주입 | 정적 규칙은 코어가 담당하고 hook 은 바뀌는 상태만 전달한다 |
| `attribution` 설정으로 커밋·PR 서명과 세션 링크 제거 | 예외가 없는 규칙은 설정으로 강제한다 ([Best practices](https://code.claude.com/docs/en/best-practices)) |

## 모델

| 역할 | 모델 | effort |
| --- | --- | --- |
| 메인 세션 | 사용자가 고른 모델 | 사용자가 고른 값 |
| workflow 의 구현 · 조사 · 검증 · reviewer | Sonnet | high |
| workflow 의 보조 판정 | Haiku | high |

설치기는 메인 모델과 effort 를 정하지 않는다. `/model` 과 `/effort` 로 고르고, 고르지 않으면 계정의 기본 모델로 시작한다. 이전 설치기가 넣은 `fable` · `high` 고정은 재설치할 때 지운다. 룰과 자산에는 모델 이름만 적으며, Claude Code 가 `sonnet` · `haiku` 별칭을 현재 버전으로 풀어 준다.

## 확인

새 세션에서 아래를 확인한다.

1. `/context all` 의 Memory files 에 `rules/llm-rules/core.md` 가 보인다.
2. TypeScript 파일을 읽은 뒤 다시 실행하면 `common.md` · `comments.md` · `security.md` 가 추가된다.
3. `/hooks` 에 PreToolUse · PostToolUse · SessionStart 가 보인다.
4. `/doctor prompt-audit` 로 지침 간 충돌이나 낡은 지시가 없는지 점검한다.
5. `/permissions` 의 deny 에 `Agent` 가 보인다. 서브에이전트 도구만 사라지고 Workflow 도구는 남는다.
6. `claude plugin list` 에 `llm-rules-agents` 가 보이고, [위임 문서](./delegate.md)의 프롬프트를 실행하면 workflow 창에 두 행이 나온다.
7. `bun ~/.claude/skills/llm-rules-delegate/scripts/opencode.ts --check-config --out <임시 폴더> --read <경로>` 가 모두 통과한다. agy 는 `scripts/agy.ts` 로 같게 확인한다.

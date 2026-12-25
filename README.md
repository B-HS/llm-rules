# llm-rules

같은 결과물을 내는 코딩 컨벤션을 Claude Code · Codex · OpenCode · Pi 각각의 공식 권장사항에 맞춰 따로 제공합니다. 에디션마다 전체 룰을 소유하며 공통 룰 문서는 없습니다.

문서 사이트: https://b-hs.github.io/llm-rules/

## 설치

원격 설치에는 Bun 이 필요합니다. 마지막 인자를 빼면 위치와 항목을 대화형으로 고릅니다.

| 에디션 | 설치 명령 |
| --- | --- |
| Claude Code | `bash -c "$(curl -fsSL https://raw.githubusercontent.com/B-HS/llm-rules/main/install-files/install.sh)" llm-rules claude-code --global --all` |
| Codex | `bash -c "$(curl -fsSL https://raw.githubusercontent.com/B-HS/llm-rules/main/install-files/install.sh)" llm-rules codex --global --all` |
| OpenCode | `bash -c "$(curl -fsSL https://raw.githubusercontent.com/B-HS/llm-rules/main/install-files/install.sh)" llm-rules opencode --global --all` |
| Pi | `bash -c "$(curl -fsSL https://raw.githubusercontent.com/B-HS/llm-rules/main/install-files/install.sh)" llm-rules pi --global --all` |

저장소를 클론한 경우:

| 에디션 | 글로벌 | 프로젝트 |
| --- | --- | --- |
| Claude Code | `bun run install-claude-code --global --all` | `bun run install-claude-code --project --all` |
| Codex | `bun run install-codex --global --all` | `bun run install-codex --project --all` |
| OpenCode | `bun run install-opencode --global --all` | `bun run install-opencode --project --all` |
| Pi | `bun run install-pi --global --all` | `bun run install-pi --project --all` |

Claude Code 를 회사 · 개인 계정처럼 여러 프로필(`CLAUDE_CONFIG_DIR`)로 나눠 쓰면, 설치기가 홈 폴더에서 프로필을 찾아 어디에 설치할지 묻습니다. 명령으로 바로 고를 수도 있습니다.

| 옵션 | 설치 위치 |
| --- | --- |
| `--global` | 찾은 프로필 중에서 선택. 입력을 받을 수 없거나 `-y` 면 현재 프로필 |
| `--profile claude-personal` | 지정한 프로필. 이름이나 경로로 쓰고 여러 번 줄 수 있습니다 |
| `--all-profiles` | 찾은 모든 프로필 |

모든 설치기는 `--dry-run` 으로 설치할 항목과 위치를 미리 보여 줍니다. 설정 파일은 병합하며, llm-rules 가 관리하는 값(Claude Code 의 `attribution`, Codex `[agents]` 의 기본 모델과 동시 실행 수 등)은 바꾸고 나머지는 보존합니다. 설정 파일과 이름이 겹칠 수 있는 파일은 바뀔 때 백업합니다. 처음 내용은 `.bak` 에 남겨 두고, 그 뒤에는 직전 내용을 `.bak.prev` 에 둡니다. llm-rules 전용 폴더와 `llm-rules.*` 파일은 백업 없이 교체합니다.

## opencode · agy 를 workflow 에서 쓰기

Claude Code 에디션은 opencode 와 agy(Antigravity CLI)를 workflow 에이전트로 등록합니다. 읽기 전용 검색과 초안을 맡기면 실행이 Claude 에이전트와 같은 workflow 창에 한 행씩 보이고, 결과가 에이전트의 답으로 돌아옵니다.

```js
const [callers, draft] = await parallel([
  () => agent('read: /repo/src\n\ncreateAppError 를 부르는 곳을 경로:줄 로 모두 찾는다', {
    label: 'opencode: 호출부 검색',
    agentType: 'llm-rules-agents:opencode',
  }),
  () => agent('read: /repo/docs\n\n에러 처리 문서의 초안을 쓴다', {
    label: 'agy: 문서 초안',
    agentType: 'llm-rules-agents:agy',
  }),
])
```

- 자연어로 요청해도 됩니다. 예: "workflow 로 진행하고, 호출부 검색은 opencode 에, 문서 초안은 agy 에 맡겨 줘".
- 실행 전에 Claude Code 의 권한 검사를 거칩니다. 보낼 경로와 작업이 도구 입력에 그대로 보입니다.
- 외부 모델은 지정한 경로만 읽고 결과 폴더에만 씁니다. macOS 와 각 CLI 의 로그인이 필요합니다.

사용법, 복사해서 쓰는 테스트 프롬프트, 문제 해결은 [opencode · agy 위임](./docs/claudecode/delegate.md)에 있습니다.

## 에디션 구성

| 역할 | Claude Code | Codex | OpenCode | Pi |
| --- | --- | --- | --- | --- |
| 상시 지침 | `rules/llm-rules/core.md` | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| 도메인 규칙 | 경로 범위 규칙 | 조건부 참조 문서 | 조건부 참조 문서 | 조건부 참조 문서 |
| 반복 절차 | Commands | Skills | Skills · Commands | Skills |
| 응답 형식 | Output Style | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| 위임 | Workflow (요청 시) | Custom Agents (요청 시) | Subagents (요청 시) | 직접 수행 |
| 외부 모델 위임 | workflow 에이전트 (opencode · agy, 요청 시) | - | - | - |
| 강제 계층 | Hooks · Permissions | Hooks · Execpolicy | Permissions · Policies · Plugin | Extension |

상세 구성과 변경 근거는 각 에디션 문서에 있습니다: [Claude Code](./docs/claudecode/index.md) · [Codex](./docs/codex/index.md) · [OpenCode](./docs/opencode/index.md) · [Pi](./docs/pi/index.md)

## 같은 결과물, 다른 과정

네 에디션이 공통으로 지키는 결과물 계약(응답 형식, 코드 규칙, `docs/` 기록, Git, 결정 지점, 검증)과 프로바이더별 점검 결과는 [점검 기록](./docs/acknowledge/2026-11-15-provider-optimization-audit.md)에 있습니다. 계약 항목이 에디션에서 빠지지 않았는지는 `scripts/rule-parity.test.ts` 가 검사합니다.

- 다중 에이전트 workflow 는 사용자가 요청하거나 workflow 커맨드·Skill 을 호출했을 때만 씁니다. Claude Code 에디션은 서브에이전트(Agent 도구)를 권한으로 막고 Workflow 도구만 씁니다.
- 룰과 자산에는 모델 이름만 적습니다. Codex 의 실제 모델 슬러그는 `scripts/install-codex.ts`, Claude Code 의 opencode · agy 위임 모델 슬러그는 `scripts/install-claude-code.ts` 한 곳에서 관리합니다.

## 개발

```bash
bun install
bun test
bun run typecheck
bun run build
```

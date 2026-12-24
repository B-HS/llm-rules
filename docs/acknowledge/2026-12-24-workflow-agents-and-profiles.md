# opencode · agy workflow 통합과 프로필별 설치 결정 (2026-12-24)

[2026-12-17 결정](./2026-12-17-delegate-skill.md) 중 화면과 실행 주체를 바꾼다. 나머지 결정(내용 범위, 규칙 주입, macOS 전용, 모델 슬러그 관리)은 그대로다.

## 결정

| 항목 | 결정 |
| --- | --- |
| 화면 | 우측 작업 현황 창(`llm-rules-watch`)을 없앤다. 외부 실행은 workflow 창에서 다른 에이전트와 함께 본다 |
| 연결 방식 | `llm-rules-agents` mod 가 `opencode` · `agy` 에이전트를 등록한다. Haiku 가 위임 도구를 부르고, 결과는 mod 가 원문 그대로 에이전트의 답으로 낸다. 처음에는 도구 호출도 mod 가 만들었으나 auto 모드에서 권한 판정을 받을 수 없어 바꿨다([기록](../bug/2026-12-24-delegate-auto-mode.md)) |
| 실행 주체 | 서브에이전트와 workflow 에이전트도 위임을 실행할 수 있다. 메인 세션의 잠금 변수 대신 `mcp__llm-rules-agents__delegate` 도구의 권한 검사가 전송 동의를 확인한다. 스크립트 직접 실행은 지금처럼 메인 세션이 잠금 변수를 붙인다 |
| 규칙 주입 | `core.md` 는 구현 원칙 · 보안 · 코드 규칙 요약 절만 넣는다. 작업 절차 절은 외부 실행에 적용되지 않는다 |
| 프로필 | Claude Code 설치기는 홈 폴더에서 프로필을 찾아 설치할 곳을 묻는다. 사용자는 회사 · 개인 계정을 `CLAUDE_CONFIG_DIR` 로 나눠 쓴다 |
| 기본 프로필 | 입력을 받을 수 없으면 `CLAUDE_CONFIG_DIR` 의 프로필에, 없으면 `~/.claude` 에 설치한다. 다른 프로필에 말없이 설치하지 않기 위해서다 |

## 구현 메모

### docs/claudecode/assets/mods/llm-rules-agents/hooks/register.ts

- 위임 도구는 `tool.run` 훅에서 처리한다. `tool.call` 훅에서 답하면 권한 검사를 건너뛴다.
- 에이전트는 `agent.spawn` 이 주는 `agentId` 로 구분한다. workflow 는 프롬프트 앞에 자체 안내문을 붙이므로 `turn.start` 의 프롬프트로는 구분할 수 없다.
- `agent.spawn` 에서 프롬프트를 도구 입력 JSON 으로 바꿔 Haiku 에게 준다. Haiku 의 입력이 이 JSON 과 다르면 `tool.call` 훅이 거부하고, 두 번 다르면 실패로 끝낸다.
- mod 가 응답을 대신 내는 것은 도구 결과를 답으로 옮기는 단계뿐이다. `schema` 가 있으면 그다음부터 Haiku 가 결과를 형식에 맞춘다.
- `tool.judge` 훅으로 auto 모드의 판정을 대신할 수 있지만 쓰지 않는다. 외부 전송을 mod 가 스스로 허용하게 되기 때문이다.
- 사후 검사의 "밖에서 바뀐 파일" 은 실패로 보지 않고 답에 주의로 적는다. 같은 workflow 의 다른 에이전트가 저장소를 고칠 수 있어서다.

### scripts/lib/claude-profiles.ts

- `.claude.json` 이 있거나 `settings.json` 과 `projects/` 가 함께 있는 홈 폴더 바로 아래 폴더를 프로필로 본다.
- `Documents` · `Desktop` 같은 폴더는 macOS 가 접근 허용을 묻기 때문에 살펴보지 않는다.

### install-files/install.sh

- `/dev/tty` 는 읽기 권한이 있어도 터미널이 없으면 열리지 않는다. Claude Code 안에서 설치하면 여기서 멈췄으므로 실제로 열어 보고 판단한다.

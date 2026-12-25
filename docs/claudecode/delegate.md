# opencode · agy 위임

opencode 와 agy(Antigravity CLI)를 Claude Code 의 workflow 에이전트로 쓴다. 실행마다 workflow 창에 한 행이 생기고, 진행 시간과 결과를 다른 에이전트와 같은 자리에서 본다. 별도 현황 창은 없다.

## 준비

- macOS(`/usr/bin/sandbox-exec`), Bun, 쓸 CLI(`opencode` 또는 `agy`)와 그 모델 제공자 로그인이 필요하다.
- Workflow 도구가 켜져 있어야 한다. Pro 요금제는 `/config` 의 Dynamic workflows 에서 켠다. 켤 수 없으면 스킬 폴더의 스크립트를 직접 실행한다.
- `rules` · `skills` · `mods` 항목을 함께 설치한다. mod 는 에이전트를 등록하고, 실제 실행은 스킬 폴더의 스크립트가 한다.
- 설치한 뒤에는 새 세션을 연다. mod 는 세션을 시작할 때 불러온다.

## 바로 써 보기

새 세션에 아래 프롬프트를 붙여 넣는다. 현재 폴더의 `README.md` 와, 위임할 때 자동으로 붙는 llm-rules 규칙 본문을 두 모델 제공자에게 보낸다.

```text
llm-rules 의 opencode · agy 에이전트가 workflow 안에서 동작하는지 확인해 줘. Workflow 도구를 써서 진행해.

- 현재 폴더의 README.md 와 위임할 때 자동으로 붙는 llm-rules 규칙 본문을 opencode 와 agy 의 모델 제공자에게 보내는 데 동의한다. 다른 파일은 보내지 마.
- 한 phase 에서 아래 두 에이전트를 parallel 로 실행해.
  1. agentType 'llm-rules-agents:opencode', label 'opencode: README 요약'
  2. agentType 'llm-rules-agents:agy', label 'agy: README 요약'
- 두 에이전트의 프롬프트는 첫 줄을 "read: <README.md 의 절대 경로>" 로 쓰고, 빈 줄 뒤에 "이 문서가 설명하는 프로젝트를 세 문장으로 요약하고, 문장마다 근거가 된 줄 번호를 적는다." 를 넣어.
- 끝나면 두 결과를 README.md 와 대조해 틀린 내용이 있는지 알려 주고, 에이전트별 성공 여부 · 걸린 시간 · 결과 폴더를 표로 보여 줘.
- 실패하면 고치지 말고 실패 메시지를 그대로 보여 줘.
```

workflow 창(`/workflows`)에 `opencode: README 요약` 과 `agy: README 요약` 두 행이 보이면 정상이다.

## 에이전트

| 에이전트 | 실행하는 CLI | 기본 모델 |
| --- | --- | --- |
| `llm-rules-agents:opencode` | `opencode run` | `scripts/install-claude-code.ts` 의 opencode 슬러그 |
| `llm-rules-agents:agy` | `agy -p` | `scripts/install-claude-code.ts` 의 agy 슬러그 |

workflow 스크립트의 `agentType` 에 이름을 넣는다. 에이전트가 하나여도 Workflow 도구로 실행한다. 설치되는 권한 규칙이 Agent 도구를 막기 때문이다.

```js
const [callers, draft] = await parallel([
  () => agent('read: /repo/src\n\ncreateAppError 를 부르는 곳을 경로:줄 로 모두 찾는다', {
    label: 'opencode: 호출부 검색',
    agentType: 'llm-rules-agents:opencode',
  }),
  () => agent('read: /repo/docs\nrule: backend\n\n에러 처리 문서의 초안을 쓴다', {
    label: 'agy: 문서 초안',
    agentType: 'llm-rules-agents:agy',
  }),
])
```

## 프롬프트 형식

앞머리에 `키: 값` 줄을 두고 그 아래에 작업을 적는다. 앞머리는 없어도 된다.

| 키 | 뜻 |
| --- | --- |
| `read` | 모델이 읽을 파일이나 폴더의 절대 경로. 여러 줄로 쓸 수 있다 |
| `rule` | 경로와 관계없이 더할 도메인 규칙 이름(예: `frontend`). 여러 줄로 쓸 수 있다 |
| `model` | 기본값 대신 쓸 모델. opencode 는 `provider/model` 형식이다 |
| `variant` · `effort` | opencode 모델 변형 · agy effort 단계 |
| `timeout-min` | 제한 시간(분). 기본 30 |

## 동작과 권한

| 항목 | 동작 |
| --- | --- |
| 권한 | Haiku 가 `mcp__llm-rules-agents__delegate` 도구를 부르고, 그 호출이 지금 모드(기본 · auto 등)의 권한 검사를 거친다. 도구 입력에 보낼 경로와 작업이 그대로 보인다 |
| 전달 | Haiku 가 받은 작업과 다른 입력을 넣으면 실행하지 않는다. 결과는 Haiku 를 거치지 않고 원문 그대로 답이 된다 |
| 격리 | 실행마다 CLI 설정을 임시 폴더로 바꾼다. 모델은 `read` 경로를 읽고 결과 폴더에만 쓴다. 셸은 읽기 명령만 쓸 수 있고 네트워크 · 쓰기 · 비밀 파일은 막힌다 |
| 규칙 | 모델이 설치된 규칙을 읽지 못하므로 메시지에 넣는다. 코어의 구현 원칙 · 보안 · 코드 규칙 요약 절은 항상, 도메인 규칙은 `paths:` 범위가 읽는 파일과 맞을 때 넣는다 |
| 결과 | 결과 파일의 내용이 에이전트의 답이 된다. 원본과 실행 기록은 `/private/tmp/llm-rules-delegate.*/out` 에 남는다 |
| 중단 | workflow 나 에이전트를 멈추면 실행 중인 CLI 도 종료한다 |
| 구조화된 출력 | `schema` 를 주면 외부 모델이 끝난 뒤 Haiku 가 결과를 그 형식으로 옮긴다 |

## 알아 둘 점

- 외부 모델에는 읽기 전용 검색과 초안을 맡긴다. 저장소를 고치거나 빌드 · 테스트를 실행하지 못한다.
- workflow 창의 토큰 수와 모델 이름은 Claude 기준이다. 짧은 작업은 실행마다 Haiku 토큰을 3천 개쯤 쓰고, 작업 글이 길면 그만큼 늘어난다. 외부 모델이 쓴 양은 포함되지 않는다.
- 외부 CLI 안에서 부른 도구는 따로 보이지 않고, 실행 하나가 도구 호출 한 번으로 보인다.
- `claude -p` 로 실행하면 workflow 를 10분까지만 기다리고 멈춘다. 오래 걸리는 작업은 대화형 세션에서 맡긴다.
- 끝난 에이전트에 이어서 메시지를 보낼 수 없다. 앞 결과를 적어 새로 시작한다.
- 답에 `주의` 줄이 있으면 실행하는 동안 저장소가 바뀐 것이다. 같은 workflow 의 다른 에이전트가 고친 파일인지 확인한다.

## 문제 해결

| 증상 | 확인할 것 |
| --- | --- |
| 에이전트 이름을 찾지 못한다 | 새 세션인지, 지금 프로필에 `mods` 가 설치됐는지 확인한다. `claude plugin list` 에 `llm-rules-agents` 가 보여야 한다. `--project` 로 설치했다면 그 폴더의 신뢰를 승인한 뒤 `/reload-plugins` 를 실행한다 |
| `위임 실패` 와 함께 경로 오류가 나온다 | `read` 가 절대 경로인지, 홈 폴더 전체나 비밀 파일을 가리키지 않는지 확인한다 |
| CLI 가 실패한다 | 답에 적힌 실행 기록 폴더의 `stderr.log` 를 본다. 로그인은 `opencode auth login` 이나 `agy` 실행으로 확인한다 |
| 설정이 맞는지 모델 없이 보고 싶다 | `bun ~/.claude/skills/llm-rules-delegate/scripts/opencode.ts --check-config --out <빈 폴더> --read <경로>`. agy 는 `scripts/agy.ts` 다 |

보낼 메시지를 미리 보거나 git 이력을 열어야 하면 스크립트를 직접 실행한다. 인자는 설치된 `llm-rules-delegate/SKILL.md` 에 있다.

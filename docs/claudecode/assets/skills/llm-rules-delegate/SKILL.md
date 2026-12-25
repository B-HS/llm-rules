---
name: llm-rules-delegate
description: 사용자가 opencode 나 agy(Antigravity CLI)에 코드 검색이나 문서 · 코드 초안을 맡기라고 요청했을 때 쓴다. workflow 에서 llm-rules-agents 에이전트로 부르거나 스크립트를 직접 실행한다. 외부 모델은 권한을 좁힌 설정과 macOS 샌드박스에서 돌고, 메인 세션이 결과를 검증한다.
---

# opencode · agy 위임

외부 모델에 읽기 전용 작업을 맡기고 결과를 정해진 폴더에서 받는다. 메인 세션은 보낼 범위를 정하고, 결과를 실제 코드와 대조한 뒤 필요한 곳으로 옮긴다.

## 쓰는 때

- 사용자가 opencode · agy · 외부 모델에 맡기라고 요청했을 때만 쓴다. `--read` 경로의 내용과 llm-rules 규칙이 그 모델 제공자로 전송되기 때문이다.
- 맞는 작업은 여러 파일에서 근거를 찾아 `경로:줄` 로 인용하는 검색과 문서 · 코드 초안이다. 결과는 초안이므로 메인 세션이 검증한다.
- 모델은 `--read` 경로를 읽고 `<--out>/result/` 에만 쓴다. 저장소를 직접 고치거나 빌드 · 테스트를 실행해야 하는 작업은 맡기지 않는다.

## 준비

- macOS(`/usr/bin/sandbox-exec`), Bun, 쓸 CLI(`opencode` 또는 `agy`)와 그 모델 제공자 로그인이 필요하다.
- llm-rules `rules` 항목이 `{{RULES_DIR}}` 에 설치되어 있어야 한다. 없으면 실행 스크립트가 거부한다.
- 기본 모델은 opencode `{{MODEL_OPENCODE}}`(변형 `max`), agy `{{MODEL_AGY}}` 다. `--model` 로 바꾼다.

## 에이전트로 부르기

`llm-rules-agents` mod 가 설치되어 있으면 에이전트 두 개를 쓸 수 있다. 실행은 workflow 창에 한 행으로 보이고, 결과 파일의 내용이 에이전트의 답으로 돌아온다. 병렬 실행이나 다른 에이전트와 섞은 작업은 이 방법을 쓴다.

| 에이전트 | CLI |
| --- | --- |
| `llm-rules-agents:opencode` | opencode |
| `llm-rules-agents:agy` | agy |

- workflow 스크립트에서 `agent()` 의 `agentType` 에 이름을 넣는다. 맡길 일이 하나여도 Workflow 도구로 실행하고 Agent 도구는 쓰지 않는다. 사용자가 opencode · agy 에 맡기라고 한 요청이 Workflow 도구를 쓰는 데 대한 동의다.
- 프롬프트 앞머리에 `키: 값` 줄을 두고 그 아래에 작업을 적는다. 키는 `read` · `rule`(여러 줄 가능), `model` · `variant`(opencode) · `effort`(agy) · `timeout-min` 이고 뜻은 아래 인자 표와 같다. `read` 는 절대 경로로 쓴다.

    ```js
    const found = await agent('read: /repo/src\n\ncreateAppError 를 부르는 곳을 경로:줄 로 모두 찾는다', {
      label: 'opencode: 호출부 검색',
      agentType: 'llm-rules-agents:opencode',
    })
    ```

- 에이전트는 이 대화를 보지 못하고, 한 번 끝나면 이어서 실행할 수 없다. 필요한 맥락은 작업에 모두 적는다.
- `schema` 를 주면 외부 모델이 끝난 뒤 Haiku 가 결과를 그 형식으로 옮긴다.
- 실행은 `mcp__llm-rules-agents__delegate` 도구의 권한 검사를 거친다. 도구 입력에 보낼 경로와 작업이 그대로 보인다.
- 답이 `위임 실패` 로 시작하면 이유를 사용자에게 알린다. 같은 작업을 Claude 로 바꿔 진행할지는 사용자가 정한다.
- 답에 `주의` 줄이 있으면 실행하는 동안 저장소가 바뀐 것이다. 다른 에이전트가 고친 파일인지 확인한다.

## 스크립트 직접 실행

보낼 범위를 미리 보거나 `--allow-git` 처럼 에이전트가 받지 않는 인자가 필요할 때 쓴다.

1. 작업 파일을 scratchpad 에 쓴다. 찾거나 쓸 내용, 결과 파일 이름과 형식(예: `result/summary.md`, 근거는 `경로:줄`)을 적는다.
2. `--dry-run` 으로 보낼 범위를 확인한다. `# 0. 실행 전 검사` 의 거부 파일과 `# 4-1` 의 넣을 규칙을 보고, 필요한 파일이 빠졌으면 `--read` 를 고친다.

    ```bash
    bun {{SKILLS_DIR}}/llm-rules-delegate/scripts/opencode.ts --dry-run --task <작업 파일> --out <출력 폴더> --read <경로>
    ```

3. 처음 쓸 때와 CLI 를 올린 뒤에는 `--check-config` 로 모델 없이 설정 인식과 샌드박스 차단을 확인한다.
4. 실행한다. 잠금 변수는 메인 세션이 이 명령 앞에만 붙이고, 오래 걸리면 백그라운드로 돌린다.

    ```bash
    LLM_RULES_DELEGATE_OK=1 bun {{SKILLS_DIR}}/llm-rules-delegate/scripts/opencode.ts --task <작업 파일> --out <출력 폴더> --read <경로>
    ```

5. `meta.json` 의 `status` 가 `ok` 인지 보고, `result/` 의 파일을 실제 코드와 대조한 뒤 필요한 곳으로 옮긴다. 스크립트는 결과가 비었는지만 확인하고 내용이 맞는지는 판단하지 않는다.

agy 는 같은 절차로 `scripts/agy.ts` 를 쓴다. 다른 점은 아래와 같다.

- `--out` 은 git 저장소 밖이어야 한다. agy 가 저장소를 작업 공간으로 보고 쓰기를 묻지 않을 수 있어서다.
- `--variant` 대신 `--effort` 를 받는다.
- 셸 명령은 agy 의 터미널 샌드박스(`--sandbox`)에서 돌고, 경로마다 적은 `read_file` 거부 규칙이 그 밖을 막는다.

스크립트를 직접 실행하는 일은 메인 세션만 한다. 다른 workflow 에이전트에게는 `result/` 대조만 맡긴다. 전송에 대한 사용자 동의가 메인 세션의 대화에 있기 때문이다.

## llm-rules 규칙 주입

- 실행 스크립트는 모델 설정을 실행마다 임시 폴더로 바꾸고 홈 폴더 읽기를 막는다. 그래서 모델은 전역 지침이나 `{{RULES_DIR}}` 의 파일을 스스로 읽지 못하고, 스크립트가 규칙 본문을 메시지의 `[llm-rules: 결과물이 따를 컨벤션]` 절에 넣는다.
- `core.md` 에서는 결과물에 적용되는 구현 원칙 · 보안 · 코드 규칙 요약 절만 항상 넣는다. 도메인 규칙은 `paths:` 범위가 `--read` 안의 파일(저장소 루트 기준 경로)과 맞을 때 넣는다.
- 결과물이 읽는 파일과 다른 영역이면 `--rule <이름>` 으로 더한다. 예를 들어 문서만 읽고 React 컴포넌트를 쓰게 할 때는 `--rule frontend --rule fsd` 를 준다.
- 커밋, `docs/` 기록, 웹 문서 확인, 사용자에게 묻기는 메인 세션이 한다고 메시지에 적는다.
- 넣은 규칙과 이유는 `--dry-run` 의 `# 4-1`, 실행 로그, `meta.json` 의 `llm_rules` 에 남는다. `--no-rules` 는 규칙을 빼야 할 이유가 있을 때만 쓴다.

## 인자

| 인자 | 뜻 |
| --- | --- |
| `--task <파일>` | 모델에게 줄 작업 지시. 실행과 `--dry-run` 에 필요하다 |
| `--out <폴더>` | 출력 폴더. 없거나 비어 있어야 하고, 홈 폴더나 그 위는 받지 않는다 |
| `--read <경로>` | 모델이 읽을 파일이나 폴더. 여러 번 준다. 홈 폴더와 그 위, 비밀 파일, 심볼릭 링크, 밖을 가리키는 링크가 든 폴더는 받지 않는다 |
| `--model <id>` | 모델. opencode 는 `provider/model` 형식이다 |
| `--variant <이름>` · `--effort <단계>` | opencode 변형(`none` 이면 지정하지 않음) · agy effort |
| `--rule <이름>` · `--rules-dir <폴더>` · `--no-rules` | 더할 도메인 규칙 · 규칙 폴더 · 규칙 빼기 |
| `--timeout-min <분>` | 제한 시간. 기본 30분이고, 넘으면 종료한다 |
| `--allow-git` | 루트를 `--read` 로 준 저장소의 `.git` 을 열고 `git show` · `git log` · `git grep` 을 허용한다. 옛 커밋은 비밀 값 검사를 하지 않으므로 이력이 꼭 필요할 때만 쓴다 |
| `--dry-run` · `--check-config` | 모델을 부르지 않는 확인. 잠금 변수가 필요 없다 |
| `--no-os-sandbox` | opencode 셸 샌드박스를 끈다. 확인 모드에서만 받는다 |

## 막는 것

- 실행 전에 `--read` 를 훑어 비밀 값이 보이는 파일, 2MB 를 넘거나 바이너리라 검사하지 못한 파일, 하드 링크로 밖과 묶인 파일을 읽기 거부 목록에 넣는다. 값은 어디에도 남기지 않고 경로 · 줄 · 규칙 이름만 남긴다.
- 셸은 읽기 명령(`ls` · `cat` · `sed -n` · `grep` · `rg` · `wc` · `head` · `tail` · `find`)만 쓸 수 있고, 리다이렉트 · 명령 치환 · 네트워크 · 패키지 설치 · git 상태 변경은 막힌다.
- 실행 뒤에는 `--read` 와 관련 저장소를 실행 전과 비교해, `--out` 밖에서 바뀐 파일이 있으면 종료 코드 2로 알린다.

## 출력

| 파일 | 내용 |
| --- | --- |
| `result/` | 모델이 쓴 결과. 모델이 쓸 수 있는 유일한 곳이다 |
| `meta.json` | 상태, 시각, 모델, 읽기 경로, 넣은 규칙(`llm_rules`), 실행 전 검사 요약, 사후 검사 결과 |
| `prompt.md` | 모델에게 보낸 메시지 전체 |
| `stderr.log` | CLI 의 표준 오류 |
| `events.jsonl` · `opencode.config.json` · `sandbox-shell.sb` | opencode 의 이벤트 기록 · 이번 실행 설정 · 셸 샌드박스 프로필 |
| `response.json` · `agy.settings.json` | agy 의 JSON 응답 · 세션 설정 |

종료 코드는 0 성공, 1 CLI 실패나 시간 초과, 2 사후 검사 실패, 3 잠금, 64 인자 · `--read` · 규칙 검사 거부다.

## 정리

- 에이전트로 부른 실행은 `/private/tmp/llm-rules-delegate.*/out` 에 같은 출력을 남긴다.
- 실행이 끝나면 출력 폴더와 CLI 쪽 기록 하나가 남는다. opencode 는 `opencode session delete <meta.json 의 session_id>`, agy 는 `agy conversations clean <meta.json 의 conversation_id>` 로 지운다.

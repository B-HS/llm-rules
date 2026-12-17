# opencode · agy 위임 스킬과 실행 현황 mod 결정 (2026-12-17)

Claude Code 에디션에 외부 모델 위임 스킬(`llm-rules-delegate`)과 실행 현황 mod(`llm-rules-watch`)를 더하면서 사용자와 정한 내용이다.

## 결정

| 항목 | 결정 |
| --- | --- |
| 설치 | `install-claude-code` 의 `skills` · `mods` 항목으로 설치하고 `--all` 에 포함한다. 둘 다 `<claude 폴더>/skills/` 아래에 폴더째 설치한다 |
| 내용 범위 | 특정 작업 환경에 묶인 경로 · 이름 · 프로젝트 전용 기능과 출처 표기는 자산과 문서에 넣지 않는다. llm-rules 에 들어갈 내용으로 새로 쓴다 |
| 규칙 주입 | 위임 실행은 llm-rules 규칙 본문을 모델에게 보내는 메시지에 직접 넣는다. 감싸기가 CLI 설정을 임시 폴더로 격리하고 홈 폴더 읽기를 막아서, 모델이 전역 지침이나 설치된 규칙 파일을 스스로 읽을 수 없기 때문이다 |
| 규칙 선택 | `core.md` 는 항상, 도메인 규칙은 `paths:` 범위가 `--read` 파일과 맞을 때 넣는다. `--rule` 로 더하고 `--no-rules` 로 뺀다 |
| 문서 | 감싸기 사용법은 별도 README 없이 `SKILL.md` 가 단일 출처다 |
| 플랫폼 | macOS 전용(`sandbox-exec`)으로 둔다. 사용자는 macOS 만 쓴다 |
| 모델 | 위임 모델 슬러그는 `scripts/install-claude-code.ts` 에서 관리하고 `{{MODEL_OPENCODE}}` · `{{MODEL_AGY}}` 토큰으로 넣는다 |
| 잠금 | 실제 실행은 두 CLI 모두 `LLM_RULES_DELEGATE_OK=1` 이 명령 앞에 있을 때만 한다 |
| 화면 | 실행 현황 창은 컨벤션(이모지 · 박스 그림 금지)에 맞춰 상태를 글자와 색으로 보여 준다 |

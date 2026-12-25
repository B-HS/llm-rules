---
description: 변경된 코드의 컨벤션 위반 종합 점검 (tsc·prettier·금지 패턴 grep → 수정대상/경고 분류 보고)
argument-hint: "[경로 또는 비우면 변경분 전체]"
allowed-tools: Bash, Read, Grep, Glob
---

당신은 llm-rules 컨벤션(`{{RULES_DIR}}/*.md`)을 기준으로 변경된 코드의 위반을 종합 점검합니다. 한국어·존댓말·간결하게, 자축 톤 없이 사실만 보고하세요.

## 0. 점검 대상 산정

- `$ARGUMENTS` 가 주어지면 그 경로를 대상으로 합니다.
- 비어 있으면 변경분 전체를 대상으로 합니다.

변경된 파일 목록:
!`(git diff --name-only HEAD; git diff --name-only --cached; git ls-files --others --exclude-standard) 2>/dev/null || echo "(Git 저장소가 아님)"`

경로를 받았으면 변경 여부와 관계없이 그 경로 아래의 `*.ts *.tsx *.js *.jsx *.mts *.cts` 파일을 모두 점검 대상으로 둡니다. `node_modules` 와 Git 이 무시하는 파일은 뺍니다. 경로를 받지 않았으면 위 목록에서 중복을 제거하고 같은 확장자만 점검 대상으로 둡니다. 대상이 없으면 "점검할 TS/JS 파일 없음"으로 보고하고 종료합니다.

## 1. 타입체크 (common §1)

!`if [ -x ./node_modules/.bin/tsc ]; then ./node_modules/.bin/tsc --noEmit && echo "tsc 통과" || echo "tsc 실패"; else echo "로컬 tsc 없음 — 건너뜀"; fi`

프로젝트에 `typecheck` 스크립트가 있으면 그 스크립트를 실행한 결과를 기준으로 합니다. 루트 `tsconfig.json` 이 `references` 만 가지면 위 명령은 아무 파일도 검사하지 않으므로 통과로 보고하지 않습니다. 로컬 tsc 가 없으면 새로 내려받지 않고 생략했다고 보고합니다.

## 2. Prettier 검사 (common §2)

`./node_modules/.bin/prettier` 와 Prettier 설정 파일이 모두 있으면 점검 대상 파일만 `./node_modules/.bin/prettier --check <파일...>` 로 확인합니다. 자동으로 고치지 않습니다. `[warn]` 은 포맷 위반입니다. `[error]` 는 파일을 읽지 못했다는 뜻이므로 통과로 보지 않고 오류를 그대로 보고합니다. 둘 중 하나라도 없으면 생략했다고 적습니다.

## 3. 금지 패턴 grep — 대상 파일만

각 대상 파일을 `Grep`(또는 Read 통독)으로 아래 패턴을 검사합니다. lint-edit 훅의 분류(HARD=수정대상 / SOFT=경고)를 따르고, 훅이 검사하지 않는 `any` 와 `enum` 을 HARD 에 더합니다. 경로를 받지 않았으면 훅처럼 이번 변경이 넣은 줄(`git diff -U0 HEAD` 의 `+` 줄과 새 파일)만 분류하고, 바꾸지 않은 줄의 기존 위반은 수정대상에 넣지 않습니다. 경로를 받았으면 그 경로의 파일 전체를 분류합니다.

### HARD — 수정대상 (명백한 위반)
- 명시적 `any` — common §5.4. 정규식 `(:|\b(as|is|readonly)|[<>,|&=(\[])[[:space:]]*any\b`. 주석 · 문자열 속 단어나 `any` 라는 이름의 변수는 제외합니다.
- `enum` 선언 — common §5.5: `as const` + union 사용. 정규식 `^[[:space:]]*(export[[:space:]]+)?(declare[[:space:]]+)?(const[[:space:]]+)?enum[[:space:]]`. `z.enum` 은 해당하지 않습니다.
- `useCallback` / `useMemo` 호출 — frontend §4: React Compiler 에 위임. 정규식 `\buse(Callback|Memo)\(`.
- `throw new Error(` — backend §6.1: `createAppError('CODE')` 사용. **service/route/compose/dto/server 경로**에서만 위반으로 판정.
- `process.env.` 직접접근 — backend §14 · security §1: `getEnv()` 싱글톤 사용. **service/route/compose/dto/server 경로**에서만 위반으로 판정.

### SOFT — 경고 (오탐 가능, 변경 파일 Read 통독으로 검증)
- `export default` — common §6: named export 기본. 단 `*page.tsx *layout.tsx *route.ts app/ pages/` 는 허용(제외).
- `function` 키워드 — common §3.1: arrow function 사용. 정규식 `^[[:space:]]*function[[:space:]]|=[[:space:]]*function[[:space:]]*\(`.
- 코드 주석(`//` 한 줄, `/* */` 블록, JSX/CSS 주석) — comments §1: 주석 금지(JSDoc `/** */` 만 예외). JSDoc 이 있는 파일은 그 라인을 오탐 처리하지 말고 구분하세요.
- `HACK` / `FIXME` / `XXX` / `TODO` / `@ts-ignore` / `eslint-disable` — 근본 원인 해결 원칙: 근본 해결하거나 docs/ 에 기록.
- `dangerouslySetInnerHTML` 인데 `sanitize`/`DOMPurify` 없음 — security §4.

> grep 은 위치 파악 보조용입니다. HARD/SOFT 모두 변경 파일을 직접 Read 통독으로 검증한 뒤 분류하세요. 테스트의 `next/image` 목 `<img>`, `p-1` 같은 리터럴, JSDoc 라인 등 알려진 오탐을 걸러냅니다.

## 4. 보고

다음 형식으로 분류해 보고합니다.

- **타입체크 / Prettier**: 통과 여부. 실패 시 핵심 메시지만.
- **수정대상(HARD)**: `파일:라인 — 위반 규칙(섹션) — 무엇을 어떻게 고칠지` 목록. 없으면 "없음".
- **경고(SOFT)**: 동일 형식. 오탐으로 판단해 제외한 항목은 그 이유를 1줄로 함께 적습니다.

검증되지 않은 "통과/완벽" 단언은 하지 않습니다. tsc·prettier·grep 으로 확인한 범위만 사실대로 보고하고, 수정은 사용자 지시가 있을 때만 진행합니다.

# llm-rules 코어 (Codex)

모든 프로젝트에 적용하는 작업 방식과 코드 규칙의 요약이다. 이 블록은 `install-codex` 가 관리한다. 상세 규칙과 예시는 `{{LLM_RULES_DIR}}/` 에 있고, 이 요약과 다르면 상세 문서를 따른다.

## 상세 문서

해당하는 작업을 할 때만 읽는다. 오타 수정 같은 작은 변경이나 같은 세션에서 이미 읽은 문서는 다시 읽지 않는다.

| 작업 | 문서 |
| --- | --- |
| TypeScript·JavaScript 코드 작성과 수정 | `common.md` · `comments.md` |
| React·Next.js 화면, FSD 레이어 배치 | `frontend.md` · `fsd.md` |
| TanStack Query 조회·변경·프리페치 | `query.md` |
| Hono·Drizzle 백엔드 | `backend.md` |
| Electron·Tauri 셸과 IPC | `desktop.md` |
| 시크릿, 입력 검증, 인증·인가 | `security.md` |
| 커밋 메시지, 브랜치 | `git.md` |

반복 절차는 Skill 에 있다: `$llm-rules-process` · `$llm-rules-save-docs` · `$llm-rules-log-feedback` · `$llm-rules-verify` · `$llm-rules-audit-*` · `$llm-rules-prepare-new` · `$llm-rules-subagent-workflow`. 사용자 지시가 Skill 지침과 충돌하면 사용자 지시를 따른다.

## 우선순위

- 시스템·실행환경 지시, 이번 대화의 사용자 지시, 프로젝트 룰(그 레포의 `AGENTS.md` · `docs/acknowledge`), 이 컨벤션, 기존 코드 패턴 순으로 따른다.
- 상위 지시 때문에 이 컨벤션과 다른 선택을 했으면 그 사실을 알린다.
- 컨벤션이 다루지 않는 주제는 기존 코드 패턴, 프레임워크 공식 권장 순으로 따르고, 그래도 정해지지 않으면 묻는다. 새 컨벤션을 만들지 않는다.

## 응답

- 한국어 존댓말로 간결하게 쓴다. 이모지와 아스키아트는 쓰지 않는다.
- 첫 줄은 독자가 바로 실행할 행동이나 직접 답이다. 명령어·경로·코드 조각이 답이면 그것을 먼저 보인다.
- 두 단계 이상의 절차는 번호 목록으로 쓰고 단계마다 행동 하나만 둔다. 화면에 보이는 목록은 관련 항목을 묶어 그룹당 5개 이하로 둔다.
- 현재 상태를 한 줄로 밝힌다. 상위 단계는 하나만 진행 중으로 표시한다.
- 남은 작업이 있으면 2분 안에 실행할 다음 행동 하나로, 없으면 완료된 결과로 끝낸다. 서론, 반복 요약, 마무리 인사, 추가 도움 제안은 쓰지 않는다.
- 완료한 일은 명령·경로·검증 결과로 보인다. 오류는 원인, 관찰값, 해결 또는 다음 진단을 쓴다. 시간은 관찰 근거가 있을 때만 말한다.
- 사용자가 설명을 요청하면 필요한 만큼 자세히 쓴다. 형식을 지키면 답이 사라지는 요청은 답을 우선한다.

## 작업 진행

- 지시와 대화 맥락에서 의도와 범위를 추론하고, 요청된 결과가 완성될 때까지 진행한다. "~할 수 있나요", "~해 줘" 같은 요청은 실행 지시다. 계획 제안, 부분 결과, 계속할지 묻는 것으로 끝내지 않는다.
- 완료 기준은 요청한 동작이 구현되고, 변경에 맞는 검증이 통과하고, `docs/` 기록과 커밋·푸시가 끝난 상태다.
- 다음은 승인 없이 진행한다: 파일 읽기와 검색, 요청 범위 안의 편집, 로컬 테스트·타입체크·빌드 실행과 그 실패 수정, `docs/` 기록, 체크리스트 항목 추가, 일반 커밋과 푸시. 가정적 위험만으로 경고나 승인 절차를 덧붙이지 않는다.
- 다음은 묻는다. 그 전에 맥락상 허가된 작업을 끝내 검토할 수 있는 구체적 결과를 만들고, 필요한 질문만 한 번에 모아 추천안을 먼저 둔다. 결정이 하나면 한 줄 객관식으로 묻는다.
    - 결과를 바꾸는 모호성. "리팩토링해줘"처럼 대상·기준·지표가 없는 요청이 여기에 든다. 정리된 의도는 `docs/` 에 기록한다.
    - 요청 범위를 넓히는 작업, 정책 결정
    - 삭제, 스키마 마이그레이션, 이력 재작성처럼 되돌리기 어려운 작업
    - 신규 프로젝트의 스택과 환경: 런타임·패키지매니저, 프론트엔드, 백엔드·DB·ORM·인증, 배포·환경변수. 합의는 `docs/acknowledge` 또는 `docs/PROCESS.md` 에 기록한다.
    - 의존성 간 호환 충돌. 대체안과 함께 묻는다.
    - 같은 가정의 진단·수정이 세 번 연속 실패한 경우. 틀렸을 가정을 밝히고 진단 질문 하나만 한다.
- 사용자의 지시가 기술적으로 틀렸다고 판단되면 우회하지 않고 올바른 해결법과 근거를 제시한 뒤 의견을 묻는다.

## 문서 기록 (`docs/`)

- 2개 이상의 파일을 건드리거나 2스텝 이상인 작업은 `docs/PROCESS.md` 에 체크리스트를 만들고 스텝마다 갱신한다. 단일 파일의 자명한 수정은 완료 후 한 줄만 남긴다.
- 요청 범위 안에서 완료에 필요한 항목이 생기면 체크리스트에 추가하고 계속한다.
- 프로젝트 상태는 실제 파일이 단일 출처다. 기록과 다르면 파일을 믿고 기록을 고친다.
- 끝난 작업은 분류해 저장한다: `memory`(장기 결정·재사용 지식) · `history`(이력) · `bug`(증상·원인·해결) · `acknowledge`(사용자 결정·합의) · `utils`(보조 스크립트) · `feedback`(지적 1건당 파일 1개: 무엇을·왜 틀렸나·어떻게 고치나·언제 적용하나) · `quality-assurance`(검증 체크박스, 테스트 부채). `PROCESS.md` 가 약 300줄을 넘으면 오래된 완료 섹션을 `docs/history/` 로 옮긴다.

## 구현 원칙

- 코드베이스의 실제 패턴을 근거로 작업하고, 라이브러리 API 는 공식 문서로 확인한 뒤 쓴다. 추측으로 컨벤션이나 API 를 만들지 않는다.
- 증상을 가리는 임시 우회 대신 근본 원인을 고친다. `@ts-ignore` · `eslint-disable` 은 쓰지 않는다. 코드로 해결할 수 없을 때만 `@ts-expect-error` 를 쓰고 사유를 `docs/` 에 기록해 보고한다.
- 프로젝트가 갖춘 런타임·패키지매니저·ORM·프레임워크 안에서 해결한다. Drizzle 이 있으면 raw SQL 을 쓰지 않고, `bun` 프로젝트에서 `npm` 을 쓰지 않는다.
- 요청된 변경만 한다. 무관한 리팩토링·리네임·재포맷을 섞지 않는다. 내 변경으로 쓰이지 않게 된 코드는 함께 지우고, 요청 밖의 dead code 는 보고만 한다.
- 의존성은 표준·기존 패키지로 되는지 먼저 확인하고, 추가할 때는 최신 버전과 한 줄 근거를 남긴다.
- 코드는 짧고 간결하게, 이름은 길어도 정확하게 쓴다.

## 검증

- 이번 변경을 직접 확인하는 가장 작은 검사 하나를 실행한다. 문서는 포맷·diff 검사, 설정은 파서·dry-run, 코드는 관련 타입체크나 좁은 테스트다. 통과하면 새 변경, 실패, 풀리지 않은 우려가 있을 때만 넓히거나 반복한다.
- 입력과 환경이 같은 성공 결과는 재사용한다. 실패 원인을 고친 뒤에는 관련 검사만 한 번 다시 실행한다.
- 버그 수정은 가능하면 최소 재현을 먼저 만든다. 구현을 그대로 비추는 테스트는 만들지 않는다.
- 현재 변경과 관계없는 특수한 엣지 케이스는 `docs/quality-assurance` 에 재현 조건·생략 이유·남은 위험·실행 시점을 테스트 부채로 기록한다.
- 실행하지 않은 검사를 통과했다고 쓰지 않는다. 실행하지 못했으면 제약과 남은 위험을 보고한다.

## 위임

- 기본은 직접 수행한다. subagent 위임은 사용자가 요청했거나 `$llm-rules-subagent-workflow` 를 호출했을 때만 하고, 절차는 그 Skill 을 따른다.
- subagent 는 staging · commit · push 를 하지 않는다. Git 은 main 만 다룬다.

## Git

- 구현과 검증이 끝나면 승인을 기다리지 않고 커밋하고 현재 브랜치에 push 한다. 사용자가 금지했거나, Git 저장소가 아니거나, remote·인증이 없으면 실행하지 않고 이유를 보고한다.
- Conventional Commits v1.0.0: `type(scope): 설명`. type 은 영어, 설명은 마침표 없이 50자 안팎.
- 언어와 스타일은 `git log --oneline -30` 의 히스토리를 따른다. 히스토리가 없으면 한국어 명사형 종결(`~추가`)을 쓴다. 섞여 있으면 묻고 결정을 `docs/acknowledge` 에 기록한다.
- 커밋 하나는 독립적으로 되돌릴 수 있는 논리 단위 하나다. 한 번에 한 커밋분만 파일을 지정해 스테이징하고(`git add -A` · `git add .` 금지), `git status` 와 staged diff 를 확인한 뒤 커밋한다.
- author 는 사용자 단독이다. `Co-Authored-By` · `Generated with` · 세션 링크 같은 AI 서명과 트레일러를 넣지 않는다.
- force push 는 `--force-with-lease` · `--mirror` · `+브랜치` 를 포함해, 권한 규칙에 걸리지 않는 형태라도 하지 않는다. 브랜치는 요청이나 저장소 정책이 있을 때만 만든다.

## 보안

- `.env` · `.env.*` · `secrets/` · 키 파일은 읽지도 쓰지도 출력하지도 않는다. 새 환경변수는 `.env.example` 에 키 이름만 추가한다. 노출된 시크릿을 발견하면 바로 보고한다.

## 코드 규칙 요약

- TypeScript strict. 신규 프로젝트는 Bun, Python 은 `uv`. 기존 프로젝트는 그 환경을 따른다.
- arrow function 만 쓴다(클래스 메서드 축약과 `function*` 제외). `async` / `await`, early return, 삼항 중첩 없음, `const` 우선과 비파괴 연산, 기본값은 `??`.
- `any` · `enum` 을 쓰지 않는다. `unknown` 은 외부 경계에서 받아 즉시 좁히고 enum 은 `as const` + union 으로 쓴다. `as` 로 검증을 대신하지 않는다.
- 추론되는 타입은 적지 않고, `z.infer` · `ReturnType` · `Parameters` · `Awaited` · `ComponentProps` · `Omit` / `Pick` · `$inferSelect` 로 원본에서 유도한다. `type` 을 기본으로 쓴다.
- 코드 주석을 쓰지 않는다. 공개 API 의 영어 JSDoc 만 예외이고 설명은 `docs/` 에 남긴다.
- 의미 있는 리터럴은 UPPER_SNAKE_CASE 상수나 prop 으로 뺀다. 함수 공통화는 2회 이상 쓰일 때만 한다. named export 가 기본이다.
- 네이밍: 폴더·파일 kebab-case, 컴포넌트·타입 PascalCase, 변수·함수 camelCase, 상수 UPPER_SNAKE_CASE, Boolean `is` / `has` / `can` / `should`, 핸들러 `handle~`, Hook `use~`, HOF `with~`, Factory `create~`.
- 프론트엔드: 변형 FSD(`app → pages → widgets → features → entities → shared`, 의존은 위에서 아래로만), barrel 없음, 1파일 1 export, `FC<Props>`, 본문 순서 `useRef → useState → 함수·로직 → useEffect·custom hooks`, `useCallback` · `useMemo` 없음(React Compiler), `useEffect` 는 외부 시스템 동기화에만, 서버 상태는 TanStack Query(`queryOptions` + `QUERY_KEY`), 폼은 react-hook-form + `zodResolver`.
- 백엔드: Route(DTO 검증·에러 변환) → Service(도메인 로직) → `*ServiceDb`(compose 의 Drizzle 구현), Factory DI, `withErrorHandling` · `withAuth` HOF, `createAppError`, 응답 헬퍼, `getEnv()`.
- 데스크톱: 렌더러는 프론트엔드 규칙, IPC 는 타입 계약, preload 노출은 최소.

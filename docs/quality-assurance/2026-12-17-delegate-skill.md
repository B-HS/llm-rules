# 위임 스킬과 실행 현황 mod 검증 (2026-12-17)

## 확인한 것

- [x] `bun test` 26개 통과. 규칙 선택 4개(`scripts/delegate-rules.test.ts`)와 위임 설치 1개(`scripts/installers.test.ts`)를 더했다
- [x] `bun run typecheck` 통과
- [x] 위임 스크립트 4개를 `strict` · `noUnusedLocals` 로 타입 검사해 통과. 저장소에 Bun 타입이 없어 임시 폴더에 `@types/bun` 을 받아 검사했다
- [x] mod: `claude plugin validate` 통과(플러그인 디렉터리 제출용 LICENSE · 아이콘 경고만 남음), `claude plugin test` 1개 통과, 엔진 타입 기준 `tsc` 통과
- [x] opencode `--check-config` 22개 항목 통과, agy `--check-config` 13개 항목 통과(모델 호출 없음)
- [x] 임시 대상에 `--rules --skills --mods` 로 설치한 뒤, 설치본의 `--dry-run` 이 설치된 규칙 폴더와 설치기가 넣은 기본 모델을 쓰는 것을 확인
- [x] 잠금 변수 없이 실제 실행하면 종료 코드 3으로 거부하는 것을 확인

## 테스트 부채

- [ ] 실제 모델 실행에서 메시지의 규칙이 결과물에 반영되는지. 모델 제공자로 내용을 보내는 실행이라 사용자 확인 뒤에 한다. 첫 위임 실행 때 `prompt.md` 의 `[llm-rules: 결과물이 따를 컨벤션]` 절과 `result/` 를 대조한다
- [ ] `skills/` 아래 mod 의 자동 로드. 실제 세션이 필요하다. 글로벌 설치 직후 새 세션에서 `/llm-rules-watch` 와 작업 현황 창을 확인한다
- [ ] Prettier 는 저장소 의존성에 없어 `bunx prettier@3.10.3` 으로 실행했다. 포맷 검사를 테스트에 넣을지는 정하지 않았다

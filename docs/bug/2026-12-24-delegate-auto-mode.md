# auto 모드에서 opencode · agy 위임이 실패한 문제

## 증상

workflow 의 두 에이전트가 0.1초 만에 `위임 실패` 로 끝났다. 메시지는 `The server-side auto mode classifier gave no verdict ... the request that produced this action did not ask for one` 였다.

## 원인

auto 모드의 권한 판정은 도구 호출을 만든 모델 요청에 붙어서 온다. mod 가 모델 요청 없이 도구 호출을 직접 만들었기 때문에 판정이 있을 수 없었다. 다시 실행해도 같은 이유로 실패한다.

기본 모드만 시험하고, auto 모드를 확인하지 않은 항목으로 남긴 채 배포했다. 사용자가 쓰는 모드는 auto 였다.

## 해결

`register.ts` 에서 도구 호출은 Haiku 가 실제 요청으로 하게 하고, 결과를 답으로 옮기는 단계만 mod 가 맡는다. 입력이 받은 작업과 다르면 실행하지 않는다.

권한 판정을 mod 가 대신 내거나 `tool.call` 에서 바로 답하면 판정을 건너뛸 수 있지만, 외부로 내용을 보내는 기능이라 쓰지 않았다.

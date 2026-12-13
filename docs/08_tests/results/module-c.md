# 게임 모듈 C 검증 기록 · 2026-12-14

## 인선 인계 메모

| 항목 | 내용 |
| --- | --- |
| 작업명 / 버전 | 레트로니아 게임 모듈 C v0.1 · origin/main 142c717 기반 codex/module-c |
| 주담당 / 다음 인계 대상 | Codex → Claude 스테이지·보상 검토, Antigravity 대화·안내·잠금 UI와 결과 저장 연동 |
| 이번 범위와 제외 범위 | 1-1 진행, 4개 웨이브와 경계, 튜토리얼, 대화·안내 이벤트, HUD, 클리어 결과, 하네스·테스트. 웹앱 UI·대본 재생·정식 에셋·저장 제외 |
| 입력 자료 경로와 버전 | docs/04_stages/1-1/spec.md v0.1, data/stages/stage_1_1.json 0.1.0, docs/01_technical/GAME_INTERFACE.md 및 src/shared/game-interface.ts 0.2.0, docs/02_rules/COMBAT_RULES.md 7장 |
| 수정 가능한 파일과 공유 파일 담당 | Codex는 src/game/**, docs/01_technical/GAME_MODULE.md, docs/08_tests/results/**. Claude는 공유 타입·데이터·규칙, Antigravity는 웹앱·빌드 담당 |
| 확정 규칙 및 이전 버전과 달라진 점 | B 평지 모드를 유지하며 stage가 있을 때만 진행을 붙였다. 첫 통과 트리거와 대화 ID 대조, 웨이브 벽, 체력 하한 1(Q13), 보상 1회 발행을 구현했다. B 임시 해석은 7장 승인에 따라 미정 표시를 정리했다 |
| 테스트 전용 값 / 미정 사항 / 결정 담당 | 위치·적·보상은 JSON 그대로다. 반복 클리어의 기본 보상 제외 여부와 판별 방법은 Claude 경제 명세에서 확정 필요 |
| 실행 방법과 검증 순서 | 아래 명령 표와 브라우저 재현 순서 참조. 기본 npm run dev 사용 시 포트 5173 |
| 기대 결과와 완료 기준 | S1~S8 및 전체 59개 테스트, 타입 검사와 빌드 통과. 390×844 에뮬레이션에서 1-1 시작부터 로그 합류까지 약 60 FPS 확인 |
| 결과물 경로 및 남은 이슈 | src/game/stage.ts 및 src/game/**, docs/01_technical/GAME_MODULE.md, 본 문서. 웹앱 통합과 실기기 측정은 별도. 패키지·빌드 변경 없음 |

## 연결 시 확인 사항

- 웹앱은 1-1에서 정식 합류 전에도 companions에 log를 전달해야 한다. 빈 배열이면 전투 명령을 내릴 수 없다. stage 생략 시 기존 평지로 동작한다.
- seenEventIds는 대화·안내 생략에만 사용한다. 이번 지시대로 재도전에서도 clear는 기본 보상 + 처치 재화를 반환한다. 명세 5장의 반복 지급 제한은 추천안이며, 현재 인터페이스에는 이전 클리어 여부가 없다. 결과 재화에 HUD의 currencyGained를 다시 합산하지 않는다.
- W3의 연속 hint는 h_skill1 표시 → 숨김 → h_buff 표시 순서다. 대화 완료와 별개로 blur·hidden·사용자 정지가 남아 있으면 계속하기가 필요하다.
- 작업 중 origin/main 5adf99e에서 체력 하한이 확정된 것을 확인했다. 스테이지 명세의 해당 변경은 구현과 일치한다.

## 실행 명령과 결과

지정된 Windows 워크트리에서 PowerShell로 실행했다.

| 명령 | 결과 |
| --- | --- |
| `git fetch origin`, `git checkout -b codex/module-c origin/main` | 142c717에서 분기 |
| `npm.cmd ci` | 163개 설치, 기존 감사 경고 중간 1건·치명적 2건. 잠금 파일 변경 없음 |
| `npm.cmd run dev -- --host 127.0.0.1 --port 5184 --strictPort` | Chrome 하네스 검증 후 종료 |
| `npm.cmd run test -- src/game` | 첫 실행에서 크기가 0인 jsdom 컨테이너로 카메라 기대값 불일치. 실제 기준 크기로 resize한 후 전체 검사 통과 |
| `npm.cmd run typecheck` | strict 검사 통과 |
| `npm.cmd run test` | Vitest 3.2.7, 9개 파일 59/59 통과. 게임 38건 포함. 기존 앱 테스트에서 Node localStorage 실험 기능 경고 |
| `npm.cmd run build` | Vite 6.4.6 앱 빌드 통과 |

## S1~S8 자동 검증

| 이름 | 관측한 결과 |
| --- | --- |
| S1 | 시작 HUD는 dash, attack, skill1, skill2, skill3, buff를 잠금과 비활성 양쪽에 포함했다 |
| S2 | 520 이전 대시 입력을 무시하고 통과 후 잠금을 풀었다. h_dash는 첫 입력에 숨겼다 |
| S3 | 800에서 s11_first_bug 요청 후 정지했다. 틀린 ID와 resume은 무시했다. 일치하는 ID로만 x=950에 적 1마리를 생성했다 |
| S4 | W1에서 달리기와 대시 모두 x=1000에 막혔다 |
| S5 | 소멸 400ms 완료 시 재화 3, 벽 해제, s11_fixed 요청을 확인했다 |
| S6 | 체력 5에서 피해 12를 받아도 1이 남고 실패하지 않았다 |
| S7 | W4 종료 후 s11_clear 완료 전 결과 없음. 완료 후 재화 60, AP 1, 로그 호감도 +5, 합류 log, 트리거 7개를 담은 clear 1회 |
| S8 | 300 지점을 왕복해도 h_jump는 한 번만 표시했다 |

추가로 모든 트리거를 이미 본 판의 전투·보상, 양쪽 카메라 경계, 스테이지 양 끝과 진행도, HUD의 버프·재화, 중복 완료와 대화 중 blur를 검증했다. 단위 테스트는 웨이브 경계에서 위치와 피해를 직접 설정하며, 아래 브라우저 검증은 실제 조작 입력으로 진행했다.

## Chrome 하네스 재현

1. 위 개발 서버의 [하네스](http://127.0.0.1:5184/retronia/src/game/harness/index.html)를 연다. 기본은 1-1이다. 평지 실행으로 B 하네스에 전환할 수 있다.
2. Chrome 158.0.8127.109 headless에서 모바일 390×844 CSS px, DPR 2를 설정했다. 캔버스는 780×979였다. 대화 계속으로 시작하고 각 대화 뒤 방향키를 다시 눌렀다.
3. 적과 거리를 조절하며 A를 유지하고 W2에서는 2, W3에서는 B와 1, W4에서는 3을 사용했다. 1·2·3·4마리씩 배치됨을 확인했다. 대화 요청 순서는 s11_intro → s11_first_bug → s11_fixed → s11_ranged → s11_area → s11_joint → s11_clear였다.
4. 마지막 대화 계속 후 클리어·재화 60·AP 1·로그 호감도 +5·합류 log를 확인했다. 1-1에서는 적 재생성과 체력 회복 버튼을 비활성화했다.
5. 하네스는 렌더 간격 수를 경과 초로 나눠 1초 이상 간격으로 갱신한다. 진행 중 약 1초마다 읽은 숫자 표시는 60.0~61.0 FPS였다. 대화 동안 렌더가 정지하고 재개 시 측정 구간을 초기화한다. 데스크톱 에뮬레이션 결과이며 실기기 성능은 미측정이다.

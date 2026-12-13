# 모듈 D 검증 기록 · 2026-12-14

## 인선 인계 메모

| 항목 | 내용 |
| --- | --- |
| 작업명 / 버전 | 레트로니아 게임 모듈 D v0.1 · origin/main 81a232a 기반 codex/sprites |
| 주담당 / 다음 인계 대상 | Codex → Claude 동작 우선순위 검토, 인선 정식 시트 확인, Antigravity 배포 경로 확인 |
| 이번 범위와 제외 범위 | 동작 매핑, 프레임 재생, 몸·파츠 합성, 반전, 비동기 로드·도형 대체, 하네스 픽스처. 정식 에셋 제작·웹앱·전투 규칙·보상 처리 변경 제외 |
| 입력 자료 경로와 버전 | docs/05_assets/animations.json 0.1.0, tools/asset-pipeline/build.py v0.1 출력 형식, src/shared/game-interface.ts 0.2.0의 assetBaseUrl·avatar |
| 수정 가능한 파일과 공유 파일 담당 | Codex는 src/game/**, tools/asset-pipeline/**, docs/01_technical/GAME_MODULE.md, docs/08_tests/results/**. Claude는 공유 타입·데이터·애니메이션 명세, Antigravity는 웹앱·빌드 담당 |
| 확정 규칙 및 이전 버전과 달라진 점 | 모듈 C의 도형을 동작 단위로 교체한다. ready를 지연하지 않는다. source 공유, loop·next, layerOrder, 원피스 대체, 정수 배율·발 중심 반전을 적용한다. 판정은 combat.json 기준 그대로다 |
| 테스트 전용 값 / 미정 사항 / 결정 담당 | 합성 루시드·로그는 72px, 큐브는 판정 크기에 맞춘 30px이다. 동작이 겹칠 때 루시드의 표시 우선순위는 피격 → 합동 → 대시 → 버프 → 지휘 → 공중 → 착지 → 이동·대기 순으로 두었으며 Claude 확인 필요. 로그는 무적이므로 hit는 직접 매핑 테스트로 검증했다 |
| 실행 방법과 검증 순서 | 아래 명령 실행 후 하네스에서 합성 시트 사용 체크 → 평지 실행 → 1-1 실행 → 대화 계속과 조작 → 일부 요청 차단 후 새 시작 |
| 기대 결과와 완료 기준 | 전체 78개와 Python 6개 테스트, 타입 검사, 빌드 통과. 세 캐릭터 프레임 전환과 일부 도형 대체 확인. 390×844에서 합성 시트로 1-1 클리어, 진행 중 약 60 FPS |
| 결과물 경로 및 남은 이슈 | [기술 문서](../../01_technical/GAME_MODULE.md), src/game/animation.ts·sprites.ts·render.ts, src/game/harness/fixtures/**, tools/asset-pipeline/sprite_fixtures.py. 정식 이미지와 실기기 성능은 미검증 |

## 실행 기록

Windows PowerShell의 지정 워크트리에서 실행했다.

| 명령 | 결과 |
| --- | --- |
| `git fetch origin`, `git checkout -b codex/sprites origin/main`, `npm.cmd ci` | 81a232a 기준 분기. 기존 163개 설치. npm 감사 경고 중간 1·치명적 2건. 패키지 변경 없음 |
| `python -X utf8 -B tools/asset-pipeline/sprite_fixtures.py` | 임시 원본 → build_group → 테스트용 메타 25개·PNG 55개, 총 45,370바이트. assets/raw·assets/game 변경 없음 |
| `npm.cmd run dev -- --host 127.0.0.1 --port 5184 --strictPort` | [하네스](http://127.0.0.1:5184/src/game/harness/index.html) 검증 후 종료. 기본 dev 명령은 포트 5173 |
| `npm.cmd run typecheck`, `npm.cmd run test`, `npm.cmd run build` | 타입 검사 성공. Vitest 3.2.7의 11개 파일 78/78 통과. 기존 Node localStorage 경고. Vite 6.4.6 빌드 성공, 합성 픽스처는 dist에 없음 |
| `python -X utf8 -B tools/asset-pipeline/test_pipeline.py -v` | 기존 파이프라인 테스트 6/6 통과 |

신규 테스트 11개에는 반복 경계, next, 단발 마지막 프레임, 지연 추종, 3단 시간과 판정 분리, 큐브 source 공유, 404 캐시, 누락 파츠, 원피스와 레이어 순서, 프레임·발 중심 반전, destroy 후 도착한 비트맵 해제가 포함된다.

## 브라우저 확인

Chrome 158.0.8127.109 headless에서 390×844 CSS px, DPR 2, 캔버스 780×979로 확인했다.

1. 합성 시트를 켜고 평지로 전환했다. drawImage의 원본 칸 가로 위치가 루시드 0·88·176, 로그 0·84·168·252, 큐브 0·42·84·126 등으로 변했다. 루시드는 몸·눈·원피스·머리카락 네 장을 같은 프레임에 그렸다.
2. DevTools Protocol로 `*lucid/idle/body.png*` 요청만 차단하고 새로 시작했다. 아래 두 캡처에서 루시드만 도형으로 돌아갔다. 실제 파일은 삭제하지 않았다.
3. 차단 해제 후 1-1을 시작했다. 방향키와 A, 1~3, B, 대화 계속을 이용해 네 웨이브를 통과했다. 최종 재화 60·AP 1·로그 호감도 +5·합류 log를 확인했다. 렌더 간격 수를 경과 초로 나누는 하네스 FPS 표시를 진행 중 약 1초 간격으로 읽어 60.0~60.8을 관측했다. 대화 정지와 첫 계산 전 구간은 제외했다.

![합성 시트 사용](module-d-sprites.png)

![루시드 대기 몸 요청만 차단](module-d-fallback.png)

## 통합 확인 사항

- 늦게 도착한 시트를 현재 프레임에 적용한다. 첫 재생 중 네트워크가 느리면 짧은 동작은 도형으로만 보일 수 있다. 실패는 인스턴스 안에서 캐시하므로 파일 복구 뒤 새로 시작한다.
- Antigravity는 정식 에셋 배포 시 `assets/game/<캐릭터>/<동작>/sheet.json`과 layers의 PNG가 assetBaseUrl 아래에서 제공되는지 확인한다. 현재 빌드에 정식 시트가 없으므로 배포 환경에서의 로드는 검증하지 못했다. 테스트용 fixtures는 배포하지 않는다.

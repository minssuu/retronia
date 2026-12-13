# 레트로니아 업무 분담·조율 계획 v0.1

2026-12-14 · 작성 Claude(조율 총괄) · 승인 대기: 인선

이 문서는 역할, 파일 소유, 인계 순서를 정한 원본입니다. 바뀌면 버전을 올리고 하단 변경 기록에 적습니다.

## 0. 현재 확인된 자료

| 자료 | 위치 | 상태 |
|---|---|---|
| 설계도 원문 | 요청서 부록 (`Desktop/레트로니아_Claude_업무분담과_구현자료_요청서.md`) | 확인함 |
| 세계관 명세 | `Desktop/retronia_worldbuilding_spec.md` | 확인함. 웹게임판 조정(엔딩 2종+결혼, 골든타임 폐기, 구역 이름 폐기)이 우선 |
| UI 프로토타입 | `Documents/ChatGPT/레트로니아-v2/prototype/` (단일 HTML + webp 12개) | 확인함. 화면 구성·글래스 UI 참고용. 전투 수치는 승계 안 함 |
| 이전 프로토타입 | `Downloads/retronia_proto.html` (약 50MB, 이미지 내장) | 확인함. Supabase 인증·저장 REST 코드만 참고. 게임 규칙·수치 승계 안 함 |
| 캐릭터·배경 레퍼런스 | 나노바나나 결과 6장, GPT 목업 3장 | 확인함. 설정화 수준이며 게임용 스프라이트 아님 |
| 저장소(Git) | GitHub `minssuu/retronia` (공개, GitHub Pages 배포 중) | 확정 (Q1). 이전 프로토타입 파일 삭제 후 재사용 |
| Antigravity·Codex 작업 환경 | 같은 PC에 CLI 설치 흔적 있음 | **확인 전**: 같은 폴더를 쓰는지 인선 확인 필요 |
| Supabase 대시보드 (RLS·리디렉트) | 기존 프로젝트 | **확인 전** |

## 1. 업무 분담표

순서 번호는 일정 대신 착수 순서입니다. 같은 번호는 동시에 진행할 수 있습니다.

| 순서 | 산출물 | 주담당 | 협업 | 선행 조건 | 작업 파일·폴더 | 완료 기준 |
|---|---|---|---|---|---|---|
| 0 | 남은 결정 답변 (Q6, Q9, Q10) | 인선 | Claude | 없음 | `docs/00_coordination/DECISIONS.md` | 각 질문에 확정 또는 추천안 승인 |
| 1 | 업무 분담·인계 규칙 (이 문서) | Claude | 인선 | 없음 | `docs/00_coordination/` | 인선 승인 |
| 1 | 저장소 골격 + PROJECT_SPEC | Antigravity | Claude 검토, Codex 검토(게임 폴더) | Q1 | 루트 설정, `package.json`, `docs/01_technical/PROJECT_SPEC.md` | `dev`·`build`·`test` 명령이 동작, 폴더·소유 표 반영 |
| 1 | 나노바나나 P0 에셋 제작 | 인선 | Claude(규격) | Q3·Q4 | `assets/raw/` | `NANOBANANA_REQUESTS.md` P0 규격 충족 |
| 2 | GAME_INTERFACE.md + `game-interface.ts` v0.1 | Claude | Antigravity, Codex 검토 | PROJECT_SPEC 언어(TS) 확정 | `docs/01_technical/`, `src/shared/game-interface.ts` | 양쪽 검토 의견 반영, 타입 검사 통과 |
| 2 | 디자인 토큰·공통 UI 컴포넌트 | Antigravity | Claude 검토 | 골격 | `src/ui/` | 유리 패널·버튼·시트·대화창·탭바·토스트, 설계도 UI 섹션 값과 일치 |
| 3 | 게임 모듈 A: 루프·입력·정지·종료·임시 도형 | Codex | Claude 검토 | 골격 + 인터페이스 v0.1 | `src/game/`, `docs/01_technical/GAME_MODULE.md` | 테스트 하네스에서 동시 입력·해제·취소·백그라운드 정지가 동작 |
| 3 | 규칙·캐릭터·전투·적 명세 (1-1 범위) | Claude | 인선 승인 | Q2·Q3 | `docs/02_rules/`, `data/*.json` | 값마다 확정/테스트 전용/TBD 표시, 피해 검증 예시 3건 이상 |
| 3 | 인증·저장 서비스 + SAVE_SPEC | Antigravity | Claude(필드 의미) | 골격, Supabase 확인(Q5) | `src/services/`, `docs/07_save/` | 테스트 계정으로 가입·로그인·재설정 메일·저장·재접속 복원 |
| 4 | 화면 셸 6개 + 전투 화면 셸(패드 UI) | Antigravity | Claude 검토 | 컴포넌트, 인터페이스 v0.1, Q2 | `src/app/` | 라우팅, 패드 입력이 인터페이스 명령으로 전달됨 |
| 4 | 1-1 스테이지 명세·맵 구조도·이벤트, 프롤로그·1-1 대본 | Claude | 인선 승인(대본) | 규칙 명세 | `docs/04_stages/1-1/`, `docs/06_story/`, `data/stages/` | 시작부터 클리어까지 빠진 상태 없음 |
| 4 | ASSET_SPEC·animations·effects 명세 | Claude | Codex(기술 형식) | Q3·Q4 | `docs/05_assets/` | 동작별 프레임·기준점·판정 프레임 명시 |
| 5 | 게임 모듈 B: 이동·추종·전투 | Codex | Claude(기대값) | 규칙 명세 | `src/game/` | 기대값 대조표 전부 통과 |
| 5 | 에셋 가공 스크립트 (배경 제거·정렬·시트 묶기) | Codex | 인선(시각 확인) | Q5, 원본 에셋 | `tools/asset-pipeline/` | 원본 → 게임용 시트 자동 변환, 기준점 오차 없음 |
| 6 | 게임 모듈 C: 1-1 진행·대화·결과 | Codex | Antigravity(연결) | 1-1 명세 | `src/game/` | 클리어 결과 1회만 발생, 재도전·실패 처리 |
| 6 | 1-1 기대 결과·테스트 케이스 | Claude | Codex(실측 결과) | 1-1 명세 | `docs/08_tests/` | 시작 상태, 입력, 기대값, 통과 기준 명시 |
| 7 | 통합·배포·기기 검수 | Antigravity | Codex, Claude | 모듈 C, 화면 셸, Q6 | 배포 설정 | 실제 폰에서 1-1 검수표 통과 |
| 상시 | 산출물 검토, 인계 기록, 결정 기록 | Claude | 전원 | — | `docs/00_coordination/HANDOFF_LOG.md`, `DECISIONS.md` | 인계마다 양식 기록 |

### 공유 파일 수정 책임자

| 파일·폴더 | 수정 책임자 | 다른 사람이 바꾸려면 |
|---|---|---|
| `package.json`, 잠금 파일, 빌드·린트 설정 | Antigravity | Codex는 필요한 패키지와 이유를 인계 메모로 요청 |
| 진입 파일 (`index.html`, `src/main.ts`), 라우팅 | Antigravity | 요청 |
| `src/shared/game-interface.ts`, `GAME_INTERFACE.md` | Claude | Antigravity·Codex가 변경안 제출 → Claude가 반영하고 버전 올림 |
| `data/**` (실행 데이터 원본) | Claude | Codex는 형식 오류만 보고. 값 변경 금지 |
| `docs/02_rules` ~ `docs/06_story`, `docs/08_tests/expected-*` | Claude | 요청 |
| `src/game/**`, `docs/01_technical/GAME_MODULE.md`, `tools/asset-pipeline/**` | Codex | 요청 |
| `src/app/**`, `src/ui/**`, `src/services/**`, `docs/07_save/**`, `public/**` | Antigravity | 요청 |
| `assets/raw/**` (나노바나나 원본) | 인선 | — |
| `assets/game/**` (가공 결과) | Codex 스크립트가 생성 | 손으로 고치지 않음 |
| `prototype/**` | 읽기 전용 참고 | — |

같은 파일을 동시에 고쳐야 하면 인계 메모에 순서와 범위를 먼저 적고 Claude가 확인합니다.

## 2. 첫 개발 범위와 병행 순서

두 목표를 따로 관리합니다.

| 목표 | 범위 | 완료 판정 |
|---|---|---|
| **V1. 1-1 구현 검증** | 웹앱 전투 화면에서 1-1 실행. 루시드 + 로그, 일반 적 1종, 튜토리얼 이벤트·대화, 실패·재도전, 클리어 보상 1회, 저장 후 재접속 복원. 임시 도형 허용 | `docs/08_tests` 1-1 검수표 전부 통과 |
| **M1. 첫 빌드** | 필수 화면 6개(로그인·회원가입, 프롤로그, 메인홈, 스토리 맵, 전투, 옷장) + 정식 P0 에셋 + 배포·PWA | 실제 폰에서 첫 가입부터 1-1 클리어, 메인홈 복귀까지 끊김 없음 |

### 지금 바로 시작할 일

- **인선**: Q6·Q9·Q10 답변, 메인홈용 로그 일러스트(직접 제작), 나노바나나 P0 #1·#2(루시드 설정화·몸 시트) 시작
- **Claude**: GAME_INTERFACE v0.1, 1-1 범위 규칙 명세 초안(테스트 전용 값), 프롤로그 대본 초안, ASSET_SPEC
- **Antigravity**: 저장소 골격, PROJECT_SPEC, 디자인 토큰·공통 컴포넌트, 로그인 화면
- **Codex**: 골격과 인터페이스 v0.1을 받는 즉시 게임 모듈 A (엔진 선정, 루프, 입력, 정지·종료, 임시 도형)

### 자료를 기다려야 하는 일

| 작업 | 기다리는 자료 |
|---|---|
| Codex B (이동·전투) | Claude 규칙·전투 명세 (Q2·Q3 답 필요) |
| Codex C (1-1 진행) | Claude 1-1 명세·이벤트 데이터 |
| Antigravity 저장 연동 | Supabase 대시보드 확인 (Q5) |
| 정식 에셋 교체 | 나노바나나 P0 + 가공 스크립트 |
| 배포·기기 검수 | 호스팅 결정 (Q6) |

## 3. Claude가 직접 맡는 일

1. 이 계획과 인계 기록, 결정 기록 관리. 모든 인계물 검토 (규칙 일관성, 누락, 범위 침범)
2. **GAME_INTERFACE.md + game-interface.ts** — 가장 먼저 만들 문서. Codex와 Antigravity가 동시에 착수하려면 둘 사이의 약속이 먼저 있어야 하기 때문
3. 규칙·캐릭터·전투·스킬·적 명세와 JSON 데이터 (1-1 범위부터)
4. 1-1 스테이지 명세, 이벤트, 프롤로그·1-1 대본 초안 (대사 확정은 인선)
5. ASSET_SPEC과 나노바나나 요청 규격
6. 기대 결과·테스트 케이스
7. 호감도·경제·성장 명세 (V1 이후)

## 4. 겹침·누락 점검

| 항목 | 판정 | 조치 |
|---|---|---|
| UI/UX (Claude + Antigravity 공동 책임) | 겹침 | 화면별 기능 명세와 검토는 Claude, 디자인 토큰·컴포넌트 구현과 세부 인터랙션은 Antigravity |
| 입력 처리 (패드 UI vs 게임 입력) | 경계 모호 | Antigravity는 버튼 누름·해제·취소와 스틱 축 값만 전달. 입력 버퍼·동시 입력 해석은 Codex |
| 프롤로그 화면 | 누락 위험 | 전투가 없으므로 웹앱(Antigravity)이 대화창으로 재생. 대본·순서 데이터는 Claude |
| 나노바나나 결과 → 게임용 스프라이트 변환 | **누락** | AI 이미지는 프레임 간 크기·위치가 어긋남. Codex가 가공 스크립트 작성, 인선이 시각 확인 (Q5) |
| 도트 수작업 보정 | **누락** | 옷장 전체 반영(Q4)으로 필요성 커짐. 첫 파츠 결과를 본 뒤 담당 결정 |
| 사운드 | 누락 | 첫 빌드 범위에서 제외 제안. 필요해지면 담당 지정 |
| 메인홈 고해상도 일러스트 | 확인 | 인선 직접 제작. 첫 빌드는 로그 1명분이면 됨 (첫 빌드 시점 합류 동료는 로그뿐) |
| 보상 중복 적용 | 경계 | 게임은 `resultId`가 붙은 결과를 1회 보냄. 저장·보상 반영은 웹앱이 `resultId`로 중복 차단 |
| 저장 데이터 변경 권한 | 경계 | 게임은 세이브를 직접 쓰지 않음. 변경 요청 이벤트만 보내고 웹앱이 반영·저장 |

## 5. Codex가 바로 시작할 수 있는 조건

아래 네 가지가 갖춰지면 게임 모듈 A를 시작할 수 있습니다.

1. 실행되는 저장소 골격과 `PROJECT_SPEC.md` (명령, 폴더, 소유, 게임 영역 크기·좌표계)
2. `GAME_INTERFACE.md` + `game-interface.ts` v0.1
3. 임시 표시 규격: 루시드·로그·적의 표시 크기와 충돌 박스 (테스트 전용 값, Claude 제공)
4. 기본 조작 규칙의 테스트 전용 값 (이동 속도, 점프, 중력) — Claude 제공

규칙 명세가 늦어지면 A는 이 테스트 값만으로 진행하고, 값의 의미는 B 단계에서 교체합니다.

## 6. 인계 방식

- 공유 위치: GitHub `minssuu/retronia` (Q1). 로컬 작업 폴더는 `C:\Users\user\Documents\ChatGPT\레트로니아-v2`. 각자 자기 브랜치(`claude/…`, `ag/…`, `codex/…`)에서 작업하고, Claude가 검토 후 `main`에 합칩니다.
- 인계할 때마다 `HANDOFF_LOG.md`에 아래 양식으로 기록하고, 인선이 그 내용을 다음 담당에게 전달합니다.

```text
작업명 / 버전
주담당 / 다음 인계 대상
이번 범위와 제외 범위
입력 자료 경로와 버전
수정 가능한 파일과 공유 파일 담당
확정 규칙 및 이전 버전과 달라진 점
테스트 전용 값 / 미정 사항 / 결정 담당
실행 방법과 검증 순서
기대 결과와 완료 기준
결과물 경로 및 남은 이슈
```

## 변경 기록

- v0.1 (2026-12-14): 최초 작성
- v0.2 (2026-12-14): Q1~Q5·Q7·Q8 확정 반영. 저장소 확정, 남은 결정 Q6·Q9·Q10

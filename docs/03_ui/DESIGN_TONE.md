# 디자인 톤: 홀로그램 아케이드 (v3, 인선 확정 2026-12-14)

작성 Claude · 이전 톤 "Glass Arcade"(둥근 유리 알약)를 대체한다.
**기준 시안 (반드시 열어 볼 것)**: `prototype/holo/battle.html`, `prototype/holo/home.html`, `prototype/holo/wardrobe.html`
(로컬 vite 에서 `/prototype/holo/battle.html`, 배포 후 `https://retronia.octopuslady.com/prototype/holo/battle.html`). 390×844 기준.

## 한 줄 정의
8비트 오락실(계단식 픽셀 모서리 · 비트맵 숫자 · 블록 게이지 · 픽셀 아이콘) 위에 홀로그램(흐르는 무지갯빛 테두리 · 반투명 남색 판 · 은은한 빛번짐)을 얹는다. 과한 카툰풍(기울기·망점·큰 붓글씨)은 쓰지 않는다.

## 인선 확정 규칙
1. **게임 화면(전투 ② 영역)에는 어떤 필터도 얹지 않는다.** 홀로그램 테두리·주사선·색 덧칠·빛번짐·모서리 장식 금지. 게임 그림 원색 그대로.
2. **게임 화면은 좌우 여백 없이 화면 가로 전체.** 높이 = 가로 ÷ 1.6. 위아래 경계에 1px `#3DF2FF55` 선만.
3. **바탕은 순수 검정 금지.** 남색·보라 바탕 위에 희미한 격자가 일렁이는 사이버네틱 배경(아래 "배경").
4. 메인홈은 미연시 구조 (`docs/03_ui/HOME.md`).

## 색 토큰 (tokens.css 교체)

| 토큰 | 값 | 용도 |
|---|---|---|
| bg-deep | `#060818` | 가장 바깥 |
| bg-base | `#0A0E26` | 바탕 중간 |
| bg-glow | `#22185A` | 바탕 아래쪽 보라 빛 |
| panel | `linear-gradient(180deg,#16244Cd0,#0A1030ee)` | 반투명 판 (`.glass`) |
| panel-solid | `#0A1030` | 버튼 안쪽 |
| track | `#1B2347` | 게이지 빈 칸 |
| text | `#EDEBF5` / 보조 `#B9C1E0` / 흐림 `#7C86AD` | |
| cyan | `#3DF2FF` | 주 강조, HP, 선택 |
| violet | `#8A6BFF` | 보조, 이동 버튼 |
| pink | `#FF3DA8` | SP, 필살기, 주요 실행 버튼, 경고 |
| yellow | `#FFD23F` | 재화, 버프 |
| 동료 | 로그 `#F2C14E` · 크랙 `#B6F23A` · 캐시 `#45E0C0` · 틸트 `#E04FF0` | |
| holo | `linear-gradient(110deg,#3DF2FF,#8A6BFF,#FF3DA8,#FFD23F,#3DF2FF)` 300% 폭, 6초 흐름 | 중요한 판 테두리만 |

## 형태
- **모서리**: 둥근 모서리(radius) 대신 4px 계단식 픽셀 모서리 (`clip-path` — 시안 `.step` 그대로). 조이스틱만 팔각형.
- **테두리**: 일반 판은 안쪽 1px 선(`box-shadow: inset 0 0 0 1px <색>55~88`). 중요한 판(얼굴, 대사창, 옷장 스탠딩 판, 전투 스킬 버튼)은 2px 홀로그램 테두리 = 바깥 `.step.holo` + 안쪽 `.step` 판.
- **빛번짐**: `filter: drop-shadow(0 0 6~12px <색>55~99)`. 게이지 칸·숫자에 `box-shadow/ text-shadow 0 0 6px`. 남발 금지.
- **색 번짐(글리치)**: 큰 이름·제목에만 `text-shadow: 1px 0 0 #FF3DA8aa, -1px 0 0 #3DF2FFaa`.
- **블러(backdrop-filter) 쓰지 않음.** 반투명 그라데이션 판으로 대신.

## 글꼴
- 숫자·영문 라벨: **Press Start 2P** (7~14px). 예: `COIN 000024`, `HP`, `KILL 03/12`, 키 이름표 `A`/`CTRL`.
- 한글: **Noto Sans KR 700/900** (Pretendard 써도 됨, 굵게).
- 오락실 문구는 장식으로 조금만: `PRESS START`, `TAP ▼`, `SELECT SKIN`, `RETRONiA // FIELD CONTROL`.

## 배경 (모든 화면 공통, 메인홈은 일러스트가 덮음)
시안 `.cyber` + `.g1` `.g2` `.floor` 그대로:
1. 바탕 `radial-gradient(ellipse at 50% 75%, #22185A, #0A0E26 55%, #060818)`.
2. `.g1` 20px 격자 `#3DF2FF1a`, 5초 주기로 밝기 숨쉬기.
3. `.g2` 밝은 격자(시안·보라 66)를 300px 원형 마스크로만 보이게 하고 12초 동안 화면 위를 천천히 떠다님.
4. `.floor` 아래쪽 원근 격자 바닥(rotateX 62deg)이 1.8초 주기로 앞으로 흘러옴.
- `prefers-reduced-motion: reduce` 이면 2~4 애니메이션 멈춤(정지 상태로 표시).
- 공통 컴포넌트 하나(`CyberBackground`)로 만들어 모든 화면에서 재사용.

## 컴포넌트 규칙
- **버튼(일반)**: `.step.glass` + 안쪽 선. 주요 실행(모험 시작·이 외형으로 등)은 `.step` + 그라데이션 채움(핑크→보라 또는 시안→보라) + drop-shadow. 눌림 `scale(.95)`.
- **전투 스킬 버튼**: 예전 배포판 픽셀 아이콘 `public/adventure/ui/icons_v2/*.png` (pixelated). 2px 홀로그램 테두리(스킬 색→보라), 왼쪽 위 키 이름표(스킬 색 배경, Press Start 2P 7px), 이름은 버튼 아래 바깥. 재사용 대기는 어두운 덮개 + 가운데 남은 초(Press Start 2P).
  - 색: 버프 노랑, 점프·대시 보라, 광역 시안, 원거리 라임 `#B6F23A`, 합동 마젠타 `#E04FF0`, 공격 핑크(가장 큼).
  - 아이콘 매핑: 버프 `buff_attack`, 점프 `buff_speed`, 대시 `buff_charge`, 광역 `skill_area`, 원거리 `skill_ranged`, 합동 `skill_combo`, 공격 `attack`.
- **게이지**: 12칸 블록(칸 사이 2px), 찬 칸은 색 + 빛번짐, 빈 칸 `#1B2347`. 숫자는 3자리 0 채움(`078`).
- **탭바**: 반투명 판 + 위 1px 시안 선. 선택 탭은 시안 글자 + 위에 8px 사각 점(빛번짐).
- **대화창(DialogBox)**: 2px 홀로그램 테두리 판, 화자 이름(동료 색) + 오른쪽으로 흐려지는 선, 본문 15px, 오른쪽 아래 깜빡이는 `TAP ▼`.
- **모달·바텀시트·토스트**: `.step.glass` + 안쪽 시안 선. 둥근 모서리 금지.

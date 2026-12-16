# 2-1 전투 웹사이트 연결 보고서

## 1. 기본 정보

- **브랜치**: `ag/stage21` (기준: `origin/main` `f4e1f18`, `main` 미푸시)
- **코드 커밋**: `1c82576` (`feat(stage21): 2-1 본편 iframe 연결 및 웨이브 HUD·합동기 연동`)
- **원본 / 1-1 보호 확인**:
  - `레트로니아/Retronia-2-1-Sprites.html`, `Stage02/build.py`, `Log-Sprites/web_export.py` 무변경
  - `public/stage11/index.html` SHA-256 불변 확인: `A641E76C11969522CFA7CA3B1FD3B4337CE23948FB1F43A088C5D71376ADE369`
- **Supabase / 세이브 구조 / RLS 변경**: 없음 (`game-interface.ts`도 무변경)

---

## 2. 변경 파일 목록

- **내보내기 스크립트 (본편 작업 폴더)**
  - `레트로니아/Log-Sprites/web_export_21.py` *(신규)* — `Retronia-2-1-Sprites.html`에서 base64 그림 28건(중복 제거 후 27개)을 WebP로 추출, 테스트 UI(`header, footer, #end, #prompt`) 숨김, `retronia-stage21` postMessage 브리지 및 보조 캔버스(`#__view`) 확대 카메라 주입
- **웹사이트 내보내기 출력물 (`public/stage21/`)**
  - `public/stage21/index.html` + `public/stage21/assets/*.webp` (27개)
- **어댑터 · 스테이지 데이터 · UI 연결**
  - `src/app/stage21Game.ts` *(신규)* — `createStage21Game`, `mapStage21StateToHud` (합동기 `skill3` 열림 + 쿨타임 링, 미니맵 적 위치만, 5웨이브 진행률, 보상 `30 + kills * 3` 및 크랙 합류)
  - `src/app/stage21Game.test.ts` *(신규)* — 메시지→HUD 변환, 이동/버튼(`A/S/D/Q/F`)→iframe 전달, 승리·패배 결과 1회 발행 단위 테스트
  - `src/app/App.tsx` — `stage_2_1`일 때 `createStage21Game` 연결(그 외 2구역은 준비 중 유지)
  - `src/ui/components/BattleTopBar.tsx`, `src/app/screens/BattleScreen.tsx` — `stage_2_1`일 때 `stageProgress(wave/5)`로 `WAVE n / 5` 표시(1-1 표시 유지)
  - `src/app/screens/FieldMapScreen.tsx` — 2-1 출격 시트에 크랙 호감도 보상(`♥ 크랙 +5`) 표시 추가
  - `data/stages/stage_2_1.json` *(신규)* — 코디네이터 확인 기준(`title: "2-1 네온 광장"`, `background: "crack_neon_plaza"`, `rewards: { currency: 30, ap: 1, affection: { crack: 5 }, itemIds: [] }`, `joinedCompanions: ["crack"]`, 5웨이브 `3·5·7·9·12`)
  - `assets/game/backgrounds/backgrounds.json` — 기존 `crack_neon_plaza.jpg` 인덱스 등록
  - `src/services/stages.test.ts`, `src/services/stageMap.test.ts`, `src/services/homeLines.test.ts`, `src/app/App.test.tsx`, `src/app/screens/BattleScreen.test.tsx` — 2-1 플레이 가능·웨이브 HUD 기대값 갱신 (2-2~2-5 준비 중 유지 확인)

---

## 3. `public/stage21` 용량

| 항목 | 용량 | 비고 |
| --- | --- | --- |
| 원본 `Retronia-2-1-Sprites.html` | 102.13 MB | base64 그림 28개 포함 |
| `public/stage21/index.html` | **0.14 MiB** (145,047 bytes) | 브리지·확대 카메라 포함 |
| `public/stage21/assets/*.webp` (27개) | **10.05 MiB** (10,535,270 bytes) | 28개 중 중복 1개 SHA1 통합, 2048px 시트 다수 포함 |
| **합계 (`public/stage21/`)** | **10.19 MiB** (10,680,317 bytes) | 원본 대비 약 9.6배 축소 |

---

## 4. 테스트 및 빌드 결과

| 검증 항목 | 명령 / 방법 | 결과 |
| --- | --- | --- |
| 타입 체크 | `npm.cmd run typecheck` | **통과** (에러 0건) |
| 단위·통합 테스트 | `npx.cmd vitest run` | **통과** (29/29 파일, 188/188 테스트 통과) |
| 프로덕션 빌드 | `npm.cmd run build` | **통과** (`dist/assets/index-CvjjQ4h2.js` 504.80 kB, 1.15s) |
| 실브라우저 검증 (`390×844`) | Headless Chrome CDP: `필드(2구역) → 2-1 출전 → 셔터 열림 → 이동·공격·A/S·D(합동)·Q(버프)·F(필살기) → 일시정지/재개 → 5웨이브 클리어` | **통과** (콘솔 에러 0건, 예외 0건) |

실브라우저 검증 주요 관측치:
- BGM 트랙 전환: 필드 `map_zone2` → 전투 `battle_zone2`
- 셔터 전환 대기 후 시작: 셔터 종료 후 `WAVE 1 / 5` 표시, 미니맵 적 3기(게이트/웨이브 마커 0개), 합동(`skill3`) 버튼 잠금 해제 확인
- 스킬·조작: 이동/공격/A/S(`3.6s` 쿨타임 표시)/D 합동기(`7.3s` 쿨타임 + 그리드 처형 연출)/Q 버프(`7.8s` 활성 배지)/F 필살기 정상 작동
- 일시정지/재개: 일시정지 오버레이 열림·`계속하기` 재개 정상
- 결과·세이브: 5웨이브 36기 처치 후 `STAGE CLEAR` (`스테이지 2-1`, `소요 시간 37.5s`, `획득 화폐 +138` = 기본 `30` + `36×3`, `획득 AP +1`), 세이브에 `stage_2_1` 클리어·`crack` 합류·`crack` 호감도 `+5`·재화 `200 → 338` 반영 확인

---

## 5. 2-1 전투 캡처 (`390×844`)

### 5-1. 시작 직후 (`WAVE 1 / 5`, 합동 버튼 열림, 미니맵 적 위치만)
![2-1 시작 직후 (390x844)](./stage21_start_390x844.png)

### 5-2. 합동기(D) 사용 중 (그리드 처형 연출 + `D` 쿨타임 링 `7.6`)
![2-1 합동기 사용 중 (390x844)](./stage21_joint_390x844.png)

### 5-3. 5웨이브 클리어 결과창 (`STAGE CLEAR`, 획득 화폐 `+138`, `WAVE 5 / 5`)
![2-1 결과창 (390x844)](./stage21_result_390x844.png)

---

## 6. 본편 요점과 실제 달랐던 점 · 구현 특이사항

1. **합동기(D) 쿨타임은 8초**: 본편 `order(3)`에는 미사용 값 15초가 남아 있지만 실제 `joint()` → `gridD.begin()`이 설정하는 쿨타임은 **`gun.cd.D = 8`초**였습니다. 이에 맞춰 `stage21Game.ts`의 `skill3` 총 쿨타임을 `8000ms`로 설정했습니다. (또한 사거리 `|dx|<=600, |dy|<=320` 내 적이 1기 이상 있고 로그·크랙이 유휴 상태일 때 발동합니다.)
2. **A/S 교대 쿨타임 총량 차이**: 크랙(`arena.nextSkill === true`)은 A=4초·S=3초, 로그(`false`)는 A=6초·S=4초로 총 쿨타임이 다릅니다. `state` 메시지에 `nextSkill`을 포함해 다음 차례 동료 기준으로 쿨타임 링 비율과 상단 동료 칩(`크랙`/`로그`)을 정확히 표시하도록 했습니다.
3. **2-1 제목 차이**: 2-1 본편 `<title>`/`<h1>`은 `"크랙의 아지트"`이나 웹사이트 `zone2_stage_map.json`은 2-1을 `"2-1 네온 광장"`(`crack_neon_plaza`), 2-4를 `"2-4 크랙의 아지트"`로 정의하고 있습니다. 코디네이터 확인에 따라 `data/stages/stage_2_1.json`은 `zone2_stage_map.json` 기준으로 맞췄습니다.
4. **확대 카메라와 내부 1280×660 이펙트 호환**: 2-1 본편의 `pixelPass`(크랙 에너지 볼트·스펠), `logBanner`, `rave`(크랙 필살기)가 `1280×660` 캔버스와 `setTransform(1,0,0,1,0,0)` / `resetTransform()`을 전제합니다. 1-1처럼 원본 캔버스 크기를 바꾸면 크랙 이펙트와 필살기 컷인이 어긋나므로, 원본 캔버스는 `1280×660` 그대로 숨겨 렌더링하고 보조 캔버스(`#__view`)로 크롭·확대(필살기 컷인 동안은 전체 1280×660 비율 맞춤, 아레나 양방향 웨이브에 맞춰 수평 중심 `0.5`)하도록 구현했습니다.
5. **테스트 UI `#prompt` 추가 숨김**: 2-1 본편에는 상단 중앙 안내 바 `<div id="prompt">`가 추가되어 있어 숨김 CSS(`header, footer, #end, #prompt`)에 함께 포함했습니다.
6. **웹 HUD 웨이브 표시**: 기존 `BattleTopBar`에는 1-1의 "균열 정화 n/3" 문구가 없고 `SYNC 98% · FIELD` 줄이 있어, `game-interface.ts` 수정 없이 `stage_2_1`일 때 `stageProgress(wave/5)`로부터 `WAVE n / 5`를 해당 위치에 표시했습니다.

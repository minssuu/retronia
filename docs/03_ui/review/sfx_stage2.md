# UI·전환 효과음 2단계 적용 보고서

## 1. 기본 정보

- **브랜치**: `ag/sfx2` (기준: `origin/main` `9976255`, `main` 미푸시)
- **코드 커밋**: `c187bac` (`feat(ui): UI·전환 효과음 2단계 연결 및 효과음 볼륨 추가`)
- **Supabase 테이블 / RLS 변경**: 없음 (`SupabaseSaveBackend`가 `SaveData` 전체를 `game_saves.save_data` JSONB로 저장하므로 `settings.sfxVolume` 추가만으로 호환)
- **기존 기능 불변 확인**: BGM 동작·전환 시간(`transitionRules.ts`)·전투 플레이 로직(`src/game/**`) 미수정

### 확정 프리셋 매핑 (13종, A/B/C 후보 원본 전체 유지)

| ID | 확정 후보 | 시연 페이지 반영 |
| --- | :---: | --- |
| `tap` | **A** | 기본 선택 + `★ 후보 A (확정)` 배지 |
| `back` | **B** | 기본 선택 + `★ 후보 B (확정)` 배지 |
| `toggle` | **B** (켜짐/꺼짐 모두 B) | 기본 선택 + `★ 후보 B (확정)` 배지 |
| `nav` | **A** | 기본 선택 + `★ 후보 A (확정)` 배지 |
| `deny` | **C** | 기본 선택 + `★ 후보 C (확정)` 배지 |
| `select` | **C** | 기본 선택 + `★ 후보 C (확정)` 배지 |
| `login_enter` | **B** | 기본 선택 + `★ 후보 B (확정)` 배지 |
| `tr_scan` | **C** | 기본 선택 + `★ 후보 C (확정)` 배지 |
| `tr_shutter_close` | **B** | 기본 선택 + `★ 후보 B (확정)` 배지 |
| `tr_ready` | **C** | 기본 선택 + `★ 후보 C (확정)` 배지 |
| `tr_shutter_open` | **C** | 기본 선택 + `★ 후보 C (확정)` 배지 |
| `tr_boot` | **C** | 기본 선택 + `★ 후보 C (확정)` 배지 |
| `reward` | **A** | 기본 선택 + `★ 후보 A (확정)` 배지 (**아직 연결할 곳 없음**, `playRewardSfx()`만 export) |

---

## 2. 변경 파일 목록

- **세이브 / 볼륨**
  - `src/services/save.ts` — `DEFAULT_SFX_VOLUME = 50`, `normalizeSfxVolume()`, `SaveData.settings.sfxVolume` 추가 및 구버전 세이브 정규화
  - `src/services/index.ts` — `DEFAULT_SFX_VOLUME`, `normalizeSfxVolume` export
- **효과음 엔진 / 매핑**
  - `src/app/audio/sfxPresets.ts` — `SELECTED_SFX` 확정 매핑 상수 추가 (A/B/C 후보 데이터 보존)
  - `src/app/audio/sfxSynth.ts` — 기본 후보 `SELECTED_SFX[id]` 적용, 첫 사용자 제스처 이전 무음 게이트, 40ms 동일음 연타 제한(`SFX_MIN_REPEAT_MS`), 동시 최대 4음(`SFX_MAX_CONCURRENT`), `document.hidden` 무음, `AudioContext` 미지원·실패 시 안전 무음 폴백, `playUiSfx()`, `playRewardSfx()`, `setActiveUiSfxSynth()`, `onPlay()` 추가
  - `src/app/audio/sfxEvents.ts` *(신규)* — 순수 매핑 함수(`resolveTransitionSfx`, `resolveTabBarSfx`, `resolveLoginSuccessSfx`)
  - `src/app/audio/index.ts` — SFX 관련 함수·타입·상수 export
- **전환 / 공용 UI / 화면 연결**
  - `src/app/transitions/TransitionHost.tsx` — `GridShutterPhase`에 `'ready'` 단계 추가(기존 시간값 `420/900/220/520ms` 불변, 타이틀 셔터 `readyAt` 시점에만 `'ready'` 보고)
  - `src/ui/components/Button.tsx` — `sfx?: SfxId | 'none'` (기본 `'tap'`), `data-sfx-handled="true"`
  - `src/ui/components/BottomSheet.tsx` — 닫기 버튼·배경 클릭·`Escape` 시 `back` 재생
  - `src/ui/components/ConfirmModal.tsx` — 취소·배경 클릭·`Escape` 시 `back` 재생, `confirmSfx` 지원
  - `src/ui/components/TabBar.tsx` — 위임 클릭 중복 방지용 `data-sfx="none"`
  - `src/app/App.tsx` — `sfxSynth` 동기화(`sound` 음소거·`sfxVolume` 드래그 미리듣기/놓을 때 저장+`tap` 1회), 수동 로그인 `login_enter`, 전환 단계별 효과음, 사운드/전체화면 토글 `toggle`, 앱 셸 클릭 위임(전투 조작 영역 명시 제외)
  - `src/app/screens/PlaceholderScreens.tsx` — 설정 시트 `배경음악` 바로 아래 **효과음** 슬라이더 추가, 하단 탭 `resolveTabBarSfx` 연결, 잠긴 동료/스토리/`선물`/잘못된 본명 입력 시 `deny`, 전환 유발 버튼 `sfx="none"`
  - `src/app/screens/FieldMapScreen.tsx` — 해금 노드 선택 `select`, 잠긴 노드 `deny`, 출격/아지트 전환 버튼 `sfx="none"`, 설정 슬라이더 props 전달
  - `src/app/screens/LoginScreen.tsx` — 로그인/가입 제출 버튼 `sfx="none"`, 입력 오류 `deny`, 전체화면 체크 `toggle`
  - `src/app/screens/PrologueScreen.tsx` — 홈 진입 전환 버튼 `sfx="none"`, 입력 오류 `deny`
  - `src/app/screens/WardrobeScreen.tsx` — 전환 버튼 `sfx="none"`
  - `src/app/screens/BattleScreen.tsx` — 일시정지 오버레이 `계속하기` `back`, 필드 복귀 버튼 `sfx="none"` (전투 조작 영역 미수정)
- **시연 페이지 / 테스트**
  - `tools/sfx_audition_entry.ts`, `docs/03_ui/mockups/sfx_audition.html` — 확정 후보 기본 선택 및 `★ 후보 X (확정)` 표시
  - `src/services/saveAndSupabase.test.ts`, `src/app/audio/bgm.test.tsx`, `src/app/audio/sfx.test.ts`, `src/app/audio/sfxIntegration.test.tsx` *(신규)*

---

## 3. 테스트 및 빌드 결과

| 검증 항목 | 명령 | 결과 |
| --- | --- | --- |
| 타입 체크 | `npm.cmd run typecheck` | **통과** (에러 0건) |
| 단위·통합 테스트 | `npx.cmd vitest run` | **통과** (27/27 파일, 180/180 테스트 통과) |
| 프로덕션 빌드 | `npm.cmd run build` | **통과** (`dist/assets/index-Bx0Zp4_8.js` 488.27 kB, 1.37s) |

추가·보강된 자동화 테스트 범위:
- `src/app/audio/sfx.test.ts`: 확정 13종(`SELECTED_SFX`) 매핑, 전환/탭/로그인 이벤트→SFX ID 매핑, 첫 제스처 전 무음, 40ms 동일음 연타 제한, 동시 최대 4음 캡, `document.hidden` 무음, `sound=false` 및 `volume=0` 무음
- `src/app/audio/sfxIntegration.test.tsx`: 자동 로그인(세션 복원) 시 `login_enter` 미재생, 수동 로그인→홈→필드(셔터 닫힘→준비→열림)→스토리(스캔) 전체 소리 시퀀스, 같은 탭 재클릭 무음, 필드 잠김 `deny`·해금 `select`, 설정 효과음 슬라이더 드래그(즉시 반영·미저장·무음)→놓을 때(저장+`tap` 1회)→사운드 끔(BGM+SFX 동시 무음), 전투 조작 영역 클릭 시 UI SFX 무음
- `src/services/saveAndSupabase.test.ts`: `sfxVolume` 누락/NaN/음수/100 초과/소수 입력 정규화 및 구버전 세이브 기본값 `50` 보정

---

## 4. 연결한 곳 / 의도적으로 제외한 곳

### 연결한 곳

| SFX ID | 연결 위치 |
| --- | --- |
| `tap` (A) | 공용 `Button` 기본 클릭(설정·호감도·로그아웃 확인·본명 저장 등), 설정 효과음 슬라이더 놓을 때(볼륨 확인용 1회), 홈 일러스트/캐릭터 대사 말풍선·도트 인디케이터·로그인 탭 전환 등 `.rt-press`/`.rt-auth-tab`/`.rt-wardrobe__dot`/`.rt-dialog` |
| `back` (B) | `BottomSheet` 닫기(`X` 버튼·배경 클릭·`Escape`), `ConfirmModal` 취소(`취소`·배경 클릭·`Escape`), 전투 일시정지 오버레이 `계속하기` |
| `toggle` (B) | 설정 시트 `사운드` 스위치(켜짐 상승/꺼짐 하강), 설정 시트 `전체화면 (안드로이드)` 스위치, 로그인 화면 `전체화면` 토글 |
| `nav` (A) | 하단 탭 전환 중 전환 애니메이션이 없는 화면 이동(예: 스토리/필드/홈 → 메뉴 등 `none` 전환 대상 탭) |
| `deny` (C) | 필드 잠긴 스테이지 노드, 홈 `선물`(준비 중) 버튼, 호감도 잠긴 동료/준비 중 단계, 스토리 잠긴 스테이지, 로그인·프롤로그·본명 변경 입력 유효성 오류 |
| `select` (C) | 필드 해금 스테이지 노드 선택(출격 시트 열림), 모션 축소 환경에서 셔터 생략 시 출격 폴백 |
| `login_enter` (B) | 사용자가 직접 로그인/가입에 성공했을 때 1회 재생 |
| `tr_scan` (C) | ① 스캔라인 전환(`home/field/menu ↔ story/wardrobe/characters` 등 `scan` 규칙 진입) |
| `tr_shutter_close` (B) | ② 그리드 셔터 닫힘 시작 (`home/story ↔ field`, `field → battle`) |
| `tr_ready` (C) | ② 타이틀 포함 그리드 셔터 `ready` 단계 진입 시 (`readyAt` 시점) |
| `tr_shutter_open` (C) | ② 그리드 셔터 열림 시작 (`opening` 단계 진입 시) |
| `tr_boot` (C) | ③ 시스템 기동 전환 시작 (`login → home/prologue`, `prologue → home`) |
| `reward` (A) | **아직 연결할 곳 없음** — 현재 코드베이스에 일러스트 해금·호감도 상승 축하 팝업 화면이 없으므로 `playRewardSfx()`만 `src/app/audio/`에서 export 유지 |

### 의도적으로 제외한 곳

1. **전투 플레이 조작 전반**: 전투 캔버스(`.rt-battle-stage`), 가상 패드(`.rt-battle-pad-zone`), 게이지 바(`.rt-battle-gauge-strip`), 전투 상단 HUD(`.rt-battle-topbar`), 미니맵(`.rt-battle-minimap`), 1-1/2-1 전투 `iframe` — 어떤 터치·클릭에서도 UI 효과음이 나지 않도록 위임 핸들러에서 명시적으로 제외함 (`BattleScreen` 일시정지 오버레이 버튼만 허용).
2. **④ 페이드 전환 (240ms)**: `battle → field` 등 `fade` 규칙은 무음 유지.
3. **자동 로그인(세션 복원)**: 저장된 세션으로 앱을 열 때 `login_enter` 재생 제외.
4. **전환을 유발하는 버튼의 버튼음**: 로그인 제출, 프롤로그 홈 진입, 전환이 걸린 하단 탭(`홈/필드/스토리`), 홈 아지트/필드 출격, 옷장 진입, 전투 일시정지 `필드로 나가기` 버튼 등은 `sfx="none"`으로 버튼음을 끄고 전환음(`tr_*`)을 우선 재생.
5. **현재 활성 탭 재클릭**: 이미 열려 있는 탭을 다시 눌러도 `nav` 미재생.
6. **첫 제스처 이전 / 비활성 탭 / `sound: false` / `sfxVolume: 0`**: 브라우저 자동재생 정책 준수 및 음소거 보장.

---

## 5. 설정 화면 슬라이더 캡처 (`390×844`)

`사운드` 카드 내부의 `배경음악` 슬라이더 바로 아래에 `효과음` 슬라이더(기본값 `50`)를 동일한 홀로그램 아케이드 토큰으로 배치했습니다. 드래그 중에는 `sfxSynth` 볼륨만 즉시 반영(무음·미저장)되고, 손을 떼는 순간(`pointerup`/`keyup`/`blur`) 세이브에 저장되며 `tap` 효과음을 1회 재생해 변경된 크기를 바로 들을 수 있습니다.

![설정 화면 배경음악·효과음 슬라이더 (390x844)](./sfx_settings_sliders_390x844.png)

---

## 6. 실제 크롬 소리 순서 검증

### 검증 방법
- 로컬 Vite 개발 서버(`http://localhost:5196/`)를 Headless Chromium(`390×844`, 모바일 뷰포트)으로 열고, `AudioContext.prototype.createOscillator`·`createBufferSource`를 계측해 실제 Web Audio 노드가 생성되는 시점·개수·시작 주파수를 기록함(앱 코드 수정 없음).
- 수행 시나리오:
  1. 로그인 화면 진입 후 Mock 테스트 계정 수동 로그인 (`로그인 → 홈`)
  2. 홈에서 설정 열기 → `390×844` 스크린샷 촬영 → 효과음 슬라이더 드래그(`50 → 75`) → 슬라이더 놓기 → 설정 닫기
  3. 이미 활성화된 `홈` 탭 재클릭
  4. `필드` 탭 클릭 (`홈 → 필드` 그리드 셔터 전환)
  5. 필드에서 잠긴 노드 클릭 → 해금 노드(1-1) 클릭 → 출격 시트 닫기
  6. `스토리` 탭 클릭 (`필드 → 스토리` 스캔라인 전환)
  7. `메뉴` 탭 클릭 (전환 없는 탭 이동)

### 관측 결과 (`AudioContext` 생성 수: 1개 공유)

| 단계 | 액션 | 관측 버스트(시각 ms / 오실레이터·노이즈 / 시작 주파수) | 판정 |
| --- | --- | --- | --- |
| 1 | 수동 로그인 → 홈 | `2892ms`: 13 osc, 0 noise, `262Hz` (`login_enter:B` 6 osc + `tr_boot:C` 7 osc, 버튼 `tap` 없음) | 통과 |
| 2-a | 설정 버튼 클릭 | `4972ms`: 1 osc, 0 noise, `740Hz` (`tap:A`) | 통과 |
| 2-b | 효과음 슬라이더 드래그 | 버스트 0건 (드래그 중 무음, 볼륨 즉시 반영) | 통과 |
| 2-c | 효과음 슬라이더 놓기 | `5668ms`: 1 osc, 0 noise, `740Hz` (`tap:A` 1회 미리듣기) | 통과 |
| 2-d | 설정 시트 닫기 | `5791ms`: 2 osc, 0 noise, `520Hz` (`back:B`) | 통과 |
| 3 | 활성 `홈` 탭 재클릭 | 버스트 0건 (무음) | 통과 |
| 4 | 홈 → 필드 (셔터) | ① `6223ms`: 6 osc + 1 noise, `940Hz` (`tr_shutter_close:B`)<br>② `7544ms` (+1321ms): 2 osc, `587Hz` (`tr_ready:C`)<br>③ `7777ms` (+233ms): 5 osc + 1 noise, `420Hz` (`tr_shutter_open:C`) | 통과 (전환 타이밍 420+900=1320ms / ready 220ms 정확 일치) |
| 5-a | 필드 잠긴 노드 클릭 | `8828ms`: 2 osc + 2 noise, `240Hz` (`deny:C`) | 통과 |
| 5-b | 필드 해금 노드 클릭 | `9043ms`: 2 osc, `587Hz` (`select:C`) | 통과 |
| 5-c | 출격 시트 닫기 | `9257ms`: 2 osc, `520Hz` (`back:B`) | 통과 |
| 6 | 필드 → 스토리 (스캔) | `9526ms`: 3 osc + 1 noise, `440Hz` (`tr_scan:C`) | 통과 (버튼 `nav` 중복 없음) |
| 7 | 스토리 → 메뉴 | `10337ms`: 1 osc + 1 noise, `440Hz` (`nav:A`) | 통과 |

# 레트로니아 (RETRONiA) 기술 기준서 (PROJECT_SPEC) v0.1

2026-12-14 · 작성 Antigravity(웹앱 담당) · 검토 대상: Claude(조율 총괄), Codex(게임 모듈)

이 문서는 모바일 세로형 웹게임 **레트로니아(RETRONiA)**의 기술 스택, 저장소 구조, 파일 소유 규칙, 화면·해상도 규격, 전투 캔버스 픽셀 계산 방식, 실행 명령을 고정한 기술 기준서입니다.

---

## 1. 기술 선택과 이유

| 영역 | 선택 기술 | 버전 기준 | 선택 이유 |
|---|---|---|---|
| 언어 | **TypeScript** (`strict: true`) | 5.8+ | 웹앱(`src/app`, `src/ui`, `src/services`), 공유 인터페이스(`src/shared/game-interface.ts`), 게임 모듈(`src/game`) 간 계약을 컴파일 단계에서 검증 |
| 번들러·개발 서버 | **Vite** | 6.x | 빠른 HMR, TypeScript/ESM 기본 지원, `base: '/'` 하위 경로 배포 및 PWA 정적 자산 처리에 적합 |
| 웹앱 UI | **React** (`react`, `react-dom`) | 19.x | 12개 화면(필수 6개 + 바텀시트·모달·대화창·옷장·스킬트리)의 복잡한 상태와 UI 재사용에 유리하며, 전투 캔버스 마운트 컨테이너(`div` ref)를 게임 모듈에 격리 전달하기 쉬움 |
| 스타일링 | **CSS Custom Properties + 컴포넌트 CSS** | 표준 CSS | Glass Arcade 디자인 토큰(`src/ui/tokens`)을 CSS 변수와 TS 상수로 이중 노출. 추가 런타임·빌드 플러그인 없이 `backdrop-filter`, `color-mix`, `env(safe-area-inset-*)`를 직접 제어 |
| 라우팅 | **해시 기반 경량 라우터** (`#/login` 등) | 자체 구현 (`src/app/router.ts`) | GitHub Pages(사용자 도메인)에서 새로고침 시 404 없이 동작. 추후 호스팅 확정(Q6) 시 History API로 교체 가능 |
| 테스트 | **Vitest + Testing Library + jsdom** | Vitest 3.x | Vite 설정과 네이티브 호환, 웹앱 컴포넌트·유틸·게임 순수 로직 단위 테스트를 동일 러너로 실행 |
| 패키지 관리자 | **npm** (`package-lock.json`) | Node 22+ / npm 10+ | 별도 전역 도구 설치 없이 모든 작업 환경에서 재현 가능 |
| 게임 엔진 | **미지정 (Codex 선정)** | — | 웹앱은 `BattleStage` 컨테이너(`HTMLElement`)와 실제 CSS/물리 픽셀 크기만 제공. Codex가 웹앱 제약(모바일 60fps, 경량 번들, TypeScript) 안에서 Canvas 2D / PixiJS / Phaser 등을 선택해 `docs/01_technical/GAME_MODULE.md`에 기록 |
| 인증·저장 클라이언트 | **Supabase REST 직접 호출 (`fetch`)** | GoTrue + PostgREST | `@supabase/supabase-js` 대신 필요한 Auth(6종)·PostgREST(2종) 엔드포인트만 표준 `fetch`로 직접 호출. 모바일 번들 크기 증가(~45KB gzip) 방지, HTTP 상태 코드(429 발송 제한, 401/403/404 Data API 권한 등)별 한국어 오류 매핑 및 `fetch` 모의 단위 테스트 단순화 |

### 배포 기준 경로 및 호스팅

- 확정 호스팅(Q6): **GitHub Pages** (`https://retronia.octopuslady.com/`) — GitHub Actions 워크플로(`.github/workflows/deploy.yml`)가 `main` 푸시 시 자동 빌드·배포합니다.
- `vite.config.ts` 기본 `base`: `process.env.VITE_BASE_PATH || '/'`
- 정적 에셋 참조는 절대 루트(`/...`) 대신 상대 경로 또는 `import.meta.env.BASE_URL` 기준을 사용합니다.
- 빌드 시 `prototype/` 폴더를 `dist/prototype/`으로 함께 복사하여 `https://retronia.octopuslady.com/prototype/`도 계속 열립니다.
- PWA 설치 조건을 위해 `public/manifest.webmanifest`(`start_url`/`scope`: `/`)와 임시 `192×192`, `512×512` PNG 아이콘(`public/icon-192.png`, `public/icon-512.png`)을 포함합니다.

---

## 2. 저장소·브랜치 및 폴더 구조

- 저장소: GitHub `minssuu/retronia`
- 브랜치 규칙: 작업자별 브랜치(`claude/…`, `ag/…`, `codex/…`)에서 작업 후 Claude 검토를 거쳐 `main`에 병합합니다. `main` 직접 커밋/푸시 금지.

```text
레트로니아-v2/
├─ index.html                     # Vite 진입 HTML (viewport-fit=cover, PWA 메타, 폰트 로드)
├─ package.json                   # 스크립트 및 의존성 (Antigravity 관리)
├─ package-lock.json              # 잠금 파일 (Antigravity 관리)
├─ tsconfig.json                  # TypeScript strict 설정 (`@/*` -> `src/*`)
├─ vite.config.ts                 # Vite 빌드 설정 (`base: '/'`)
├─ vitest.config.ts               # Vitest + jsdom 테스트 설정
├─ .env.example                   # 환경변수 템플릿 (빈 값만)
├─ .gitignore                     # node_modules, dist, .env* (!.env.example) 제외
├─ public/                        # 정적 공개 파일 (manifest.webmanifest, icon.svg)
├─ src/
│  ├─ main.ts                     # 앱 진입점 (Antigravity)
│  ├─ app/                        # 라우터, 앱 셸, 6개 화면 + 개발 전용 미리보기 (Antigravity)
│  ├─ ui/
│  │  ├─ tokens/                  # 디자인 토큰 (TS 상수 + CSS Custom Properties) (Antigravity)
│  │  └─ components/              # 공통 UI 컴포넌트 + OrientationGuard + BattlePad (Antigravity)
│  ├─ services/                   # 인증·저장·전체화면 등 외부/브라우저 서비스 (Antigravity)
│  ├─ shared/                     # 공유 인터페이스 (`game-interface.ts`) (Claude — 현재 빈 폴더)
│  └─ game/                       # 게임 엔진·루프·전투·AI 모듈 (Codex — 현재 빈 폴더)
├─ data/                          # JSON 실행 데이터 원본 (Claude — 현재 빈 폴더)
├─ assets/
│  ├─ raw/                        # 나노바나나 원본 에셋 (인선 — 현재 빈 폴더)
│  └─ game/                       # 가공된 게임용 스프라이트/시트 (Codex 스크립트 생성 — 현재 빈 폴더)
├─ tools/                         # 에셋 가공 스크립트 등 (`tools/asset-pipeline/` 등, Codex — 현재 빈 폴더)
├─ docs/
│  ├─ 00_coordination/            # 업무 분담, 결정 기록, 인계 로그 (Claude, Antigravity 수정 금지)
│  ├─ 01_technical/               # PROJECT_SPEC.md(AG), GAME_INTERFACE.md(Claude), GAME_MODULE.md(Codex)
│  ├─ 02_rules/ ~ 06_story/       # 기획·규칙·스테이지·에셋·스토리 명세 (Claude)
│  ├─ 07_save/                    # SAVE_SPEC.md 등 저장 규격 (Antigravity)
│  └─ 08_tests/                   # 기대값·테스트 케이스 (Claude)
└─ prototype/                     # 읽기 전용 UI 참고 프로토타입 (수정 금지)
```

> 참고: 빈 예약 폴더(`src/game/`, `src/shared/`, `data/`, `assets/raw/`, `assets/game/`, `tools/`)는 Git 추적을 위해 빈 `.gitkeep` 파일만 포함하며, 담당자가 파일을 추가할 때 정리할 수 있습니다.

---

## 3. 업무 분담 및 폴더·파일 소유자 표

`docs/00_coordination/WORK_PLAN.md` 1장의 업무 분담표와 공유 파일 수정 책임자 표를 그대로 반영합니다.

### 3.1 공유 파일 수정 책임자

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

### 3.2 단계별 업무 분담 요약 (WORK_PLAN 1장 기준)

| 순서 | 산출물 | 주담당 | 협업 | 작업 파일·폴더 |
|---|---|---|---|---|
| 0 | 남은 결정 답변 (Q6, Q9, Q10) | 인선 | Claude | `docs/00_coordination/DECISIONS.md` |
| 1 | 업무 분담·인계 규칙 | Claude | 인선 | `docs/00_coordination/` |
| 1 | 저장소 골격 + PROJECT_SPEC | Antigravity | Claude 검토, Codex 검토(게임 폴더) | 루트 설정, `package.json`, `docs/01_technical/PROJECT_SPEC.md` |
| 1 | 나노바나나 P0 에셋 제작 | 인선 | Claude(규격) | `assets/raw/` |
| 2 | GAME_INTERFACE.md + `game-interface.ts` v0.1 | Claude | Antigravity, Codex 검토 | `docs/01_technical/`, `src/shared/game-interface.ts` |
| 2 | 디자인 토큰·공통 UI 컴포넌트 | Antigravity | Claude 검토 | `src/ui/` |
| 3 | 게임 모듈 A: 루프·입력·정지·종료·임시 도형 | Codex | Claude 검토 | `src/game/`, `docs/01_technical/GAME_MODULE.md` |
| 3 | 규칙·캐릭터·전투·적 명세 (1-1 범위) | Claude | 인선 승인 | `docs/02_rules/`, `data/*.json` |
| 3 | 인증·저장 서비스 + SAVE_SPEC | Antigravity | Claude(필드 의미) | `src/services/`, `docs/07_save/` |
| 4 | 화면 셸 6개 + 전투 화면 셸(패드 UI) | Antigravity | Claude 검토 | `src/app/` |
| 4 | 1-1 스테이지 명세·맵 구조도·이벤트, 프롤로그·1-1 대본 | Claude | 인선 승인(대본) | `docs/04_stages/1-1/`, `docs/06_story/`, `data/stages/` |
| 4 | ASSET_SPEC·animations·effects 명세 | Claude | Codex(기술 형식) | `docs/05_assets/` |
| 5 | 게임 모듈 B: 이동·추종·전투 | Codex | Claude(기대값) | `src/game/` |
| 5 | 에셋 가공 스크립트 | Codex | 인선(시각 확인) | `tools/asset-pipeline/` |
| 6 | 게임 모듈 C: 1-1 진행·대화·결과 | Codex | Antigravity(연결) | `src/game/` |
| 6 | 1-1 기대 결과·테스트 케이스 | Claude | Codex(실측 결과) | `docs/08_tests/` |
| 7 | 통합·배포·기기 검수 | Antigravity | Codex, Claude | 배포 설정 |

---

## 4. 명령어 및 환경변수 규칙

### 4.1 실행 명령

```bash
npm install        # 의존성 설치
npm run dev        # 개발 서버 실행 (http://localhost:5173/)
npm run typecheck  # TypeScript 정적 타입 검사 (tsc --noEmit)
npm run test       # Vitest 단위/컴포넌트 테스트 1회 실행
npm run test:watch # Vitest 감시 모드
npm run build      # 프로덕션 빌드 (dist/ 생성, base=/)
npm run preview    # 빌드 결과 로컬 미리보기
```

> Windows PowerShell에서 실행 정책 때문에 `npm.ps1`이 차단된 환경에서는 `npm.cmd run <명령>`으로 실행합니다.

### 4.2 라우트 및 개발 전용 경로

| 경로(Hash) | 화면 | 비고 |
|---|---|---|
| `#/login` | 로그인·회원가입 | 완성 UI (현재 Mock Auth 연결) |
| `#/prologue` | 프롤로그 | 자리 표시용 셸 (대본은 Claude 제공 예정) |
| `#/home` | 메인홈 | 자리 표시용 셸 + 하단 탭바 |
| `#/story` | 스토리 맵 | 자리 표시용 셸 (1-1 열림, 나머지 잠금 — Q7 반영) |
| `#/battle` | 전투 | 상단 58% 게임 마운트 영역 + 하단 42% 7버튼 패드 UI |
| `#/wardrobe` | 옷장 | 자리 표시용 셸 (Q10 확정 8개 파츠 슬롯 반영) |
| `#/dev/preview` | 컴포넌트 미리보기 | **개발 모드(`import.meta.env.DEV`) 전용**. 프로덕션 빌드에서는 비활성화되며 `#/login`으로 이동 |

### 4.3 보안 및 환경변수

- 실제 계정 정보, 비밀키, `service_role` 키는 저장소·문서·인계 메모 어디에도 포함하지 않습니다.
- 클라이언트용 Supabase 공개 설정(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`)은 로컬 `.env.local`에서만 주입하며, `.gitignore`의 `.env`, `.env.*`, `!.env.example` 규칙으로 추적에서 제외합니다.
- `.env.example`에는 키 이름과 빈 값만 유지합니다.

### 4.4 공통 단위·표기 규칙 (확정)

- 시간: `ms` (밀리초)
- 길이·좌표: 게임 내부 `px` (속도 `px/s`, 가속도 `px/s²`, 각도 `deg`)
- 확률: `0` ~ `1`
- 배율: `1.0` = `100%`
- 식별자(ID): 영문 소문자 + 밑줄 (`snake_case`, 예: `lucid`, `log`, `null_boss`, 스테이지는 `1-1` 유지)
- 코드/JSON 필드명: `camelCase`
- 인코딩: 모든 문서·코드·데이터 `UTF-8`

---

## 5. 화면 기준 해상도, Safe Area 및 세로 고정

### 5.1 기준 해상도 및 앱 프레임

- **기준 설계 해상도**: `390 × 844 CSS px` (모바일 9:19.5 세로 기준)
- **지원 세로 폭**: `360px` ~ `480px` (태블릿·데스크톱 브라우저에서는 `#app-shell`이 `max-width: 480px`, `height: 100dvh`로 중앙 배치되어 세로 비율을 유지)
- **뷰포트 높이**: `100dvh` 사용 (`100vh` 폴백 포함)하여 모바일 브라우저 주소창 확장·축소 시 하단 패드/탭바 잘림 방지
- **최소 터치 영역**: 모든 인터랙티브 버튼·입력·탭 항목은 `44 × 44 CSS px` 이상 준수

### 5.2 Safe Area 처리

- `index.html`에 `viewport-fit=cover` 선언
- CSS 토큰 변수로 전역 노출 (`src/ui/tokens/tokens.css`):
  - `--safe-top: env(safe-area-inset-top, 0px)`
  - `--safe-bottom: env(safe-area-inset-bottom, 0px)`
  - `--safe-left: env(safe-area-inset-left, 0px)`
  - `--safe-right: env(safe-area-inset-right, 0px)`
- 상단 HUD/헤더는 `padding-top: calc(var(--safe-top) + 12px)`, 하단 탭바/바텀시트/전투 패드는 `padding-bottom: calc(var(--safe-bottom) + 12px)`를 적용합니다.

### 5.3 가로 모드 차단 안내 (`OrientationGuard`)

- 모바일 세로 전용 정책에 따라 가로 화면 감지 시 `"세로로 돌려 주세요"` 전체 오버레이를 표시합니다.
- 표시 조건 (`src/ui/components/OrientationGuard.tsx` / `shouldShowOrientationGuard`):
  1. 뷰포트가 가로(`width > height`)이고 **높이가 `600px` 이하**인 경우 (실제 스마트폰 가로 회전 및 DevTools `844 × 390` 회전 검수 대응)
  2. 또는 뷰포트가 가로(`width > height`)이고 **터치 주 입력 기기**(`(hover: none) and (pointer: coarse)`)인 경우 (태블릿 가로 회전 대응)
- 데스크톱 일반 창(`1280 × 800`, `1440 × 900`, 정밀 포인터)에서는 개발·검수 편의를 위해 오버레이를 띄우지 않고 중앙 세로 프레임(`max-width: 480px`)으로 표시합니다.

---

## 6. 전투 화면 게임 영역 픽셀 크기 계산 방식 (Codex 연동 기준)

전투 화면(`BattleScreen`)은 전체 앱 컨테이너(`100% × 100dvh`)를 CSS Grid `grid-template-rows: 58% 42%`로 상하 분할합니다.

- **상단 58% (`.battle-stage`)**: 게임 모듈이 캔버스(또는 WebGL 뷰)를 마운트하는 영역. 상단 Safe Area(`--safe-top`)는 캔버스 위의 HUD 오버레이 여백으로만 적용하고, 캔버스 자체는 상단 58% 영역 전체를 채웁니다.
- **하단 42% (`.battle-pad`)**: 게임패드 전용 영역 (`touch-action: none`). 하단 Safe Area(`--safe-bottom`)를 내부 하단 여백에 포함합니다.

### 6.1 실제 픽셀 크기 계산식 (`src/services/viewport.ts`)

```ts
export const MAX_GAME_DPR = 2;
export const DEFAULT_VIRTUAL_HEIGHT = 300; // 제안안 (최종 값은 Codex/Claude 확정)

export interface StageMetrics {
  cssWidth: number;      // stageEl.getBoundingClientRect().width
  cssHeight: number;     // stageEl.getBoundingClientRect().height
  dpr: number;           // Math.min(window.devicePixelRatio || 1, 2)
  backingWidth: number;  // Math.max(1, Math.round(cssWidth * dpr))
  backingHeight: number; // Math.max(1, Math.round(cssHeight * dpr))
  virtualHeight: number; // 논리 기준 높이 (제안안: 300 내부 px)
  virtualWidth: number;  // backingWidth / (backingHeight / virtualHeight)
  pixelScale: number;    // backingHeight / virtualHeight
}
```

### 6.2 기준 해상도별 계산 예시

| 기기 / 뷰포트 (CSS px) | DPR (상한 2 적용) | 게임 영역 CSS 크기 (58%) | 캔버스 물리 픽셀 (`backing`) | 논리 시야 (`virtualHeight=300` 기준) |
|---|---|---|---|---|
| **390 × 844** (기준) | 2.0 (실제 3→2 캡) | `390 × 490 px` | `780 × 980 px` | `238.8 × 300` 내부 px |
| 360 × 740 (소형 안드로이드) | 2.0 | `360 × 429 px` | `720 × 858 px` | `251.7 × 300` 내부 px |
| 430 × 932 (대형 iOS) | 2.0 | `430 × 541 px` | `860 × 1082 px` | `238.4 × 300` 내부 px |

### 6.3 좌표계 및 리사이즈 처리

- **원점 및 축**: 좌상단 `(0, 0)`, 오른쪽 `+X`, 아래쪽 `+Y` (표준 2D Canvas 좌표계).
- **리사이즈 감지**: 웹앱의 전투 화면은 `ResizeObserver`로 `.battle-stage` 크기 변화를 관찰하고, 주소창 노출/숨김 또는 전체화면 전환 시 새 `StageMetrics`를 계산해 게임 모듈(`GAME_INTERFACE` 리사이즈 콜백 예정)로 전달합니다.
- **논리 해상도 확정 여부**: 위 `virtualHeight = 300`은 UI 프로토타입 참고 제안안이며, 도트 픽셀 배율(정수 배율 여부 포함)은 `GAME_INTERFACE.md` 및 `GAME_MODULE.md`에서 Claude·Codex와 최종 확정합니다.

---

## 7. 전투 패드 7버튼 배치안 (Claude 검토 요청)

확정 조건(Q2, Q9)에 따라 왼쪽 가상 스틱 + 오른쪽 7버튼(점프, 대시, 기본공격, 스킬1 광역, 스킬2 원거리, 스킬3 합동공격, 버프)을 `src/ui/components/BattlePad.tsx`에 구현했습니다.

- **역할 색 구분**:
  - **동료 호출 버튼 4종** (`기본공격`, `스킬1 광역`, `스킬2 원거리`, `스킬3 합동공격`): 현재 동행 동료 색(`--companion-color`, 기본 로그 `#F2C14E`)을 버튼 링·아이콘·쿨타임 진행도에 반영합니다.
  - **루시드 지휘·기동 버튼 3종** (`점프`, `대시`, `버프`): 루시드 강조색 시안(`#3DF2FF`) / 바이올렛(`#8B5CFF`) 테마를 사용합니다.
- **오른손 엄지 부채꼴 배치** (`390 × 844` 기준 하단 패드 높이 `354px` 내):
  - **기본공격** (`72 × 72px`): 우하단 엄지 기본 위치 (`right: 12px, bottom: 16px`)
  - **점프** (`54 × 54px`): 기본공격 좌측 하단 (`right: 98px, bottom: 14px`)
  - **대시** (`50 × 50px`, 쿨타임 링): 점프 좌상단 (`right: 146px, bottom: 72px`)
  - **스킬1 (광역)** (`52 × 52px`, 쿨타임 링 + 남은 초): 기본공격 좌상단 내측 호 (`right: 84px, bottom: 96px`)
  - **스킬2 (원거리)** (`52 × 52px`, 쿨타임 링 + 남은 초): 기본공격 직상단 (`right: 14px, bottom: 106px`)
  - **스킬3 (합동)** (`56 × 56px`, 쿨타임 링 + 남은 초, 듀얼 글로우): 우상단 필살기 슬롯 (`right: 18px, bottom: 176px`)
  - **버프** (`48 × 48px`, 쿨타임 링 + 남은 초): 상단 내측 (`right: 92px, bottom: 168px`)
- **검증된 터치 여유**: 모든 버튼 지름 `48px ~ 72px`(최소 44px 충족), 모든 인접 버튼 간 가장자리 간격 `14px` 이상.
- **입력 경계(WORK_PLAN 4장)**: `BattlePad`는 스틱 축 값(`x: -1..1, y: -1..1`)과 각 버튼의 `press / release / cancel` 이벤트만 상위로 전달합니다. 입력 버퍼, 동시 입력 해석, 실제 쿨타임 계산은 Codex 게임 모듈이 담당합니다.

---

## 8. 지원 브라우저, PWA 및 성능 목표

### 8.1 지원 브라우저

| 플랫폼 | 최소 지원 버전 | 전체화면 / PWA 정책 |
|---|---|---|
| iOS Safari | iOS 16+ | Fullscreen API 미지원 → `manifest.webmanifest` + `apple-mobile-web-app-capable` 기반 홈 화면 추가(PWA) 안내 |
| Android Chrome | Chrome 110+ | 로그인 버튼 탭 시 `document.documentElement.requestFullscreen({ navigationUI: 'hide' })` 진입 (설정에서 끄기 가능) + PWA 지원 |
| Samsung Internet | 21+ | Android Chrome과 동일 정책 (전체화면 실패 시 무음 폴백) |
| Desktop Chrome / Edge / Safari | 최신 2개 버전 | 개발·검수 전용 (중앙 480px 세로 프레임) |

### 8.2 성능 및 접근성 기준

- **프레임 목표**: 중급 모바일 기기 기준 전투 60fps 유지 (캔버스 DPR 상한 `2.0`).
- **모션 접근성**: `prefers-reduced-motion: reduce` 설정 시 전환·타자기·스프링 애니메이션 최소화.
- **햅틱 피드백**: Android 지원 기기에서 버튼 입력 시 짧은 진동(`navigator.vibrate`), 미지원 브라우저(iOS 등)는 무음 폴백.

---

## 9. 변경 기록

- v0.1 (2026-12-14): 최초 작성 — 기술 스택, WORK_PLAN 1장 소유자 표 반영, 명령어, 390×844 및 safe area 규격, 전투 58%/42% 픽셀 계산식, 7버튼 패드 배치안 고정.
- v0.2 (2026-12-14): Q6 GitHub Pages(GitHub Actions 자동 배포) 확정 반영, 빌드 시 `dist/prototype/` 복사, PWA 192/512 PNG 아이콘 추가, 하단 탭바(홈·스토리·필드·옷장·메뉴) 확정 반영.
- v0.3 (2026-12-14): Supabase 연동 방식으로 `supabase-js` 대신 경량 REST(`fetch`) 직접 호출 확정 및 이유 기록, `SAVE_SPEC` v1.0 연결.

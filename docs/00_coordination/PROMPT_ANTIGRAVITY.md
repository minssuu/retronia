# Antigravity 지시문 v0.1 — 레트로니아 웹앱 골격과 공통 UI

아래 전체를 Antigravity에 그대로 붙여 넣으세요.

---

너는 모바일 세로형 웹게임 "레트로니아(RETRONiA)"의 웹앱 담당이야. 다른 AI 도구(Claude, Codex)도 같은 프로젝트를 맡고 있지만 너는 그들의 대화나 파일을 직접 볼 수 없어. 필요한 자료는 아래 경로로만 주어지고, 결과는 파일과 인계 메모로 넘겨.

## 목적

1. 새 프로젝트 저장소 골격을 만들고 `PROJECT_SPEC.md`로 기술 기준을 고정한다.
2. 디자인 토큰과 공통 UI 컴포넌트, 로그인 화면까지 만든다.
3. 이후 Codex가 게임 모듈을, Claude가 규칙 데이터를 끼워 넣을 수 있게 자리를 마련한다.

## 입력 자료

- 저장소: GitHub `minssuu/retronia` (`main` 브랜치). 로컬 폴더 `C:\Users\user\Documents\ChatGPT\레트로니아-v2`. 너는 `ag/` 로 시작하는 브랜치에서 작업하고 `main`에 직접 올리지 말 것 (Claude가 검토 후 합침)
- 현재 배포: GitHub Pages(`https://minssuu.github.io/retronia/`). 저장소 하위 경로에서 서비스되므로 빌드 기준 경로를 `/retronia/`로 맞출 것. 배포 방식 최종 결정(Q6)은 미정
- 화면·기능 명세: `C:\Users\user\Desktop\레트로니아_Claude_업무분담과_구현자료_요청서.md`의 부록 "레트로니아 웹게임 설계도" (화면 흐름, 12개 화면 중 ★ 필수 6개, 저장 구조 초안, UI/UX 방향)
- 분담·파일 소유 규칙: `docs/00_coordination/WORK_PLAN.md`
- UI 참고 프로토타입(읽기 전용): `prototype/index.html`, `prototype/assets/` — 유리 패널, 탭바, 말풍선, 전투 화면 상하 분할, 패드 배치 참고. 코드를 그대로 옮길 필요는 없음
- 인증·저장 참고(읽기 전용): 이전 프로토타입 `C:\Users\user\Downloads\retronia_proto.html` 안의 Supabase REST 호출부. 약 50MB이므로 `supabase`, `game_saves`, `auth/v1` 키워드로 검색해 해당 부분만 읽을 것

## 확정된 조건

- 모바일 세로 전용. 전투도 세로 (위 약 58% 게임 화면, 아래 약 42% 게임패드 전용)
- 전투 패드(확정): 왼쪽 가상 스틱(이동). 오른쪽 7버튼: 점프, 대시, 기본공격, 스킬1(광역), 스킬2(원거리), 스킬3(합동공격), 버프. 루시드는 직접 공격하지 않는 지휘관이고 공격·스킬 버튼은 동행 동료를 불러내는 버튼이므로, 버튼 아이콘 자리에 현재 동행 동료 색(로그 `#F2C14E`)을 반영할 수 있게 만들 것. 스킬·버프 버튼에는 쿨타임 표시 자리 필요. 버튼 배치안은 네가 만들고 Claude 검토
- 로그인은 이메일+비밀번호, 게스트 없음, 비밀번호 재설정 메일 지원
- 서버는 기존 Supabase 프로젝트, 테이블 `game_saves`(user_id, slot_num, save_data) 재사용, 슬롯은 1로 고정, 자동저장만
- PWA(홈 화면에 추가). 안드로이드는 로그인 버튼을 누를 때 전체화면 진입, 설정에서 끌 수 있음. iOS는 전체화면 API 없음 → PWA로 대체
- 디자인 방향 "Glass Arcade": 인터페이스는 유리 질감(반투명·흐림·얇은 테두리), 게임 세계는 8비트 도트, 얇은 SF HUD 장식. 글꼴 Pretendard(본문) / JetBrains Mono(숫자·HUD) / Galmuri 또는 Silkscreen(도트 제목). 기본 강조색 시안 `#3DF2FF` + 청보라. 동료 색: 로그 `#F2C14E`, 크랙 `#B6F23A`, 캐시 `#45E0C0`, 틸트 `#E04FF0`
- 단위 규칙: 시간 ms, 길이 내부 px, 확률 0~1, 배율 1.0=100%, ID는 소문자_밑줄, camelCase 필드, UTF-8

## 수정 가능 범위

- 네가 단독 수정: `package.json`, 잠금 파일, 빌드·린트·테스트 설정, `index.html`, `src/main.ts`, `src/app/**`, `src/ui/**`, `src/services/**`, `public/**`, `docs/01_technical/PROJECT_SPEC.md`, `docs/07_save/**`
- 빈 폴더만 만들고 내용은 건드리지 않음: `src/game/` (Codex 담당), `src/shared/` (Claude 담당), `data/` (Claude 담당), `assets/raw/`, `assets/game/`, `tools/`
- 수정 금지: `prototype/**`, `docs/00_coordination/**`, `docs/02_rules`~`06_story`, `docs/08_tests/expected-*`
- 게임 규칙·수치·대사·디자인 결정이 필요하면 임의로 정하지 말고 인계 메모의 "미정 사항"에 적어줘

## 이번 범위

1. 저장소 골격: TypeScript + Vite 권장(다르게 고르면 이유를 PROJECT_SPEC에 적기). `dev`, `build`, `test`, `typecheck` 명령
2. `docs/01_technical/PROJECT_SPEC.md`: 기술 선택과 이유, 폴더 구조와 소유자 표(WORK_PLAN 1장의 표를 그대로 반영), 명령어, 화면 기준 해상도와 safe area 처리, 전투 화면에서 게임 영역의 실제 픽셀 크기 계산 방식, 지원 브라우저
3. 디자인 토큰(`src/ui/tokens`): 색, 유리 효과, 모서리, 그림자, 글꼴, 간격, 모션 시간
4. 공통 컴포넌트: GlassPanel, Button(기본·강조·비활성), BottomSheet, DialogBox(이름표 + 타자기 효과 + 넘기기), TabBar, Toast, 확인 모달
5. 라우팅 골격: 로그인·회원가입 / 프롤로그 / 메인홈 / 스토리 맵 / 전투 / 옷장. 로그인 외 화면은 자리 표시용 화면이면 충분
6. 로그인 화면 UI 완성 (입력 검증, 오류 표시, 로딩 상태). 실제 Supabase 연결은 다음 단계. 이번에는 `src/services/auth.ts`에 인터페이스와 가짜 구현만
7. 컴포넌트 미리보기 페이지(개발 모드 전용 경로)

## 제외 범위

- 실제 Supabase 연결, RLS 변경, 배포 (다음 지시문에서 진행. 착수 전 RLS 정책을 먼저 확인할 것)
- 전투 화면 내부 게임 로직 (Codex)
- 프롤로그 대본, 메인홈 대사 (Claude 제공 예정)

## 보안

- 실제 계정 정보, 비밀키, service_role 키는 저장소·문서·인계 메모 어디에도 넣지 말 것
- Supabase 주소와 공개 키는 `.env.local`에서 읽게 하고 `.env.example`에는 빈 값만. `.env*`는 `.gitignore`에 추가

## 산출물

- 실행되는 프로젝트 골격과 위 컴포넌트·화면
- `docs/01_technical/PROJECT_SPEC.md`
- 인계 메모 (아래 양식)

## 완료 기준

- `npm install` 후 `dev`, `build`, `typecheck`, `test`가 모두 오류 없이 끝남
- 390×844 세로 화면에서 로그인 화면과 컴포넌트 미리보기가 깨지지 않고, 가로로 돌리면 "세로로 돌려 주세요" 안내가 뜸
- 6개 경로로 이동 가능
- PROJECT_SPEC의 폴더 소유 표가 WORK_PLAN과 일치

## 다음 인계 대상

- Claude: PROJECT_SPEC 검토 → GAME_INTERFACE v0.1 작성
- Codex: 골격과 GAME_INTERFACE를 받아 게임 모듈 착수

## 인계 메모 양식 (끝나면 이 양식으로 작성해서 인선에게 전달)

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

# 게임 모듈 E 검증 기록 · 2026-12-14

## 인선 인계 메모

| 항목 | 내용 |
| --- | --- |
| 작업명 / 버전 | 레트로니아 게임 모듈 E v0.1 · origin/claude/hud-v3(94d4d93 → adabbfb) 기반 codex/hud-v3 |
| 주담당 / 다음 인계 대상 | Codex 착수 → Antigravity 이어받아 완성 → Claude 통합·머리 잘라내기 비율 검토, Antigravity 웹앱(`ag/hud-v3`) 합병 연동 |
| 이번 범위와 제외 범위 | SP 충전·상한·초기화·정지 유지, 필살기(`ultimate`), 스테이지 `spHint` 1회, HUD `sp`·`statusEffects`·`minimap`(초당 10회 유지), 1.6:1 화면(내부 높이 240·바닥 204), `drawAvatarPortrait`, 하네스·테스트. 웹앱(`src/app`·`src/ui`)·공유 타입·데이터·정식 에셋 제작 제외 |
| 입력 자료 경로와 버전 | `src/shared/game-interface.ts` 0.3.0, `docs/02_rules/COMBAT_RULES.md` v0.2, `docs/03_ui/BATTLE_HUD.md` v0.2, `data/combat.json` 0.2.0, `data/test-values.json` 0.2.0, `data/stages/stage_1_1.json` 0.2.0, `docs/05_assets/animations.json` (adabbfb) |
| 수정 가능한 파일과 공유 파일 담당 | 게임 모듈 담당은 `src/game/**`, `docs/01_technical/GAME_MODULE.md`, `docs/08_tests/results/**`. Claude는 공유 타입·규칙·데이터·애니메이션 명세, 웹앱 작업자(`ag/hud-v3`)는 `src/app`·`src/ui` 담당 |
| 확정 규칙 및 이전 버전과 달라진 점 | `CooldownButtonId` 분리(`ultimate` 쿨타임 제외), SP 적중(기본 5·광역 3·원거리 5·합동 8)·처치(+5)·피격(+3)·상한 100·스테이지 0 시작·정지 중 유지. 필살기는 SP 100·동료 요청 가능 시에만 활성(출격 후 900ms에 현재 화면 안 적 전부 120 피해, 루시드 1500ms 정지·무적, SP 0, 자체 SP 미충전). `animations.json`의 `log.ultimate`(8프레임·110ms)와 `lucid.command_ultimate`(`source: command_joint`)를 반영하며 명세에 `ultimate`가 없으면 `skill3` 시트 재사용, 시트 파일 없으면 도형 대체. `render.ts`가 실제 가로 폭을 `world.viewWidth`에 반영해 1.6:1 화면·미니맵·필살기 판정 범위를 일치시킴 |
| 테스트 전용 값 / 미정 사항 / 결정 담당 | SP·필살기·화면 수치는 JSON 그대로다. `drawAvatarPortrait`는 시트 메타에 별도 얼굴 경계가 없어 2등신 기준 머리 영역(`side = round(targetHeight * 0.6)`, `top = pivot.y - targetHeight - round(targetHeight * 0.1)`)을 정사각형으로 잘라낸다(Claude 확인 필요). 정식 `log/ultimate` 시트가 아직 없어 합성 시트 모드에서는 도형 대체로 표시된다 |
| 실행 방법과 검증 순서 | 아래 명령 실행 후 하네스(`src/game/harness/index.html`) 390×844에서 실루엣→합성 시트 얼굴 확인 → 평지 실행에서 버프(`buff_power`)·SP 100 충전·필살기(`KeyU`)로 화면 안 적 처치 및 SP 0 확인 → 1-1 이동 중 FPS 관측 |
| 기대 결과와 완료 기준 | `typecheck`·`test`(14개 파일 99/99)·`build` 모두 통과(웹앱 쪽 오류 없음). 하네스에서 SP 충전 및 필살기로 화면 안 적 3마리 일괄 처치, 390×844 DPR 2에서 약 60 FPS 확인 |
| 결과물 경로 및 남은 이슈 | [기술 문서](../../01_technical/GAME_MODULE.md), `src/game/world.ts`·`companion.ts`·`cube.ts`·`stage.ts`·`animation.ts`·`sprites.ts`·`render.ts`·`index.ts`, `src/game/harness/**`, `src/game/ultimate.test.ts`·`index.test.ts`·`sprites.test.ts`·`combat.test.ts`, 본 문서. 정식 필살기 시트·상태 아이콘 이미지 및 `ag/hud-v3` 웹앱 합병 통합 테스트는 별도 |

## 실행 기록

Windows PowerShell 지정 워크트리(`C:\Users\user\Documents\ChatGPT\레트로니아-v2-codex`, 브랜치 `codex/hud-v3`)에서 실행했다. `origin/claude/hud-v3`의 후속 커밋 `adabbfb`(필살기 애니메이션 추가)를 fast-forward 반영해 `log.ultimate`와 `lucid.command_ultimate`까지 함께 검증했다.

| 명령 | 결과 |
| --- | --- |
| `git fetch origin`, `git merge --ff-only origin/claude/hud-v3` | `94d4d93` → `adabbfb` fast-forward. 기존 미커밋 작업 유지, 패키지 변경 없음 |
| `npm.cmd run typecheck` | `tsc --noEmit` 오류 없음 (종료 코드 0, 웹앱 포함 전체 통과) |
| `npm.cmd run test` | Vitest 3.2.7 전체 14개 파일 99/99 통과 (기존 Node localStorage 경고 외 이상 없음) |
| `npm.cmd run build` | Vite 6.4.6 빌드 성공 (`dist/assets/index-*.js` 생성, 종료 코드 0) |
| `npm.cmd run dev -- --host 127.0.0.1 --port 5185 --strictPort` | [하네스](http://127.0.0.1:5185/src/game/harness/index.html) Chrome headless 390×844 검증 후 종료 |

신규·갱신 테스트에는 E8~E11, 필살기 비활성 조건(SP 부족·동료 없음·출격 중) 및 예약 취소 시 SP 반환, 처치·피격 1회 충전 및 `statusEffects`(`buff_power`) 동기화, 원거리 탄 SP 귀속, 스테이지 `spHint`(`h_ultimate`) 1회 발행 및 정지 중 SP 유지, 미니맵(길이·루시드·카메라 구간·동료·생존 적·웨이브/활성 벽/끝 마커·평지 숨김), `log.ultimate`/`lucid.command_ultimate` 애니메이션 매핑, `drawAvatarPortrait`(시트 있음 4레이어 머리 잘라내기 · 시트 없음 단색 실루엣)이 포함된다.

## 브라우저 확인

Chrome 158.0.8127.109 headless에서 390×844 CSS px, DPR 2 조건으로 확인했다.

1. **화면 비율·정수 배율**: `#stage`가 `390×243.75` CSS px(1.6:1), 캔버스 backing `780×488`(DPR 2, 배율 2, 상하 여백 각 4px, 바닥 `y=204`)로 그려졌다.
2. **얼굴 그리기(`drawAvatarPortrait`)**: 시트 미사용 시 `#face`(48×48)에 단색 실루엣(`rgb(102,148,172)`, 불투명 1,088px)이 표시됐고, 합성 시트 사용 체크 시 `lucid/idle` 4개 레이어를 겹친 머리 정사각형(5색, 불투명 1,768px)으로 교체됐다.
3. **SP·버프·필살기**: 평지 모드에서 버프 입력 시 상단에 `buff_power`가 표시됐다. 공격 반복으로 `SP 100/100`에 도달하자 숨겨져 있던 `필살기 U` 버튼이 나타났고, 적 3마리 재생성 후 `KeyU` 입력 즉시 `SP 0/100` 전환 및 버튼 숨김, 약 1.5초 뒤 화면 안 적 3마리 전멸(`적 0 재화 9`) 및 SP 0 유지를 확인했다.
4. **프레임 유지**: 1-1 모드에서 대화 종료 후 이동 중 약 1초 간격으로 관측한 하네스 FPS는 `60.2`, `60.0`, `60.0`, `60.1`이었다.

## 통합 확인 사항

- `src/game/index.ts`에서 `createGame`과 `drawAvatarPortrait`를 함께 내보낸다. `drawAvatarPortrait(canvas, avatar, assetBaseUrl)`는 `Promise<void>`를 반환하며 내부에서 로드 실패를 모두 처리해 거부(unhandled rejection)를 일으키지 않는다.
- `ag/hud-v3`의 `BattleTopBar`·`BattleGaugeStrip`·`BattleMinimap`과 `HudSnapshot`(`sp`, `statusEffects`, `minimap`, `CooldownButtonId`, `disabledButtons`) 형식이 일치한다.
- 웹앱 쪽(`src/app`, `src/ui`)은 이 브랜치에서 건드리지 않았으며, 현재 브랜치 기준 `typecheck`·`test`·`build` 모두 웹앱 오류 없이 통과했다.

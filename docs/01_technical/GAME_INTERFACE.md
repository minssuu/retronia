# GAME_INTERFACE v0.1 — 웹앱 ↔ 게임 모듈 약속

작성 Claude · 2026-12-14 · 상태: 검토 대기 (Antigravity, Codex)
타입 원본: `src/shared/game-interface.ts` (이 문서와 다르면 타입 파일이 우선)

## 1. 역할 경계

| 웹앱 (Antigravity, `src/app`, `src/ui`, `src/services`) | 게임 모듈 (Codex, `src/game`) |
|---|---|
| 전투 화면 틀, 상단 게임 영역 DOM 제공 | 그 영역 안에 캔버스를 만들고 그림 |
| 스틱·7버튼 UI, 터치를 `InputCommand`로 변환 | 명령 해석(동시 입력, 버퍼, 쿨타임) |
| `data/*.json`, 에셋 경로를 읽어 `GameStartOptions`로 전달 | 받은 데이터로만 동작, 직접 fetch·저장 안 함 |
| `visibilitychange`·`blur` 감지 시 `pause()` 호출 | 같은 신호를 스스로도 감지해 정지 (둘 다 해도 안전해야 함) |
| `dialogue` 이벤트 → DialogBox로 대본 재생 → `dialogueDone()` | 대화 동안 정지, 끝나면 재개 |
| HUD 바·쿨타임 표시 (`hud` 이벤트) | 수치 계산 |
| `result` 이벤트 → 보상·진행 반영, 자동저장 | 결과 1회 발생 |
| 결과 화면, 재도전·나가기 | 재도전은 `destroy()` 후 새 인스턴스 |

## 2. 생명주기

```text
createGame(container, options)
  → (에셋 로드) → 'ready'
웹앱: start()
  ↔ pause(reason) / resume()
  → 'dialogue' ↔ dialogueDone(requestId)
  → 'result' (1회)
웹앱: destroy()
```

- `pause()`는 여러 사유가 겹칠 수 있음. 예: 대화 중에 탭을 숨겼다 돌아오면 대화 정지는 유지. `resume()`은 사용자·숨김·blur 정지를 풀고, `dialogue` 정지는 `dialogueDone()`으로만 풀림.
- 탭이 숨겨졌다 돌아와도 자동 재개하지 않음. 웹앱이 "계속하기" 버튼으로 `resume()`을 호출.
- `destroy()` 뒤에는 이벤트를 보내지 않음.

## 3. 입력

- 스틱: `{ kind: 'axis', x, y }`. 값이 바뀔 때만 보냄. 손을 떼면 `x: 0, y: 0`.
- 버튼: `press` / `release` / `cancel`. 손가락이 버튼 밖으로 나가면 `cancel`.
- 7버튼과 동작:

| 버튼 | 동작 | 행동 주체 |
|---|---|---|
| jump | 점프 (누르고 있는 시간에 따라 높이 변화) | 루시드 |
| dash | 짧은 돌진, 무적 | 루시드 |
| attack | 기본공격 | 동행 동료가 앞으로 나와 공격, 루시드는 지휘 동작 |
| skill1 | 광역 | 동행 동료 |
| skill2 | 원거리 | 동행 동료 |
| skill3 | 합동공격 | 루시드 + 동료 |
| buff | 버프 | 루시드 → 동료 |

- 공격 규칙(판정, 피해, 동료가 여럿일 때 누가 나오는지)은 `docs/02_rules`에서 정함. 모듈 A에서는 입력 수신과 쿨타임 표시까지만.
- 동행 동료가 없으면 attack·skill1~3은 `disabledButtons`에 포함.

## 4. 이벤트

| 이벤트 | 시점 | 비고 |
|---|---|---|
| `ready` | 에셋 로드 완료 | |
| `paused` / `resumed` | 상태 변화 | |
| `hud` | 값이 바뀔 때, 최대 초당 10회 | |
| `dialogue` | 스테이지 이벤트 지점 | 게임은 스스로 정지 |
| `result` | 클리어·실패·포기 | 정확히 1회, `resultId` 고유 |
| `hint` | 튜토리얼 안내 표시·숨김 | 웹앱이 해당 버튼·스틱을 강조하고 문구 표시 |
| `error` | 에셋 실패 등 | `fatal: true`면 웹앱이 종료 처리 |

## 5. 보상과 저장

- 게임은 세이브를 읽거나 쓰지 않음. 필요한 상태는 `GameStartOptions`로 받고, 변화는 `StageResult`로 돌려줌.
- 웹앱은 `resultId`를 세이브에 기록해 두고, 같은 ID가 다시 오면 무시 (네트워크 재시도·중복 호출 대비).

## 6. 좌표·표시

- 세계 좌표는 내부 px, y는 아래로 증가. 바닥선과 내부 높이는 `data/test-values.json`의 `view` (테스트 전용).
- 캐릭터 기준점은 발바닥 중앙.
- 내부 해상도 → 화면 배율 방식은 Codex가 정하고 `GAME_MODULE.md`에 기록 (도트 선명도 우선).
- 루시드는 옷장 파츠 레이어(`AvatarLoadout`)를 같은 기준점에 겹쳐 그림. 그리는 순서: 몸 → 눈 → 하의 → 상의(원피스면 원피스만) → 신발 → 머리카락 → 머리 장식 → 손 소품.

## 7. 미정 (결정 담당)

| 항목 | 담당 |
|---|---|
| 동료가 여럿일 때 버튼별 출격 동료 | Claude (규칙 명세) |
| 1-1에서 로그 합류 전 구간의 버튼 상태 | Claude (1-1 명세) |
| 보상 값 | Claude (데이터) |
| `GameDataBundle` 각 항목의 세부 형식 | Claude (03_data 명세) |

## 변경 기록

- v0.1 (2026-12-14): 최초 작성
- v0.1.1 (2026-12-14): `GameDataBundle.combat` 추가 (data/combat.json)
- v0.3.0 (2026-12-14): ButtonId에 `ultimate` 추가(쿨타임 없음, SP로 열림) → `CooldownButtonId`. HUD `sp`·`statusEffects`·`minimap` 추가. 게임이 `drawAvatarPortrait(canvas, avatar, assetBaseUrl)` 를 내보냄. 화면 배치는 docs/03_ui/BATTLE_HUD.md
- v0.2.0 (2026-12-14): `hint` 이벤트, HUD `lockedButtons`·`buff`·`currencyGained` 추가. `GameDataBundle.stage` = data/stages/<stageId>.json. 대화 대본은 웹앱이 data/story/*.json 에서 찾음
- v0.4.0 (2026-12-14): 옷장 파츠 조합 폐기. `AvatarSlot` 삭제, `AvatarLoadout` = `{ appearanceId }`. 루시드 시트는 `assets/game/lucid/<appearanceId>/<동작>/` 한 장짜리(레이어 없음). 명세 docs/03_ui/WARDROBE.md

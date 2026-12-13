# RETRONiA 게임 모듈 E · v0.1

`src/game/index.ts`의 `createGame`은 GAME_INTERFACE 0.3.0의 CreateGame을 구현하며, `drawAvatarPortrait`도 함께 내보낸다.
모듈 E는 기존 1-1 전투와 가공 시트 재생에 SP·필살기(`ultimate`), 상태 아이콘(`statusEffects`), 미니맵(`minimap`), 1.6:1 화면(내부 높이 240·바닥 204), 얼굴 그리기 함수를 추가한다.

## 구조와 선택

- **Canvas 2D**를 직접 사용한다. 캐릭터·적은 시트의 프레임을 잘라 그리고 탄과 바닥은 임시 도형으로 그린다. Canvas 하나와 DPR 상한 2로 그리기 비용을 제한한다. Phaser 장면·물리나 PixiJS 배치 기능의 추가 번들 비용을 피하고 WebGL 초기화 없이 순수 물리와 그리기 명령을 독립 테스트할 수 있다. 실제 스프라이트 수가 늘면 기기에서 다시 측정한다.
- `world.ts`는 performance.now와 DOM을 모른다. `index.ts`가 프레임·입력 변경·정지 직전까지의 실제 경과 ms를 넘긴다. 누적 시간에 해당하는 5ms 스텝(입력·피격·돌진·타격 시간의 공약수)을 모두 실행하고 requestAnimationFrame당 한 번 그린다. 느린 프레임도 순차 처리하되 대화나 클리어에 도달한 스텝에서 멈추고 남은 경과 시간은 폐기한다. 재개 시 기준 시각을 새로 잡아 정지 시간은 제외한다.
- 스틱 x에 비례한 목표 속도로 가속하고 0에서 감속한다. y는 표시만 한다. 점프는 press를 버퍼링하고 상승 중 떼면 속도를 줄인다. cancel은 예약을 폐기하고 진행 중인 상승은 짧게 끝낸다. 평지에 절벽이 없어 coyoteTimeMs는 쓰지 않는다. 로그가 동행하면 고정 길이 원형 버퍼로 지연된 좌표를 읽는다.
- `render.ts`는 CSS 크기에 최대 DPR 2를 곱해 반올림한 backing 크기를 쓴다. 배율은 max(1, floor(backing 높이 / 내부 높이))다. 남는 높이는 위아래로 나눠 배경·바닥을 연장하고 폭은 가용 영역에 맞춘다. 1.6:1 화면의 390×244 CSS px(DPR 2, 780×488)에서 2배, 가로 390 내부 px, 내부 높이 240·바닥 204이다. `render.ts`가 실제 가로 폭을 `world.viewWidth`에 반영해 카메라·미니맵·필살기 판정 범위를 일치시킨다. 월드 좌표는 소수로 유지하고 그릴 때만 정수로 맞춘다. 보간은 끈다. 루시드 발 중앙에 원점을 옮긴 뒤 몸 → 눈 → 하의·상의 또는 원피스 → 신발 → 머리카락 → 머리 장식 → 손 소품을 같은 프레임에 겹친다. 도형 대체 시 장착 파츠는 슬롯별 색 띠로 표시한다.
- `harness/`는 개발 전용이다. `mount`의 관측 콜백으로 FPS와 좌표를 표시한다. 공유 인터페이스에 디버그 이벤트를 추가하지 않는다.

## 가공 시트 재생과 얼굴 그리기

- `animation.ts`는 [animations.json](../05_assets/animations.json)을 읽는다. 게임 시각과 행동 시작 시각의 차이를 frameMs로 나눠 프레임을 선택한다. 반복 동작은 순환하고 단발 동작은 next로 넘어가거나 마지막 프레임을 유지한다. 정지 중 게임 시각은 흐르지 않는다. 그림의 hitFrame은 판정에 쓰지 않는다.
- 루시드는 피격 → 합동·필살기 지휘 → 대시 → 버프 → 지휘 → 점프 상승·하강 → 착지 → 이동·대기 순으로 검사한다. 필살기 중 루시드는 `command_ultimate`(`source: command_joint`)를 재생하며 명세에 없으면 `command_joint`를 쓴다. 로그는 120ms 지연된 추종 좌표의 변화를 보고 달리기와 점프를 선택한다. 동료는 현재 무적이므로 hit는 별도 표시 요청 경로만 제공한다.
- 로그 1·2단은 각각 attack 첫 프레임에서 시작하고, 3단 attack3는 같은 시트를 90ms 간격으로 읽는다. 필살기는 `ultimate`(8프레임·110ms)를 사용하고, 명세에 `ultimate`가 없을 때는 `skill3` 시트를 재사용한다. 시트 파일이 없으면 도형으로 대체한다. 큐브의 telegraph와 lunge도 attack 시트를 각각 100ms와 63ms 간격으로 쓴다. 경직·소멸은 hit·death, 돌진 후 회복은 idle이다.
- `sprites.ts`는 **해당 동작을 처음 그릴 때** `<assetBaseUrl>/<캐릭터>/<source 또는 동작>/sheet.json`을 요청한다. ready는 기다리지 않는다. 원본이 일부만 준비되어도 전투를 바로 시작할 수 있고 쓰지 않는 동작의 비용을 피한다. 로딩 중에는 도형을 쓰므로 네트워크가 느리면 첫 단발 동작은 도형으로 끝날 수 있다. 도착 시 현재 시각의 프레임을 다시 그리며 전투 시계는 건드리지 않는다.
- sheet.json의 layers에서 body와 avatar에 지정한 ID(예: hair_bob_black)를 찾는다. 장착한 원피스가 있으면 상·하의를 제외한다. 읽을 수 없는 파츠는 건너뛴다. 몸·메타 누락이나 크기·프레임 수 오류는 해당 시트만 도형으로 대체하고 console.debug로 기록한다. 성공과 실패 모두 인스턴스 단위로 캐시한다. 파일 교체 후 새 게임을 시작한다. destroy에서 요청을 중단하고 늦게 도착한 비트맵까지 해제한다.
- 각 레이어는 동일한 프레임 번호와 pivot을 사용한다. 화면에서 반올림한 발 좌표로 원점을 옮긴 뒤 왼쪽은 x축만 -1로 반전한다. 전체 시트 대신 한 칸만 원래 크기로 그린다. 캔버스 배율은 정수이고 이미지 보간은 꺼 둔다.
- `drawAvatarPortrait(canvas, avatar, assetBaseUrl)`는 `Promise<void>`를 반환한다. 먼저 단색 실루엣을 그린 뒤 `lucid/idle` 시트와 장착 레이어를 비동기 로드해 첫 프레임의 머리 부분을 정사각형으로 잘라 보간 없이 겹쳐 그린다. 시트가 없거나 `assetBaseUrl`이 비어 있으면 단색 실루엣을 유지한다. 같은 캔버스에 다시 호출되면 이전 요청을 중단하고 로드 후 비트맵을 즉시 해제한다.
- 웹앱은 `assetBaseUrl`에 BASE_URL 뒤 `assets/game/`을 붙인 경로를 전달한다. 배포 시 해당 URL에 실제 가공 파일을 제공해야 한다. 빈 문자열이면 네트워크 요청 없이 도형만 표시한다. 하네스의 **합성 시트 사용**은 게임을 다시 시작하면서 개발 전용 fixtures 경로를 선택한다. [모듈 E 검증 기록](../08_tests/results/module-e.md)

## 전투 흐름

- `world.ts`는 게임 시간, 루시드 이동·경직·피격, 버튼별 사용 가능 시각(`CooldownButtonId`), SP, 버프, 적 목록과 누적 재화를 소유한다. 이동 → 게임 시각 증가 → 동료 판정 → 적 갱신 순서로 진행한다. 120ms 전의 경로에서 현재 시선 뒤 36px에 동료를 놓고 카메라는 시선 앞 40px을 중심으로 잡는다.
- `companion.ts`가 follow → deploy → act → linger → return을 처리한다. 동료는 100ms 동안 전방 28px 지점으로 이동한다. 행동 종료 후 700ms 대기 중 새 명령은 즉시 시작한다. 복귀에는 200ms가 걸린다. 공격을 누르고 있으면 3단을 반복한다. 행동 종료 전 200ms 동안 수락한 예약이 자동 공격보다 우선한다. 쿨타임은 수락한 press부터 계산한다. cancel은 미실행 예약을 해제하며 필살기 예약 취소 시 소비한 SP를 되돌린다. 정지는 누르고 있는 상태를 지우고 수락한 동료 예약은 보존한다.
- 루시드는 공격 판정을 만들지 않는다. 동료가 공격 상자, 원, 첫 적에서 사라지는 탄, 합동 전방 띠, 필살기 현재 화면 전체(`camera.left~right`, 높이 `internalHeight`)로 판정한다. 명중 시 버프 배율을 적용해 개별 반올림한다. 합동(600ms)·필살기(1500ms) 행동 중에는 루시드 위치를 고정하고 피해를 무시한다.
- SP는 동료 적중(적 1마리당 기본공격 5·광역 3·원거리 5·합동 8), 적 처치(+5), 루시드 피격(+3) 시 증가하며 최대 100을 넘기지 않는다. 스테이지마다 0에서 시작하고 일시정지 중 유지된다. 필살기(`ultimate`)는 재사용 대기시간이 없으며 `ultimateReady`(동료 존재·생존·SP ≥ 100)와 동료 요청 가능 조건을 모두 만족할 때만 입력할 수 있고 그렇지 않으면 `disabledButtons`에 포함된다. 발동 시 SP 100을 소모해 0이 되며, 필살기 적중·처치는 SP를 주지 않는다.
- `cube.ts`는 충돌 검사와 적의 순찰·추적·예고·돌진·회복·경직·소멸을 담당한다. 소멸 종료 때 한 번만 World.currency에 더한다. 실패 시 지급 보상은 없다. 스테이지 웨이브와 평지 하네스가 World.spawn을 호출한다.
- `index.ts`는 시작 시 HUD를 발행하고 이후 최소 100ms 간격(최대 초당 10회)으로 변경된 스냅샷만 보낸다. 체력이 0이 되면 조작·전투를 멈추고 600ms 후 프레임 예약을 취소한 뒤 무작위 128비트 resultId와 fail 결과를 1회 보낸다. HUD는 `lockedButtons`(잠금은 `disabledButtons`에도 포함, `ultimate`는 잠금 대상 아님), `buff`(비활성 시 null), `sp`, `statusEffects`(버프 중 `buff_power`), `minimap`(길이·루시드·화면 구간·동료·생존 적·마커), `currencyGained`, `stageProgress`를 보낸다.

## 1-1 진행

- `stage.ts`는 x 오름차순의 트리거와 행동 목록을 순서대로 읽는다. 시작 위치 80에서 x=0 트리거를 즉시 처리한다. 이후 매 스텝에서 되돌아가도 처리한 지점은 반복하지 않는다. 입력받은 seenEventIds에 있는 트리거는 대화와 안내만 건너뛰며 해당 웨이브의 onClear에도 같은 조건을 적용한다. 스테이지의 `spHint`는 해당 판에서 처음 `ultimateReady`가 될 때 1회 `hint` 이벤트로 발행하고 `ultimate` 입력 또는 다음 안내·클리어 시 숨긴다.
- 루시드 이동 범위는 playerStartX부터 length까지다. 웨이브 중 오른쪽 경계는 gateX다. 카메라는 맵 양 끝을 넘지 않는다. 진행률은 현재 x / length로 마지막 전투 위치에서 클리어해도 1보다 작을 수 있다. 체력 하한은 tutorialProtection.minHp로 적용한다.
- 미니맵 마커는 각 웨이브 시작 위치(`wave`, 전멸 시 `cleared: true`), 현재 활성화된 웨이브의 막힌 벽(`gate`, 열리면 목록에서 제거), 스테이지 끝(`goal`, 클리어 시 `cleared: true`)을 반환한다. 스테이지가 없는 평지에서는 `length: 0`과 빈 마커를 보낸다.
- dialogue가 나오면 정지하고 requestId와 scriptId를 발행한다. 정확한 ID를 받은 경우에만 남은 행동을 실행한다. 사용자가 별도로 정지하거나 탭을 숨겼다면 해당 정지는 유지된다. hint는 대상 버튼 press, 0이 아닌 스틱 입력, 다음 안내 또는 클리어 때 show:false로 숨긴다. W3은 데이터 순서대로 광역 안내를 버프 안내로 바로 교체한다.
- 웨이브의 마지막 적이 소멸해 재화가 반영되면 벽을 해제하고 onClear를 실행한다. 마지막 대화가 끝나면 프레임을 중지하고 clear를 한 번만 발행한다. 결과에는 이번 판 통과 트리거 ID, joinedCompanions, 스테이지 보상과 처치 재화의 합계가 들어간다. 누적 재화는 HUD 표시용으로 결과에 다시 더하지 않는다.

## 웹앱 연결 예시

Antigravity가 전투 화면 마운트 시 호출하고 언마운트 시 dispose한다. 웹앱에서 읽은 `data/test-values.json`과 `data/combat.json`을 각각 options.data.testValues와 options.data.combat에 넣고 1-1은 options.stageId에 `stage_1_1`, options.data.stage에 `data/stages/stage_1_1.json` 내용, options.companions에 `['log']`를 전달한다. 정식 합류 전에도 전투에 로그가 필요하다. 빈 동료 목록은 지휘 입력 4개를 비활성화한다. stage를 생략하면 빈 평지에서 시작한다.

```ts
import { createGame } from '@/game'
import type { GameStartOptions, InputCommand, HudSnapshot, StageResult, HintEvent } from '@/shared/game-interface'

export function attach(stage: HTMLElement, options: GameStartOptions,
  setPaused: (paused: boolean) => void, onFatal: (message: string) => void,
  showHint: (hint: HintEvent) => void, play: (scriptId: string, done: () => void) => void,
  updateHud: (hud: HudSnapshot) => void, finish: (result: StageResult) => void) {
  const game = createGame(stage, options)
  const observer = new ResizeObserver(() => {
    const { width, height } = stage.getBoundingClientRect()
    game.resize(width, height, window.devicePixelRatio)
  })
  game.on('ready', () => game.start())
  game.on('paused', () => setPaused(true))
  game.on('resumed', () => setPaused(false))
  game.on('error', e => { if (e.fatal) onFatal(e.message) })
  game.on('hud', updateHud)
  game.on('hint', showHint)
  game.on('dialogue', ({ scriptId, requestId }) => play(scriptId, () => game.dialogueDone(requestId)))
  game.on('result', finish)
  observer.observe(stage)
  return {
    input: (command: InputCommand) => game.input(command),
    pause: () => game.pause('user'),
    resume: () => game.resume(),
    dispose() {
      observer.disconnect()
      game.destroy()
    },
  }
}
```

패드에서 데드존을 처리하고 영역 이탈 시 스틱은 양 축 0, 버튼은 cancel을 보낸다. 정지 시 패드의 포인터 상태도 지운다. 모듈 자체가 blur와 hidden을 감지하며 중복 정지는 안전하다. 화면 복귀 후 사용자가 계속을 눌러야 재개한다. 종료는 destroy, 재시작은 새 인스턴스 생성이다.

대본 재생, 안내와 잠금 UI 및 저장은 웹앱이 맡는다. [검증 기록과 인계 메모](../08_tests/results/module-c.md)에 실행법과 재클리어 관련 모듈 C의 검증 내용을 기록했다. 반복 지급 여부는 웹앱의 세이브 기록으로 판별한다.

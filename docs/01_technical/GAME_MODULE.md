# RETRONiA 게임 모듈 B · v0.1

`src/game/index.ts`의 `createGame`은 GAME_INTERFACE 0.1.1의 CreateGame을 구현한다.
모듈 B는 평지에서 루시드의 지휘, 동료 행동과 glitch_cube 전투를 검증한다. React, 네트워크, 저장소에 의존하지 않는다.

## 구조와 선택

- **Canvas 2D**를 직접 사용한다. 현재 부하는 도형 기반 캐릭터·적·탄과 바닥, 소수의 파츠다. Canvas 하나와 DPR 상한 2로 그리기 비용을 제한한다. Phaser 장면·물리나 PixiJS 배치 기능의 추가 번들 비용을 피하고 WebGL 초기화 없이 순수 물리와 그리기 명령을 독립 테스트할 수 있다. 실제 스프라이트 수가 늘면 기기에서 다시 측정한다.
- `world.ts`는 performance.now와 DOM을 모른다. `index.ts`가 프레임·입력 변경·정지 직전까지의 실제 경과 ms를 넘긴다. 누적 시간에 해당하는 5ms 스텝(입력·피격·돌진·타격 시간의 공약수)을 모두 실행하고 requestAnimationFrame당 한 번 그린다. 느린 프레임의 시간을 버리지 않는다. 재개 시 기준 시각을 새로 잡아 정지 시간은 제외한다.
- 스틱 x에 비례한 목표 속도로 가속하고 0에서 감속한다. y는 표시만 한다. 점프는 press를 버퍼링하고 상승 중 떼면 속도를 줄인다. cancel은 예약을 폐기하고 진행 중인 상승은 짧게 끝낸다. 평지에 절벽이 없어 coyoteTimeMs는 쓰지 않는다. 로그가 동행하면 고정 길이 원형 버퍼로 지연된 좌표를 읽는다.
- `render.ts`는 CSS 크기에 최대 DPR 2를 곱해 반올림한 backing 크기를 쓴다. 배율은 max(1, floor(backing 높이 / 내부 높이))다. 남는 높이는 위아래로 나눠 배경·바닥을 연장하고 폭은 가용 영역에 맞춘다. 780×979에서 3배, 가로 260 내부 px이다. 월드 좌표는 소수로 유지하고 그릴 때만 정수로 맞춘다. 보간은 끈다. 루시드 발 중앙에 원점을 옮긴 뒤 몸 → 눈 → 하의·상의 또는 원피스 → 신발 → 머리카락 → 머리 장식 → 손 소품을 같은 프레임에 겹친다. 현재 장착 파츠는 슬롯별 색 띠다.
- `harness/`는 개발 전용이다. `mount`의 관측 콜백으로 FPS와 좌표를 표시한다. 공유 인터페이스에 디버그 이벤트를 추가하지 않는다.

## 전투 흐름

- `world.ts`는 게임 시간, 루시드 이동·경직·피격, 버튼별 사용 가능 시각, 버프, 적 목록과 누적 재화를 소유한다. 이동 → 게임 시각 증가 → 동료 판정 → 적 갱신 순서로 진행한다. 120ms 전의 경로에서 현재 시선 뒤 36px에 동료를 놓고 카메라는 시선 앞 40px을 중심으로 잡는다.
- `companion.ts`가 follow → deploy → act → linger → return을 처리한다. 동료는 100ms 동안 전방 28px 지점으로 이동한다. 행동 종료 후 700ms 대기 중 새 명령은 즉시 시작한다. 복귀에는 200ms가 걸린다. 공격을 누르고 있으면 3단을 반복한다. 행동 종료 전 200ms 동안 수락한 예약이 자동 공격보다 우선한다. 쿨타임은 수락한 press부터 계산한다. cancel은 미실행 예약을 해제한다. 정지는 누르고 있는 상태를 지우고 수락한 동료 예약은 보존한다.
- 루시드는 공격 판정을 만들지 않는다. 동료가 공격 상자, 원, 첫 적에서 사라지는 탄, 합동 전방 띠로 판정한다. 명중 시 버프 배율을 적용해 개별 반올림한다. 합동 행동 중 600ms는 루시드 위치를 고정하고 피해를 무시한다.
- `cube.ts`는 충돌 검사와 적의 순찰·추적·예고·돌진·회복·경직·소멸을 담당한다. 소멸 종료 때 한 번만 World.currency에 더한다. 실패 시 지급 보상은 없다. 적 배치는 하네스에서만 World.spawn으로 수행한다.
- `index.ts`는 시작 시 HUD를 발행하고 이후 최소 100ms 간격으로 변경된 스냅샷만 보낸다. 체력이 0이 되면 조작·전투를 멈추고 600ms 후 프레임 예약을 취소한 뒤 무작위 128비트 resultId와 fail 결과를 1회 보낸다. 버프 시간과 획득 재화는 현재 공유 타입에 필드가 없어 하네스가 월드에서 읽는다.

## 웹앱 연결 예시

Antigravity가 전투 화면 마운트 시 호출하고 언마운트 시 dispose한다. 웹앱에서 읽은 `data/test-values.json`과 `data/combat.json`을 각각 options.data.testValues와 options.data.combat에 넣고 로그 표시가 필요하면 companions에 `'log'`를 넣는다.

```ts
import { createGame } from '@/game'
import type { GameStartOptions, InputCommand, HudSnapshot, StageResult } from '@/shared/game-interface'

export function attach(stage: HTMLElement, options: GameStartOptions,
  setPaused: (paused: boolean) => void, onFatal: (message: string) => void,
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

스테이지 배치·대화·클리어 결과는 모듈 C에서 다룬다. [검증 기록과 인계 메모](../08_tests/results/module-b.md)에 하네스 실행법과 임시 판단을 기록했다.

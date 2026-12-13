# RETRONiA 게임 모듈 A · v0.1

`src/game/index.ts`의 `createGame`은 GAME_INTERFACE 0.1.0의 CreateGame을 구현한다.
모듈 A는 평지 이동과 점프 검증용이다. React, 네트워크, 저장소에 의존하지 않는다.

## 구조와 선택

- **Canvas 2D**를 직접 사용한다. 현재 부하는 사각형 두 개와 바닥, 소수의 파츠다. Canvas 하나와 DPR 상한 2로 그리기 비용을 제한한다. Phaser 장면·물리나 PixiJS 배치 기능의 추가 번들 비용을 피하고 WebGL 초기화 없이 순수 물리와 그리기 명령을 독립 테스트할 수 있다. 실제 스프라이트 수가 늘면 기기에서 다시 측정한다.
- `world.ts`는 performance.now와 DOM을 모른다. `index.ts`가 프레임·입력 변경·정지 직전까지의 실제 경과 ms를 넘긴다. 누적 시간에 해당하는 1/120초 스텝을 모두 실행하고 requestAnimationFrame당 한 번 그린다. 느린 프레임의 시간을 버리지 않는다. 재개 시 기준 시각을 새로 잡아 정지 시간은 제외한다.
- 스틱 x에 비례한 목표 속도로 가속하고 0에서 감속한다. y는 표시만 한다. 점프는 press를 버퍼링하고 상승 중 떼면 속도를 줄인다. cancel은 예약을 폐기하고 진행 중인 상승은 짧게 끝낸다. 평지에 절벽이 없어 coyoteTimeMs는 쓰지 않는다. 로그가 동행하면 고정 길이 원형 버퍼로 지연된 좌표를 읽는다.
- `render.ts`는 CSS 크기에 최대 DPR 2를 곱해 반올림한 backing 크기를 쓴다. 배율은 max(1, floor(backing 높이 / 내부 높이))다. 남는 높이는 위아래로 나눠 배경·바닥을 연장하고 폭은 가용 영역에 맞춘다. 780×979에서 3배, 가로 260 내부 px이다. 월드 좌표는 소수로 유지하고 그릴 때만 정수로 맞춘다. 보간은 끈다. 루시드 발 중앙에 원점을 옮긴 뒤 몸 → 눈 → 하의·상의 또는 원피스 → 신발 → 머리카락 → 머리 장식 → 손 소품을 같은 프레임에 겹친다. 현재 장착 파츠는 슬롯별 색 띠다.
- `harness/`는 개발 전용이다. `mount`의 관측 콜백으로 FPS와 좌표를 표시한다. 공유 인터페이스에 디버그 이벤트를 추가하지 않는다.

## 웹앱 연결 예시

Antigravity가 전투 화면 마운트 시 호출하고 언마운트 시 dispose한다. options.data.testValues에 웹앱이 읽은 `data/test-values.json`을 넣고 로그 표시가 필요하면 companions에 `'log'`를 넣는다.

```ts
import { createGame } from '@/game'
import type { GameStartOptions, InputCommand } from '@/shared/game-interface'

export function attach(stage: HTMLElement, options: GameStartOptions,
  setPaused: (paused: boolean) => void, onFatal: (message: string) => void) {
  const game = createGame(stage, options)
  const observer = new ResizeObserver(() => {
    const { width, height } = stage.getBoundingClientRect()
    game.resize(width, height, window.devicePixelRatio)
  })
  game.on('ready', () => game.start())
  game.on('paused', () => setPaused(true))
  game.on('resumed', () => setPaused(false))
  game.on('error', e => { if (e.fatal) onFatal(e.message) })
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

이번 작업 지시를 우선해 대시·공격·스킬·버프는 입력만 받는다. 쿨타임·HUD·전투·대화 요청 및 ID 검증·스테이지 결과는 후속 범위다. 임시 추종과 카메라 가정, 검증 방법은 [테스트 기록과 인계 메모](../08_tests/results/module-a.md)에 있다.

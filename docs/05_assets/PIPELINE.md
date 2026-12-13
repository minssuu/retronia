# 나노바나나 캐릭터 시트 가공 v0.1

## 인선이 할 일

**1.** 저장소의 `assets/raw/` 안에 캐릭터별 폴더를 만들고 PNG 원본을 넣으세요. 아래는 루시드 대기와 로그 달리기 예시입니다. 몸만 먼저 넣어도 됩니다.

```text
assets/raw/
  lucid/
    lucid_idle_sheet_v1.png
    lucid_eyes_black_idle_v1.png
    lucid_onepiece_white_idle_v1.png
    lucid_shoes_basic_idle_v1.png
    lucid_hair_bob_black_idle_v1.png
  log/
    log_run_sheet_v1.png
```

**2.** 저장소 맨 위 폴더에서 PowerShell을 열고 다음 한 줄을 실행하세요.

```powershell
python tools/asset-pipeline/build.py
```

**3.** `assets/game/lucid/idle/preview.png`를 열어 보세요. 각 칸의 발이 민트색 선에 닿고, 눈·옷·신발·머리카락이 몸에 맞는지 확인하세요. 개별 파츠는 `eyes_black.preview.png`처럼 이름 끝이 `.preview.png`인 파일에서 따로 볼 수 있습니다. 수정할 때는 원본을 새 버전으로 넣고 같은 명령을 다시 실행하세요.

![합성 테스트용 루시드 4칸 정렬 예시](../08_tests/results/asset-pipeline-demo/lucid/idle/preview.png)

위 그림은 동작별 정렬 검사용 합성 도형입니다. 정식 캐릭터 원화는 아직 없습니다.

## 파일 이름과 그림 규격

| 구분 | 규칙 |
| --- | --- |
| 몸 또는 한 장짜리 캐릭터 | `캐릭터_동작_sheet_v번호.png` |
| 루시드 파츠 | `lucid_슬롯_파츠이름_동작_v번호.png` |
| 슬롯 | `eyes` 눈, `bottom` 하의, `top` 상의, `onepiece` 원피스, `shoes` 신발, `hair` 머리카락, `headAccessory` 머리 장식, `handProp` 손 소품 |
| 동작 예시 | `idle`, `run`, `jump_up`, `jump_down`, `land`, `dash`, `command`. 같은 동작은 몸과 파츠의 철자를 맞추세요 |
| 크기 | 한 칸 512×512px, 가로 한 줄. 대기 4칸은 2048×512, 달리기 6칸은 3072×512 |
| 배경·방향 | 단색 마젠타 #FF00FF, 오른쪽을 보는 자세. 그림자·경계선·숫자 없이 그리세요 |
| 기준점 | 발바닥 중앙은 칸의 가로 중앙, 위에서 약 94% 지점. 몸과 파츠가 같은 칸 위치·포즈·개수여야 합니다 |

같은 동작이나 같은 파츠에 여러 버전이 있으면 번호가 가장 큰 것을 고릅니다. 예를 들어 v10이 v2보다 우선합니다. 몸과 파츠의 버전은 각각 고르므로 몸을 바꿨다면 모든 파츠의 위치를 다시 확인하세요. 같은 슬롯에 여러 파츠가 있으면 합성 미리보기는 파일 이름순 첫 파츠를 사용합니다. 원피스가 있으면 상·하의를 덮어 그리지 않고 원피스만 사용합니다. 각 파츠 파일과 개별 미리보기는 모두 생성합니다.

## 결과 확인과 문제 해결

| 확인할 파일 | 용도 |
| --- | --- |
| `body.png`, `eyes_black.png` 등 | 투명 배경의 게임용 레이어. 한 장짜리 로그도 body.png에 저장 |
| `composite.png` | 몸과 파츠를 합친 실제 크기의 투명 시트 |
| `preview.png` | 3배 확대, 칸·중심·발 기준선 표시 |
| `sheet.json` | 동작, 칸 수·가로·세로, 기준점, 축소 비율, 선택한 원본과 레이어 목록 |
| `alignment.json` | 칸별 원본 발 위치와 이동량, 가공 후 기준점 오차 |

- **마젠타 테두리가 남으면** `python tools/asset-pipeline/build.py --tolerance 36`을 시도하세요. 기본 24이며 0은 정확한 마젠타만 지웁니다. RGB 각 채널이 모두 허용 범위 안이면 투명해집니다. 값을 높이면 그림 속 분홍색도 사라질 수 있습니다.
- **칸 수 오류가 나오면** 폭이 512의 배수인지, 높이가 512인지, 파츠와 몸의 칸 수가 같은지 확인하세요. 빈 몸 칸은 오류로 알립니다. 어떤 칸에서 보이지 않는 파츠는 그 칸을 마젠타로 비워 두면 됩니다.
- **발이 어긋나면** `alignment.json`의 `beforePx`는 원본에서 기준보다 오른쪽·아래로 얼마나 벗어났는지, `afterPx`는 최종 시트 오차를 나타냅니다. 둘 다 [가로, 세로] 순서입니다. 가공 후 [0, 0]이어도 발 아래 잡점이나 소품이 있으면 그 부분을 발로 인식할 수 있습니다. 원본을 확인하세요.
- **파츠가 어긋나면** 원본 파츠가 몸의 같은 위치에 그려졌는지 확인하세요. 몸의 이동량을 파츠에 그대로 적용하므로 원본 포즈 차이는 남습니다. 점프도 각 칸의 발을 기준선에 맞춥니다. 화면 속 점프 높이는 게임에서 조절합니다.
- **Python이나 PIL을 찾지 못하면** Python 3.10 이상 환경을 준비하고 `python -m pip install "Pillow>=10"`을 한 번 실행하세요. 검증한 Windows 환경에는 이미 설치돼 있었습니다.

## 개발·검수 참고

- 원본은 읽기만 합니다. 다시 실행하면 같은 경로의 결과를 덮어씁니다. 이전 버전에서 빠진 파일은 자동 삭제하지 않으므로 현재 사용 파일은 sheet.json의 layers에서 확인하세요.
- `--raw 폴더`, `--out 폴더`, `--cell 512`, `--height 72`를 지정할 수 있습니다. 한 번에 같은 칸 크기의 캐릭터 시트만 처리하세요. 배경·타일·중심 기준 이펙트는 이번 대상에서 제외됩니다.
- 몸의 마지막 불투명 행 양 끝의 중점과 그 행 바로 아래 경계를 발로 봅니다. 기준은 (256, 481)입니다. 한 동작에서 가장 키가 큰 몸을 72px로 맞추고 전 칸에 같은 비율로 최근접 이웃 변환을 적용합니다. 파츠와 여백을 포함한 칸 크기는 동작마다 달라질 수 있습니다. 렌더러에서는 sheet.json의 frameWidth, frameHeight, pivot을 사용하세요.
- alignment.json의 offsetPx는 원본 기준 보정량입니다. 얇은 발끝이 축소 중 사라지면 몸에서 다시 측정한 samplingShiftPx를 모든 레이어에 동일하게 더합니다. 이때 콘솔에 검수 안내가 표시됩니다.
- 테스트는 `python -B tools/asset-pipeline/test_pipeline.py -v`, 예시 재생성은 `python -B tools/asset-pipeline/test_pipeline.py --demo`로 실행합니다. 둘 다 임시 원본을 사용합니다. [검증 기록과 인계 메모](../08_tests/results/asset-pipeline.md)

# 에셋 가공 파이프라인 v0.1 검증 · 2026-12-14

## 인선 인계 메모

| 항목 | 내용 |
| --- | --- |
| 작업명 / 버전 | 나노바나나 캐릭터 원본 → 게임용 시트 파이프라인 v0.1, origin/main 8f8a28a 기반 codex/asset-pipeline |
| 주담당 / 다음 인계 대상 | Codex → 인선 원본 배치·시각 검수, Claude 규격 검토 |
| 이번 범위와 제외 범위 | 캐릭터 한 줄 PNG의 키잉·분할·정렬·최근접 축소·레이어 합성·검수. 배경·타일·이펙트·게임 렌더러 연결·원화 수정 제외 |
| 입력 자료 경로와 버전 | docs/00_coordination/NANOBANANA_REQUESTS.md v0.3, data/test-values.json 0.1.0 표시 높이 참고. 실원본 없이 임시 합성 이미지로 검증 |
| 수정 가능한 파일과 공유 파일 담당 | Codex는 tools/asset-pipeline/**, docs/05_assets/PIPELINE.md, docs/08_tests/results/**. assets/raw는 인선, 패키지·빌드는 Antigravity. 공유 파일 변경 없음 |
| 확정 규칙 및 이전 버전과 달라진 점 | 최초 구현. 512×512 가로 1줄, #FF00FF 키잉, 발바닥 중앙 94%, 동작별 몸 기준으로 전 파츠의 보정량 공유 |
| 테스트 전용 값 / 미정 사항 / 결정 담당 | 목표 72px, 키잉 허용 오차 24는 변경 가능. 원본 도착 후 인선이 색 번짐·파츠 모양과 손보정 필요 여부를 확인하고 Claude와 보정 담당을 정함 |
| 실행 방법과 검증 순서 | 원본을 assets/raw/캐릭터/에 넣고 저장소 루트에서 `python tools/asset-pipeline/build.py` 실행. preview.png와 개별 파츠 미리보기, alignment.json 순서로 확인 |
| 기대 결과와 완료 기준 | 합성 루시드 4칸의 가공 후 오차 전부 [0, 0], 잔여 마젠타·번짐 0픽셀, 파츠 정렬과 합성 일치. 로그 2칸에서도 오차 0. 테스트 6/6 통과 |
| 결과물 경로 및 남은 이슈 | [사용 설명서](../../05_assets/PIPELINE.md), tools/asset-pipeline/build.py 및 test_pipeline.py, 아래 합성 결과. 실제 원본 품질은 미검증. npm 패키지나 스크립트 추가 요청 없음 |

## 실행 기록

Windows PowerShell, Python 3.13.17, Pillow 13.0.0 환경이다.

| 실행한 명령 | 결과 |
| --- | --- |
| `git fetch origin`, `git checkout -b codex/asset-pipeline origin/main` | 지정된 워크트리에서 8f8a28a 기준 분기 |
| `npm.cmd ci` | 기존 의존성 163개 설치. 기존 감사 경고 중간 1건·치명적 2건. 잠금 파일 변경 없음 |
| `python -X utf8 -B tools/asset-pipeline/test_pipeline.py -v` | 6개 통과. 임시 경로를 --raw와 --out으로 전달해 실제 build.py 명령 실행 |
| `python -X utf8 -B tools/asset-pipeline/test_pipeline.py --demo` | 아래 결과 11개 생성. 기본 assets/raw와 assets/game에 합성 파일을 쓰지 않음 |
| `npm.cmd run typecheck`, `npm.cmd run test`, `npm.cmd run build` | 통과, Vitest 9개 파일 59/59 통과, Vite 빌드 성공. 기존 앱 테스트에서 Node localStorage 실험 기능 경고 |

## 합성 결과

[몸 시트](asset-pipeline-demo/lucid/idle/body.png) · [합성 시트](asset-pipeline-demo/lucid/idle/composite.png) · [프레임 메타](asset-pipeline-demo/lucid/idle/sheet.json) · [정렬 보고](asset-pipeline-demo/lucid/idle/alignment.json)

![동일 자세를 의도적으로 어긋나게 배치한 합성 시트의 정렬 결과](asset-pipeline-demo/lucid/idle/preview.png)

| 칸 | 원본 발 위치 | 정렬 전 오차(원본 px) | 최종 오차(게임 px) |
| --- | --- | --- | --- |
| 1 | 238, 490 | −18, +9 | 0, 0 |
| 2 | 269, 459 | +13, −22 | 0, 0 |
| 3 | 280, 497 | +24, +16 | 0, 0 |
| 4 | 249, 476 | −7, −5 | 0, 0 |

- 2048×512 원본을 4칸으로 나눴다. 몸 높이 432 → 72px, 여백을 포함한 칸 88×87, 기준점 (44, 82), 출력 시트 352×87이다. 확대 미리보기에서 발과 기준선이 일치함을 확인했다.
- 몸·눈·원피스·머리카락 각각의 4프레임 픽셀이 동일했다. 눈 경계와 합성된 눈·의상·머리카락의 색 위치도 확인했다. #FF00FF와 #F10FEF 잔여 픽셀은 0이며 허용 오차 0에서는 번짐 색이 유지됐다.
- 로그의 435px 몸을 72px로 축소할 때 한 칸의 1px 발끝이 사라져 세로 1px 추가 보정이 적용됐다. 최종 두 칸 모두 오차가 0이었다.
- 잘못된 셀 크기, 몸과 파츠의 칸 수 불일치, 빈 몸 칸의 오류 처리와 여러 단어 동작명, v2·v10 숫자 버전 선택을 검증했다.

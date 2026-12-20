# 상점·선물 아이콘 보충 요청서 (쿼터 소진 3종)

- 작성: Antigravity · 2026-12-20
- 현황: 총 16개 아이콘 중 **13개는 나노바나나로 생성 및 128×128 RGBA 투명 정리 완료**(`assets/ui/shop/`). 나머지 **3개**는 5시간 쿼터 소진(HTTP 429 `RESOURCE_EXHAUSTED`)으로 임시 도트(32×32→128×128)를 배치해 두었으며, 쿼터 복구 후 또는 외부 나노바나나로 아래 3종만 동일 화풍으로 교체하면 완성된다.
- 공통 기준 (기존 `assets/ui/shop/g_coffee.png` 기준):
  - 정사각형 1:1, 128×128 도트 감각, **투명 배경**(체커보드 무늬 금지, 글자·바닥·그림자·테두리 없음)
  - 1픽셀 짙은 차콜 외곽선, 선명한 픽셀 명암, 사방 ~12% 여백

## 교체 대상 3종

### 1. `g_plush` — 고양이 인형
- 저장 경로: 원본 `assets/ui/shop/incoming/g_plush.png`, 정리본 `assets/ui/shop/g_plush.png`
- 프롬프트:
  > Retro cyber-arcade pixel-art game item icon matching `g_coffee.png`: an adorable soft sitting plush gray cat toy with pointed ears, pastel pink inner ears and tiny pink nose, soft light-gray belly patch, and curled tail. Crisp 1-pixel dark charcoal outline, vibrant pixel shading, centered 1:1 with ~12% padding, transparent background, no text, no shadow, no floor, no frame, no checkerboard.

### 2. `g_whetstone` — 숫돌 세트
- 저장 경로: 원본 `assets/ui/shop/incoming/g_whetstone.png`, 정리본 `assets/ui/shop/g_whetstone.png`
- 프롬프트:
  > Retro cyber-arcade pixel-art game item icon matching `g_coffee.png`: a rectangular slate-gray sharpening whetstone block mounted on a warm wooden base, paired with a neatly folded off-white cloth and a tiny glass amber oil bottle beside it. Crisp 1-pixel dark charcoal outline, vibrant pixel shading, centered 1:1 with ~12% padding, transparent background, no text, no shadow, no floor, no frame, no checkerboard.

### 3. `shieldChip` — 방어 칩 (전투 보급)
- 저장 경로: 원본 `assets/ui/shop/incoming/shieldChip.png`, 정리본 `assets/ui/shop/shieldChip.png`
- 프롬프트:
  > Retro cyber-arcade pixel-art game item icon matching `overclockAmpule.png` and `g_coffee.png`: a sleek glowing cyan-and-steel futuristic microchip shaped like a hexagonal energy shield module with golden circuit pins around the edge and a bright cyan hex barrier emblem in the center. Crisp 1-pixel dark charcoal outline, vibrant pixel shading, centered 1:1 with ~12% padding, transparent background, no text, no shadow, no floor, no frame, no checkerboard.

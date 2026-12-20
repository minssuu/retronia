# 레트로니아 저장 규격서 (SAVE_SPEC) v2.0

2026-12-14 · 작성 Antigravity(웹앱 담당) · 검토: Claude(조율 총괄)

이 문서는 Supabase `game_saves` 테이블(슬롯 1 고정)에 저장되는 단일 JSON 세이브(`save_data`)의 구조, 자동저장 시점, 보상 중복·재클리어 반영 규칙, 다중 기기 충돌 처리(LWW), 실패 재시도 정책을 고정합니다.

- JSON Schema: `docs/07_save/save-schema.json`
- 예시 데이터: `docs/07_save/save-example.json`
- 대시보드 점검표: `docs/07_save/SUPABASE_CHECKLIST.md`

---

## 1. 데이터베이스 저장 방식

| 항목 | 규격 |
|---|---|
| 테이블 | `public.game_saves` |
| 주요 컬럼 | `user_id` (`uuid`), `slot_num` (`integer`, **항상 `1` 고정**), `save_data` (`jsonb`), `updated_at` (`timestamptz`) |
| 유니크 제약 | `game_saves_user_id_slot_num_key` (`UNIQUE (user_id, slot_num)`) |
| RLS 정책 | 활성화(`ALL`, `USING (auth.uid() = user_id)`, `WITH CHECK (auth.uid() = user_id)`) |
| 클라이언트 호출 | PostgREST `GET` / `POST ?on_conflict=user_id,slot_num` (`Prefer: resolution=merge-duplicates,return=representation`) |
| 권한 오류 처리 | Data API 권한 누락(HTTP 401/403/404) 시 응답 코드를 포함한 안내 메시지를 표시하고 대기열 보관 |

> **보안 원칙**: 클라이언트는 `VITE_SUPABASE_URL`과 공개 `VITE_SUPABASE_ANON_KEY`만 사용하며, 모든 쓰기·읽기는 로그인한 유저의 Bearer JWT(`auth.uid()`)로 수행합니다. `service_role` 키는 절대 사용하지 않습니다.

---

## 2. `save_data` JSON 구조 (v2)

모든 필드는 `camelCase`, 시간은 ISO 8601 UTC 문자열(`updatedAt`) 또는 `ms`, ID는 `snake_case`, 인코딩은 `UTF-8`을 따릅니다.

| 최상위 키 | 확정 필드 | 타입·기본값 | 의미 |
|---|---|---|---|
| `version` | `version` | `2` (integer) | 세이브 스키마 버전 (v1 파츠 조합 → v2 외형 택1 이전 기준) |
| `profile` | `realName` | `string \| null` (`null`) | 프롤로그/설정에서 입력한 본명 (완성형 한글 1~6자) |
| `profile` | `prologueSeen` | `boolean` (`false`) | 프롤로그 완료 여부 (`false`면 로그인 직후 `/prologue` 이동) |
| `flags` | `trueEndingUnlocked` | `boolean` (`false`) | 진엔딩 본명 검열(`■■■`) 해제 플래그 |
| `settings` | `fullscreen` | `boolean` (`true`) | 안드로이드 로그인 시 전체화면 진입 여부 |
| `settings` | `sound` | `boolean` (`true`) | 사운드 켜기/끄기 (추후 사운드 도입 시 연결) |
| `story` | `clearedStages` | `string[]` (`[]`) | 최초 클리어한 스테이지 ID 목록 (예: `["stage_1_1"]`) |
| `story` | `seenEventIds` | `string[]` (`[]`) | 이미 본 튜토리얼·스토리 이벤트 ID 목록 |
| `story` | `appliedResultIds` | `string[]` (`[]`) | 이미 보상 반영이 끝난 `resultId` 최근 **최대 50개** (중복 차단) |
| `story` | `endings` | `string[]` (`[]`) | 도달한 엔딩 ID 목록 |
| `party` | `joined` | `CompanionId[]` (`[]`) | 합류한 동료 ID 목록 (1-1 클리어 시 `'log'` 추가) |
| `party` | `featuredCompanion` | `CompanionId \| null` (`null`) | 메인홈 대표 동료 ID |
| `affection` | `{ [companionId]: number }` | `{}` (`0~100`) | 동료별 호감도 |
| `skills` | `ap` | `number` (`0`) | 보유 스킬 포인트(AP) |
| `skills` | `equipped` | `Record<string, string[]>` (`{}`) | 캐릭터별 장착 스킬 슬롯 |
| `skills` | `tree` | `Record<string, Record<string, number>>` (`{}`) | 캐릭터별 스킬트리 투자 단계 |
| `wallet` | `currency` | `number` (`0`) | 보유 화폐 |
| `inventory` | `{ [itemId]: number }` | `{ healPack: 0 }` | 보유 아이템 ID별 수량 (`healPack`, `shieldChip`, `overclockAmpule`, 선물 `g_*`) |
| `giftLog` | `{ [companionId]: { day, count, tried } }` | `{}` | 동료별 하루 선물 횟수(기기 자정 `YYYY-MM-DD`, 최대 3회) 및 선물 수첩 기록(`tried`) |
| `marriage` | `{ [companionId]: { at } }` | `{}` | 동료별 결혼 기록 (`at`: ISO 8601 시각). 결혼반지 1회 제한 및 홈 `wedding` 일러스트 해금 |
| `homeIllust` | `{ [companionId]: 1 \| 2 \| 3 \| 4 \| "wedding" }` | `{}` | 동료별 메인홈 일러스트 선택 단계 |
| `wardrobe` | `appearanceId` | `string` (`"lucid_01"`) | 선택한 루시드 완성 외형 ID (`data/appearances.json`의 `lucid_01`~`lucid_05`) |
| `homes` | `{ [companionId]: { furniture } }` | `{}` | 동료별 마이홈 가구 배치 |
| `updatedAt` | `updatedAt` | `string` (ISO 8601) | 마지막 저장 시각 (다중 기기 LWW 비교 기준) |

### 신규 계정 기본값 및 버전 변환 (v1 → v2)

- 로그인 직후 서버(`slot_num = 1`)에 행이 없으면 `createDefaultSaveData()`로 기본 세이브(`version: 2`, `wardrobe: { appearanceId: "lucid_01" }`)를 생성하고 즉시 1회 저장합니다.
- `migrateSaveData(raw)`는 누락된 키를 기본값으로 보완하며, 기존 v1 파츠 조합 세이브(`wardrobe.owned` / `wardrobe.equipped` / `wardrobe.presets`)나 `data/appearances.json`에 없는 `appearanceId`는 모두 `wardrobe: { appearanceId: "lucid_01" }` 및 `version: 2`로 안전하게 이전합니다.

---

## 3. 자동저장 시점

별도의 수동 저장 버튼은 두지 않으며, 아래 시점에 즉시 자동저장을 요청합니다.

1. **신규 로그인 시 기본 세이브가 없을 때** (초기 행 생성)
2. **프롤로그 본명 입력 확정 직후** (`profile.realName`)
3. **프롤로그 완료 직후** (`profile.prologueSeen = true`)
4. **전투 `result` 이벤트 반영 직후** (`story`, `wallet`, `skills`, `affection`, `party`, `inventory`)
5. **설정 변경 직후** (본명 변경 `profile.realName`, 전체화면 토글 `settings.fullscreen`)
6. **옷장 외형 변경 직후** (`wardrobe.appearanceId`)
7. **상점 구매 / 홈 선물 주기 직후** (`wallet`, `inventory`, `affection`, `giftLog`)
8. *(후속 화면 연동 예정)* 마이홈 이탈, 자유 필드 귀환, AP 분배

---

## 4. 전투 `result` 보상 반영 및 중복·재클리어 규칙

`docs/04_stages/1-1/spec.md` 5장의 결정을 그대로 적용합니다 (`applyStageResultToSave`).

1. **중복 차단 (`resultId`)**: `result.resultId`가 `story.appliedResultIds`에 이미 있으면 **아무것도 변경하지 않고 무시**합니다.
2. **이력 기록**: `appliedResultIds` 끝에 `result.resultId`를 추가하고, 최근 **50개**만 유지합니다. `result.seenEventIds`는 중복 제거 후 `story.seenEventIds`에 합칩니다.
3. **클리어 이외(`fail` / `quit`)**: 보상·클리어 목록·동료 합류는 반영하지 않습니다.
4. **첫 클리어 (`!clearedStages.includes(result.stageId)`)**:
   - `story.clearedStages`에 `result.stageId` 추가
   - `wallet.currency += result.rewards.currency` (스테이지 기본 보상 + 처치 재화 전체)
   - `skills.ap += result.rewards.ap`
   - `affection[companionId] = clamp(0, 100, 기존 + 증가량)`
   - `result.rewards.itemIds` 각 항목을 `inventory[id] += 1`
   - `result.joinedCompanions`를 `party.joined`에 중복 없이 추가 (대표 동료가 비어 있으면 첫 합류 동료를 자동 설정)
5. **재클리어 (`clearedStages.includes(result.stageId)`)**:
   - 스테이지 기본 보상(`stage.rewards`: 재화·AP·호감도·아이템)은 제외하고, **처치 재화만** 반영합니다.
   - `처치 재화 = Math.max(0, result.rewards.currency - stage.rewards.currency)`
   - AP·호감도·아이템·동료 합류는 추가하지 않습니다.

---

## 5. 다중 기기 충돌 처리 (Last-Write-Wins) 및 실패 재시도 정책

### 5.1 `updatedAt` 기반 충돌 처리

1. 저장을 서버에 올리기 직전, 서버의 현재 `game_saves`(`slot_num = 1`) 행을 조회해 `server.updatedAt`을 확인합니다.
2. 서버의 `updatedAt`이 이 기기가 마지막으로 동기화한 `lastSyncedUpdatedAt`보다 **최신**이면:
   - 내 로컬 스냅샷으로 서버를 덮어쓰지 않습니다.
   - 서버의 `save_data`를 새 기준점으로 받아 온 뒤, 대기열에 있는 변경 함수(`mutator`)를 그 위에 다시 적용합니다 (`appliedResultIds`가 있어 보상 중복 적용 없음).
   - 새 `updatedAt`을 기록해 서버에 저장하고, 로컬 상태도 합쳐진 최신본으로 갱신합니다.
3. 서버가 최신이 아니면(같거나 비어 있으면) 현재 변경본을 그대로 `upsert` 합니다.

### 5.2 저장 실패 대기열 및 재시도

- 네트워크 단절, 일시적 5xx, 권한 오류 등으로 저장이 실패하면 변경 함수(`mutator`)를 대기열에서 제거하지 않고 유지합니다.
- **지수 백오프**(`1s → 2s → 4s → 8s → 16s → 최대 30s`)로 자동 재시도합니다.
- 브라우저 `online` 이벤트(네트워크 복귀)가 발생하면 대기 시간을 기다리지 않고 **즉시 재시도**합니다.
- 실패 중에는 화면 상단에 작은 저장 상태 배지(`저장 대기 중 · 다시 시도` 등)를 표시하고, 수동 재시도 버튼을 제공합니다.

---

## 6. 환경변수 및 모의 서비스 폴백

- `VITE_SUPABASE_URL`과 `VITE_SUPABASE_ANON_KEY`가 모두 설정된 경우에만 실제 `SupabaseAuthService` / `SupabaseSaveService`가 활성화됩니다.
- 둘 중 하나라도 비어 있으면(로컬 `.env.local` 미설정 등) 자동으로 `FakeAuthService` / `LocalSaveService`(`localStorage`)가 선택되어 오프라인·로컬 개발과 테스트가 그대로 동작합니다.

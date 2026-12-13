# Supabase 대시보드 사전 점검표 (인선 확인용)

2026-12-14 · 작성 Antigravity · 확인 담당: 인선 (결과는 Claude·Antigravity에게 공유)

실제 로그인과 자동저장 코드를 연결하기 전에, 기존 Supabase 프로젝트의 **보안(내 세이브만 읽고 쓰기)**과 **이메일 로그인·비밀번호 찾기 주소**가 안전하게 설정되어 있는지 확인하는 점검표입니다.

> **보안 주의 (꼭 지켜 주세요)**
> - 점검 결과를 알려 주실 때 **비밀번호, API 키(`anon` / `service_role`), 실제 유저 이메일**은 화면 캡처나 글에 절대 넣지 마세요.
> - 아래 1~6번을 차례대로 보고, 맨 아래 **「점검 결과 회신 양식」**에 `정상 / 수정함 / 확인 필요`만 적어 주시면 됩니다.

---

## 시작하기 전에: Supabase 프로젝트 열기

1. 웹 브라우저에서 [Supabase 대시보드](https://supabase.com/dashboard)에 로그인합니다.
2. 이전 프로토타입에서 쓰던 **레트로니아 Supabase 프로젝트**를 클릭해 들어갑니다.
3. 화면 왼쪽 세로 메뉴에서 **Table Editor**, **SQL Editor**, **Authentication** 세 곳을 사용합니다.

---

## 1. `game_saves` 테이블 보안(RLS)이 켜져 있는지 확인

> **RLS(행 단위 보안)가 뭔가요?**
> 게임 세이브가 모두 같은 표(`game_saves`)에 저장되는데, RLS가 꺼져 있으면 다른 사람이 내 세이브를 훔쳐보거나 덮어쓸 수 있습니다. 반드시 **켜져 있어야(Enabled)** 안전합니다.

### 어디를 눌러서 무엇을 보면 되나요?

1. 왼쪽 메뉴에서 **Table Editor**(표 모양 아이콘)를 누릅니다.
2. 테이블 목록에서 **`game_saves`**를 누릅니다.
3. 표 위쪽 오른쪽(또는 왼쪽 테이블 이름 옆)에 **`RLS enabled`**(초록색/일반 배지) 또는 **`RLS disabled`**(빨간색/노란색 경고 배지)가 표시되는지 확인합니다.
   - **정상**: `RLS enabled` (또는 `Edit RLS policies` / `Add RLS policy` 버튼만 보임)
   - **이상**: 빨간색/노란색으로 `RLS disabled` 경고가 보임

### 이상할 때 고치는 방법

1. 경고 배지(`RLS disabled`)를 누르거나, 왼쪽 메뉴 **Authentication → Policies**로 이동해 `game_saves` 테이블 오른쪽의 **Enable RLS** 버튼을 누릅니다.
2. 팝업에서 확인을 누르면 즉시 켜집니다.
3. *(중요)* RLS를 켜면 규칙(정책)이 없을 때 아무도 저장을 못 하므로, 바로 아래 **2번**까지 꼭 확인해 주세요.

---

## 2. 내 세이브만 읽고 쓸 수 있는지(SELECT / INSERT / UPDATE 정책) 확인

> **무엇을 확인하나요?**
> 로그인한 사람(`auth.uid()`)과 세이브 주인(`user_id`)이 같을 때만 **읽기(SELECT), 새로 저장(INSERT), 덮어쓰기(UPDATE)**가 허용되어야 합니다. `DELETE`(삭제)는 자동저장만 쓰므로 없어도 괜찮고, 있더라도 `auth.uid() = user_id`여야 합니다.

### 어디를 눌러서 무엇을 보면 되나요?

**방법 A — 화면에서 눈으로 보기**
1. 왼쪽 메뉴 **Authentication → Policies**를 누릅니다.
2. `game_saves` 항목 아래에 있는 정책(Policy) 목록을 봅니다.
3. **SELECT**, **INSERT**, **UPDATE** 각각에 정책이 있고, 조건식에 `auth.uid() = user_id` (또는 `(select auth.uid()) = user_id`)가 들어 있는지 확인합니다.

**방법 B — SQL로 한 번에 정확히 확인하기 (추천)**
1. 왼쪽 메뉴 **SQL Editor**를 누르고 **New query**를 누릅니다.
2. 아래 SQL을 그대로 복사해 붙여 넣고 오른쪽 아래 **Run** 버튼을 누릅니다. (읽기만 하는 안전한 조회 명령입니다.)

```sql
-- 1) game_saves 테이블에 RLS가 켜져 있는지 확인 (rowsecurity가 true여야 정상)
SELECT relname AS table_name, relrowsecurity AS rls_enabled
FROM pg_class
WHERE relname = 'game_saves';

-- 2) 현재 걸려 있는 보안 정책 목록 확인
SELECT policyname, cmd, qual AS using_expr, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'game_saves'
ORDER BY cmd, policyname;
```

- **정상 기준**:
  - 첫 번째 결과: `rls_enabled = true`
  - 두 번째 결과: `SELECT`, `INSERT`, `UPDATE` 각각에 대해 `using_expr` 또는 `with_check`에 `auth.uid() = user_id` 조건이 있음 (또는 `ALL` 정책 1개로 `using_expr`과 `with_check` 모두 `auth.uid() = user_id` 설정)
- **이상 기준**:
  - 결과가 비어 있거나, 조건이 `true`로만 되어 있어 누구나 남의 세이브를 볼 수 있는 상태

### 이상할 때 고치는 방법

- 조건이 `true`로 열린 위험한 정책이 있다면, **Authentication → Policies**에서 해당 정책 오른쪽 점 세 개(`⋮`) → **Delete**로 먼저 삭제합니다.
- 그다음 **SQL Editor**에서 아래 SQL을 실행해 안전한 정책 3개(읽기·추가·수정)를 만듭니다.

```sql
ALTER TABLE public.game_saves ENABLE ROW LEVEL SECURITY;

-- 본인 세이브만 읽기
CREATE POLICY "game_saves_select_own"
ON public.game_saves
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- 본인 세이브만 새로 만들기
CREATE POLICY "game_saves_insert_own"
ON public.game_saves
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

-- 본인 세이브만 수정하기
CREATE POLICY "game_saves_update_own"
ON public.game_saves
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);
```

> 만약 `user_id` 컬럼 타입이 `uuid`가 아니라 `text`라서 타입 오류(`operator does not exist: text = uuid`)가 나면, `auth.uid() = user_id` 대신 `auth.uid()::text = user_id`로 바꿔야 합니다. 오류가 나면 메시지 내용을 그대로 Claude/Antigravity에게 알려 주세요.

---

## 3. 슬롯 1 고정 저장을 위한 중복 방지(유니크 제약) 확인

> **왜 필요한가요?**
> 레트로니아는 계정당 세이브 1개(`slot_num = 1` 고정)만 자동저장합니다. `(user_id, slot_num)` 조합이 중복되지 않게 데이터베이스가 막아 주어야, 자동저장할 때 새 줄이 계속 쌓이지 않고 **항상 같은 1줄을 안전하게 덮어쓰기(upsert)** 할 수 있습니다.

### 어디를 눌러서 무엇을 보면 되나요?

1. 왼쪽 메뉴 **SQL Editor → New query**를 엽니다.
2. 아래 확인용 SQL을 붙여 넣고 **Run**을 누릅니다.

```sql
-- 1) game_saves 컬럼 구조 확인
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'game_saves'
ORDER BY ordinal_position;

-- 2) (user_id, slot_num) 유니크 제약 또는 기본키(PK)가 있는지 확인
SELECT conname AS constraint_name,
       contype AS type, -- p = Primary Key, u = Unique
       pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.game_saves'::regclass
  AND contype IN ('p', 'u');
```

- **정상 기준**:
  - `definition`에 `PRIMARY KEY (user_id, slot_num)` 또는 `UNIQUE (user_id, slot_num)` (순서가 `(slot_num, user_id)`여도 정상)이 포함되어 있음.
  - 컬럼 목록에 `user_id`, `slot_num`, `save_data`가 존재함.
- **이상 기준**:
  - `(user_id, slot_num)`에 대한 `PRIMARY KEY`나 `UNIQUE` 제약이 목록에 없음.

### 이상할 때 고치는 방법

1. 먼저 기존 데이터에 같은 `(user_id, slot_num)`이 중복으로 들어 있지 않은지 확인합니다.

```sql
SELECT user_id, slot_num, COUNT(*) AS row_count
FROM public.game_saves
GROUP BY user_id, slot_num
HAVING COUNT(*) > 1;
```

2. 위 조회 결과가 **0건(비어 있음)**이면 아래 SQL로 유니크 제약을 추가합니다.

```sql
ALTER TABLE public.game_saves
ADD CONSTRAINT game_saves_user_slot_unique UNIQUE (user_id, slot_num);
```

3. 만약 중복 행이 1건 이상 나왔다면, 데이터를 함부로 지우지 말고 "중복 행 있음"이라고 회신해 주세요 (Antigravity가 최신 행만 남기는 안전한 정리 SQL을 안내해 드립니다).

---

## 4. 로그인·비밀번호 재설정 돌아올 주소(Site URL · Redirect URLs) 확인

> **왜 필요한가요?**
> 비밀번호 재설정 메일이나 이메일 인증 링크를 눌렀을 때, Supabase가 **등록해 둔 게임 주소로만** 사용자를 돌려보냅니다. 주소가 빠져 있으면 링크를 눌러도 게임으로 돌아오지 못하고 오류가 납니다.

### 어디를 눌러서 무엇을 보면 되나요?

1. 왼쪽 메뉴 **Authentication → URL Configuration**을 누릅니다.
2. 위쪽 **Site URL** 칸과 아래쪽 **Redirect URLs** 목록을 확인합니다.

- **정상 기준**:
  - **Site URL**:
    `https://minssuu.github.io/retronia/`
  - **Redirect URLs** 목록에 아래 주소들이 모두 들어 있음:
    - `https://minssuu.github.io/retronia/`
    - `https://minssuu.github.io/retronia/**`
    - `http://localhost:5173/retronia/`
    - `http://localhost:5173/retronia/**`

### 이상할 때 고치는 방법

1. **Site URL** 칸에 `https://minssuu.github.io/retronia/` 를 입력하고 **Save**를 누릅니다.
2. **Redirect URLs**에서 **Add URL** 버튼을 눌러 위에 빠진 주소들을 하나씩 추가한 뒤 **Save**를 누릅니다.
3. *(참고)* 기존 프로토타입 때 등록해 둔 다른 주소가 있다면 당장 지우지 않아도 되지만, 새 주소 4개는 꼭 추가해 주세요.

---

## 5. 이메일 확인(Confirm email) 켜짐 여부 확인

> **이메일 확인이 뭔가요?**
> 회원가입 직후 가입한 메일함으로 "인증 링크"를 보내고, 그 링크를 눌러야 로그인할 수 있게 하는 설정입니다.
> - **켜져 있으면(ON)**: 실제 존재하는 이메일만 가입 가능(보안↑), 테스트할 때도 메일함을 열어 확인 버튼을 눌러야 함.
> - **꺼져 있으면(OFF)**: 가입 즉시 바로 로그인·프롤로그 진입 가능(편의↑), 대신 오타 이메일로도 가입됨.

### 어디를 눌러서 무엇을 보면 되나요?

1. 왼쪽 메뉴 **Authentication → Providers** (또는 **Sign In / Providers**)를 누릅니다.
2. 목록에서 **Email**을 눌러 펼칩니다.
3. **Confirm email** 스위치가 **켜짐(ON)**인지 **꺼짐(OFF)**인지 확인합니다.

### 이상할 때 고치는 방법

- **첫 빌드 테스트·출시 정책에 맞춰** 결정하면 됩니다.
  - 바로 가입 후 끊김 없이 프롤로그로 넘어가고 싶다면 **OFF**
  - 가짜 이메일 가입을 막고 인증 메일을 받게 하려면 **ON**
- 현재 **ON인지 OFF인지**만 기록해 회신해 주세요 (Antigravity가 로그인·회원가입 안내 문구를 그 설정에 맞게 맞춥니다).

---

## 6. 비밀번호 재설정 메일 템플릿 확인

> **무엇을 확인하나요?**
> 사용자가 "비밀번호 찾기"를 눌렀을 때 받는 메일의 내용과 이동 링크(`{{ .ConfirmationURL }}`)가 깨지지 않고 잘 들어 있는지 확인합니다.

### 어디를 눌러서 무엇을 보면 되나요?

1. 왼쪽 메뉴 **Authentication → Email Templates**를 누릅니다.
2. 위쪽 탭에서 **Reset Password**를 누릅니다.
3. 아래 두 가지를 확인합니다.
   - **Subject**(메일 제목): 알아보기 쉬운 제목인지 (예: `[레트로니아] 비밀번호 재설정 안내`)
   - **Message Body**(본문): 링크 코드 **`{{ .ConfirmationURL }}`**가 그대로 들어 있는지

### 이상할 때 고치는 방법

- `{{ .ConfirmationURL }}`이 빠져 있거나 영어 기본 문구를 한국어로 바꾸고 싶다면, 아래 예시를 본문에 넣고 **Save**를 누릅니다.

```html
<h2>레트로니아 비밀번호 재설정</h2>
<p>아래 버튼을 눌러 새 비밀번호를 설정해 주세요.</p>
<p><a href="{{ .ConfirmationURL }}">비밀번호 재설정하기</a></p>
<p>본인이 요청하지 않으셨다면 이 메일을 무시하셔도 됩니다.</p>
```

> **주의**: `{{ .ConfirmationURL }}` 글자는 철자나 중괄호를 바꾸지 말고 그대로 두셔야 링크가 동작합니다.

---

## 점검 결과 회신 양식 (복사해서 채워 주세요)

점검이 끝나면 아래 양식만 채워서 전달해 주세요. (키·비밀번호·이메일 주소 제외)

```text
[Supabase 점검 결과 — 2026-12-14]
1. game_saves RLS 켜짐 여부: [ 정상(켜짐) / 수정함 / 확인 필요 ]
2. SELECT·INSERT·UPDATE auth.uid()=user_id 정책: [ 정상 / 수정함 / 확인 필요 ]
   - user_id 컬럼 타입(알 수 있으면): [ uuid / text / 모름 ]
3. (user_id, slot_num) 유니크 제약: [ 정상 / 추가함 / 중복 행 있어 보류 ]
4. Site URL & Redirect URLs 4개 등록: [ 완료 / 확인 필요 ]
5. Confirm email 현재 상태: [ ON / OFF ] (원하는 방향: [ ON 유지 / OFF 유지 / 변경 희망 ])
6. Reset Password 메일 템플릿 ({{ .ConfirmationURL }} 포함): [ 정상 / 한국어로 수정함 ]
특이사항(오류 메시지 등): 없음
```

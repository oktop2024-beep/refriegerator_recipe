# PRD 3단계: 사용자 프로필 및 레시피 저장 (Supabase)

## 1. 개요
사용자 프로필(계정)을 도입해 추천받은 레시피를 저장하고, 나중에 다시 볼 수 있게 한다. 알레르기·식단 선호를 프로필에 저장해 2단계 옵션의 기본값으로 사용한다.

**인증 정보와 레시피의 저장소는 Supabase를 사용한다** (인증: Supabase Auth, 데이터: Supabase Postgres).

| 항목 | 값 |
|---|---|
| 프로젝트 | Vibe Coding |
| Project ref | `wkzranowbdztfhmzkwya` |
| 리전 / DB | ap-south-1 / Postgres 17 |

## 2. 목표 / 비목표
**목표**
- 회원가입·로그인·로그아웃 (Supabase Auth)
- 프로필 설정(닉네임, 식단 선호·알레르기, 기본 인원수)
- 레시피 저장 / 저장 목록 조회 / 상세 보기 / 삭제
- 프로필 선호가 2단계 옵션 기본값으로 자동 적용

**비목표**
- 소셜 로그인, 레시피 공유·댓글, 결제, 냉장고 재료 이력 관리(추후 확장)

## 3. 사용자 시나리오
1. 비로그인 사용자도 1·2단계를 그대로 사용할 수 있다.
2. 레시피 상세에서 "저장"을 누르면 로그인/가입 화면이 나타나고, 완료 후 해당 레시피가 저장된다.
3. 헤더의 프로필 메뉴에서 "내 프로필", "저장한 레시피", "로그아웃"을 선택한다.
4. 저장한 레시피 목록에서 검색·정렬하고 상세를 열거나 삭제한다.
5. 프로필에서 알레르기를 설정하면 이후 추천에 자동 반영된다.

## 4. 기능 요구사항
### 4.1 인증 (Supabase Auth)
- 이메일 + 비밀번호 가입/로그인. 비밀번호 최소 8자(Supabase Auth 설정에서 지정).
- 비밀번호 해시·저장은 Supabase Auth(`auth.users`)가 담당한다. 앱 테이블에 비밀번호를 저장하지 않는다.
- 이메일 확인(Confirm email)은 현재 프로젝트에서 켜져 있다(2026-12-10 확인). 따라서 가입 후 "메일함을 확인하세요" 화면과 확인 링크 처리(redirect URL 등록)가 필요하다.
- 세션: 백엔드가 Supabase 세션(access/refresh token)을 `httpOnly + Secure + SameSite` 쿠키로 관리하고, 만료 시 refresh한다.
- 로그아웃, 비밀번호 변경. (재설정 메일은 선택 사항)

### 4.2 프로필
| 필드 | 설명 |
|---|---|
| 닉네임 | 2~20자 |
| 알레르기·제외 재료 | 태그 입력 |
| 식단 선호 | 채식, 글루텐 프리 등 프리셋 |
| 기본 인원수 | 1~6 |
- 가입 시 프로필 행을 생성한다(첫 로그인 때 upsert).
- 프로필 저장 시 2단계 옵션 패널의 기본값으로 로드된다.
- 계정 삭제: 확인 절차 후 서버에서 Auth Admin API로 사용자를 삭제하며, 프로필·저장 레시피는 `on delete cascade`로 함께 삭제된다.

### 4.3 레시피 저장
- 2단계 레시피 객체를 그대로 저장한다(`title, summary, servings, cook_time_min, difficulty, ingredients_have, ingredients_need, steps, tips`).
- 추가 메타: `id`, `user_id`, `created_at`, 생성 당시 재료 목록, 메모, 즐겨찾기 여부.
- 중복 저장 방지(동일 사용자·제목·재료 조합은 "이미 저장됨").
- 사용자당 최대 200개.

### 4.4 저장 목록 화면
- 카드 그리드: 제목, 조리시간, 난이도, 저장일, 즐겨찾기 아이콘.
- 검색(제목·재료), 정렬(최신순/즐겨찾기), 즐겨찾기 필터.
- 상세 보기: 2단계 상세 + 메모 편집 + 삭제(확인 대화상자).

## 5. 데이터 모델 (Supabase Postgres)
사용자 계정은 Supabase의 `auth.users`를 사용하고, 앱 테이블은 `public` 스키마에 둔다. 스키마 변경은 마이그레이션으로 관리한다.

```sql
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text check (char_length(nickname) between 2 and 20),
  allergies text[] not null default '{}',
  diet_tags text[] not null default '{}',
  default_servings int not null default 2 check (default_servings between 1 and 6),
  updated_at timestamptz not null default now()
);

create table public.saved_recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  recipe_json jsonb not null,
  source_ingredients text[] not null default '{}',
  dedupe_key text not null,          -- 서버가 만든 제목+재료 조합 해시
  memo text,
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create index on public.saved_recipes (user_id, created_at desc);

-- 새 테이블은 Data API에 자동 노출되지 않을 수 있으므로 권한을 명시한다. anon에는 부여하지 않는다.
grant select, insert, update, delete on public.profiles, public.saved_recipes to authenticated;

alter table public.profiles enable row level security;
alter table public.saved_recipes enable row level security;

create policy "own profile" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "own recipes" on public.saved_recipes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
```

- 사용자당 200개 한도는 서버에서 검사한다(동시 요청까지 막으려면 DB 트리거 추가).
- 프로젝트에 기존 `public.todos` 테이블이 있으나 이 서비스와 무관하며 변경하지 않는다.

## 6. 아키텍처와 환경변수
브라우저 → Express 백엔드 → Supabase / OpenRouter. 브라우저는 Supabase 키를 직접 갖지 않는다.

| 변수 | 용도 | 상태 |
|---|---|---|
| `SUPABASE_URL` | 프로젝트 API URL | `.env`에 있음 |
| `SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`) | 가입·로그인, 사용자 데이터 접근 | `.env`에 있음 |
| `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret_…` 값) | 계정 삭제 등 관리자 작업 전용 | `.env`에 있음 |

- 프로필·레시피의 조회/쓰기는 **publishable key + 로그인 사용자의 access token**으로 호출해 RLS가 적용되게 한다.
- secret key는 RLS를 우회하므로 계정 삭제 같은 관리자 작업에만 쓰고, 클라이언트·로그·저장소에 노출하지 않는다.
- 요청마다 사용자별 Supabase 클라이언트를 만들어 세션이 사용자 간에 섞이지 않게 한다.
- 패키지: `@supabase/supabase-js` (버전 고정, lockfile 커밋).

## 7. API
| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | /api/auth/signup | 가입 |
| POST | /api/auth/login | 로그인 |
| POST | /api/auth/logout | 로그아웃 |
| GET/PUT | /api/profile | 프로필 조회/수정 |
| DELETE | /api/account | 계정 삭제 |
| GET | /api/recipes/saved | 저장 목록(검색·정렬 쿼리) |
| POST | /api/recipes/saved | 저장 |
| PATCH | /api/recipes/saved/:id | 메모·즐겨찾기 수정 |
| DELETE | /api/recipes/saved/:id | 삭제 |

- 프로필·저장 API는 인증 필수. 서버는 토큰을 Supabase Auth로 검증하고, 소유권은 RLS가 강제한다(타인의 id는 404).

## 8. 보안·개인정보
- OpenRouter 키와 Supabase secret key는 서버에만 존재.
- 로그인 시도 제한, CSRF 방어, 입력 검증, 출력 이스케이프(XSS).
- 냉장고 사진은 저장하지 않는다(재료 텍스트만 저장). 개인정보 안내에 명시.
- 수집 항목 최소화, 계정 삭제 시 완전 삭제.
- 알레르기 정보는 로그에 남기지 않고, "AI 추천이므로 알레르기 재료는 직접 확인하세요" 고지를 표시한다.

## 9. 오류 처리
| 상황 | 처리 |
|---|---|
| 중복 이메일 가입 | 안내 (Confirm email이 켜진 경우 Supabase가 존재 여부를 숨기므로 "메일함을 확인하세요"로 통일) |
| 로그인 실패 | 이메일/비밀번호 중 무엇이 틀렸는지 구분하지 않음 |
| 세션 만료 | refresh 실패 시 로그인 유도, 저장하려던 레시피는 임시 보관 후 저장 |
| 저장 한도 초과 / 중복 | 안내 |
| Supabase 접속 실패(프로젝트 일시중지 포함) | 안내 + 재시도. 1·2단계는 계속 사용 가능 |

## 10. 수용 기준
- [ ] 가입 → 로그인 → 로그아웃이 동작하고 사용자가 Supabase `auth.users`에 생성된다.
- [ ] 비로그인 상태에서도 1·2단계가 정상 동작한다.
- [ ] 저장한 레시피가 Supabase에 기록되고 새로고침·재로그인 후에도 유지된다.
- [ ] 검색·정렬·즐겨찾기·메모·삭제가 동작한다.
- [ ] 프로필의 알레르기·인원수가 2단계 옵션 기본값에 반영된다.
- [ ] 사용자 A의 토큰으로 사용자 B의 데이터를 읽기/쓰기할 수 없다(RLS 테스트).
- [ ] Supabase security advisor에 경고가 없다.
- [ ] 계정 삭제 시 관련 데이터가 모두 삭제된다.
- [ ] 클라이언트 번들·네트워크 응답 어디에도 secret key와 OpenRouter 키가 없다.

## 11. 접속 확인 결과 (2026-12-10)
| 확인 항목 | 결과 |
|---|---|
| 프로젝트 상태 | `ACTIVE_HEALTHY` |
| `.env`의 `SUPABASE_URL`과 프로젝트 ref 일치 | 일치 |
| Auth health | HTTP 200 |
| Auth Admin API (secret key) | HTTP 200, 첫 페이지 조회 결과 사용자 없음 |
| Data API | 응답 정상 (`saved_recipes` 테이블은 아직 없음 → 404 `PGRST205`, 예상된 결과) |

## 12. 향후 확장 (이번 범위 아님)
소셜 로그인, 레시피 공유 링크, 장보기 목록 자동 생성, 재료 이력·유통기한 알림.

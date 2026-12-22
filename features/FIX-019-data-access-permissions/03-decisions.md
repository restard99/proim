# FIX-019 개발 결정사항

## 서버 액션 권한: `hasMenuAccess(href)` / `assertMenuAccess(href)`
- `lib/auth/menu-access.ts`에 추가. 페이지 가드와 **같은 데이터**(`BUSINESS_MENU_ITEMS`의 `check` + `user_menu_grants`)로 판정해서, 화면과 데이터의 기준이 어긋나지 않게 한다.
- `status !== 'approved'`이면 항상 거부한다. proxy는 `/pending` 경로로 보낸 요청을 통과시키므로, 서버 액션을 그 경로로 호출하면 미승인 계정도 실행할 수 있기 때문이다.
- 출금조회처럼 `grantable: false`인 메뉴는 개인 부여가 있어도 거부한다.
- 결과 타입에 실패를 담을 수 있는 액션(엑셀 내보내기, 손익 등 `null`/빈 배열을 돌려주던 것)은 같은 형태로 거부하고, 그렇지 않은 조회 액션은 `assertMenuAccess`로 예외를 던진다(화면은 기존 오류 처리로 "조회 중 오류"를 표시).

## DB: 승인 여부는 `my_tenant_id()` 한 곳에서
- 정책 대부분이 `tenant_id = my_tenant_id()`를 쓰므로, 이 함수가 승인된 계정에만 값을 돌려주게 바꾸면 정책을 하나하나 고치지 않고 일괄로 승인 전 계정을 막을 수 있다.
- 그 결과 승인 전 계정은 profiles도 읽지 못한다. 이것은 의도한 것이다 — `daily_reports_leader_select`처럼 `my_tenant_id()` 없이 "profiles에서 내 팀/역할 확인"만 하는 정책이 있어서, 승인 전 계정이 자기 행을 볼 수 있으면 그 확인이 통과된다.
- 승인 대기 화면에는 본인 이름·팀·직급·상태가 필요하므로, 그 4개만 돌려주는 SECURITY DEFINER RPC `my_profile()`을 둔다. proxy와 로그인 액션은 "프로필 없음 = 미승인"으로 이미 처리하고 있어 수정이 필요 없다.
- `is_tenant_admin()`도 승인된 관리자만 인정한다.

## DB: 개인 부여는 `has_menu_grant(href)` 함수로
- SECURITY DEFINER로 `user_menu_grants`를 확인한다(본인 + 승인된 테넌트). 각 조회 정책에 `OR public.has_menu_grant('/메뉴경로')`만 추가해서 기존 팀 규칙은 그대로 둔다.
- 섬들채 원시 매출 정책은 서브쿼리가 `g.tenant_id = tenant_id`로 자기 자신과 비교하고 있어(항상 참) 같은 의미의 `has_menu_grant()`로 바꿨다.
- 쓰기 정책은 바꾸지 않는다(FEAT-012 범위: 메뉴 "보기"만 부여).

## 적용 순서
- `migration.sql`을 먼저 적용하고 코드를 배포한다. 반대 순서여도 승인 대기 화면이 잠깐 로그인 화면으로 넘어가는 정도라 위험은 없다(현재 승인 대기 계정 0명).
- 스크립트 전체가 한 트랜잭션이라 중간 실패 시 아무것도 바뀌지 않는다.

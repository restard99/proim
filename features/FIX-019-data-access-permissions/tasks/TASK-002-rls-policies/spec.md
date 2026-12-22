# TASK-002: DB 정책 수정 (가입 권한상승 · 미승인 차단 · 개인 부여 반영)

## 목적
DB 조회·가입 정책을 승인 여부와 개인별 메뉴 부여 기준에 맞춘다.

## 작업 범위
- 수정할 파일: `features/FIX-019-data-access-permissions/migration.sql`(신규), `lib/supabase/schema.sql`, `app/pending/page.tsx`

## 완료 기준
- [ ] 가입 요청으로 admin/approved 프로필을 만들 수 없음
- [ ] 미승인 계정은 업무 테이블·profiles·스토리지 파일을 읽을 수 없고, `my_profile()`로 본인 상태만 확인 가능
- [ ] 개인 부여받은 메뉴의 테이블을 읽을 수 있음
- [ ] 기존 사용자(관리자·팀원) 동작은 그대로

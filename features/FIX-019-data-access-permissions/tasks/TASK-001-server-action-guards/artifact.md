# TASK-001: 서버 액션 권한 검사 — 아티팩트

## 상태: 완료

## 수정 내용
`hasMenuAccess(href)`/`assertMenuAccess(href)`를 추가해 페이지 가드와 같은 기준(팀 규칙 OR 개인 부여, 승인된 계정만)으로 서버 액션 권한을 확인한다. Y-ERP를 조회하는 액션 전부와 손익·주간업무보고 액션에 적용했고, 손익·주간업무보고는 팀만 보던 검사를 개인 부여까지 인정하도록 바꿨다.

## 수정된 파일
- `lib/auth/menu-access.ts`: `hasMenuAccess`, `assertMenuAccess` 추가
- `app/actions/sales.ts`, `sales-targets.ts`: `/sales` 권한 검사
- `app/actions/collections.ts`: `/collections` 권한 검사
- `app/actions/disbursements.ts`: `/disbursements`(관리자 전용) 권한 검사
- `app/actions/inventory.ts`: `/inventory` 권한 검사
- `app/actions/production-output.ts`: 로그인 확인 → `/production-logs` 권한 검사
- `app/actions/production-requests.ts`: 원부자재 현황 조회에 `/production-requests` 권한 검사
- `app/actions/executive-pl.ts`, `executive-pl-business-unit.ts`: 팀 검사 → `/executive/pl` 권한 검사
- `app/actions/executive-report.ts`: 팀 검사 → `/executive/report` 권한 검사, 코멘트 조회에 개인 부여 인정

## 완료 기준 확인
- [x] 생산팀 팀원: 매출·출금·재고 → "권한이 없습니다" (Y-ERP 조회 전 차단)
- [x] 영업팀 팀원: 매출 조회 → Y-ERP 조회 단계까지 진행 (검증 환경은 Y-ERP 미연결)
- [x] 전략기획실 + 손익 개인부여: 손익 조회 → Y-ERP 조회 단계까지 진행, 부여 없는 생산팀은 `null`
- [x] 타입검사·린트·프로덕션 빌드 통과 (사본에서 실행)

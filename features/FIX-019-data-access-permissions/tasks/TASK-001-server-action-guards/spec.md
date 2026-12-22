# TASK-001: 서버 액션 권한 검사

## 목적
데이터를 돌려주는 서버 액션이 페이지 가드와 같은 기준으로 권한을 다시 확인하게 한다.

## 작업 범위
- 수정할 파일: `lib/auth/menu-access.ts`, `app/actions/{sales,sales-targets,collections,disbursements,inventory,production-output,production-requests,executive-pl,executive-pl-business-unit,executive-report}.ts`

## 완료 기준
- [ ] 생산팀 팀원이 매출·출금·재고 서버 액션을 호출하면 거부됨
- [ ] 영업팀 팀원의 매출 조회는 그대로 동작
- [ ] 손익자료를 개인 부여받은 사람은 손익 조회가 동작
- [ ] 타입검사·린트·빌드 통과

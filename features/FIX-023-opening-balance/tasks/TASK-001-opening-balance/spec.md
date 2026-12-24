# TASK-001: 이월 잔액 반영

## 목적
기초잔액에 전년도 이월 잔액을 더한다.

## 작업 범위
- 수정할 파일: `lib/yerp/collections.ts`, `lib/yerp/disbursements.ts`, `lib/yerp/opening-balance.ts`

## 완료 기준
- [x] 목록, 원장, 엑셀의 기말잔액이 거래처별로 같다
- [x] 조회 시작일을 바꿔도 같은 종료일의 기말잔액이 같다

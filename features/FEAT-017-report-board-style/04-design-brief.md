# FEAT-017 디자인 작업 지시서 (Codex용)

섬들채 매출현황, 주간업무보고, 손익자료 세 화면의 디자인을 다시 잡는다.
가장 큰 불만은 **본문 색상이 왼쪽 메뉴와 어울리지 않는다**는 점이다.

## 수정해도 되는 파일
- `app/globals.css` — `/* FEAT-017` 주석 아래 부분만 (`.report-board`, `.rb-*`)
- `components/executive/SeomdeulchaeSalesDashboard.tsx` — 색상 상수, className, 마크업 배치만
- `components/executive/WeeklyReportView.tsx`, `ProfitLossView.tsx`, `ReportTitle.tsx` — className, 마크업 배치만
- `app/(app)/executive/sales-upload/page.tsx` — className, 마크업 배치만

## 수정하지 않는 것
- `app/actions/`, `lib/`, DB, 권한 검사, `.env.local`
- 숫자 계산과 필터 로직, 화면에 나오는 항목과 한글 문구
- 왼쪽 메뉴(`components/layout/AppShell.tsx`)와 다른 게시판 화면
- 새 패키지 설치

## 기준 색상
- 왼쪽 메뉴: 배경 #14283A, 선택 아이콘 #8B2942, 강조선 #C9B896, 글자 #FAF8F3
- 브랜드 보조색: 청록 #1E6B72, 연한 배경 #FAF8F3, 선 #EFEAE1

## 조건
- 임원과 매장 담당자가 매일 보는 업무 화면이다. 숫자가 가장 잘 읽혀야 한다
- 글꼴 Pretendard, 본문 글자 대비 4.5:1 이상
- 업장 7개가 누적 막대에서 서로 구분되고, 과세·면세 색도 구분된다
- 감소·마이너스 값은 증가와 색으로 구분된다
- 1440px 데스크톱과 390px 휴대폰에서 가로로 넘치지 않는다(넓은 표는 표 안에서만 스크롤)

## 작업 방법
- `feat/017-report-board-style` 브랜치에서 작업한다
- 끝나면 `npm run lint`와 `npm run build`가 통과해야 한다
- 커밋은 하되 push와 dev/main 병합은 하지 않는다

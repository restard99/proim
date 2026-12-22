# FIX-021: 빌드 때 Google 글꼴을 받지 않도록 변경

- 문제: 2026-12-22 운영 배포가 Google Fonts(JetBrains Mono) 내려받기 실패로 중단됐다. 같은 코드의 미리보기는 성공
- 원인: `next/font/google`은 빌드할 때마다 Google 서버에서 글꼴을 받는다
- 수정: 숫자용 JetBrains Mono는 파일을 프로젝트에 포함(SIL OFL 1.1), 로그인 문구용 Song Myung은 화면에서 CDN으로 불러옴. 실제로 거의 쓰이지 않던 Geist는 제거
- 확인: 인터넷(Google)이 막힌 환경에서 빌드 통과

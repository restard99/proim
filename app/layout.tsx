import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// 빌드 중에 Google에서 글꼴을 받다가 실패해 운영 배포가 멈춘 적이 있어(FIX-021) 파일을 직접 넣어 쓴다.
const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin-wght-normal.woff2",
  variable: "--font-jetbrains-mono",
  weight: "100 800",
});

export const metadata: Metadata = {
  title: "소금사업부 그룹웨어",
  description: "소금사업부 사내 그룹웨어",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className={`${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        {/* Pretendard: 한글 가변폰트, Google Fonts에 없어 CDN으로 로드 (02-design.html과 동일) */}
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css"
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

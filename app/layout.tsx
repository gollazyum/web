import type { Metadata, Viewport } from "next";
import { LateScript } from "@/components/site/LateScript";
import { RefCapture } from "@/components/site/RefCapture";
import { VisitBeacon } from "@/components/site/VisitBeacon";
import { ogImage, site } from "@/lib/site";
// 본문 글꼴 Pretendard 굵기 400·500·600·700·800. 화면 문구 글자는 굵기마다 작은 파일 하나(public/fonts, scripts/build-ui-font.py)로,
// 숙소 이름처럼 그때그때 오는 글자만 분할 폰트에서 받는다 (scripts/build-pretendard-css.mjs 로 만든다).
// font-display: swap 이라 폰트가 늦으면 시스템 글꼴(Apple SD Gothic Neo, 맑은 고딕)로 먼저 보인다
import "./pretendard.css";
import uiFont from "@/scripts/pretendard-ui.json";
import "./globals.css";
// 휴대폰(640px 이하) 전용 보정. 기존 스타일 뒤에 불러와 덮어쓴다
import "./mobile.css";
// 글자·간격·모서리·그림자 디자인 규칙 (2026-11-26)
import "./tokens.css";

const TP_DATA = { "cmp-ab": "2" };

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: site.name,
    template: `%s | ${site.name}`,
  },
  description: site.description,
  keywords: [
    site.name,
    "숙소 총액",
    "호텔 가격 정보",
    "항공권 운임",
    "AI 여행",
  ],
  openGraph: {
    title: site.name,
    description: site.description,
    url: site.url,
    siteName: site.name,
    images: [{ url: ogImage, width: 1200, height: 630 }],
    locale: "ko_KR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: site.name,
    description: site.description,
    images: [ogImage],
  },
  verification: {
    google: "uHjh6W2iEsSIUKIJCFAlsYq3pryOirOYMdTrd7VHE4Q",
    other: {
      "naver-site-verification": "4de7869da453307d1edcb0881142e97f375fd1b7",
    },
  },
};

// viewport-fit=cover: 아이폰 홈 인디케이터 여백(safe-area)을 쓸 수 있게
// colorScheme 'only light': 브라우저 자동 다크 모드가 화면과 상품 사진을 어둡게 바꾸지 않게 (LB-067)
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", colorScheme: "only light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        {/* 홈 여행지 카드 사진 서버에 미리 연결 (첫 화면 큰 사진이 빨리 뜨게, LCP).
            사진 <img>는 crossorigin 없이 받으므로 미리 연결도 crossorigin 없이 연다 (붙이면 다른 연결이라 다시 쓰이지 않는다) */}
        <link rel="preconnect" href="https://images.unsplash.com" />
        <link rel="dns-prefetch" href="https://images.unsplash.com" />
        {/* 화면 문구용 작은 글꼴(굵기마다 하나)을 CSS와 함께 바로 받기 시작한다. 시스템 글꼴로 먼저 그렸다가 바뀌며 줄이 밀리는 흔들림(CLS)을 줄인다 */}
        {/* 화면에서 쓰는 굵기는 400·600·700 세 가지라 그 셋만 미리 받는다 (500·800은 필요할 때만) */}
        {Object.entries(uiFont.files).filter(([w]) => ["400", "600", "700"].includes(w)).map(([, href]) => (
          <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="anonymous" />
        ))}
      </head>
      <body>
        {children}
        {/* Travelpayouts Drive: 제휴 링크 자동 변환. 첫 화면 긴 작업(TBT)에 끼지 않게 첫 터치나 6초 뒤에 붙인다 */}
        <RefCapture />
        <VisitBeacon />
        <LateScript id="travelpayouts-drive" src="https://emrldtp.com/NTkxMzAz.js?t=591303" data={TP_DATA} />
      </body>
    </html>
  );
}

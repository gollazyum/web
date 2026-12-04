import type { Metadata } from "next";
import { ogBase, ogImage } from "@/lib/site";

// 둘러보기 탭 (2026-12-04). 화면은 (trip)/layout.tsx 의 앱이 주소를 보고 그린다
const DESCRIPTION = "예약 전, 예약 후, 문제가 생겼을 때. 숙소·항공·eSIM·액티비티 예약에서 지금 필요한 일을 고르면 도우미가 이어서 도와드려요.";

export const metadata: Metadata = {
  title: "둘러보기",
  description: DESCRIPTION,
  alternates: { canonical: "/browse" },
  openGraph: { title: "둘러보기", description: DESCRIPTION, ...ogBase, url: "/browse" },
  twitter: { card: "summary_large_image", title: "둘러보기", description: DESCRIPTION, images: [ogImage] },
};

export default function BrowsePage() {
  return null;
}

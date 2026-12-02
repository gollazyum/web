import type { Metadata } from "next";
import { BRAND_AI_NAME } from "@/lib/brand";
import { ogBase, ogImage } from "@/lib/site";

// AI 채팅 탭. 화면은 (trip)/layout.tsx 의 앱이 주소를 보고 그린다
const DESCRIPTION = "예산과 원하는 조건을 말로 적으면 AI가 아끼는 쪽으로 숙소와 항공편을 찾아 드려요.";

export const metadata: Metadata = {
  // 레이아웃 템플릿('%s | TripHint')을 쓰지 않는다: 'TripHint AI | TripHint' 중복 방지 (2026-12-02 Part 2-15)
  title: { absolute: BRAND_AI_NAME },
  description: DESCRIPTION,
  alternates: { canonical: "/chat" },
  openGraph: { title: `${BRAND_AI_NAME}에게 물어보기`, description: DESCRIPTION, ...ogBase, url: "/chat" },
  // 하위 페이지가 twitter를 정하지 않으면 홈 설명이 그대로 나가므로 /chat 안내와 맞춘다
  twitter: { card: "summary_large_image", title: `${BRAND_AI_NAME}에게 물어보기`, description: DESCRIPTION, images: [ogImage] },
};

export default function ChatPage() {
  return null;
}

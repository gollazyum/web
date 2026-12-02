import type { Metadata } from "next";

// 내 여행 탭 (담아 둔 숙소를 여행별로). 담은 내용은 이 기기에만 있고, 페이지 자체는 사이트맵에 넣는다 (2026-12-02 Part 2-15).
// 화면은 (trip)/layout.tsx 의 앱이 주소를 보고 그린다
export const metadata: Metadata = {
  title: "내 여행",
  description: "찜한 숙소의 가격 변화를 모아 봐요.",
  alternates: { canonical: "/trips" },
};

export default function TripsPage() {
  return null;
}

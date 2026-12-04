import { redirect } from "next/navigation";

// 예전 둘러보기 탭 주소. 2026-12-04 둘러보기가 /browse 로 다시 생겨 그쪽으로 보낸다
export default function ExplorePage() {
  redirect("/browse");
}

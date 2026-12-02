import { sellerDef, type HotelSellerKey } from "@/lib/hotel-sellers";

// 가격 칸 맨 아래 작은 회색 글 (2026-12-02 Part 2-1): 확인한 예약처가 2곳 이상이면 '예약처 N곳',
// 1곳이면 그 예약처 이름, 0곳이거나 아직 모르면 빈 문자열(숨김)
export function sellerCountText(p: { count: number | null; seller?: HotelSellerKey; none?: boolean }): string {
  if (p.none || !p.count || p.count < 1) return "";
  if (p.count >= 2) return `예약처 ${p.count}곳`;
  return p.seller ? sellerDef(p.seller).ko : "";
}

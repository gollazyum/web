// '평소보다 N%↓' 배지: 숙소 결과 목록과 홈 '평소보다 낮은 숙소'가 같이 쓴다 (2026-12-02 Part 2-11)
export function DealBadge({ pct, tip }: { pct: number | string; tip?: string }) {
  return (
    <em className="tb-deal" title={tip} data-tip={tip}>
      평소보다 {pct}%↓
    </em>
  );
}

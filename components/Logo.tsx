// 헤더·푸터 로고: TripHint 글자 로고 (i 점만 선셋 앰버). 어두운 배경에는 tone="white"를 쓴다.
// height는 로고 자리 높이다. 글자는 그 안에서 62% 높이로 가운데 놓인다.
export function Logo({ height = 40, tone = "color" }: { height?: number; tone?: "color" | "white" }) {
  return (
    <span className={`logo-lockup${tone === "white" ? " white" : ""}`} style={{ height }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={tone === "white" ? "/brand/triphint-wordmark-white.svg" : "/brand/triphint-wordmark.svg"}
        alt="TripHint"
        className="logo-wordmark"
      />
    </span>
  );
}

// 글자 로고만 (자리 여백 없이). 여행 앱 머리글·약관 머리글에 쓴다. height는 글자 로고 전체 높이(px)
// tone="onBlue": 파란 머리글(#0065D2) 위 — Trip 흰색 + Hint 노랑 #FDDE00
const WORDMARK_SRC = {
  color: "/brand/triphint-wordmark.svg",
  white: "/brand/triphint-wordmark-white.svg",
  onBlue: "/brand/triphint-wordmark-on-blue.svg",
} as const;
export function Wordmark({ height = 22, tone = "color" }: { height?: number; tone?: keyof typeof WORDMARK_SRC }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={WORDMARK_SRC[tone]}
      alt="TripHint"
      className="brand-wordmark"
      height={height}
      style={{ height, width: "auto", display: "block" }}
    />
  );
}

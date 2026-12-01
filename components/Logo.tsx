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
// tone="onBlue": 파란 바탕 위용 (2026-12-01 머리글은 흰 바탕으로 돌아가 지금은 쓰지 않는다. 파란 배경 홍보물용으로 남긴다)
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

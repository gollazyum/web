// 메신저·SNS 앱 안의 브라우저(인앱 브라우저) 알아보기.
// 한국에서는 카카오톡으로 받은 링크로 들어오는 사람이 많은데, 인앱 브라우저에서는
// 예약처 로그인·간편결제·카드 앱 전환이 막히는 일이 잦다. 그래서 기본 브라우저로 여는 길을 먼저 알려 준다.
export type InApp = "kakao" | "naver" | "instagram" | "facebook" | "line" | "band";

const RULES: [InApp, RegExp][] = [
  ["kakao", /KAKAOTALK/i],
  ["naver", /NAVER\(inapp|NAVER\/\d/i],
  ["instagram", /Instagram/i],
  ["facebook", /FBAN|FBAV|FB_IAB/i],
  ["line", /\bLine\/\d/i],
  ["band", /\bBAND\/\d/i],
];

export const IN_APP_NAME: Record<InApp, string> = {
  kakao: "카카오톡",
  naver: "네이버 앱",
  instagram: "인스타그램",
  facebook: "페이스북",
  line: "라인",
  band: "밴드",
};

export function detectInApp(ua: string): InApp | null {
  for (const [k, re] of RULES) if (re.test(ua)) return k;
  return null;
}

export const isAndroid = (ua: string) => /Android/i.test(ua);

// 기본 브라우저로 여는 주소. 못 여는 경우(iOS의 카카오톡 밖 앱들)는 null → 화면에서 방법만 안내
export function externalOpenUrl(kind: InApp, url: string, ua: string): string | null {
  if (kind === "kakao") return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  if (isAndroid(ua)) {
    const u = new URL(url);
    return `intent://${u.host}${u.pathname}${u.search}${u.hash}#Intent;scheme=${u.protocol.replace(":", "")};action=android.intent.action.VIEW;end`;
  }
  return null;
}

// 브랜드 설정은 이 파일 하나에만 둔다. 이름·색이 정해지면 여기만 고치면 앱 전체가 바뀐다.
// - appName: 화면에 보이는 앱 이름. 아직 정하지 않아 가칭을 쓴다 (tentative가 true면 이름 옆에 '가칭' 배지)
// - legalName: 약관·개인정보처리방침·사업자 정보·검색 노출에 쓰는 운영 이름. 상표·도메인이 바뀔 때 같이 바꾼다
// - colors: 앱 화면(components/trip, app/trip.css)의 색. CSS 변수(--tb-*)로 내려간다

import { siteConfig } from "@/config/siteConfig";

// 이름·사업자 정보는 config/siteConfig.ts 한 곳에서 바꾼다 (여기서는 읽기만)
export const brand = {
  appName: siteConfig.brandName,
  tentative: siteConfig.showProvisionalBadge,
  aiName: siteConfig.aiName,
  legalName: siteConfig.legalName,
  // 2026-11-30 색 역할표(접근성): 색은 뜻 하나에만 쓴다. 모든 글자 조합은 4.5:1 이상, 버튼·입력칸 테두리는 3:1 이상.
  // - 행동(action): 깊은 남색. 한 화면의 주요 행동 한 종류(꽉 찬 버튼·주요 링크)에만 쓴다. 가격 숫자·배지·그래프에는 쓰지 않는다
  // - 절약(save): 가격 내림·아낄 수 있음. 항상 ↓ 아이콘이나 '저렴해요' 같은 글자와 함께 쓴다
  // - 주의(caution): 마감 임박·조건 확인. ⚠ 아이콘과 함께
  // - 위험(danger): 환불 불가·오류에만 쓴다. 홍보 배지에는 빨강을 쓰지 않는다
  // - 중립: ink / sub / mute 글자, bg(페이지) / card(표면) 바탕 2단계
  colors: {
    bg: "#FAF8F5", // 페이지 바탕 (bg-page)
    card: "#FFFFFF", // 패널·입력창·떠 있는 것 (bg-surface)
    soft: "#F2EFE9", // 칩·보조 바탕. 경계로 쓰지 않는다 (흰 바탕 대비 1.15:1)
    soft2: "#E8E4DC",
    ink: "#1A1A18", // 먹색: 본문 글자·가격 숫자·선택 표시
    sub: "#5F5E59", // 보조 글자 (흰 바탕 6.5:1)
    mute: "#6E6C66", // 각주 (soft 바탕에서도 4.57:1)
    line: "#E6E1D8", // 장식용 구분선만. 버튼·입력칸 테두리는 borderControl
    borderControl: "#8A867D", // 버튼·입력칸·선택 칩 테두리 (흰 바탕 3.63:1, 미색 3.42:1)
    accent: "#1A1A18", // 선택·초점 표시 (먹색)
    accentDark: "#000000",
    accentSoft: "#F2EFE9",
    action: "#1E3A5F", // 행동: 주요 버튼·링크 (흰 글자 11.5:1)
    actionHover: "#152B47",
    actionSoft: "#EDF1F6",
    onAction: "#FFFFFF",
    price: "#1A1A18", // 가격 숫자는 먹색 (남색은 행동 전용으로 옮김)
    priceSoft: "#F2EFE9",
    save: "#25694A", // 절약: 가격 내림·아낄 수 있음 (saveSoft 바탕 5.8:1)
    saveSoft: "#E8F3EC",
    good: "#25694A", // 예전 밝은 초록(#0E9F6E, 흰 바탕 3.4:1)은 절약 색으로 합침
    goodSoft: "#E8F3EC",
    caution: "#8A4B00", // 주의: 마감 임박·조건 확인 (cautionSoft 바탕 6.2:1)
    cautionSoft: "#FFF3D9",
    danger: "#B3261E", // 위험: 환불 불가·오류 전용 (dangerSoft 바탕 5.7:1)
    dangerSoft: "#FDECEA",
    warn: "#B3261E", // 예전 이름. danger와 같다
    warnSoft: "#FDECEA",
    star: "#1A1A18", // 별점도 먹색
  },
} as const;

// 가칭 서비스명·상단 아이콘. 이름이 정해지면 여기 두 줄만 바꾼다
export const BRAND_NAME: string = brand.appName;
export const BRAND_AI_NAME: string = brand.aiName;
export const BRAND_ICON = "orb" as const; // 구슬은 파비콘·앱 아이콘에만 쓴다 (화면 머리글에는 글자 로고)

export type BrandColorKey = keyof typeof brand.colors;

// "accentDark" → "--tb-accent-dark"
export function cssVarName(key: string): string {
  return `--tb-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

// 일괄 교체용 대표 색 3개 (--bg 바탕, --primary 먹색, --accent 가격 숫자). --tb-bg·--tb-ink·--tb-price는 이 셋을 따라간다
const CORE_VARS: Partial<Record<BrandColorKey, string>> = { bg: "--bg", ink: "--primary", price: "--accent" };

// :root에 넣을 CSS 변수 묶음
export function brandCssVars(): string {
  const core = Object.entries(CORE_VARS).map(([k, v]) => `${v}:${brand.colors[k as BrandColorKey]};`);
  const rest = Object.entries(brand.colors).map(([k, v]) => `${cssVarName(k)}:${CORE_VARS[k as BrandColorKey] ? `var(${CORE_VARS[k as BrandColorKey]})` : v};`);
  return [...core, ...rest].join("");
}


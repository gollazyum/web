// 숙소 한 곳 조회에 같이 오는 '객실별 요금' (일부 예약처만 보내 준다).
// 가격 지킴이가 '예약한 것과 같은 방·같은 조건'만 견주려고 쓴다. 화면 가격 표는 이 값을 쓰지 않는다.
// 확인한 응답 모양 (2026-11-30, 한국·원화): featured_prices[].rooms[].rates[] 에
//   num_guests, free_cancellation, free_cancellation_until_date("12월 11일", 연도 없음), breakfast_included(포함일 때만 true),
//   beds, inclusions(["더블 사이즈 침대 1개", "조식", …]), total_rate.extracted_after_taxes_fees(일부만) / extracted_display_price
import { hotelSellerKey, type HotelSellerKey } from "./hotel-sellers";

export type RoomRate = {
  vendor: HotelSellerKey; // 허용 목록 예약처만
  room: string; // 객실 이름 (예약처가 보낸 그대로, 80자)
  guests: number | null;
  total: number; // 원, 전체 숙박 총액
  taxIncluded: boolean; // 세금 포함 칸으로 확인한 값이면 true. 아니면 표시가(세금 포함으로 추정)
  freeCancel: boolean;
  freeCancelDate: string | null; // YYYY-MM-DD (날짜만. 예약처 기준 시간대라 시각은 견주지 않는다)
  breakfast: boolean;
};

const MAX_RATES = 40;
// 같은 숙소 요금들 가운데 값(중앙값)의 절반도 안 되는 요금은 잘못 온 값으로 보고 뺀다 (2026-11-30 응답에서 실제로 봤다)
export const OUTLIER_RATIO = 0.5;

type Num = { extracted_after_taxes_fees?: number; extracted_display_price?: number; extracted_lowest?: number };
type SerpRate = {
  num_guests?: number;
  free_cancellation?: boolean;
  free_cancellation_until_date?: string;
  breakfast_included?: boolean;
  beds?: { type?: string; count?: number }[];
  inclusions?: string[];
  total_rate?: Num;
};
type SerpRoom = { name?: string; num_guests?: number; rates?: SerpRate[] };
export type SerpFeatured = { source?: string; official?: boolean; link?: string; rooms?: SerpRoom[] };

// '조식 불포함' 같은 말은 빼고, 포함 항목 그 자체일 때만
const BREAKFAST = /^(조식|조식 포함|무료 조식|breakfast|free breakfast|breakfast included)$/i;
const MONTHS_EN = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

// "12월 11일" / "Dec 11" → 체크인 날짜보다 늦지 않은 가장 가까운 해의 YYYY-MM-DD. 못 읽거나 말이 안 되면 null
export function cancelDate(raw: unknown, checkIn: string): string | null {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(checkIn)) return null;
  const ko = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(raw);
  const en = /\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})\b/.exec(raw);
  const enMonth = en ? MONTHS_EN.indexOf(en[1].toLowerCase()) + 1 : 0;
  const m: number = ko ? Number(ko[1]) : enMonth;
  const d: number = ko ? Number(ko[2]) : en && enMonth ? Number(en[2]) : 0;
  if (!m || !d || m > 12 || d > 31) return null;
  const y = Number(checkIn.slice(0, 4));
  for (const year of [y, y - 1]) {
    const iso: string = `${year}-${pad(m)}-${pad(d)}`;
    const day: Date = new Date(`${iso}T00:00:00Z`);
    if (day.getUTCDate() !== d) continue; // 2월 30일 같은 날짜
    if (iso <= checkIn) return iso;
  }
  return null;
}

const priceOf = (n: Num | undefined): { total: number; taxIncluded: boolean } | null => {
  const ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
  if (ok(n?.extracted_after_taxes_fees)) return { total: Math.round(n.extracted_after_taxes_fees), taxIncluded: true };
  const shown = n?.extracted_display_price ?? n?.extracted_lowest;
  return ok(shown) ? { total: Math.round(shown), taxIncluded: false } : null;
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0;
};

export function shapeRates(featured: unknown, checkIn: string): RoomRate[] {
  if (!Array.isArray(featured)) return [];
  const out: RoomRate[] = [];
  for (const f of featured as SerpFeatured[]) {
    const vendor = hotelSellerKey(f?.source, !!f?.official, f?.link);
    if (!vendor || !Array.isArray(f.rooms)) continue;
    for (const room of f.rooms) {
      const name = typeof room?.name === "string" ? room.name.normalize("NFC").trim().slice(0, 80) : "";
      if (!name || !Array.isArray(room.rates)) continue;
      for (const r of room.rates) {
        const p = priceOf(r?.total_rate);
        if (!p) continue;
        const beds = (r.beds ?? []).map((b) => b?.type ?? "").filter(Boolean).join(" ");
        const incl = (r.inclusions ?? []).filter((x): x is string => typeof x === "string").map((x) => x.trim());
        out.push({
          vendor,
          room: beds && !name.includes(beds) ? `${name} (${beds})`.slice(0, 80) : name,
          guests: typeof r.num_guests === "number" ? r.num_guests : typeof room.num_guests === "number" ? room.num_guests : null,
          total: p.total,
          taxIncluded: p.taxIncluded,
          freeCancel: r.free_cancellation === true,
          freeCancelDate: r.free_cancellation === true ? cancelDate(r.free_cancellation_until_date, checkIn) : null,
          breakfast: r.breakfast_included === true || incl.some((x) => BREAKFAST.test(x)),
        });
      }
    }
  }
  const mid = median(out.map((r) => r.total));
  return out
    .filter((r) => r.total >= mid * OUTLIER_RATIO)
    .sort((a, b) => a.total - b.total)
    .slice(0, MAX_RATES);
}

// ---------- 객실 이름 맞추기 (한·영 낱말) ----------
const GRADE: [RegExp, string][] = [
  [/주니어\s*스위트|\bjunior\s*suite\b/i, "jsuite"],
  [/스위트|\bsuite\b/i, "suite"],
  [/이그제큐티브|\bexecutive\b/i, "executive"],
  [/프리미어|\bpremier\b/i, "premier"],
  [/프리미엄|\bpremium\b/i, "premium"],
  [/디럭스|\bdeluxe\b/i, "deluxe"],
  [/슈페리어|\bsuperior\b/i, "superior"],
  [/스탠다드|스탠더드|\bstandard\b/i, "standard"],
  [/이코노미|\beconomy\b/i, "economy"],
  [/패밀리|\bfamily\b/i, "family"],
];
const BED: [RegExp, string][] = [
  [/트리플|\btriple\b/i, "triple"],
  [/트윈|\btwin\b/i, "twin"],
  [/킹|\bking\b/i, "king"],
  [/퀸|\bqueen\b/i, "queen"],
  [/더블|\bdouble\b/i, "double"],
  [/싱글|\bsingle\b/i, "single"],
];
const first = (list: [RegExp, string][], s: string) => list.find(([re]) => re.test(s))?.[1] ?? null;
const smoke = (s: string) => (/금연|non[\s-]?smoking/i.test(s) ? "no" : /흡연|smoking/i.test(s) ? "yes" : null);

// 'same': 등급과 침대 형태가 둘 다 읽히고 서로 같다 (금연 여부는 둘 다 적혀 있으면 같아야 한다). 나머지는 'unsure' → 알리지 않는다
export function roomMatch(booked: string, other: string): "same" | "unsure" {
  const g1 = first(GRADE, booked);
  const g2 = first(GRADE, other);
  const b1 = first(BED, booked);
  const b2 = first(BED, other);
  if (!g1 || !b1 || g1 !== g2 || b1 !== b2) return "unsure";
  const s1 = smoke(booked);
  const s2 = smoke(other);
  if (s1 && s2 && s1 !== s2) return "unsure";
  return "same";
}

// 기본 표시가가 세금 전 금액인 나라 (미국·캐나다). 세금 포함 칸으로 확인되기 전에는 하락을 알리지 않는다
export function taxExclusiveAddress(address: unknown): boolean {
  if (typeof address !== "string") return false;
  return /미국|캐나다|United States|\bUSA\b|\bCanada\b|,\s*[A-Z]{2}\s+\d{5}(-\d{4})?\b|,\s*(ON|BC|QC|AB)\s+[A-Z]\d[A-Z]/.test(address);
}

// 가격 지킴이 (예약한 숙소 가격 지켜보기) 규칙. 화면·서버·크론이 같이 쓴다. 시간은 모두 한국 시간(KST, UTC+9) 기준
import type { SellerRow } from "./hotels";
import { roomMatch, type RoomRate } from "./hotel-rates";

const H = 3_600_000;
const KST = 9 * H;
const DAY = 24 * H;
// 무료 취소 마감 하루(24시간) 전, 한국 낮 시간(10~18시)에 지켜보기를 끝낸다. 새로 예약하고 기존 예약을 취소할 시간을 남긴다
export const DEADLINE_GAP_MS = DAY;
export const DAY_START_H = 10;
export const DAY_END_H = 18;
export const START_MIN_MS = 2 * H; // 지켜보기 끝까지 2시간도 안 남았으면 등록하지 않는다 (= 마감까지 하루 남짓도 안 남음)
// 확인 간격: 지켜보기 끝까지 14일 넘게 남으면 3일에 한 번(주 2~3회), 3~14일이면 하루 한 번, 3일 안이면 8시간마다(낮에 하루 2번)
export const FAR_EVERY_MS = 72 * H;
export const MID_EVERY_MS = DAY;
export const NEAR_EVERY_MS = 8 * H;
// 같은 방·같은 조건 하락 알림 기준 금액 (원). 서버 환경변수 PRICE_DROP_ALERT_MIN_WON으로 바꿀 수 있다 (화면에는 목록 응답으로 같은 값을 보낸다)
export const ALERT_MIN_WON = 5000;
export function alertMinWon(): number {
  const n = Number(process.env.PRICE_DROP_ALERT_MIN_WON);
  return Number.isInteger(n) && n > 0 ? n : ALERT_MIN_WON;
}
// 호텔 최저가(무료 취소 요금) 하락 안내 기준 비율 (%). 환경변수 PRICE_DROP_HOTEL_PCT
export const HOTEL_DROP_PCT = 3;
export function hotelDropPct(): number {
  const n = Number(process.env.PRICE_DROP_HOTEL_PCT);
  return Number.isFinite(n) && n > 0 && n < 50 ? n : HOTEL_DROP_PCT;
}
// 무료 취소가 확인되지 않은 요금(환불 불가일 수 있음)의 하락 안내 기준 비율 (%). 환경변수 PRICE_DROP_OTHER_PCT
export const OTHER_DROP_PCT = 10;
export function otherDropPct(): number {
  const n = Number(process.env.PRICE_DROP_OTHER_PCT);
  return Number.isFinite(n) && n > 0 && n < 80 ? n : OTHER_DROP_PCT;
}
export const DEVICE_MAX = 5; // 한 기기에서 함께 지켜보는 예약 수
// 하루 유료 가격 조회 상한은 lib/paid-usage.ts (dailyCap)
export const RECHECK_COOLDOWN_MS = 10 * 60_000;
export const CAP_MESSAGE = "오늘 확인 가능 횟수를 다 썼어요. 내일 다시 확인할게요";
export const LATE_MESSAGE = "곧 무료취소 마감이에요. 자동으로 지켜보기는 어려우니 예약 사이트에서 직접 한 번만 확인해 보세요";
export const ROOMS_MESSAGE = "객실 2개 이상 예약은 같은 조건 가격을 받을 수 없어 자동으로 지켜보지 않아요. 예약 사이트에서 직접 확인해 주세요";

export function kstDate(now: number): string {
  return new Date(now + KST).toISOString().slice(0, 10);
}

// "2026-12-20T18:00" (한국 시간 입력값) → 시각(ms). 못 읽으면 null
export function kstLocalToMs(v: string): number | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3]}:00Z`) - KST;
  return Number.isFinite(t) ? t : null;
}

const kstHour = (t: number) => new Date(t + KST).getUTCHours() + new Date(t + KST).getUTCMinutes() / 60;
const kstAt = (t: number, hour: number, dayShift = 0) => Date.parse(`${kstDate(t)}T00:00:00Z`) - KST + dayShift * DAY + hour * H;

// 한국 낮(10~18시) 안으로 당긴다: 저녁이면 그날 18시, 새벽·아침이면 전날 18시
export function snapBack(t: number): number {
  const h = kstHour(t);
  if (h > DAY_END_H) return kstAt(t, DAY_END_H);
  if (h < DAY_START_H) return kstAt(t, DAY_END_H, -1);
  return t;
}
// 한국 낮(10~18시) 안으로 미룬다: 새벽·아침이면 그날 10시, 저녁이면 다음 날 10시
export function snapForward(t: number): number {
  const h = kstHour(t);
  if (h < DAY_START_H) return kstAt(t, DAY_START_H);
  if (h > DAY_END_H) return kstAt(t, DAY_START_H, 1);
  return t;
}

// 지켜보기 끝: 무료 취소 마감 24시간 전을 한국 낮 시간으로 당긴 시각. 마감을 모르면 체크인 전날 18시를 마감으로 본다
export function watchUntil(checkIn: string, freeCancelUntil: number | null): number {
  const deadline = freeCancelUntil ?? Date.parse(`${checkIn}T18:00:00Z`) - KST - DAY;
  return snapBack(deadline - DEADLINE_GAP_MS);
}

export function tooLate(checkIn: string, until: number, now: number): boolean {
  return checkIn <= kstDate(now) || until - now < START_MIN_MS;
}

// 다음 확인 시각 (한국 낮 시간). 마지막 확인은 지켜보기 끝 30분 전
export function nextCheckAt(until: number, now: number): number {
  const left = until - now;
  const step = left > 14 * DAY ? FAR_EVERY_MS : left > 3 * DAY ? MID_EVERY_MS : NEAR_EVERY_MS;
  const next = snapForward(now + step);
  const last = until - 30 * 60_000;
  return next > last ? Math.max(last, now + 15 * 60_000) : next;
}

// 같은 방·같은 조건 알림: '이전 가격 − 현재 가격 ≥ 기준 금액'일 때만 (비율 조건 없음).
// 이전 가격 = 전에 알렸다면 그때 알린 가격, 아니면 예약한 가격
export function shouldAlert(booked: number, latest: number | null, lastAlerted: number | null, minWon = ALERT_MIN_WON): boolean {
  if (latest === null || latest <= 0) return false;
  const prev = lastAlerted ?? booked;
  return prev - latest >= minWon;
}

// 호텔 최저가 안내: 처음 본 호텔 최저가(또는 전에 안내한 가격)보다 기준 비율 이상, 그리고 기준 금액 이상 내려갔을 때.
// 예약가와 견주지 않는다 (예약한 방보다 원래 싼 방이 있으면 늘 '내려간' 것처럼 보이기 때문)
export function shouldHotelAlert(base: number | null, latest: number | null, lastAlerted: number | null, pct = HOTEL_DROP_PCT, minWon = ALERT_MIN_WON): boolean {
  if (latest === null || latest <= 0) return false;
  const prev = lastAlerted ?? base;
  if (prev === null || prev <= 0) return false;
  return prev - latest >= minWon && latest <= prev * (1 - pct / 100);
}

// 호텔 최저가: 무료 취소로 확인된 요금 중 가장 낮은 것. 취소 마감 날짜가 예약보다 이르다고 온 요금은 뺀다. 없으면 null
export function bestForRefundable(rows: SellerRow[], bookedDeadline: string | null = null): { price: number; vendor: string; freeCancel: true } | null {
  const fc = rows
    .filter((r) => r.freeCancel && !(bookedDeadline && r.freeCancelDate && r.freeCancelDate < bookedDeadline))
    .sort((a, b) => a.cost - b.cost)[0];
  return fc ? { price: Math.round(fc.cost), vendor: fc.key, freeCancel: true } : null;
}

// 무료 취소가 확인되지 않은 요금 중 가장 낮은 것 (환불 불가일 수 있다)
export function bestOther(rows: SellerRow[]): { price: number; vendor: string } | null {
  const r = rows.filter((x) => !x.freeCancel).sort((a, b) => a.cost - b.cost)[0];
  return r ? { price: Math.round(r.cost), vendor: r.key } : null;
}

// 같은 방·같은 조건 요금 중 가장 싼 것. 하나라도 확실하지 않으면 그 요금은 뺀다
//  - 무료 취소이고, 취소 마감 날짜가 예약한 마감 날짜보다 이르지 않다 (마감 날짜를 모르면 견주지 않는다)
//  - 예약에 조식이 있었다면 조식 포함 (조식 여부를 모르면 견주지 않는다)
//  - 인원이 맞고, 객실 이름이 같은 등급·같은 침대 형태로 읽힌다
//  - 미국·캐나다 숙소는 세금 포함 칸으로 확인된 값만
export type BookedCondition = { adults: number; roomName: string | null; breakfast: boolean | null; deadline: string | null; taxExclusive: boolean };
export function sameCondition(rates: RoomRate[], b: BookedCondition): RoomRate | null {
  if (!b.roomName || b.breakfast === null || !b.deadline) return null;
  const ok = rates.filter(
    (r) =>
      r.freeCancel &&
      !!r.freeCancelDate &&
      r.freeCancelDate >= b.deadline! &&
      (!b.breakfast || r.breakfast) &&
      (r.guests === null || r.guests >= b.adults) &&
      (!b.taxExclusive || r.taxIncluded) &&
      roomMatch(b.roomName!, r.room) === "same",
  );
  return ok.sort((a, c) => a.total - c.total)[0] ?? null;
}

// ---------- 등록 입력 검사 ----------
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DEVICE = /^[A-Za-z0-9-]{16,64}$/;
export type WatchInput = {
  device: string;
  token: string;
  name: string;
  place: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  bookedPrice: number;
  bookedVendor: string | null;
  freeCancelUntil: string | null; // "YYYY-MM-DDTHH:MM" 한국 시간
  roomName: string | null; // 예약한 객실 이름 (같은 방 견주기용)
  breakfast: boolean | null; // 조식 포함 여부 (모르면 null)
  rooms: number; // 객실 수 (2개 이상은 등록하지 않는다)
  childAges: number[]; // 아동 나이 (0~17세, 최대 6명). 가격 조회에 같이 넣는다
};

export const validDevice = (v: unknown): v is string => typeof v === "string" && DEVICE.test(v);

export function parseWatchInput(body: unknown): WatchInput | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);
  const device = validDevice(b.device) ? b.device : null;
  const token = str(b.token, 500);
  const name = str(b.name, 200);
  const place = str(b.place, 100) ?? "";
  const checkIn = typeof b.checkIn === "string" && DATE.test(b.checkIn) ? b.checkIn : null;
  const checkOut = typeof b.checkOut === "string" && DATE.test(b.checkOut) ? b.checkOut : null;
  const adults = Number.isInteger(b.adults) && (b.adults as number) >= 1 && (b.adults as number) <= 9 ? (b.adults as number) : null;
  const bookedPrice = Number.isInteger(b.bookedPrice) && (b.bookedPrice as number) >= 1000 && (b.bookedPrice as number) <= 100_000_000 ? (b.bookedPrice as number) : null;
  const bookedVendor = str(b.bookedVendor, 40);
  const fcu = b.freeCancelUntil == null || b.freeCancelUntil === "" ? null : typeof b.freeCancelUntil === "string" && kstLocalToMs(b.freeCancelUntil) !== null ? b.freeCancelUntil : undefined;
  const roomName = str(b.roomName, 80);
  const breakfast = typeof b.breakfast === "boolean" ? b.breakfast : null;
  const rooms = b.rooms === undefined || b.rooms === null ? 1 : Number.isInteger(b.rooms) && (b.rooms as number) >= 1 && (b.rooms as number) <= 9 ? (b.rooms as number) : null;
  const ages = b.childAges === undefined || b.childAges === null ? [] : b.childAges;
  const childAges = Array.isArray(ages) && ages.length <= 6 && ages.every((a) => Number.isInteger(a) && a >= 0 && a <= 17) ? (ages as number[]) : null;
  if (!device || !token || !name || !checkIn || !checkOut || checkOut <= checkIn || adults === null || bookedPrice === null || fcu === undefined || rooms === null || childAges === null) return null;
  return { device, token, name, place, checkIn, checkOut, adults, bookedPrice, bookedVendor, freeCancelUntil: fcu, roomName, breakfast, rooms, childAges };
}

// ---------- 알림 문구 (알림함·이메일이 같이 쓴다) ----------
export const REBOOK_STEPS = "1) 새 예약을 먼저 잡고 → 2) 확정된 것(바우처·객실·취소 조건)을 확인한 뒤 → 3) 기존 예약을 직접 취소하세요 (무료 취소 마감 전에).";
export const NO_PROXY = "저희는 절대 예약을 대신 취소하거나 다시 예약하지 않아요.";
export type NoticeInput = {
  kind: "same" | "hotel" | "other" | "final";
  name: string;
  checkIn: string;
  checkOut: string;
  booked: number;
  price?: number | null; // same: 같은 조건 요금 / hotel·other: 지금 최저가
  base?: number | null; // hotel·other: 처음 확인한 최저가
  vendor?: string | null; // 한글 예약처 이름
  taxIncluded?: boolean | null;
  checks?: number; // final: 총 확인 횟수
};
const wonText = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const md = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
export function noticeText(n: NoticeInput): { title: string; body: string } {
  const stay = `${n.name} (${md(n.checkIn)}–${md(n.checkOut)})`;
  const at = n.vendor ? ` · ${n.vendor}` : "";
  if (n.kind === "same" && n.price != null) {
    const diff = n.booked - n.price;
    return {
      title: `${n.name} 같은 방·같은 조건이 ${wonText(diff)} 더 싸졌어요`,
      body: [
        `${stay}`,
        `예약한 총액 ${wonText(n.booked)} → 같은 방·같은 조건 ${wonText(n.price)}${at}${n.taxIncluded ? "" : " (세금 포함으로 추정, 결제 화면에서 확인)"}`,
        "일반가 기준이에요. 회원 등급·카드 할인은 예약 사이트에서 더 내려갈 수 있어요.",
        REBOOK_STEPS,
        NO_PROXY,
      ].join("\n"),
    };
  }
  if ((n.kind === "hotel" || n.kind === "other") && n.price != null && n.base) {
    const pct = Math.round(((n.base - n.price) / n.base) * 100);
    const what = n.kind === "hotel" ? "무료취소 요금 최저가" : "무료취소가 확인되지 않은 요금 최저가";
    return {
      title: `${n.name} ${what}가 ${pct}% 내려갔어요 · 직접 확인해 보세요`,
      body: [
        `${stay}`,
        `${what}: 처음 확인 ${wonText(n.base)} → 지금 ${wonText(n.price)}${at}`,
        n.kind === "hotel"
          ? "다른 객실일 수 있어요. 내가 예약한 방도 내려갔는지 예약 사이트에서 직접 확인해 보세요."
          : "환불이 안 되는 요금일 수 있어서, 갈아타면 무료 취소가 사라질 수 있어요. 다른 객실일 수도 있으니 조건을 꼭 확인해 주세요.",
        REBOOK_STEPS,
        NO_PROXY,
      ].join("\n"),
    };
  }
  return {
    title: `${n.name} 곧 무료취소 마감이에요`,
    body: [
      `${stay}`,
      `끝까지 확인했어요 (총 ${n.checks ?? 0}회 확인). 이제 자동 확인을 멈춰요.`,
      "곧 무료취소 마감이에요. 이제 예약 사이트에서 직접 한 번만 확인해 보세요.",
      NO_PROXY,
    ].join("\n"),
  };
}

// ---------- 예약 상세 '가격 변화' (2026-12-10, 시안 C) ----------
// hotel_price_history 의 확인가(verified) 줄 → 하루 하나(그날 가장 낮은 총액). 화면 계단 그래프와 숫자 칸이 같이 쓴다
export type DayPrice = { d: string; v: number };
export function dailyLows(rows: { recorded_at: string; total_krw: number | null }[]): DayPrice[] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const d = typeof r.recorded_at === "string" ? r.recorded_at.slice(0, 10) : "";
    const v = r.total_krw;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || typeof v !== "number" || !Number.isFinite(v) || v <= 0) continue;
    const prev = m.get(d);
    m.set(d, prev === undefined ? Math.round(v) : Math.min(prev, Math.round(v)));
  }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, v]) => ({ d, v }));
}
// 가격이 바뀐 날 수 (전날과 금액이 다른 날)
export const changedDays = (p: DayPrice[]) => p.reduce((n, x, i) => (i && x.v !== p[i - 1].v ? n + 1 : n), 0);
// 무료취소 남은 날 (한국 날짜 기준, 지났으면 음수)
export function daysLeft(iso: string, now: number): number {
  const a = Date.parse(`${kstDate(Date.parse(iso))}T00:00:00Z`);
  const b = Date.parse(`${kstDate(now)}T00:00:00Z`);
  return Math.round((a - b) / DAY);
}

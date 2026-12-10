import "server-only";
import { timingSafeEqual } from "node:crypto";
import { alertMinWon, bestForRefundable, bestOther, hotelDropPct, kstDate, nextCheckAt, noticeText, otherDropPct, sameCondition, shouldAlert, shouldHotelAlert } from "./booking-watch";
import { shapePrices } from "./hotel-prices";
import { sellerRows, type HotelPrices } from "./hotels";
import { verifiedRow } from "./price-history-rows";
import { recordPrices } from "./price-history";
import { cached, cacheKey, normalizeText } from "./search-cache";
import { searchOnce } from "./serpapi";
import { priceCacheSec } from "./stay-cache";
import { dailyCap, paidCountToday, type PaidSource } from "./paid-usage";
import { readDurable, STAY_REUSE_SEC, writeDurable } from "./durable-cache";
import { sb } from "./supabase-server";
import { notify } from "./notify";
import { sellerDef, HOTEL_SELLER_ALLOWLIST, type HotelSellerKey } from "./hotel-sellers";

// 가격 지킴이 서버 쪽: 예약 행 읽기·쓰기, 예약처 가격 받기(하루 상한), 결과 반영

export type WatchRow = {
  id: string;
  device_token: string;
  property_token: string;
  hotel_name: string;
  place: string | null;
  check_in: string;
  check_out: string;
  adults: number;
  booked_price: number;
  booked_vendor: string | null;
  free_cancel_until: string | null;
  watch_until: string;
  latest_lowest_price: number | null;
  latest_lowest_vendor: string | null;
  latest_free_cancel: boolean | null;
  last_alerted_price: number | null;
  alerted_at: string | null;
  last_checked_at: string | null;
  next_check_at: string;
  status: "active" | "expired" | "stopped";
  created_at: string;
  extra?: WatchExtra | null; // supabase/price-watch-v2.sql 로 더한 칸. 실행 전이면 없다
};

// 같은 방 견주기·호텔 최저가 안내에 쓰는 값 (한 칸에 묶어 둔다)
type Low = { base: number | null; latest: number | null; vendor: string | null; alerted: number | null; alertedAt: string | null };
export type WatchExtra = {
  roomName?: string | null;
  breakfast?: boolean | null;
  childAges?: number[]; // 아동 나이 (없으면 성인만)
  checks?: number; // 지금까지 가격을 확인한 횟수 (마감 전 요약 알림용)
  same?: { price: number; vendor: string; room: string; taxIncluded: boolean } | null; // 마지막 확인에서 찾은 같은 조건 최저 요금 (없으면 null)
  hotel?: Low; // 무료 취소로 확인된 호텔 최저가
  other?: Low; // 무료 취소가 확인되지 않은 요금의 최저가
};

// 화면에 보내는 모양 (기기 번호는 빼고)
const lowOut = (l: Low | undefined, pct: number) =>
  l && l.latest !== null && l.base !== null
    ? { now: l.latest, base: l.base, vendor: l.vendor, alerted: l.alerted !== null && l.latest <= l.alerted, alertedAt: l.alertedAt, dropPct: Math.max(0, Math.round(((l.base - l.latest) / l.base) * 100)), pct }
    : null;

// 화면에 보내는 모양 (기기 번호는 빼고).
// latest = 예약과 견줄 수 있는 값(같은 방·같은 조건 요금)만. 호텔 최저가는 다른 방일 수 있어 hotelLow·otherLow로 따로 보낸다
export function publicRow(r: WatchRow) {
  const x = r.extra ?? {};
  return {
    id: r.id,
    token: r.property_token,
    name: r.hotel_name,
    place: r.place ?? "",
    checkIn: r.check_in,
    checkOut: r.check_out,
    adults: r.adults,
    bookedPrice: r.booked_price,
    bookedVendor: r.booked_vendor,
    freeCancelUntil: r.free_cancel_until,
    watchUntil: r.watch_until,
    latest: x.same?.price ?? null,
    latestVendor: x.same?.vendor ?? null,
    latestFreeCancel: x.same ? true : null,
    sameRoom: x.same?.room ?? null,
    sameTaxIncluded: x.same?.taxIncluded ?? null,
    roomName: x.roomName ?? null,
    childAges: x.childAges ?? [],
    breakfast: x.breakfast ?? null,
    hotelLow: lowOut(x.hotel, hotelDropPct()),
    otherLow: lowOut(x.other, otherDropPct()),
    alerted: r.last_alerted_price !== null && !!x.same,
    alertedAt: r.alerted_at,
    checkedAt: r.last_checked_at,
    checks: x.checks ?? 0,
    createdAt: r.created_at ?? null,
    status: r.status,
  };
}
export type PublicWatch = ReturnType<typeof publicRow>;

export function cronAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // 비밀값이 없으면 유료 조회가 걸린 크론은 돌리지 않는다
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export class CapReached extends Error {}

const enc = encodeURIComponent;
export const byDevice = (device: string, extra = "") => sb<WatchRow[]>(`watched_bookings?device_token=eq.${enc(device)}${extra}&order=created_at.desc&limit=20`);
export const byId = async (id: string, device: string) =>
  (await sb<WatchRow[]>(`watched_bookings?id=eq.${enc(id)}&device_token=eq.${enc(device)}&limit=1`))[0] ?? null;
export const patchRows = (ids: string[], body: Partial<WatchRow>) =>
  withoutExtraIfMissing(body, (b) => sb(`watched_bookings?id=in.(${ids.map(enc).join(",")})`, { method: "PATCH", body: b, prefer: "return=minimal" }));

// extra 칸(supabase/price-watch-v2.sql)을 아직 만들지 않았으면 그 칸만 빼고 다시 쓴다 → SQL 실행 전에도 지금처럼 돈다
export async function withoutExtraIfMissing<T>(body: Partial<WatchRow>, run: (b: Partial<WatchRow>) => Promise<T>): Promise<T> {
  try {
    return await run(body);
  } catch (e) {
    if (!("extra" in body) || !(e instanceof Error) || !/db 400/.test(e.message)) throw e;
    const { extra: _x, ...rest } = body;
    void _x;
    return run(rest);
  }
}

type StayKey = Pick<WatchRow, "property_token" | "hotel_name" | "check_in" | "check_out" | "adults" | "extra">;
export const agesOf = (r: Pick<WatchRow, "extra">): number[] => (Array.isArray(r.extra?.childAges) ? r.extra.childAges : []);
// 같은 숙소·날짜·인원(아동 나이 포함) 묶음 키: 크론이 묶음당 한 번만 조회한다
export const groupKey = (r: WatchRow) => [r.property_token, r.check_in, r.check_out, r.adults, agesOf(r).join(".")].join("|");

// 숙소 한 곳의 예약처 가격. 화면 검색과 같은 캐시 키를 써서 12시간 안에 본 값은 다시 사지 않는다.
// 캐시에 없어 실제로 조회해야 할 때만, 오늘 유료 호출 횟수(사용자 검색 포함, daily_api_usage)가 상한 이상이면 CapReached.
// 횟수를 올리는 일은 실제 호출하는 곳(lib/serpapi.ts)이 한다
// source: 크론 = batch (하루 상한 적용), 손님이 누른 '지금 다시 확인' = manual_refresh (상한으로 막지 않는다, 예약마다 10분 쿨다운은 화면 주소에서)
export async function stayPricesFor(s: StayKey, timeoutMs: number, source: PaidSource = "batch"): Promise<HotelPrices> {
  const params: Record<string, string> = {
    engine: "google_hotels",
    q: normalizeText(s.hotel_name.slice(0, 100)),
    check_in_date: s.check_in,
    check_out_date: s.check_out,
    adults: String(s.adults),
    currency: "KRW",
    hl: "ko",
    gl: "kr",
    property_token: s.property_token,
  };
  // 아동이 있으면 화면 검색(/api/hotels)과 같은 칸으로 넣는다 → 저장 키도 화면과 같다
  const ages = agesOf(s);
  if (ages.length) {
    params.children = String(ages.length);
    params.children_ages = ages.join(",");
  }
  // 저장 키는 화면(/api/hotels/prices)과 같이 숙소 이름(q) 없이 만든다 → 화면에서 본 가격을 크론이 다시 사지 않는다
  const { q: _name, ...keyParams } = params;
  void _name;
  const ck = cacheKey("travel", keyParams, null);
  const { data } = await cached<HotelPrices>(ck, priceCacheSec(s.check_in), async () => {
    // 같은 숙소·날짜·인원이 3시간 안에 조회돼 Supabase 에 남아 있으면 그 값 (화면 검색과 같은 키)
    const saved = await readDurable<HotelPrices>("stay_search_cache", ck, STAY_REUSE_SEC);
    if (saved) return saved.data;
    if (source === "batch" && (await paidCountToday()) >= dailyCap()) throw new CapReached();
    const fresh = shapePrices(await searchOnce(params, timeoutMs, source));
    writeDurable("stay_search_cache", ck, fresh, { kind: "price", source });
    return fresh;
  });
  return data;
}

// 받은 가격을 같은 조건의 예약 행들에 반영한다 (알림 기준은 행마다).
// 알림 3가지: ① 같은 방·같은 조건이 예약가보다 기준 금액 이상 ② 무료 취소 호텔 최저가가 처음 본 값보다 3% ③ 그 밖의 요금 최저가가 10%
// counter: 크론이 실제로 저장한 가격 기록 행 수를 셀 때만 넘긴다
export async function applyPrices(rows: WatchRow[], prices: HotelPrices, now: number, counter?: { saved: number }): Promise<WatchRow[]> {
  const s = rows[0];
  const nights = Math.round((Date.parse(s.check_out) - Date.parse(s.check_in)) / 86_400_000);
  const list = sellerRows(prices.sources, nights, s.hotel_name, { q: s.place ?? s.hotel_name, checkIn: s.check_in, checkOut: s.check_out, adults: s.adults });
  const taxExclusive = prices.taxExclusive === true;
  const minWon = alertMinWon();
  const nowIso = new Date(now).toISOString();
  const out: WatchRow[] = [];
  for (const r of rows) {
    const deadline = r.free_cancel_until ? kstDate(Date.parse(r.free_cancel_until)) : null;
    const x: WatchExtra = { ...(r.extra ?? {}) };
    const same = sameCondition(prices.rates ?? [], { adults: r.adults, roomName: x.roomName ?? null, breakfast: x.breakfast ?? null, deadline, taxExclusive });
    x.same = same ? { price: same.total, vendor: same.vendor, room: same.room, taxIncluded: same.taxIncluded } : null;
    const sameAlert = !!same && shouldAlert(r.booked_price, same.total, r.last_alerted_price, minWon);
    // 미국·캐나다처럼 기본 가격이 세금 전인 곳은 호텔 최저가 안내를 하지 않는다 (세금 포함 여부를 알 수 없다)
    const hotel = taxExclusive ? null : bestForRefundable(list, deadline);
    const other = taxExclusive ? null : bestOther(list);
    const h = step(x.hotel, hotel, (base, latest, last) => shouldHotelAlert(base, latest, last, hotelDropPct(), minWon), nowIso);
    const o = step(x.other, other, (base, latest, last) => shouldHotelAlert(base, latest, last, otherDropPct(), minWon), nowIso);
    x.hotel = h.low;
    x.other = o.low;
    x.checks = (x.checks ?? 0) + 1;
    const body: Partial<WatchRow> = {
      latest_lowest_price: hotel?.price ?? null,
      latest_lowest_vendor: hotel?.vendor ?? null,
      latest_free_cancel: hotel ? true : null,
      last_checked_at: nowIso,
      next_check_at: new Date(nextCheckAt(Date.parse(r.watch_until), now)).toISOString(),
      ...(sameAlert && same ? { last_alerted_price: same.total, alerted_at: nowIso } : {}),
      extra: x,
    };
    await patchRows([r.id], body);
    out.push({ ...r, ...body });
    // 알림은 한 번에 하나만: 같은 조건 > 무료취소 최저가 > 그 밖의 요금
    const base = { name: r.hotel_name, checkIn: r.check_in, checkOut: r.check_out, booked: r.booked_price };
    const n = sameAlert && same
      ? noticeText({ ...base, kind: "same", price: same.total, vendor: vendorName(same.vendor), taxIncluded: same.taxIncluded })
      : h.hit
        ? noticeText({ ...base, kind: "hotel", price: h.low.latest, base: h.low.base, vendor: vendorName(h.low.vendor) })
        : o.hit
          ? noticeText({ ...base, kind: "other", price: o.low.latest, base: o.low.base, vendor: vendorName(o.low.vendor) })
          : null;
    const kind = sameAlert && same ? "same" : h.hit ? "hotel" : o.hit ? "other" : null;
    if (n && kind) await notify({ device: r.device_token, watchId: r.id, kind, ...n }, now);
  }
  const hist = verifiedRow(s.property_token, s.hotel_name, prices.sources, { checkIn: s.check_in, checkOut: s.check_out, adults: s.adults, childAges: agesOf(s) }, now);
  if (hist) {
    const n = await recordPrices([hist]);
    if (counter) counter.saved += n;
  }
  return out;
}

// 호텔 최저가 한 칸 갱신: 처음 본 값이 기준가. 기준 비율만큼 내려가면 그 가격을 '안내한 가격'으로 남긴다 (다음 안내는 그보다 더 내려가야)
const vendorName = (k: string | null) => (k && HOTEL_SELLER_ALLOWLIST.some((s) => s.key === k) ? sellerDef(k as HotelSellerKey).ko : k);

// 지켜보기가 끝난 예약: 마감 하루 전 "끝까지 확인했어요" 요약 알림
export async function finalNotice(r: WatchRow, now: number) {
  const n = noticeText({ kind: "final", name: r.hotel_name, checkIn: r.check_in, checkOut: r.check_out, booked: r.booked_price, checks: r.extra?.checks ?? 0 });
  await notify({ device: r.device_token, watchId: r.id, kind: "final", ...n }, now);
}

function step(prev: Low | undefined, got: { price: number; vendor: string } | null, alert: (base: number | null, latest: number | null, last: number | null) => boolean, nowIso: string): { low: Low; hit: boolean } {
  const base = prev?.base ?? got?.price ?? null;
  const latest = got?.price ?? null;
  const hit = alert(base, latest, prev?.alerted ?? null);
  return {
    hit,
    low: {
      base,
      latest,
      vendor: got?.vendor ?? null,
      alerted: hit ? latest : (prev?.alerted ?? null),
      alertedAt: hit ? nowIso : (prev?.alertedAt ?? null),
    },
  };
}

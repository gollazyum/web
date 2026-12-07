// 가격 확인 시각 한 줄. 모든 화면(목록·지도·상세·홈·내 여행)이 같은 글자로 쓴다. 24시간제 (2026-12-02 C-9).
// 1분 안: "방금 확인" / 1시간 안: "12분 전 확인" / 1~23시간: "3시간 전 확인 · 12월 2일 14:15" / 24시간 이상: "12월 2일 14:15 확인" (한국 시각)
// at: Unix ms 숫자 또는 ISO 문자열

export function checkedMs(at: number | string | null | undefined): number | null {
  if (at === null || at === undefined || at === "") return null;
  const n = typeof at === "number" ? at : Date.parse(at);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function checkedText(at: number | string | null | undefined, now = Date.now()): string {
  const ms = checkedMs(at);
  if (ms === null) return "";
  const mins = Math.floor((now - ms) / 60_000);
  if (mins < 1) return "방금 확인";
  if (mins < 60) return `${mins}분 전 확인`;
  const d = new Date(ms + 9 * 3_600_000); // 한국 시각
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const when = `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${hh}:${mm}`;
  const hours = Math.floor(mins / 60);
  return hours < 24 ? `${hours}시간 전 확인 · ${when}` : `${when} 확인`;
}

// 확인한 지 이 시간이 넘은 가격 옆에만 '다시 확인하기' 버튼을 보인다 (누를 때만 유료 조회 1번)
export const RECHECK_AFTER_MS = 6 * 3_600_000;
export function needsRecheck(at: number | string | null | undefined, now = Date.now()): boolean {
  const ms = checkedMs(at);
  return ms !== null && now - ms > RECHECK_AFTER_MS;
}

// 배치·저장 기록(hotel_price_history.recorded_at 등)의 확인 시각 한 줄 (2026-11-28).
// 시각이 있는 값(ISO 문자열): 24시간제 (2026-12-02). 하루 안: "오늘 0:15 기준 · 약 3시간 전 확인" (1시간 안이면 "· 12분 전 확인"),
// 하루 넘으면 "11월 26일 14:00 기준" (한국 시각)
// 날짜만 있는 값("2026-11-28"): "오늘 기준" / "어제 기준" / "11월 26일 기준"
// '실시간'이라는 말은 쓰지 않는다
export function recordedText(at: string | null | undefined, now = Date.now()): string {
  if (!at) return "";
  const kst = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(at);
  const ms = dateOnly ? Date.parse(`${at}T00:00:00+09:00`) : Date.parse(at);
  if (!Number.isFinite(ms)) return "";
  const day = dateOnly ? at : kst(ms);
  const label = day === kst(now) ? "오늘" : day === kst(now - 86_400_000) ? "어제" : `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
  if (dateOnly) return `${label} 기준`;
  const h = new Date(ms + 9 * 3_600_000).getUTCHours();
  const m = new Date(ms + 9 * 3_600_000).getUTCMinutes();
  const base = `${label} ${h}:${String(m).padStart(2, "0")} 기준`;
  const mins = Math.floor((now - ms) / 60_000);
  if (mins < 0 || mins >= 24 * 60) return base;
  return mins < 60 ? `${base} · ${Math.max(1, mins)}분 전 확인` : `${base} · 약 ${Math.floor(mins / 60)}시간 전 확인`;
}

// 12시간이 지난 마지막 확인가 한 줄: "11월 30일 08:13 확인 · 변동 가능" (금액은 '예상' 꼬리표와 같이 쓴다)
export function staleText(at: number | string | null | undefined, now = Date.now()): string {
  const t = checkedText(at, now);
  return t ? `${t} · 변동 가능` : "";
}

// 홈 '평소보다 낮은 숙소' 카드: 기록한 날(한국 날짜 YYYY-MM-DD)까지 며칠 지났는지 → "오늘 기록" / "N일 전 기록" (2026-12-07 수정 4/4)
export function recordAgeDays(day: string | null | undefined, now = Date.now()): number | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const today = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
  const d = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  return d >= 0 ? d : 0;
}
export function recordAgeText(day: string | null | undefined, now = Date.now()): string {
  const d = recordAgeDays(day, now);
  return d === null ? "" : d === 0 ? "오늘 기록" : `${d}일 전 기록`;
}

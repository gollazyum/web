// 숙박 날짜 규칙 한 곳 (2026-12-02 Part 1 A-1). 서버(/api/trip-ai)와 화면(채팅·입력 시트)이 같은 함수를 쓴다.
// - 체크아웃은 늘 체크인 + 박 수. 체크아웃이 체크인보다 같거나 앞서는 값은 어떤 길로도 내보내지 않는다 (최소 1박)
// - "12월 2박"처럼 날짜 없이 달만 말하면: 그 달 첫 금요일. 그 금요일이 오늘보다 앞이면 오늘+7일 이후 가장 가까운 금요일
//   (그 달 안에 들어가지 않으면 자연스럽게 다음 달·다음 해로 넘어간다). 지난 달이면 내년 그 달
// - 날짜는 "YYYY-MM-DD" 문자열. 시간대와 상관없이 UTC 날짜 계산만 한다 (오늘은 부르는 쪽이 한국 날짜로 넘긴다)

const DAY = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const isIsoDate = (v: unknown): v is string => typeof v === "string" && ISO.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`));

export function plusDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export function nightsBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
}

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const pad = (n: number) => String(n).padStart(2, "0");

// 한국 날짜 (YYYY-MM-DD)
export function kstDay(now = Date.now()): string {
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}

// from 이후(같은 날 포함) 가장 가까운 금요일
export function fridayOnOrAfter(from: string): string {
  const d = weekday(from);
  return plusDays(from, (5 - d + 7) % 7);
}

// 달만 말했을 때의 체크인 (위 규칙). month: 1~12
export function monthCheckIn(month: number, today: string): string {
  const ty = Number(today.slice(0, 4));
  const tm = Number(today.slice(5, 7));
  const year = month < tm ? ty + 1 : ty;
  const first = fridayOnOrAfter(`${year}-${pad(month)}-01`);
  if (first >= today) return first;
  return fridayOnOrAfter(plusDays(today, 7));
}

// 박 수 1~30 (모르면 0)
export function clampNights(n: unknown): number {
  const v = typeof n === "number" ? Math.floor(n) : Number.NaN;
  return Number.isFinite(v) && v >= 1 ? Math.min(30, v) : 0;
}

// 체크인·체크아웃을 한 쌍으로 맞춘다. checkIn이 없으면 null.
// nights가 있으면 체크아웃 = 체크인 + nights (늘 우선). 없으면 받은 체크아웃이 체크인보다 뒤일 때만 쓰고, 아니면 1박
export function fixStayPair(checkIn: string, checkOut: string | null | undefined, nights = 0): { checkIn: string; checkOut: string; nights: number } | null {
  if (!isIsoDate(checkIn)) return null;
  const n = clampNights(nights);
  if (n) return { checkIn, checkOut: plusDays(checkIn, n), nights: n };
  if (isIsoDate(checkOut) && checkOut > checkIn) {
    const k = nightsBetween(checkIn, checkOut);
    if (k <= 30) return { checkIn, checkOut, nights: k };
  }
  return { checkIn, checkOut: plusDays(checkIn, 1), nights: 1 };
}

// 문장에 든 날짜 말: "12월 5일"·"12/5" → 그 날, "12월"만 → monthCheckIn. "N박" → 박 수. 아무것도 없으면 null
export function datesFromText(text: string, today: string): { checkIn: string; nights: number; byMonth: boolean } | null {
  const ty = Number(today.slice(0, 4));
  const day = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/) ?? text.match(/(?:^|[^\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/);
  const n = text.match(/(\d{1,2})\s*박/);
  const nights = n ? clampNights(Number(n[1])) : 0;
  if (day) {
    const m = Number(day[1]);
    const d = Number(day[2]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    let checkIn = `${ty}-${pad(m)}-${pad(d)}`;
    if (!isIsoDate(checkIn) || new Date(`${checkIn}T00:00:00Z`).getUTCDate() !== d) return null; // 2월 30일 같은 없는 날
    if (checkIn < today) checkIn = `${ty + 1}-${pad(m)}-${pad(d)}`;
    return { checkIn, nights, byMonth: false };
  }
  const month = text.match(/(\d{1,2})\s*월/);
  if (month) {
    const m = Number(month[1]);
    if (m < 1 || m > 12) return null;
    return { checkIn: monthCheckIn(m, today), nights, byMonth: true };
  }
  return null;
}

// AI가 준 날짜와 문장 속 날짜를 하나로: 문장에 날짜 말이 있으면 그 규칙이 먼저(호출마다 날짜가 흔들리지 않게),
// 없으면 AI 값을 쓰되 지난 날짜는 버린다. 박 수는 문장 > AI 체크아웃 차이. 늘 체크아웃 > 체크인 (최소 1박)
export function resolveStayDates(text: string, today: string, ai: { checkIn?: string; checkOut?: string; nights?: number } = {}): { checkIn: string; checkOut: string; nights: number } | null {
  const t = datesFromText(text, today);
  const aiNights = isIsoDate(ai.checkIn) && isIsoDate(ai.checkOut) && ai.checkOut > ai.checkIn ? nightsBetween(ai.checkIn, ai.checkOut) : clampNights(ai.nights);
  if (t) return fixStayPair(t.checkIn, null, t.nights || clampNights(aiNights) || 1);
  if (isIsoDate(ai.checkIn) && ai.checkIn >= today) return fixStayPair(ai.checkIn, ai.checkOut, clampNights(ai.nights));
  return null;
}

// 조건 창 '언제' 알약 글 (2026-12-02 Part 2-4): '12/4(금) – 12/6(일) · 2박'. 박수 = 체크아웃 − 체크인.
// 날짜가 하나라도 없거나 순서가 틀리면 지어내지 않고 '날짜 선택'
const DOW_KO = ["일", "월", "화", "수", "목", "금", "토"];
const mdDow = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}(${DOW_KO[weekday(iso)]})`;
export function stayPillText(checkIn: string, checkOut: string): string {
  if (!isIsoDate(checkIn) || !isIsoDate(checkOut)) return "날짜 선택";
  const n = nightsBetween(checkIn, checkOut);
  if (n < 1) return "날짜 선택";
  return `${mdDow(checkIn)} – ${mdDow(checkOut)} · ${n}박`;
}

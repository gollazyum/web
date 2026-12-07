// 전 세계 공항 검색. 목록은 public/airports.json (scripts/build-airports.mjs로 생성)
type Metro = [code: string, en: string, ko: string, cc: string, airports: string[]];
type Airport = [iata: string, name: string, city: string, cc: string, koCity: string, size: number];
type Data = { countries: Record<string, string>; metros: Metro[]; airports: Airport[] };

export type Place = {
  kind: "city" | "airport";
  code: string;
  title: string; // 목록에 크게 보이는 이름
  sub: string; // 도시·나라
  label: string; // 고른 뒤 입력칸에 들어가는 글자
  child?: boolean; // 도시 아래에 묶인 공항
};

let loading: Promise<Data> | null = null;

export function loadAirports(): Promise<Data> {
  loading ??= fetch("/airports.json")
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<Data>;
    })
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, "");
}

function scoreText(q: string, text: string, starts: number, contains: number): number {
  if (!text) return 0;
  const t = norm(text);
  if (t.startsWith(q)) return starts;
  return t.includes(q) ? contains : 0;
}

function cityName(a: Airport): string {
  return a[4] || a[2] || a[1];
}

// 자주 찾는 공항의 한국어 이름. 없으면 한국어 도시 이름 + '공항', 그것도 없으면 영어 이름
export const KO_AIRPORT: Record<string, string> = {
  ICN: "인천국제공항", GMP: "김포국제공항", PUS: "김해국제공항", CJU: "제주국제공항", TAE: "대구국제공항", CJJ: "청주국제공항",
  NRT: "나리타국제공항", HND: "하네다공항", KIX: "간사이국제공항", ITM: "이타미공항", UKB: "고베공항", NGO: "주부국제공항",
  FUK: "후쿠오카공항", CTS: "신치토세공항", OKA: "나하공항", KOJ: "가고시마공항", KMJ: "구마모토공항", HIJ: "히로시마공항",
  TPE: "타오위안국제공항", TSA: "쑹산공항", KHH: "가오슝국제공항", HKG: "홍콩국제공항", MFM: "마카오국제공항",
  PVG: "푸둥국제공항", SHA: "훙차오국제공항", PEK: "서우두국제공항", PKX: "다싱국제공항",
  BKK: "수완나품공항", DMK: "돈므앙공항", HKT: "푸껫국제공항", CNX: "치앙마이국제공항",
  SGN: "떤선녓국제공항", HAN: "노이바이국제공항", DAD: "다낭국제공항", CXR: "깜란국제공항", PQC: "푸꾸옥국제공항",
  SIN: "창이공항", KUL: "쿠알라룸푸르국제공항", BKI: "코타키나발루국제공항", MNL: "니노이아키노국제공항", CEB: "막탄세부국제공항",
  DPS: "응우라라이국제공항", CGK: "수카르노하타국제공항", GUM: "괌국제공항", SPN: "사이판국제공항",
};

function airportName(a: Airport): string {
  return KO_AIRPORT[a[0]] ?? (a[4] ? `${a[4]} 공항` : a[1]);
}

function airportPlace(a: Airport, d: Data, child = false): Place {
  const country = d.countries[a[3]] ?? a[3];
  return {
    kind: "airport",
    code: a[0],
    title: `${airportName(a)} (${a[0]})`,
    sub: `${cityName(a)}, ${country}`,
    label: `${cityName(a)} (${a[0]})`,
    child,
  };
}

export function searchPlaces(d: Data, input: string, limit = 8): Place[] {
  const q = norm(input);
  if (!q) return [];
  const upper = input.trim().toUpperCase();
  const byCode = new Map(d.airports.map((a) => [a[0], a]));

  const metros = d.metros
    .map((m) => {
      const s = Math.max(
        m[0] === upper ? 100 : 0,
        scoreText(q, m[2], 92, 50),
        scoreText(q, m[1], 90, 50),
        m[4].includes(upper) ? 96 : 0,
      );
      return { m, s };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);

  const airports = d.airports
    .map((a) => {
      const s = Math.max(
        a[0] === upper ? 98 : 0,
        scoreText(q, a[4], 85, 45),
        scoreText(q, a[2], 75, 40),
        scoreText(q, a[1], 65, 35),
        scoreText(q, d.countries[a[3]] ?? "", 30, 0),
      );
      // 큰 공항, 한국어 이름이 있는 인기 여행지를 위로
      return { a, s: s ? s + a[5] + (a[4] ? 3 : 0) : 0 };
    })
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s);

  const out: Place[] = [];
  const shown = new Set<string>();
  for (const { m } of metros.slice(0, 2)) {
    const country = d.countries[m[3]] ?? m[3];
    out.push({
      kind: "city",
      code: m[0],
      title: `${m[2]} · ${m[1]}`,
      sub: `${country} · 모든 공항 (${m[4].join(", ")})`,
      label: `${m[2]} 모든 공항 (${m[0]})`,
    });
    for (const code of m[4]) {
      const a = byCode.get(code);
      if (a && !shown.has(code)) {
        out.push(airportPlace(a, d, true));
        shown.add(code);
      }
    }
  }
  let extra = 0;
  for (const { a } of airports) {
    if (extra >= limit) break;
    if (shown.has(a[0])) continue;
    out.push(airportPlace(a, d));
    shown.add(a[0]);
    extra++;
  }
  return out;
}

// 도시 코드(SEL)는 그 도시 공항들(ICN,GMP)로 바꾼다. 실시간 가격 서버는 공항 코드만 받는다
// 도시 전체 검색에 넣지 않는 공항: 국제선이 거의 없어 같이 넣으면 검색 전체가 0편으로 오는 곳 (2026-12-07 확인: ICN,GMP→KIX,ITM,UKB 0편, KIX,ITM 48편)
const CITY_SEARCH_SKIP = new Set(["UKB", "OKD"]);
export function flightAirports(codes: string[]): string[] {
  const ok = codes.filter((c) => !CITY_SEARCH_SKIP.has(c));
  return (ok.length ? ok : codes).slice(0, 4);
}

export async function airportsFor(code: string): Promise<string> {
  try {
    const d = await loadAirports();
    const metro = d.metros.find((m) => m[0] === code);
    if (metro) return flightAirports(metro[4]).join(",");
  } catch {
    // 목록을 못 받으면 코드 그대로 보낸다
  }
  return code;
}

// 주소에 코드만 있을 때 입력칸·결과 머리에 보여 줄 이름 ("서울 모든 공항 (SEL)", "인천 (ICN)", "도쿄 나리타 (NRT)").
// 카드와 같은 이름(cityForCode)을 써서 검색 칸·결과 머리·카드가 같은 이름이 되게 한다
export function labelForCode(d: Data, code: string): string {
  const metro = d.metros.find((m) => m[0] === code);
  if (metro) return `${metro[2] || metro[1]} 모든 공항 (${code})`;
  const city = cityForCode(d, code);
  return city === code ? code : `${city} (${code})`;
}

// 공항 코드 → 도시 이름 ("ICN" → "인천", "TYO" → "도쿄"). 모르면 코드 그대로
// 한 도시에 공항이 여럿이면 공항 이름까지 (인천·김포, 나리타·하네다 …)
const AIRPORT_KO: Record<string, string> = {
  ICN: "인천",
  GMP: "김포",
  NRT: "도쿄 나리타",
  HND: "도쿄 하네다",
  KIX: "오사카 간사이",
  ITM: "오사카 이타미",
  BKK: "방콕 수완나품",
  DMK: "방콕 돈므앙",
  TPE: "타이베이 타오위안",
  TSA: "타이베이 쑹산",
  PVG: "상하이 푸둥",
  SHA: "상하이 훙차오",
  PEK: "베이징 서우두",
  PKX: "베이징 다싱",
  CGK: "자카르타",
};
export function cityForCode(d: Data, code: string): string {
  if (AIRPORT_KO[code]) return AIRPORT_KO[code];
  const metro = d.metros.find((m) => m[0] === code);
  if (metro) return metro[2] || metro[1];
  const a = d.airports.find((x) => x[0] === code);
  return a ? cityName(a) : code;
}

// "도쿄 모든 공항 (TYO)", "nrt" 처럼 이미 코드가 보이면 바로 꺼낸다
export function codeFromText(input: string): string | null {
  const text = input.trim();
  const inParens = text.match(/\(([A-Za-z]{3})\)\s*$/);
  if (inParens) return inParens[1].toUpperCase();
  if (/^[A-Za-z]{3}$/.test(text)) return text.toUpperCase();
  return null;
}

// 숙소 검색창용 도시 추천. 공항 목록의 도시 이름을 모아 쓴다 (호텔 이름은 /api/places에서)
export type CityHit = { name: string; sub: string };

export function searchCities(d: Data, input: string, limit = 6): CityHit[] {
  const q = norm(input);
  if (!q) return [];
  const best = new Map<string, { hit: CityHit; s: number }>();
  for (const a of d.airports) {
    // 공항 코드(KIX, NRT)를 치면 그 공항이 있는 도시를 맨 위에 (P1-2)
    const code = q.length === 3 && a[0].toLowerCase() === q ? 200 : 0;
    const s = Math.max(code, scoreText(q, a[4], 90, 45), scoreText(q, a[2], 80, 40));
    if (!s) continue;
    const name = cityName(a);
    const key = `${name}|${a[3]}`;
    const score = s + a[5] + (a[4] ? 3 : 0);
    const prev = best.get(key);
    if (!prev || prev.s < score) {
      const country = d.countries[a[3]] ?? a[3];
      best.set(key, { hit: { name, sub: a[4] && a[2] ? `${a[2]}, ${country}` : country }, s: score });
    }
  }
  // 도시 코드(OSA, TYO, SEL)도 그 도시로
  if (q.length === 3) {
    const m = d.metros.find((x) => x[0].toLowerCase() === q);
    if (m) {
      const name = m[2] || m[1];
      best.set(`${name}|${m[3]}`, { hit: { name, sub: d.countries[m[3]] ?? m[3] }, s: 300 });
    }
  }
  return [...best.values()]
    .sort((x, y) => y.s - x.s)
    .slice(0, limit)
    .map((x) => x.hit);
}

// 공항 짧은 한국어 이름 ("NRT" → "나리타", "KIX" → "간사이"). 모르면 코드 그대로 (항공 빈 결과 안내 칩)
export function airportShort(code: string): string {
  const ko = KO_AIRPORT[code];
  return ko ? ko.replace(/(국제)?공항$/, "") || code : code;
}

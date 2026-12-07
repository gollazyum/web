import { popularCity } from "./popular-stay-cities";
import { cityKo } from "./trip";

// 도시 키(city_key): 영어 소문자 슬러그 하나로 통일한다 ('벳푸' · 'Beppu' · ' BEPPU ' → 'beppu').
// hotels_master에 저장할 때와 읽을 때 모두 cityKey()를 거친다. 화면에 보일 이름은 cityLabel()로 되돌린다.
// 1) 대소문자·공백·'도쿄도' 같은 행정 구역 접미사를 맞추고
// 2) 아래 표(대표 한글·영문 이름)에 있으면 그 슬러그 ("도쿄 신주쿠"처럼 도시 이름이 들어 있어도 같은 도시)
// 3) 표에 없으면 영문은 그대로 슬러그로, 한글은 로마자로 바꿔 슬러그로 만든다 (같은 글자면 늘 같은 슬러그)

type CityAlias = { key: string; names: string[] };

// 대표 한글·영문 이름 (앞 12곳은 lib/popular-stay-cities.ts와 같다). 첫 번째 한글 이름이 화면에 보일 이름
export const CITY_ALIASES: readonly CityAlias[] = [
  { key: "tokyo", names: ["도쿄", "동경", "tokyo"] },
  { key: "osaka", names: ["오사카", "osaka"] },
  { key: "fukuoka", names: ["후쿠오카", "fukuoka"] },
  { key: "kyoto", names: ["교토", "kyoto"] },
  { key: "sapporo", names: ["삿포로", "sapporo"] },
  { key: "okinawa", names: ["오키나와", "나하", "okinawa", "naha"] },
  { key: "bangkok", names: ["방콕", "bangkok"] },
  { key: "danang", names: ["다낭", "da nang", "danang"] },
  { key: "nhatrang", names: ["나트랑", "냐짱", "nha trang", "nhatrang"] },
  { key: "taipei", names: ["타이베이", "타이페이", "taipei"] },
  { key: "paris", names: ["파리", "paris"] },
  { key: "london", names: ["런던", "london"] },
  { key: "beppu", names: ["벳푸", "벳부", "베푸", "beppu"] },
  { key: "yufuin", names: ["유후인", "yufuin"] },
  { key: "oita", names: ["오이타", "oita"] },
  { key: "kitakyushu", names: ["기타큐슈", "키타큐슈", "kitakyushu"] },
  { key: "nagasaki", names: ["나가사키", "nagasaki"] },
  { key: "kumamoto", names: ["구마모토", "쿠마모토", "kumamoto"] },
  { key: "kagoshima", names: ["가고시마", "kagoshima"] },
  { key: "nagoya", names: ["나고야", "nagoya"] },
  { key: "kobe", names: ["고베", "kobe"] },
  { key: "nara", names: ["나라", "nara"] },
  { key: "yokohama", names: ["요코하마", "yokohama"] },
  { key: "hakone", names: ["하코네", "hakone"] },
  { key: "hiroshima", names: ["히로시마", "hiroshima"] },
  { key: "kanazawa", names: ["가나자와", "kanazawa"] },
  { key: "hakodate", names: ["하코다테", "hakodate"] },
  { key: "otaru", names: ["오타루", "otaru"] },
  { key: "takamatsu", names: ["다카마쓰", "다카마츠", "takamatsu"] },
  { key: "matsuyama", names: ["마쓰야마", "마츠야마", "matsuyama"] },
  { key: "shizuoka", names: ["시즈오카", "shizuoka"] },
  { key: "seoul", names: ["서울", "seoul"] },
  { key: "busan", names: ["부산", "busan"] },
  { key: "jeju", names: ["제주", "jeju"] },
  { key: "gangneung", names: ["강릉", "gangneung"] },
  { key: "gyeongju", names: ["경주", "gyeongju"] },
  { key: "yeosu", names: ["여수", "yeosu"] },
  { key: "sokcho", names: ["속초", "sokcho"] },
  { key: "hong-kong", names: ["홍콩", "hong kong", "hongkong"] },
  { key: "macau", names: ["마카오", "macau", "macao"] },
  { key: "singapore", names: ["싱가포르", "싱가폴", "singapore"] },
  { key: "shanghai", names: ["상하이", "상해", "shanghai"] },
  { key: "beijing", names: ["베이징", "북경", "beijing"] },
  { key: "qingdao", names: ["칭다오", "qingdao"] },
  { key: "hanoi", names: ["하노이", "hanoi"] },
  { key: "ho-chi-minh", names: ["호치민", "호찌민", "ho chi minh", "hochiminh", "saigon"] },
  { key: "phu-quoc", names: ["푸꾸옥", "푸쿠옥", "phu quoc", "phuquoc"] },
  { key: "dalat", names: ["달랏", "dalat", "da lat"] },
  { key: "chiang-mai", names: ["치앙마이", "chiang mai", "chiangmai"] },
  { key: "phuket", names: ["푸켓", "phuket"] },
  { key: "pattaya", names: ["파타야", "pattaya"] },
  { key: "kaohsiung", names: ["가오슝", "kaohsiung"] },
  { key: "cebu", names: ["세부", "cebu"] },
  { key: "boracay", names: ["보라카이", "boracay"] },
  { key: "manila", names: ["마닐라", "manila"] },
  { key: "bali", names: ["발리", "bali"] },
  { key: "kuala-lumpur", names: ["쿠알라룸푸르", "kuala lumpur"] },
  { key: "kota-kinabalu", names: ["코타키나발루", "kota kinabalu"] },
  { key: "guam", names: ["괌", "guam"] },
  { key: "saipan", names: ["사이판", "saipan"] },
  { key: "honolulu", names: ["호놀룰루", "하와이", "honolulu", "hawaii"] },
  { key: "new-york", names: ["뉴욕", "new york"] },
  { key: "los-angeles", names: ["로스앤젤레스", "엘에이", "los angeles"] },
  { key: "rome", names: ["로마", "rome"] },
  { key: "barcelona", names: ["바르셀로나", "barcelona"] },
  { key: "prague", names: ["프라하", "prague"] },
];

const HANGUL = /[가-힣]/;

// 대소문자·공백·행정 구역 접미사 맞추기
export function cityText(v: string): string {
  return cityKo(v).toLowerCase().replace(/\s+/g, " ").trim();
}

// 이름이 글 안에 들어 있는지. 영문은 낱말 단위로만 (예: 'nara'가 'naraya' 안에서 걸리지 않게)
function hasName(t: string, n: string): boolean {
  if (t === n) return true;
  if (HANGUL.test(n)) return t.includes(n);
  return new RegExp(`(^|[^a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(t);
}

// ---------- 한글 → 로마자 (표에 없는 도시용. 국어의 로마자 표기법 기본 대응, 소리 바뀜은 반영하지 않는다) ----------
const INITIAL = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"];
const MEDIAL = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"];
const FINAL = ["", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l", "p", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t"];

export function romanize(v: string): string {
  let out = "";
  for (const ch of v) {
    const c = ch.codePointAt(0)! - 0xac00;
    if (c < 0 || c > 11171) {
      out += ch;
      continue;
    }
    out += INITIAL[Math.floor(c / 588)] + MEDIAL[Math.floor((c % 588) / 28)] + FINAL[c % 28];
  }
  return out;
}

function slugify(v: string): string {
  return romanize(v)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const isCityKey = (v: string) => SLUG.test(v);

// 도시 이름(한글·영문, 대소문자·공백 상관없이) → 영어 소문자 슬러그. 비어 있으면 ""
export function cityKey(v: string | null | undefined): string {
  const t = cityText(v ?? "");
  if (!t) return "";
  const pop = popularCity(t);
  if (pop) return pop;
  for (const c of CITY_ALIASES) if (c.names.some((n) => hasName(t, n))) return c.key;
  // 이미 슬러그면 그대로 (cityKey(cityKey(x)) === cityKey(x))
  return SLUG.test(t) ? t : slugify(t);
}

// 슬러그 → 화면에 보일 한글 이름 (표에 없으면 슬러그 그대로)
export function cityLabel(key: string | null | undefined): string {
  const k = cityKey(key);
  const c = CITY_ALIASES.find((x) => x.key === k);
  return c?.names.find((n) => HANGUL.test(n)) ?? key ?? "";
}

// 가격 기록의 place 칸 → 화면에 쓸 도시 이름. 새 기록은 영어 슬러그('osaka'), 예전 기록은 한글('오사카')이 섞여 있다.
// 슬러그면 한글 이름으로 바꾸고(표에 없으면 그대로), 한글 등 다른 글자는 그대로 둔다
export function placeLabel(place: string): string {
  const t = place.trim();
  return SLUG.test(t) ? cityLabel(t) : t;
}

// 새 가격 기록에 넣을 place: 알 수 있는 도시면 영어 소문자 슬러그 하나로, 모르는 지명은 입력 글자 그대로 (지어내지 않는다)
export function placeForRecord(q: string): string {
  const pop = popularCity(cityText(q));
  if (pop) return pop;
  const t = cityText(q);
  const hit = CITY_ALIASES.find((c) => c.names.some((n) => hasName(t, n)));
  return hit ? hit.key : q.trim();
}

// 검색어가 도시 이름 그 자체일 때만 (예: '오사카' · 'Osaka' · '오사카부' · ' OSAKA ') 대표 한글 이름 하나로 맞춘다 (2026-12-02 B-4).
// 같은 도시를 다른 글자로 찾아도 같은 검색·같은 저장분(3시간 재사용)을 쓰게. '오사카 난바'처럼 동네가 붙으면 그대로 둔다
export function canonicalCityQuery(q: string): string {
  const raw = q.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
  const t = cityText(q);
  if (!t) return q;
  const hit = CITY_ALIASES.find((c) => c.names.some((n) => n.toLowerCase() === t || n.toLowerCase() === raw));
  if (!hit) return q;
  return hit.names.find((n) => HANGUL.test(n)) ?? q;
}

// 기록을 읽을 때 쓰는 place 별칭: 슬러그 + 표의 이름 + 행정 구역 접미사를 붙인 한글 이름 ('오사카부' · '도쿄도' 등, 예전 기록에 섞여 있다)
export function placeVariants(keyOrName: string): string[] {
  const k = cityKey(keyOrName);
  if (!k) return [];
  const names = CITY_ALIASES.find((c) => c.key === k)?.names ?? [];
  const out = new Set<string>([k, keyOrName.trim(), ...names]);
  for (const n of names) if (HANGUL.test(n)) for (const suf of ["부", "도", "현", "시"]) out.add(`${n}${suf}`);
  return [...out].filter(Boolean);
}

// 아는 도시면 영어 소문자 슬러그, 모르면 "" (2026-12-02 D-12). 새 가격 기록의 place 는 이 값만 쓴다 → 호텔 이름·모르는 글자가 place 에 들어가지 않는다
export function knownCityKey(v: string | null | undefined): string {
  const t = cityText(v ?? "");
  if (!t) return "";
  const pop = popularCity(t);
  if (pop) return pop;
  return CITY_ALIASES.find((c) => c.key === t || c.names.some((n) => hasName(t, n)))?.key ?? "";
}

// ---------- 2026-12-07 수정 2-7: place 저장=영문 소문자 키 / 조회=한·영 별칭 ----------
// 호텔·숙소 이름으로 보이는 글자 (도시로 저장하지 않는다)
const LODGING = /호텔|hotel|리조트|resort|료칸|ryokan|旅館|호스텔|hostel|게스트\s*하우스|guest\s*house|\binn\b|레지던스|residence|아파트|apartment|콘도|condo|펜션|모텔|motel|빌라|villa|suites?\b|스위트/i;
export const looksLikeLodging = (v: string) => LODGING.test(v.normalize("NFC"));

// 새로 저장하는 모든 가격 기록·저장분의 place: 아는 도시면 영어 소문자 키('tokyo'), 모르면 null (안전 처리: 지어내지 않는다).
// '도쿄 신주쿠 호텔 그레이서리'처럼 도시 이름이 섞인 숙소 이름도 도시 키만 남는다. 도시를 모르는 숙소 이름은 null
export function placeKeyForSave(v: string | null | undefined): string | null {
  return knownCityKey(v) || null;
}

// 읽을 때(평균·최저가): 영문 키 + 예전 한글 별칭을 IN 조건으로 같이 묶는다 ('tokyo' → ['tokyo','도쿄','동경','도쿄도',…])
export function placeKeysForRead(v: string | null | undefined): string[] {
  const k = knownCityKey(v);
  return k ? placeVariants(k) : [];
}

// hotels_master.city_key: 아는 도시는 그 키, 모르는 지명은 슬러그(예전과 같음), 숙소 이름으로 보이면 'unknown' (호텔 이름이 도시 키가 되지 않게)
export function masterCityKey(v: string | null | undefined): string {
  const k = knownCityKey(v);
  if (k) return k;
  if (!v || looksLikeLodging(v)) return "unknown";
  return cityKey(v) || "unknown";
}

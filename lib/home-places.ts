// 첫 화면 '인기 여행지' 사진 카드와 PC 홈 배경 사진.
// 사진은 Unsplash 무료 사진(Unsplash License: 상업 이용 가능, 출처 표기 없어도 됨)을 Unsplash 이미지 서버에서 바로 받는다.
// 사진을 바꾸려면 photo 값(images.unsplash.com/ 뒤의 'photo-…' 부분)만 바꾼다. plus.unsplash.com(유료) 사진은 쓰지 않는다
// 도시 목록은 2026-11-04에 숙소 결과가 나오는 것을 확인한 곳만 둔다

// local: public/images/places/<local>-<폭>.webp 로 직접 올린 사진 (초록이 2026-11-30에 준 사진). 있으면 photo(Unsplash) 대신 쓴다.
// alt: 사진에 무엇이 보이는지 한국어로 (화면 낭독기용)
export type HomePlace = { name: string; country: string; photo: string; local?: string; alt?: string };

export const HOME_PLACES: HomePlace[] = [
  { name: "오사카", country: "일본", photo: "photo-1759746334715-fae30ec56600" }, // 도톤보리 밤거리
  { name: "후쿠오카", country: "일본", photo: "photo-1605472759650-41559421cef0" }, // 후쿠오카 타워와 해변
  { name: "도쿄", country: "일본", photo: "photo-1513407030348-c983a97b98d8", local: "tokyo", alt: "밤에 주황빛으로 불 켜진 도쿄 타워와 도심 야경" },
  { name: "삿포로", country: "일본", photo: "photo-1519105467443-4779d0fb729d" }, // 삿포로 겨울
  { name: "오키나와", country: "일본", photo: "photo-1633311764953-e415d9c074ab", local: "okinawa", alt: "초록 풀이 덮인 바위섬과 투명한 청록빛 오키나와 바다" },
  { name: "다낭", country: "베트남", photo: "photo-1701396173275-835886dd72ce" }, // 불 켜진 용다리
  { name: "방콕", country: "태국", photo: "photo-1768392810963-017c92313d79" }, // 짜오프라야강과 왓아룬
  { name: "타이베이", country: "대만", photo: "photo-1572716402589-c1a2cf470502", local: "taipei", alt: "해 질 녘 주황빛 하늘 아래 타이베이 101과 시내 풍경" },
];

// PC 홈 위쪽 넓은 배경 사진 (밝은 바다)
export const HOME_HERO_PHOTO = "photo-1785733159162-b4f81a8ad444";

// Unsplash 이미지 서버가 원하는 크기로 잘라서 보내 준다 (원본 3000px을 받지 않게)
export function photoUrl(photo: string, w: number, h: number): string {
  return `https://images.unsplash.com/${photo}?w=${w}&h=${h}&fit=crop&auto=format&q=70`;
}

// 직접 올린 사진의 미리 만든 폭 (4:3, WebP). next/image가 요청한 폭보다 크거나 같은 것 중 가장 작은 파일을 준다
export const LOCAL_PHOTO_WIDTHS = [240, 360, 480, 720, 960] as const;

export function localPhotoUrl(local: string, w: number): string {
  const fit = LOCAL_PHOTO_WIDTHS.find((x) => x >= w) ?? LOCAL_PHOTO_WIDTHS[LOCAL_PHOTO_WIDTHS.length - 1];
  return `/images/places/${local}-${fit}.webp`;
}

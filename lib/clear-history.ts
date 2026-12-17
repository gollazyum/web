// 마이의 '기록 지우기': 이 브라우저에 남긴 서비스 저장을 모두 지운다 (담아 둔 숙소, 취향, 여행 체크, 가격·검색 캐시, 예전 버전 저장)
// 단, 지켜보는 예약은 서버에 기기 번호(tb-device-v1)로 묶여 있어서, 이 번호를 지우면 예약이 서버에 남은 채
// 다시 볼 수 없게 된다. 그래서 기기 번호는 남긴다 (지켜보기는 지켜보기 화면에서 멈춘다, 2026-12-17)
const PREFIXES = ["tb-", "gollazyum:", "lowboti:"];
export const KEEP_KEYS = ["tb-device-v1"];

function drop(store: Storage) {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && PREFIXES.some((p) => k.startsWith(p)) && !KEEP_KEYS.includes(k)) keys.push(k);
  }
  keys.forEach((k) => store.removeItem(k));
  return keys.length;
}

export function clearAllHistory(): number {
  let n = 0;
  try {
    n += drop(localStorage);
  } catch {
    // 저장소를 못 쓰는 브라우저는 지울 것도 없다
  }
  try {
    n += drop(sessionStorage);
  } catch {
    // 위와 같음
  }
  return n;
}

// 둘러보기·홈 '지금 상황에 맞게'·도우미가 함께 쓰는 할 일 목록 (2026-12-04 예약 비서 개편).
// 상황 3개(예약 전 · 예약 후 · 문제 생겼을 때) × 상품 4개(숙소 · 항공 · eSIM · 액티비티).
// 원칙: 도우미는 비교·정리·알림·안내까지만 한다. 예약·결제·취소는 이용자가 공식 예약처에서 직접 한다.
// 숙소만 깊게(검색·비교·가격 지킴이), 항공은 검색까지, eSIM·액티비티는 확인할 것 안내 수준이다.
// examples는 도우미에게 그대로 보내는 문장이다 (누를 때만 AI 1회).
// 예시의 달은 고정하면 지난 날짜가 되므로 한국 시간 기준 다음 달(M)로 채운다.

import { nextMonthKst } from "@/lib/chat-examples";
const M = nextMonthKst();

export type Situation = "before" | "after" | "trouble";
export type Product = "stay" | "flight" | "esim" | "activity";
export type TopicIcon = "pin" | "compare" | "chart" | "shield" | "bell" | "doc" | "check" | "mail" | "plane" | "bag" | "wifi" | "ticket" | "alert";

// action: 도우미 대화 말고 사이트에 이미 있는 화면으로 바로 가는 버튼
//   stay: 홈 숙소 검색 / flight: 홈 항공권 검색 / trips: 지켜보기 (예약 등록·확정 메일 붙여 넣기)
export type TopicAction = { kind: "stay" | "flight" | "trips"; label: string };

export type HelperTopic = {
  id: string;
  sit: Situation;
  prod: Product;
  icon: TopicIcon;
  title: string; // 한 줄 약속
  desc: string; // 무엇을 해 드리는지
  examples: string[]; // 도우미에게 보낼 문장 (첫 번째가 대표)
  action?: TopicAction;
};

export const SITUATIONS: { id: Situation; label: string }[] = [
  { id: "before", label: "예약 전" },
  { id: "after", label: "예약 후" },
  { id: "trouble", label: "문제 생겼을 때" },
];

export const PRODUCTS: { id: Product; label: string }[] = [
  { id: "stay", label: "숙소" },
  { id: "flight", label: "항공" },
  { id: "esim", label: "eSIM" },
  { id: "activity", label: "액티비티" },
];

export const HELPER_TOPICS: HelperTopic[] = [
  // ---------- 예약 전 ----------
  {
    id: "area",
    sit: "before",
    prod: "stay",
    icon: "pin",
    title: "묵을 동네부터 정하기",
    desc: "이동 편한 동네·쇼핑·조용함 중 2~3곳으로 좁혀요",
    examples: ["도쿄 처음 가는데 어느 동네에 묵으면 이동이 편할까요?", "오사카에서 공항 오가기 편한 동네 알려 주세요"],
  },
  {
    id: "compare",
    sit: "before",
    prod: "stay",
    icon: "compare",
    title: "후보 호텔 2~3곳 한눈에 비교",
    desc: "세금 포함 총액·무료 취소·후기를 나란히 보여 드려요",
    examples: [`${M}월 도쿄 신주쿠 2박, 성인 2명, 역 가까운 곳으로 찾아 줘`, "후쿠오카 2박, 무료 취소 되는 곳 중 총액 낮은 순"],
    action: { kind: "stay", label: "조건 넣고 바로 찾기" },
  },
  {
    id: "timing",
    sit: "before",
    prod: "stay",
    icon: "chart",
    title: "지금 예약해도 될까?",
    desc: "최근 기록된 같은 조건 가격과 견줘서 알려 드려요",
    examples: [`오사카 ${M}월 20일부터 2박, 지금 예약해도 괜찮을까요?`],
  },
  {
    id: "cancel-terms",
    sit: "before",
    prod: "stay",
    icon: "shield",
    title: "결제 전 취소 조건 확인",
    desc: "위약금이 언제부터 붙는지 쉬운 말로 정리해요",
    examples: ["무료 취소 요금이랑 환불 불가 요금, 어떤 걸 골라야 해요?", "취소 마감 시간이 현지 시간이면 한국 시간으로 몇 시예요?"],
  },
  {
    id: "flight-total",
    sit: "before",
    prod: "flight",
    icon: "plane",
    title: "항공권 총액으로 찾기",
    desc: "왕복·인원 기준 총액이 낮은 편부터 보여 드려요",
    examples: [`인천에서 오사카 왕복, ${M}월 20일 가서 23일 오는 직항`],
    action: { kind: "flight", label: "항공권 조건 넣기" },
  },
  {
    id: "baggage",
    sit: "before",
    prod: "flight",
    icon: "bag",
    title: "위탁 수하물 포함인지 확인",
    desc: "특가 요금에서 빠지기 쉬운 것을 결제 전에 짚어 드려요",
    examples: ["저비용 항공 특가 결제하기 전에 수하물은 뭘 확인해야 해요?"],
  },
  {
    id: "esim-pick",
    sit: "before",
    prod: "esim",
    icon: "wifi",
    title: "eSIM 고를 때 볼 것",
    desc: "데이터 양·기간·내 휴대폰 지원 여부를 순서대로 확인해요",
    examples: ["일본 5일 여행 eSIM 고를 때 뭘 확인하면 돼요?"],
  },
  {
    id: "activity-terms",
    sit: "before",
    prod: "activity",
    icon: "ticket",
    title: "입장권·투어 결제 전 확인",
    desc: "날짜 변경·취소 규정·바우처 받는 방법을 정리해요",
    examples: ["입장권이나 투어 예약하기 전에 꼭 확인할 게 뭐예요?"],
  },

  // ---------- 예약 후 ----------
  {
    id: "price-drop",
    sit: "after",
    prod: "stay",
    icon: "bell",
    title: "가격 내려가면 알림",
    desc: "무료 취소 마감 전까지 같은 조건 가격을 다시 확인해요",
    examples: ["무료 취소로 예약했는데 더 싸지면 어떻게 다시 예약해요?"],
    action: { kind: "trips", label: "내 예약 등록하기" },
  },
  {
    id: "price-match",
    sit: "after",
    prod: "stay",
    icon: "doc",
    title: "최저가 보장제 신청",
    desc: "예약처별로 확인할 조건과 캡처해 둘 화면을 알려 드려요",
    examples: ["예약하고 나서 다른 사이트가 더 싸요. 최저가 보장 신청하려면 뭘 준비해요?"],
  },
  {
    id: "confirm",
    sit: "after",
    prod: "stay",
    icon: "check",
    title: "예약이 확정됐는지 확인",
    desc: "호텔에 보낼 확인 메일을 영어·일본어로 써 드려요",
    examples: ["호텔에 예약이 잘 들어갔는지 확인하는 짧은 영어 메일 써 줘"],
  },
  {
    id: "gather",
    sit: "after",
    prod: "stay",
    icon: "mail",
    title: "다른 곳 예약도 모으기",
    desc: "확정 메일 내용을 붙여 넣거나 사진으로 올려 지켜보기에 더해요",
    examples: ["다른 사이트에서 예약한 숙소도 지켜보기에 넣을 수 있어요?"],
    action: { kind: "trips", label: "지켜보기에서 추가하기" },
  },
  {
    id: "flight-ready",
    sit: "after",
    prod: "flight",
    icon: "plane",
    title: "출발 전 항공 확인할 것",
    desc: "온라인 체크인·좌석·수하물 규정을 순서대로 챙겨요",
    examples: ["항공권 예약하고 출발 전에 확인할 것 알려 주세요"],
  },
  {
    id: "esim-install",
    sit: "after",
    prod: "esim",
    icon: "wifi",
    title: "eSIM 설치는 언제?",
    desc: "출국 전 설치하고 현지에서 켜는 순서를 알려 드려요",
    examples: ["eSIM 샀는데 언제 설치하고 언제 켜야 해요?"],
  },
  {
    id: "voucher",
    sit: "after",
    prod: "activity",
    icon: "ticket",
    title: "바우처·만나는 곳 확인",
    desc: "당일에 꺼낼 것과 확인해 둘 연락처를 정리해요",
    examples: ["투어 예약했는데 당일 전에 뭘 확인해 두면 좋아요?"],
  },

  // ---------- 문제 생겼을 때 ----------
  {
    id: "no-booking",
    sit: "trouble",
    prod: "stay",
    icon: "alert",
    title: "호텔에 예약이 없대요",
    desc: "프런트에 보여 줄 것과 예약처에 연락하는 순서를 알려 드려요",
    examples: ["체크인하려는데 호텔에서 예약이 없대요. 어떻게 해요?"],
  },
  {
    id: "refund",
    sit: "trouble",
    prod: "stay",
    icon: "shield",
    title: "취소·환불이 안 돼요",
    desc: "예약 조건을 다시 보고 예약처에 보낼 문장을 정리해요",
    examples: ["무료 취소 기간인데 환불이 안 된대요. 예약처에 뭐라고 말해요?"],
  },
  {
    id: "overcharge",
    sit: "trouble",
    prod: "stay",
    icon: "doc",
    title: "예상보다 더 청구됐어요",
    desc: "현지 세금·보증금인지, 이중 결제인지 나눠 봐요",
    examples: ["체크인할 때 돈을 더 내라고 해요. 숙박세나 보증금인가요?"],
  },
  {
    id: "flight-delay",
    sit: "trouble",
    prod: "flight",
    icon: "plane",
    title: "지연·결항됐어요",
    desc: "숙소 늦은 체크인 연락과 항공사에 요청할 것을 정리해요",
    examples: ["비행기가 결항됐어요. 숙소랑 항공사에 뭘 먼저 해야 해요?"],
  },
  {
    id: "esim-fail",
    sit: "trouble",
    prod: "esim",
    icon: "wifi",
    title: "eSIM이 안 터져요",
    desc: "데이터 로밍·회선 선택처럼 먼저 볼 것을 순서대로 알려 드려요",
    examples: ["현지 도착했는데 eSIM이 안 터져요. 뭘 확인해요?"],
  },
  {
    id: "activity-cancel",
    sit: "trouble",
    prod: "activity",
    icon: "ticket",
    title: "투어가 취소됐어요",
    desc: "환불 받을 곳과 일정 바꿀 때 확인할 것을 정리해요",
    examples: ["예약한 투어가 날씨 때문에 취소됐어요. 환불은 어디서 받아요?"],
  },
];

export const topicById = (id: string | null | undefined): HelperTopic | null => HELPER_TOPICS.find((t) => t.id === id) ?? null;

// 상황 + 상품으로 거른다. prod가 없으면 그 상황 전체
export const topicsOf = (sit: Situation, prod?: Product | null): HelperTopic[] => HELPER_TOPICS.filter((t) => t.sit === sit && (!prod || t.prod === prod));

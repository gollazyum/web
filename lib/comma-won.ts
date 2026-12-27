// 금액 입력 칸: 입력하는 동안 세 자리마다 쉼표 (저장 값은 숫자만)
export const commaWon = (v: string) => {
  const d = (v ?? "").replace(/[^\d]/g, "");
  return d ? Number(d).toLocaleString("ko-KR") : "";
};

export const digitsOnly = (v: string) => v.replace(/[^\d]/g, "").slice(0, 10);

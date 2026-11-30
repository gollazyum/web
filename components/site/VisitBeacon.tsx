"use client";

import { useEffect } from "react";
import { kstDay, VISIT_DAY_KEY } from "@/lib/visit";

// 방문자 수·예약처 클릭 수 (관리자 통계): 이 브라우저가 오늘(한국 날짜) 처음 열었을 때만 1번 알린다. 처음 온 브라우저인지만 같이 보낸다.
// 기기 번호·주소·쿠키는 보내지 않는다. 관리자 화면과 자동 브라우저는 세지 않는다
export function VisitBeacon() {
  useEffect(() => {
    try {
      if (navigator.webdriver || window.location.pathname.startsWith("/admin")) return;
      const day = kstDay();
      const last = localStorage.getItem(VISIT_DAY_KEY);
      if (last === day) return;
      localStorage.setItem(VISIT_DAY_KEY, day);
      void fetch("/api/stats/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ first: !last }), keepalive: true }).catch(() => {});
    } catch {
      // 저장소를 못 쓰면 세지 않는다 (새로 고칠 때마다 세지 않게)
    }
  }, []);

  // 예약처로 나가는 클릭 (data-out="stay"|"flight"인 링크). 어느 숙소·예약처인지는 보내지 않고 종류만 센다
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[data-out]");
      const kind = a?.getAttribute("data-out");
      if (kind !== "stay" && kind !== "flight") return;
      try {
        void fetch("/api/stats/out", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind }), keepalive: true }).catch(() => {});
      } catch {
        // 세지 못해도 이동은 그대로
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}

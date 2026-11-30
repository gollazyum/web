"use client";

import { useEffect } from "react";
import { FROM_REF_KEY, MY_REF_KEY, validRef } from "@/lib/referral";

// 초대 링크로 들어오면 그 코드를 이 브라우저에 한 번만 남기고 방문 1회를 센다 (내 링크를 내가 누른 것은 세지 않는다)
export function RefCapture() {
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const code = url.searchParams.get("ref");
      if (!validRef(code)) return;
      url.searchParams.delete("ref");
      window.history.replaceState(window.history.state, "", url.pathname + (url.search ? url.search : "") + url.hash);
      if (localStorage.getItem(FROM_REF_KEY) || localStorage.getItem(MY_REF_KEY) === code) return;
      localStorage.setItem(FROM_REF_KEY, code);
      void fetch("/api/ref", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, kind: "visit" }), keepalive: true }).catch(() => {});
    } catch {
      // 저장소를 못 쓰면 세지 않는다
    }
  }, []);
  return null;
}

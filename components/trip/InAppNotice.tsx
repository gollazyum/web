"use client";

import { useEffect, useState } from "react";
import { detectInApp, externalOpenUrl, IN_APP_NAME, type InApp } from "@/lib/inapp";

const HIDE_KEY = "tb-inapp-hide";

// 카카오톡·인스타그램 같은 앱 안에서 열었을 때 맨 위에 한 번 보여 주는 안내.
// 닫으면 이번 방문(탭) 동안은 다시 보이지 않는다
export function InAppNotice() {
  const [s, setS] = useState<{ kind: InApp; href: string | null } | null>(null);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(HIDE_KEY)) return;
    } catch {
      // 저장소를 못 쓰면 그냥 보여 준다
    }
    const ua = navigator.userAgent;
    const kind = detectInApp(ua);
    if (kind) setS({ kind, href: externalOpenUrl(kind, window.location.href, ua) });
  }, []);
  if (!s) return null;
  const close = () => {
    try {
      sessionStorage.setItem(HIDE_KEY, "1");
    } catch {
      // 위와 같음
    }
    setS(null);
  };
  return (
    <aside className="tb-inapp" aria-label="브라우저 안내">
      <p>
        <strong>{IN_APP_NAME[s.kind]} 안에서 보고 있어요</strong>
        <span>
          {s.href
            ? "예약처 로그인이나 결제가 막히면 기본 브라우저로 열어 주세요."
            : "예약처 로그인이나 결제가 막히면 화면의 ⋯ 메뉴에서 브라우저로 열어 주세요."}
        </span>
      </p>
      <span className="tb-inapp-act">
        {s.href && (
          <a href={s.href} className="tb-inapp-go">
            브라우저로 열기
          </a>
        )}
        <button type="button" className="tb-inapp-x" onClick={close} aria-label="안내 닫기">
          닫기
        </button>
      </span>
    </aside>
  );
}

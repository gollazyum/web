"use client";

import { useEffect, useState } from "react";
import { siteConfig } from "@/config/siteConfig";
import { site } from "@/lib/site";
import { MY_REF_KEY, newRefCode, shareUrl, validRef } from "@/lib/referral";
import { won } from "@/lib/trip";

// 절약 카드: 같은 방·같은 조건이 예약가보다 싸진 예약에만 보여 준다 (근거 있는 금액만).
// 이미지 저장(휴대폰은 공유 창) · 초대 링크 복사 · 내 링크로 들어온 방문·등록 수

const josa = (word: string) => {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? "이" : "가";
};
export const savedTitle = (amount: number, brand = siteConfig.brandName) => `${brand}${josa(brand)} 찾아 준 ${won(amount)}`;

function myCode(): string | null {
  try {
    const got = localStorage.getItem(MY_REF_KEY);
    if (validRef(got)) return got;
    const code = newRefCode();
    localStorage.setItem(MY_REF_KEY, code);
    return code;
  } catch {
    return null;
  }
}

function drawCard(amount: number, sub: string): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext("2d");
  if (!g) return Promise.resolve(null);
  g.fillStyle = "#1B2A4A";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#2F7A55";
  g.fillRect(96, 380, 120, 12);
  g.fillStyle = "#ffffff";
  g.textBaseline = "alphabetic";
  const font = (w: number, s: number) => `${w} ${s}px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  g.font = font(600, 48);
  g.fillText(`${siteConfig.brandName}${josa(siteConfig.brandName)} 찾아 준`, 96, 520);
  g.font = font(800, 150);
  g.fillText(won(amount), 96, 700);
  g.font = font(500, 42);
  g.fillStyle = "rgba(255,255,255,0.8)";
  g.fillText(sub, 96, 800);
  g.font = font(500, 34);
  g.fillText("예약한 뒤에도 무료취소 마감 전까지 같은 방 가격을 지켜봐요", 96, 1180);
  g.fillStyle = "#ffffff";
  g.font = font(700, 40);
  g.fillText(site.url.replace(/^https?:\/\/(www\.)?/, ""), 96, 1250);
  return new Promise((ok) => c.toBlob((b) => ok(b), "image/png"));
}

export function SavingsCard({ amount, place, nights }: { amount: number; place: string; nights: number }) {
  const [code, setCode] = useState<string | null>(null);
  const [stats, setStats] = useState<{ visit: number; join: number } | null>(null);
  const [msg, setMsg] = useState("");
  const sub = `${place ? `${place} ` : ""}${nights}박 · 같은 방·같은 조건 기준`;

  useEffect(() => {
    const c = myCode();
    setCode(c);
    if (!c) return;
    fetch("/api/ref/stats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setStats(j))
      .catch(() => {});
  }, []);

  const link = code ? shareUrl(site.url, code) : site.url;

  async function saveImage() {
    const blob = await drawCard(amount, sub);
    if (!blob) return setMsg("이미지를 만들지 못했어요");
    const file = new File([blob], "saved.png", { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], text: `${savedTitle(amount)} ${link}` });
        return;
      } catch {
        // 공유 창을 닫으면 저장으로 넘어간다
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "saved.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMsg("이미지를 저장했어요. 카톡·인스타 스토리에 올려 보세요");
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${savedTitle(amount)} ${link}`);
      setMsg("초대 링크를 복사했어요");
    } catch {
      setMsg(link);
    }
  }

  return (
    <div className="tb-scard" role="group" aria-label="절약 카드">
      <div className="tb-scard-face">
        <small>{siteConfig.brandName}{josa(siteConfig.brandName)} 찾아 준</small>
        <strong>{won(amount)}</strong>
        <span>{sub}</span>
      </div>
      <div className="tb-bw-actions">
        <button type="button" className="tb-btn" onClick={() => void saveImage()}>
          이미지 저장·공유
        </button>
        <button type="button" className="tb-btn" onClick={() => void copyLink()}>
          초대 링크 복사
        </button>
      </div>
      {msg && <p className="tb-bw-msg">{msg}</p>}
      {stats && (stats.visit > 0 || stats.join > 0) && (
        <p className="tb-note">
          내 링크로 들어온 사람 {stats.visit}명 · 가격 지킴이 등록 {stats.join}명
        </p>
      )}
    </div>
  );
}

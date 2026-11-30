import "server-only";
import { randomBytes } from "node:crypto";
import { siteConfig } from "@/config/siteConfig";
import { sb } from "./supabase-server";

// 가격 지킴이 알림 보내기. 늘 사이트 안 알림함(watch_notices)에 먼저 남기고, 그다음 채널(지금은 이메일, 나중에 카카오 알림톡)로 보낸다.
// - 표(supabase/price-watch-v3.sql)가 없거나 이메일 설정이 없어도 에러 없이 넘어간다 (가격 확인은 계속 돈다)
// - 이메일은 한국 시간 9~21시에만 보낸다. 밤에 생긴 알림은 'pending'으로 두고 크론이 아침에 보낸다
// - 이메일에는 예약 확인서의 개인정보를 넣지 않는다 (숙소·날짜·가격·안내 문구만)

export type NoticeKind = "same" | "hotel" | "other" | "final";
export type Notice = { device: string; watchId: string; kind: NoticeKind; title: string; body: string };
export type NoticeRow = { id: string; device_token: string; watch_id: string | null; kind: NoticeKind; title: string; body: string; created_at: string; read_at: string | null; email_status: "none" | "pending" | "sent" | "failed" };
type Contact = { device_token: string; email: string; unsubscribe_token: string };

const enc = encodeURIComponent;
const SEND_START_H = 9;
const SEND_END_H = 21;
export const quietHours = (now: number) => {
  const h = new Date(now + 9 * 3_600_000).getUTCHours();
  return h < SEND_START_H || h >= SEND_END_H;
};

// 나중에 카카오 알림톡을 붙일 자리: 채널을 하나 더 만들어 CHANNELS에 넣으면 된다
type Channel = { name: string; ready: () => boolean; send: (c: Contact, n: Pick<NoticeRow, "title" | "body">) => Promise<boolean> };

const emailChannel: Channel = {
  name: "email",
  // RESEND_API_KEY와 보내는 주소(NOTIFY_FROM_EMAIL)가 둘 다 있어야 보낸다
  ready: () => !!process.env.RESEND_API_KEY && !!process.env.NOTIFY_FROM_EMAIL,
  async send(c, n) {
    const base = siteConfig.url.replace(/\/$/, "");
    const unsub = `${base}/api/notify/unsubscribe?t=${enc(c.unsubscribe_token)}`;
    const text = `${n.body}\n\n내 여행에서 보기: ${base}/trips\n\n이메일 알림 그만 받기: ${unsub}`;
    const html = `<div style="font-family:sans-serif;line-height:1.6;color:#111">${escapeHtml(n.body).replace(/\n/g, "<br>")}<p><a href="${base}/trips">내 여행에서 보기</a></p><p style="color:#888;font-size:12px"><a href="${unsub}" style="color:#888">이메일 알림 그만 받기</a></p></div>`;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.NOTIFY_FROM_EMAIL, to: [c.email], subject: `[${siteConfig.brandName}] ${n.title}`, text, html, headers: { "List-Unsubscribe": `<${unsub}>` } }),
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
    if (!res?.ok) console.error("[notify] email", res?.status ?? "network");
    return !!res?.ok;
  },
};
const CHANNELS: Channel[] = [emailChannel];

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

const contactOf = async (device: string) => (await sb<Contact[]>(`notify_contacts?device_token=eq.${enc(device)}&select=device_token,email,unsubscribe_token&limit=1`))[0] ?? null;

// 알림 하나: 알림함에 남기고, 연락처가 있고 낮이면 바로 보낸다
export async function notify(n: Notice, now = Date.now()): Promise<void> {
  try {
    const contact = CHANNELS.some((c) => c.ready()) ? await contactOf(n.device).catch(() => null) : null;
    const [row] = await sb<NoticeRow[]>("watch_notices", {
      method: "POST",
      prefer: "return=representation",
      body: { device_token: n.device, watch_id: n.watchId, kind: n.kind, title: n.title.slice(0, 200), body: n.body.slice(0, 2000), email_status: contact ? "pending" : "none" },
    });
    if (contact && row && !quietHours(now)) await deliver(row, contact);
  } catch (e) {
    console.error("[notify]", e instanceof Error ? e.message : e);
  }
}

async function deliver(row: NoticeRow, contact: Contact) {
  let ok = false;
  for (const ch of CHANNELS) if (ch.ready()) ok = (await ch.send(contact, row)) || ok;
  await sb(`watch_notices?id=eq.${enc(row.id)}`, { method: "PATCH", body: { email_status: ok ? "sent" : "failed" }, prefer: "return=minimal" });
}

// 밤사이 쌓인 알림을 낮에 보낸다 (크론이 부른다). 하루 지난 알림은 보내지 않는다
export async function flushPending(now = Date.now(), limit = 20): Promise<number> {
  if (quietHours(now) || !CHANNELS.some((c) => c.ready())) return 0;
  try {
    const since = new Date(now - 24 * 3_600_000).toISOString();
    const rows = await sb<NoticeRow[]>(`watch_notices?email_status=eq.pending&created_at=gte.${enc(since)}&order=created_at.asc&limit=${limit}`);
    let n = 0;
    for (const r of rows) {
      const c = await contactOf(r.device_token);
      if (!c) {
        await sb(`watch_notices?id=eq.${enc(r.id)}`, { method: "PATCH", body: { email_status: "none" }, prefer: "return=minimal" });
        continue;
      }
      await deliver(r, c);
      n++;
    }
    return n;
  } catch (e) {
    console.error("[notify] flush", e instanceof Error ? e.message : e);
    return 0;
  }
}

// ---------- 이메일 등록·해제 ----------
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,24}$/;
export const validEmail = (v: unknown): v is string => typeof v === "string" && v.length <= 254 && EMAIL.test(v.trim());

export async function saveContact(device: string, email: string, now = Date.now()) {
  await sb("notify_contacts?on_conflict=device_token", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: { device_token: device, email: email.trim().toLowerCase(), consent_at: new Date(now).toISOString(), unsubscribe_token: randomBytes(18).toString("base64url") },
  });
}
export const removeContact = (device: string) => sb(`notify_contacts?device_token=eq.${enc(device)}`, { method: "DELETE", prefer: "return=minimal" });
export const removeByToken = (token: string) => sb<{ device_token: string }[]>(`notify_contacts?unsubscribe_token=eq.${enc(token)}`, { method: "DELETE", prefer: "return=representation" });
export async function contactEmail(device: string): Promise<string | null> {
  const c = await contactOf(device);
  return c ? maskEmail(c.email) : null;
}
// 화면에는 가린 이메일만 보낸다 (ab***@gmail.com)
export function maskEmail(e: string): string {
  const [u, d] = e.split("@");
  return `${u.slice(0, 2)}${"*".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
}

export const noticesOf = (device: string) => sb<NoticeRow[]>(`watch_notices?device_token=eq.${enc(device)}&order=created_at.desc&limit=20&select=id,watch_id,kind,title,body,created_at,read_at`);
export const markRead = (device: string, now = Date.now()) =>
  sb(`watch_notices?device_token=eq.${enc(device)}&read_at=is.null`, { method: "PATCH", body: { read_at: new Date(now).toISOString() }, prefer: "return=minimal" });


"use client";

import { useEffect, useState } from "react";
import { device, post } from "./BookingWatch";

// 가격 지킴이 알림함 + 알림 받을 이메일 (지켜보기 탭).
// 알림은 서버가 가격을 확인할 때 남긴다. 이메일은 이용자가 동의하고 직접 적은 본인 주소만 저장하고, 화면에는 가린 모양만 보여 준다

type Notice = { id: string; kind: "same" | "hotel" | "other" | "final"; title: string; body: string; created_at: string; read_at: string | null };
type Box = { notices: Notice[]; email: string | null; emailReady: boolean };

const when = (iso: string) => {
  const d = new Date(Date.parse(iso) + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};
const ICON: Record<Notice["kind"], string> = { same: "💰", hotel: "📉", other: "⚠️", final: "⏰" };

export function NoticeInbox() {
  const [box, setBox] = useState<Box | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [email, setEmail] = useState("");
  const [agree, setAgree] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = device(false);
    if (!id) return;
    void post<Box>("/api/notices", { device: id }).then((r) => r.ok && setBox(r.data));
  }, []);

  if (!box) return null;
  const unread = box.notices.filter((n) => !n.read_at).length;

  function toggle(n: Notice) {
    setOpen(open === n.id ? null : n.id);
    if (unread) {
      const id = device(false);
      if (id) void post("/api/notices/read", { device: id });
      setBox((b) => (b ? { ...b, notices: b.notices.map((x) => ({ ...x, read_at: x.read_at ?? new Date().toISOString() })) } : b));
    }
  }

  async function saveEmail(remove = false) {
    const id = device(true);
    if (!id || busy) return;
    if (!remove && !agree) return setMsg({ ok: false, text: "안내를 읽고 동의에 체크해 주세요" });
    setBusy(true);
    const r = await post<{ email: string | null }>("/api/notify/email", remove ? { device: id, remove: true } : { device: id, email: email.trim(), consent: true });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.message });
    setBox((b) => (b ? { ...b, email: r.data.email } : b));
    setEdit(false);
    setEmail("");
    setAgree(false);
    setMsg({ ok: true, text: remove ? "이메일 알림을 껐어요. 저장된 주소도 지웠어요" : "이메일 알림을 켰어요" });
  }

  return (
    <div className="tb-inbox" aria-label="가격 지킴이 알림함">
      <div className="tb-inbox-head">
        <strong>알림함{unread ? <em>{unread}</em> : null}</strong>
        <small>
          {box.email ? `이메일로도 받아요 · ${box.email}` : "알림은 여기에 모아 둬요"}
          {" · "}
          <button type="button" className="tb-link" onClick={() => setEdit(!edit)}>
            {box.email ? "이메일 바꾸기" : "이메일로도 받기"}
          </button>
        </small>
      </div>
      {edit && (
        <form
          className="tb-bw-form tb-inbox-email"
          onSubmit={(e) => {
            e.preventDefault();
            void saveEmail();
          }}
        >
          <label>
            <span>알림 받을 내 이메일</span>
            <input type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="예: me@example.com" maxLength={254} />
          </label>
          <label className="tb-bw-check">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>(필수) 가격 지킴이 알림을 보내기 위해 이 이메일 주소를 저장하는 데 동의해요. 알림을 끄거나 메일 속 &apos;그만 받기&apos;를 누르면 바로 지워요.</span>
          </label>
          {!box.emailReady && <p className="tb-note">이메일 발송은 준비 중이에요. 지금 등록해 두면 준비가 끝나는 대로 보내 드려요.</p>}
          <div className="tb-bw-actions">
            <button type="submit" className="tb-cta small" disabled={busy || !email.trim()}>
              {busy ? "저장하는 중" : "저장"}
            </button>
            {box.email && (
              <button type="button" className="tb-link" onClick={() => void saveEmail(true)} disabled={busy}>
                이메일 알림 끄기
              </button>
            )}
          </div>
        </form>
      )}
      {msg && <p className={`tb-bw-msg${msg.ok ? "" : " bad"}`}>{msg.text}</p>}
      {box.notices.length > 0 ? (
        <ul className="tb-inbox-list">
          {box.notices.map((n) => (
            <li key={n.id} className={n.read_at ? "" : "new"}>
              <button type="button" onClick={() => toggle(n)} aria-expanded={open === n.id}>
                <span aria-hidden>{ICON[n.kind]}</span>
                <span>
                  <b>{n.title}</b>
                  <small>{when(n.created_at)}</small>
                </span>
              </button>
              {open === n.id && <p className="tb-inbox-body">{n.body}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-note">아직 받은 알림이 없어요. 가격이 내려가거나 무료취소 마감이 다가오면 여기에 알려 드려요.</p>
      )}
    </div>
  );
}

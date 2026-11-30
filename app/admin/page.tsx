import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminPassword, cookieOk } from "@/lib/admin-auth";
import { AI_USD_PER_M_IN, AI_USD_PER_M_OUT, WATCH_PLAN_LIMIT, watchLevel, type DayRow } from "@/lib/admin-days";
import { loadAdminStats } from "@/lib/admin-stats";
import "./admin.css";

// 운영 현황 (관리자만). 비밀번호(ADMIN_PASSWORD)로 잠근다. 검색엔진에 안 나오게 noindex + robots.txt 제외
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "운영 현황" }, robots: { index: false, follow: false } };

const RANGES = [7, 14, 30] as const;
const ERR: Record<string, string> = { bad: "비밀번호가 맞지 않아요.", wait: "여러 번 틀려서 10분 뒤에 다시 넣어 주세요.", off: "관리자 비밀번호가 아직 설정되지 않았어요." };

const n = (v: number | null | undefined) => (v === null || v === undefined ? "-" : v.toLocaleString("ko-KR"));
const sum = (rows: DayRow[], k: keyof DayRow) => (rows.some((r) => r[k] === null) ? null : rows.reduce((a, r) => a + (r[k] as number), 0));
// 앞 단계 대비. 한 사람이 숙소 여러 곳을 열어 보면 100%를 넘어서, 그때는 '앞 단계 1번당 몇 번'으로 쓴다
const stepOf = (a: number | null, b: number | null) => {
  if (a === null || b === null || b <= 0) return "-";
  const r = a / b;
  return r > 1 ? `앞 단계 1번당 ${r.toFixed(1)}번` : `앞 단계의 ${Math.round(r * 100)}%`;
};
const won = (v: number | null) => (v === null ? "-" : `${v.toLocaleString("ko-KR")}원`);
const LIGHT_TEXT = { ok: "정상", warn: "확인 필요", bad: "문제", off: "대기" } as const;
const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

function Login({ e }: { e?: string }) {
  const off = !adminPassword();
  return (
    <main className="adm adm-login">
      <h1>운영 현황</h1>
      {off ? (
        <p className="adm-note">
          관리자 비밀번호가 아직 없어요. Vercel → Settings → Environment Variables 에 <b>ADMIN_PASSWORD</b> (12자 이상)를 넣고 다시 배포하면 열려요.
        </p>
      ) : (
        <form method="post" action="/api/admin/login">
          <label htmlFor="pw">관리자 비밀번호</label>
          <input id="pw" name="password" type="password" autoComplete="current-password" required autoFocus />
          <button type="submit">들어가기</button>
          {e && ERR[e] ? <p className="adm-err">{ERR[e]}</p> : null}
        </form>
      )}
    </main>
  );
}

function Card({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="adm-card">
      <p className="adm-card-l">{label}</p>
      <p className="adm-card-v">{value}</p>
      {sub ? <p className="adm-card-s">{sub}</p> : null}
    </div>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ d?: string; e?: string }> }) {
  const sp = await searchParams;
  const jar = await cookies();
  if (!cookieOk(jar.get(ADMIN_COOKIE)?.value)) return <Login e={sp.e} />;

  const range = RANGES.find((r) => String(r) === sp.d) ?? 14;
  const s = await loadAdminStats(range);
  const today = s.days[s.days.length - 1];
  const rows = [...s.days].reverse();
  const level = watchLevel(s.watchActive);
  const pct = s.watchActive === null ? 0 : Math.min(100, Math.round((s.watchActive / WATCH_PLAN_LIMIT) * 100));
  const visits = sum(s.days, "visit");
  const searches = sum(s.days, "stay") === null || sum(s.days, "flight") === null ? null : (sum(s.days, "stay") as number) + (sum(s.days, "flight") as number);
  const priceViews = sum(s.days, "price");
  const outs = sum(s.days, "outStay") === null || sum(s.days, "outFlight") === null ? null : (sum(s.days, "outStay") as number) + (sum(s.days, "outFlight") as number);
  const regs = sum(s.days, "registered");
  const funnel = [
    { label: "방문", v: visits, prev: null as number | null },
    { label: "검색", v: searches, prev: visits },
    { label: "숙소 가격 보기", v: priceViews, prev: searches },
    { label: "예약처로 이동", v: outs, prev: priceViews },
    { label: "가격 지킴이 등록", v: regs, prev: outs },
  ];
  const now = new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <main className="adm">
      <header className="adm-top">
        <div>
          <h1>운영 현황</h1>
          <p className="adm-sub">{now} 기준 · 날짜는 한국 시간</p>
        </div>
        <form method="post" action="/api/admin/logout">
          <button type="submit" className="adm-ghost">나가기</button>
        </form>
      </header>

      {!s.db ? <p className="adm-warn">데이터베이스 연결 값이 없어 숫자를 읽지 못했어요.</p> : null}
      {s.db && !s.statsReady ? (
        <p className="adm-warn">방문자·검색·AI 숫자는 아직 쌓이지 않아요. Supabase SQL Editor에 안내드린 SQL을 한 번 실행하면 그때부터 세기 시작해요.</p>
      ) : null}

      <section className="adm-lights" aria-label="사이트 상태">
        {s.lights.map((l) => (
          <div key={l.key} className={`adm-light adm-light-${l.level}`}>
            <span className="adm-dot" aria-hidden />
            <div>
              <p className="adm-light-l">
                {l.label} <b>{LIGHT_TEXT[l.level]}</b>
              </p>
              <p className="adm-light-t">{l.text}</p>
            </div>
          </div>
        ))}
      </section>

      <section className={`adm-cap adm-cap-${level ?? "ok"}`}>
        <div className="adm-cap-head">
          <p>
            가격 지킴이 지켜보는 예약 <b>{n(s.watchActive)}</b> / {WATCH_PLAN_LIMIT}건
          </p>
          <p className="adm-cap-msg">
            {level === "over" ? "500건을 넘었어요. 가격 조회 요금제를 올릴 때예요." : level === "warn" ? "500건이 가까워요. 요금제 올릴 준비를 해 주세요." : "여유 있어요."}
          </p>
        </div>
        <div className="adm-bar" aria-hidden>
          <span style={{ width: `${pct}%` }} />
        </div>
        <p className="adm-cap-foot">
          지금까지 등록 {n(s.watchTotal)}건 · 오늘 등록 {n(s.watchToday)}건 · 알림 받을 이메일 동의 {n(s.contacts)}명 · 보낸 알림 {n(s.noticesTotal)}건 (이메일 {n(s.emailsSent)}건)
        </p>
      </section>

      <section className="adm-cards">
        <Card label="오늘 방문자" value={n(today.visit)} sub={`처음 온 사람 ${n(today.visitNew)}`} />
        <Card label="오늘 숙소 검색" value={n(today.stay)} sub={`새로 조회 ${n(today.stayNew)}`} />
        <Card label="오늘 숙소 가격 보기" value={n(today.price)} sub={`새로 조회 ${n(today.priceNew)}`} />
        <Card label="오늘 항공 검색" value={n(today.flight)} sub={`새로 조회 ${n(today.flightNew)}`} />
        <Card label="오늘 AI 사용" value={n(today.ai)} sub={`대화 ${n(today.aiChat)} · 도우미 ${n(today.aiHelper)} · 탐색 ${n(today.aiTrip)} · 확인서 ${n(today.aiBooking)}`} />
        <Card label="오늘 유료 가격 조회" value={n(today.paid)} sub={`하루 상한 ${n(s.paidCap)}`} />
        <Card label="이번 달 남은 가격 조회" value={s.left ? n(s.left.left) : "-"} sub={s.left ? `제공량 ${n(s.left.total)} 중 ${Math.round(s.left.ratio * 100)}% 남음` : "확인하지 못했어요"} />
        <Card label="초대 링크" value={n(sum(s.days, "refVisit"))} sub={`${range}일 방문 · 등록 ${n(sum(s.days, "refJoin"))}`} />
      </section>

      <section className="adm-box">
        <h2>{range}일 동안 손님 흐름</h2>
        <ol className="adm-funnel">
          {funnel.map((f) => (
            <li key={f.label}>
              <p className="adm-funnel-l">{f.label}</p>
              <p className="adm-funnel-v">{n(f.v)}</p>
              {f.prev !== null ? <p className="adm-funnel-p">{stepOf(f.v, f.prev)}</p> : <p className="adm-funnel-p">&nbsp;</p>}
            </li>
          ))}
        </ol>
        <p className="adm-foot">예약처로 이동: 숙소 {n(sum(s.days, "outStay"))}번 · 항공 {n(sum(s.days, "outFlight"))}번. 방문은 날마다 따로 세서, 같은 사람이 여러 날 오면 여러 번 들어가요.</p>
      </section>

      <div className="adm-two">
        <section className="adm-box">
          <h2>{range}일 인기 도시 (숙소 검색)</h2>
          {s.cities.length ? (
            <ol className="adm-cities">
              {s.cities.map((c, i) => (
                <li key={c.key}>
                  <span className="adm-rank">{i + 1}</span>
                  <span className="adm-city">{c.label}</span>
                  <span className="adm-city-n">{n(c.count)}번</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="adm-foot">아직 검색이 쌓이지 않았어요.</p>
          )}
        </section>
        <section className="adm-box">
          <h2>{Number(s.cost.month.slice(5))}월 비용 (대략)</h2>
          <dl className="adm-cost">
            <div>
              <dt>유료 가격 조회</dt>
              <dd>
                {n(s.cost.paid)}번 <small>이 속도면 월말 약 {n(s.cost.paidProjected)}번{s.left ? ` / 제공량 ${n(s.left.total)}` : ""}</small>
              </dd>
            </div>
            <div>
              <dt>AI</dt>
              <dd>
                {won(s.cost.aiKrw)} <small>이 속도면 월말 약 {won(s.cost.aiKrwProjected)}</small>
              </dd>
            </div>
          </dl>
          <p className="adm-foot">
            가격 조회는 월 요금제 안에서 쓰는 횟수예요. AI 비용은 쓴 양으로 계산한 값이에요 (100만 토큰당 ${AI_USD_PER_M_IN} / ${AI_USD_PER_M_OUT}, 1달러 1,400원). AI는 이번 업데이트 뒤부터 세요.
          </p>
        </section>
      </div>

      <nav className="adm-range">
        {RANGES.map((r) => (
          <a key={r} href={`/admin?d=${r}`} className={r === range ? "on" : undefined}>
            {r}일
          </a>
        ))}
      </nav>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>날짜</th>
              <th>방문자</th>
              <th>숙소 검색</th>
              <th>가격 보기</th>
              <th>항공 검색</th>
              <th>유료 조회</th>
              <th>AI</th>
              <th>예약처 이동</th>
              <th>지킴이 등록</th>
              <th>알림</th>
              <th>초대 방문/등록</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.day}>
                <td>{md(r.day)}</td>
                <td>
                  {n(r.visit)} <small>({n(r.visitNew)})</small>
                </td>
                <td>
                  {n(r.stay)} <small>({n(r.stayNew)})</small>
                </td>
                <td>
                  {n(r.price)} <small>({n(r.priceNew)})</small>
                </td>
                <td>
                  {n(r.flight)} <small>({n(r.flightNew)})</small>
                </td>
                <td>{n(r.paid)}</td>
                <td>{n(r.ai)}</td>
                <td>{r.outStay === null || r.outFlight === null ? "-" : n(r.outStay + r.outFlight)}</td>
                <td>{n(r.registered)}</td>
                <td>{n(r.notices)}</td>
                <td>
                  {n(r.refVisit)}/{n(r.refJoin)}
                </td>
              </tr>
            ))}
            <tr className="adm-total">
              <td>합계</td>
              <td>{n(sum(s.days, "visit"))}</td>
              <td>{n(sum(s.days, "stay"))}</td>
              <td>{n(sum(s.days, "price"))}</td>
              <td>{n(sum(s.days, "flight"))}</td>
              <td>{n(sum(s.days, "paid"))}</td>
              <td>{n(sum(s.days, "ai"))}</td>
              <td>{n(outs)}</td>
              <td>{n(sum(s.days, "registered"))}</td>
              <td>{n(sum(s.days, "notices"))}</td>
              <td>
                {n(sum(s.days, "refVisit"))}/{n(sum(s.days, "refJoin"))}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <section className="adm-help">
        <h2>숫자 읽는 법</h2>
        <ul>
          <li>방문자: 그날 사이트를 연 브라우저 수예요. 같은 브라우저는 하루 1번만 세요. 괄호 안은 처음 온 브라우저예요.</li>
          <li>검색: 사람이 누른 검색 수예요. 괄호 안은 저장된 결과가 없어 새로 조회한 수예요 (나머지는 저장된 결과라 돈이 들지 않아요).</li>
          <li>유료 조회: 실제로 돈이 드는 가격 조회 수예요. 사람 검색과 가격 지킴이 자동 확인을 합친 값이에요.</li>
          <li>AI: AI에게 물어본 횟수예요 (대화, 숙소·항공 도우미, 탐색 탭, 예약 확인서 읽기).</li>
          <li>예약처 이동: '예약처에서 보기'나 항공 '예약하러 가기'를 누른 수예요. 실제 예약 수는 제휴사 화면에서 확인해야 해요.</li>
          <li>신호등: 초록은 정상, 주황은 한번 확인, 빨강은 바로 확인이 필요해요. 회색은 아직 숫자가 없어요.</li>
          <li>개인정보는 모으지 않아요. 날짜별 숫자만 저장해요.</li>
        </ul>
      </section>
    </main>
  );
}

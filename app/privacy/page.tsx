import type { Metadata } from "next";
import { brandCopy } from "@/lib/brand-mode";
import { PageFooter, PageHeader } from "@/components/PageShell";
import { bizOr, site } from "@/lib/site";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: `${site.name}의 개인정보 수집 항목과 이용 목적, 처리 위탁·국외 이전, 보유 기간, 이용자 권리 안내입니다.`,
  alternates: { canonical: "/privacy" },
};

const PRIVACY_SUMMARY: { what: string; where: string; until: string }[] = [
  { what: "최근 검색 조건, 담아 둔 숙소, 취향", where: "이 브라우저에만", until: "'기록 지우기'를 누르거나 정해진 기간이 지날 때까지" },
  { what: "가격 지킴이에 등록한 예약 (숙소·날짜·인원·결제 총액·무료취소 마감, 기기 임의 번호)", where: "서버 (Supabase, 미국)", until: "체크아웃 30일 뒤 자동 삭제" },
  { what: "가격 지킴이 알림", where: "서버 (사이트 안 알림함)", until: "90일 뒤 자동 삭제" },
  { what: "알림용 이메일 (동의하고 직접 적은 경우만)", where: "서버, 발송은 Resend (미국)", until: "알림을 끄거나 '그만 받기'를 누르면 바로 삭제" },
  { what: "예약 확인서 사진·글 (직접 올린 경우만)", where: "AI 분석 (Anthropic, 미국)", until: "분석 직후 폐기, 저장하지 않음" },
  { what: "AI 대화 내용", where: "AI 답변 생성 (Anthropic, 미국)", until: "따로 저장하지 않음" },
  { what: "제휴 링크 클릭 정보 (IP, 기기 정보, 누른 링크)", where: "Travelpayouts (홍콩)", until: "Travelpayouts 방침을 따름" },
];

export default function Privacy() {
  return (
    <div className="pg">
      <PageHeader />
      <main className="pg-wrap legal">
        <h1>개인정보처리방침</h1>
        <p>{site.name}(이하 “서비스”)은 현재 회원가입 없이 이용할 수 있으며, 이름·전화번호 같은 개인정보를 받지 않습니다. 다만 이용자가 원해서 동의하고 직접 입력한 경우에만 가격 지킴이 알림용 이메일 주소를 저장합니다.</p>
        {/* 한 장 요약 (2026-12-18). 아래 본문을 쉽게 정리한 것이라, 본문이 바뀌면 여기도 같이 고친다 */}
        <section className="pv-sum" aria-labelledby="pv-sum-h">
          <h2 id="pv-sum-h">한눈에 보기</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">무엇을</th>
                <th scope="col">어디에</th>
                <th scope="col">언제까지</th>
              </tr>
            </thead>
            <tbody>
              {PRIVACY_SUMMARY.map((r) => (
                <tr key={r.what}>
                  <th scope="row">{r.what}</th>
                  <td>{r.where}</td>
                  <td>{r.until}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="pv-sum-no">받지 않는 정보: 이름, 전화번호, 예약번호, 카드번호, 여권번호</p>
          <p className="pv-sum-note">이 표는 아래 본문을 쉽게 정리한 것이에요. 자세한 내용은 본문을 따라요.</p>
        </section>
        <h2>브라우저에 저장하는 정보</h2>
        <p>
          {site.name}은 로그인 없이도 이어서 이용하실 수 있도록 최근 검색 조건(목적지·날짜·인원)과 그 조건으로 AI가 먼저 보여 드린 숙소(최대 하루), 보관함, 취향 설정을 이용자의
          브라우저(로컬 저장소)에만 저장합니다. 이 저장 내용은 그 자체로 회사 서버에 올려 두지 않습니다. 다만 숙소나 항공권을 검색하면
          입력한 조건은 가격을 조회하기 위해 서버로 전송됩니다. AI에게 보낸 대화는 답변을 만들기 위해 서버와 AI 제공자에게 전송되며,
          브라우저에 따로 저장하지 않아 화면을 닫으면 남지 않습니다. {brandCopy("privacyReviewTopics")} 브라우저에 최대 7일
          보관했다가 자동으로 지웁니다. 이용자는 언제든 마이 화면 맨 아래의 &apos;기록 지우기&apos; 버튼이나 브라우저 설정에서
          저장된 정보를 삭제할 수 있습니다.
        </p>
        <h2>가격 지킴이(예약한 숙소 가격 알림)</h2>
        <p>
          이용자가 숙소 상세 화면에서 &apos;이미 예약했어요 · 가격 지켜보기&apos;를 등록하면, 가격이 내렸는지 확인하기 위해 숙소, 날짜, 인원,
          직접 입력한 결제 총액과 예약한 곳, 무료 취소 마감 시각을 서버에 저장합니다. 이름, 연락처, 예약번호는 받지 않습니다. 등록한
          기기를 알아보기 위해 브라우저에서 만든 임의 번호를 함께 저장하며, 이 번호로는 이용자를 알 수 없습니다. 지켜보기가 끝나거나
          그만 보기를 누른 예약은 체크아웃 30일 뒤 자동으로 삭제합니다. 객실 이름·조식 여부처럼 같은 조건 가격 확인에 필요한 내용도 함께
          저장하지만, 예약 확인서에 있는 투숙객 이름, 예약번호, 연락처, 결제정보는 저장하지 않습니다.
        </p>
        <p>
          가격 지킴이 알림은 사이트 안 알림함에 남기며, 90일이 지나면 자동으로 삭제합니다. 이용자가 원해서 동의하고 직접 입력한 경우에만
          알림을 받을 본인 이메일 주소를 저장합니다. 이 이메일은 가격 지킴이 알림을 보내는 데만 쓰며, 이용자가 이메일 알림을 끄거나 메일 속
          &apos;그만 받기&apos;를 누르면 바로 삭제합니다.
        </p>
        <h2>자동으로 수집될 수 있는 정보</h2>
        <p>
          서비스 개선을 위해 방문 기록, 브라우저 종류 같은 접속 정보가 수집될 수 있습니다. {site.name}의 링크를 통해 예약 사이트로
          이동하면, 해당 사이트가 제휴 수수료 정산을 위해 쿠키를 사용할 수 있으며 이는 각 사이트의 개인정보처리방침을 따릅니다.
        </p>
        <h2>제휴 링크 스크립트와 쿠키</h2>
        <p>
          {site.name}의 모든 화면에는 제휴 마케팅 서비스 Travelpayouts의 &lsquo;Travelpayouts Drive&rsquo; 스크립트(emrldtp.com에서
          불러옴)가 함께 로드됩니다. 이 스크립트는 예약 사이트로 가는 링크를 제휴 링크로 바꾸고 수수료 정산을 위해 링크 클릭과 예약
          전환을 추적합니다. 이 과정에서 IP 주소, 브라우저·기기 정보, 방문한 페이지 주소, 누른 링크 같은 접속 정보가 Travelpayouts로
          전송되고, 이용자의 브라우저에 쿠키 또는 이와 비슷한 저장 정보가 저장될 수 있습니다. 브라우저 설정에서 쿠키를 거부하거나
          삭제할 수 있으며, 거부해도 검색과 예약 사이트 이동은 그대로 이용할 수 있습니다. 자세한 처리 방식은 Travelpayouts의
          개인정보처리방침을 따릅니다.
        </p>
        <h2>개인정보 처리 위탁 및 국외 이전</h2>
        <p>서비스 제공을 위해 아래 업체에 개인정보 처리를 위탁하며, 이 과정에서 정보가 국외로 이전됩니다.</p>
        <ol>
          <li>Vercel Inc. / 미국 / 웹사이트 호스팅, 접속 기록 처리</li>
          <li>Anthropic, PBC / 미국 / AI 대화 답변 생성(이용자가 입력한 대화 내용), 예약 내역 자동 입력(이용자가 동의하고 올린 예약 확인서 이미지·글. 이메일·전화번호·카드번호는 보내기 전에 가리며, 분석 직후 폐기하고 저장하지 않음)</li>
          <li>Supabase, Inc. / 미국 / 가격 지킴이 등록 내용 저장(숙소·날짜·인원·결제 총액·객실 이름·조식 여부·무료 취소 마감·기기 임의 번호, 알림 내용, 이용자가 동의하고 입력한 알림용 이메일)</li>
          <li>Resend, Inc. / 미국 / 가격 지킴이 이메일 알림 발송(이용자가 동의하고 입력한 이메일 주소, 알림 내용)</li>
          <li>Travelpayouts / 홍콩 / 제휴 링크 변환, 클릭·예약 전환 추적과 수수료 정산(IP 주소, 브라우저·기기 정보, 방문 페이지, 누른 링크, 쿠키 식별자)</li>
        </ol>
        <p>
          이전 시기·방법: 서비스 이용 시 네트워크로 전송됩니다. 보유 기간: 처리 목적 달성 시까지 또는 수탁사 정책에 따릅니다.
        </p>
        <h2>개인정보 보호책임자</h2>
        <p>
          담당: {bizOr(site.business.privacyOfficer, `${site.name} 운영팀`)}
          <br />
          연락처: <a href="mailto:gollazyum@gmail.com">gollazyum@gmail.com</a>
        </p>
        <h2>보유 기간 및 파기</h2>
        <p>
          브라우저에 저장된 정보(검색 조건, 보관함, 취향 등)는 이용자가 마이 화면의 &apos;기록 지우기&apos;로 직접 지우거나 정해진 기간이 지나면
          자동으로 만료됩니다. 서버 접속 기록은 호스팅 업체의 보관 기간이 지나면 파기됩니다.
        </p>
        <h2>이용자의 권리와 행사 방법</h2>
        <p>
          이용자는 언제든 자신의 개인정보에 대해 열람, 정정, 삭제, 처리 정지를 요청할 수 있습니다. 요청은 위 이메일
          (<a href="mailto:gollazyum@gmail.com">gollazyum@gmail.com</a>)로 받으며, 지체 없이 처리합니다.
        </p>
        <h2>AI 대화 이용 시 유의사항</h2>
        <p>
          AI 대화 내용은 답변 생성을 위해 외부 AI 서비스로 전송됩니다. 이름·연락처 같은 개인정보는 대화창에 입력하지 마세요.
        </p>
        <h2>문의</h2>
        <p>
          {site.contactEmail ? (
            <>
              개인정보 관련 문의: <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
            </>
          ) : (
            "문의처는 서비스 오픈 시 안내됩니다."
          )}
        </p>
        <p className="muted">시행일: 2026년 11월 17일 · 고친 날: 2026년 12월 18일 (맨 위 한눈에 보기 추가, 첫 문장에 알림용 이메일 저장 사실 반영)</p>
      </main>
      <PageFooter />
    </div>
  );
}

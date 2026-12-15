import Link from "next/link";
import { brandCssVars } from "@/lib/brand";
import { bizItems, site } from "@/lib/site";
import { Fragment } from "react";
import { Wordmark } from "@/components/Logo";

// 약관·개인정보처리방침·404가 같이 쓰는 머리글·바닥글 (여행 앱과 같은 미색 바탕 + 먹색 글자 + 글자 로고).
// 색은 여행 앱과 같은 lib/brand.ts 값을 .pg 안에서만 CSS 변수로 쓴다
// 여행 앱 안(홈)의 바닥글과 같은 문구를 lib/site.ts 에서 가져온다
export function PageHeader() {
  return (
    <header className="pg-head">
      <style>{`.pg{${brandCssVars()}}`}</style>
      <div className="pg-wrap pg-head-in">
        <Link href="/" className="pg-logo" aria-label="TripHint 홈">
          <Wordmark height={22} />
        </Link>
        <nav className="pg-nav" aria-label="메뉴">
          <Link href="/">홈</Link>
          <Link href="/browse">둘러보기</Link>
          <Link href="/chat">도우미</Link>
          <Link href="/trips">지켜보기</Link>
          <Link href="/my">마이</Link>
        </nav>
      </div>
    </header>
  );
}

export function PageFooter() {
  return (
    <footer className="pg-foot">
      <div className="pg-wrap">
        <p>
          {site.footerIntro} {site.footerAffiliate}
        </p>
        <p>
          {bizItems().map((x) => (
            <Fragment key={x.label}>
              {x.label} {x.value}
              <br />
            </Fragment>
          ))}
          문의 <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
        </p>
        <nav className="pg-foot-links" aria-label="약관과 정책">
          <Link href="/terms">이용약관</Link>
          <Link href="/privacy">
            <b>개인정보처리방침</b>
          </Link>
        </nav>
        <p>{site.footerNotice}</p>
      </div>
    </footer>
  );
}

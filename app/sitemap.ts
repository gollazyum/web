import type { MetadataRoute } from "next";
import { site } from "@/lib/site";

// 검색엔진(구글 서치 콘솔, 네이버 서치어드바이저)에 제출하는 /sitemap.xml
// lastmod: 모든 주소에 같은 빌드 시각을 찍으면 검색엔진이 믿지 않아서, 정확한 수정일을 아는 주소만 넣고 나머지는 뺀다 (2026-11-30).
// 기본 주소는 NEXT_PUBLIC_SITE_URL(없으면 운영 주소, config/siteConfig.ts). 쿼리 없는 /hotels 는 홈으로 넘겨 주므로 넣지 않는다.
// /trips(내 여행)는 2026-12-02 Part 2-15 요청으로 넣는다 (그래서 /trips 의 noindex 도 풀었다)
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: site.url, changeFrequency: "weekly", priority: 1 },
    { url: `${site.url}/chat`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${site.url}/trips`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${site.url}/terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${site.url}/privacy`, changeFrequency: "yearly", priority: 0.3 },
  ];
}

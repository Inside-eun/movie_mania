import type { Metadata } from "next";
import { Suspense } from "react";

import YearEndClient from "./YearEndClient";

export const metadata: Metadata = {
  title: "2026년 개봉작 연말정산 | 영화방랑자",
  description:
    "2026년 개봉작 중에 몇 작품이나 관람하셨나요? 올해 최고의 영화를 뽑아주세요. (12.1 ~ 12.31)",
  openGraph: {
    title: "2026년 개봉작 연말정산",
    description: "2026년 개봉작 중에 몇 작품이나 관람하셨나요? 올해 최고의 영화를 뽑아주세요!",
    images: [{ url: "/images/year-end-2026.webp", width: 900, height: 900 }],
  },
};

export default function YearEndPage() {
  // 화면 단계를 ?step= 으로 읽기 때문에(useSearchParams) Suspense 경계가 필요하다.
  return (
    <Suspense fallback={<div className="min-h-screen bg-neutral-900" />}>
      <YearEndClient />
    </Suspense>
  );
}

import type { Metadata } from "next";

import YearEndClient from "./YearEndClient";

export const metadata: Metadata = {
  title: "2026 영화방랑자 결산 | 올해 본 영화에 점수를 매겨주세요",
  description: "1년 동안 영화방랑자에서 만난 영화 중 재밌게 본 작품에 1~10점을 매기고, 실시간 순위를 확인하세요. 12월 1일 ~ 12월 31일",
  openGraph: {
    title: "2026 영화방랑자 결산",
    description: "올해 본 영화에 점수를 매기고 실시간 순위를 확인하세요 (12.1 ~ 12.31)",
  },
};

export default function YearEndPage() {
  return <YearEndClient />;
}

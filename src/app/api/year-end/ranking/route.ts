import { NextResponse } from "next/server";
import { YearEndStoreError, getRanking } from "@/lib/yearEndStore";
import { yearEndNow } from "../now";

export const dynamic = "force-dynamic";

/** 연말 결산 실시간 순위. 투표가 몰려도 Redis를 매번 두드리지 않게 CDN에서 10초 캐시한다. */
export async function GET() {
  try {
    const data = await getRanking(yearEndNow());
    return NextResponse.json(
      { success: true, data },
      { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" } },
    );
  } catch (error) {
    if (error instanceof YearEndStoreError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error("연말 결산 순위 조회 실패:", error);
    return NextResponse.json({ success: false, error: "순위를 불러오지 못했습니다." }, { status: 500 });
  }
}

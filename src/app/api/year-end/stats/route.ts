import { NextResponse } from "next/server";
import { YEAR_END_CANDIDATES } from "@/lib/yearEnd";
import { YearEndStoreError, getSeenStats } from "@/lib/yearEndStore";

export const dynamic = "force-dynamic";

/**
 * 결과 화면의 "다른 참여자와 비교" 수치. ?seen=본 편수
 * 값이 0~후보 수 범위라 쿼리별 CDN 캐시가 잘 맞는다(30초).
 */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("seen");
  const seen = Number(raw);
  if (!raw || !Number.isInteger(seen) || seen < 1 || seen > YEAR_END_CANDIDATES.length) {
    return NextResponse.json({ success: false, error: "seen은 1 이상 후보 수 이하의 정수여야 합니다." }, { status: 400 });
  }
  try {
    const data = await getSeenStats(seen);
    return NextResponse.json(
      { success: true, data },
      { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } },
    );
  } catch (error) {
    if (error instanceof YearEndStoreError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error("연말 결산 본 편수 통계 조회 실패:", error);
    return NextResponse.json({ success: false, error: "통계를 불러오지 못했습니다." }, { status: 500 });
  }
}

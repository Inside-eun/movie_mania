import { NextResponse } from "next/server";
import { isValidDeviceId, validateRatings, validateSeenCount } from "@/lib/yearEnd";
import { YearEndStoreError, submitBallot } from "@/lib/yearEndStore";
import { yearEndNow } from "../now";

export const dynamic = "force-dynamic";

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

/** 연말 결산 투표 제출. 같은 기기가 다시 보내면 이전 투표를 덮어쓴다. */
export async function POST(request: Request) {
  let body: { deviceId?: unknown; ratings?: unknown; seenCount?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "JSON 본문이 필요합니다." }, { status: 400 });
  }

  if (!isValidDeviceId(body.deviceId)) {
    return NextResponse.json({ success: false, error: "deviceId가 올바르지 않습니다." }, { status: 400 });
  }
  const validated = validateRatings(body.ratings);
  if ("error" in validated) {
    return NextResponse.json({ success: false, error: validated.error }, { status: 400 });
  }

  const seen = validateSeenCount(body.seenCount, Object.keys(validated.ratings).length);
  if ("error" in seen) {
    return NextResponse.json({ success: false, error: seen.error }, { status: 400 });
  }

  try {
    const { isNew } = await submitBallot(
      body.deviceId,
      validated.ratings,
      seen.seenCount,
      clientIp(request),
      yearEndNow(),
    );
    return NextResponse.json({ success: true, isNew, count: Object.keys(validated.ratings).length });
  } catch (error) {
    if (error instanceof YearEndStoreError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error("연말 결산 투표 저장 실패:", error);
    return NextResponse.json({ success: false, error: "투표를 저장하지 못했습니다." }, { status: 500 });
  }
}

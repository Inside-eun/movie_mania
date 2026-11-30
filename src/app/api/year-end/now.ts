/**
 * 기간 테스트용 현재 시각. YEAR_END_NOW_OVERRIDE(ISO 문자열)가 있으면 그 시각을 쓴다.
 * 로컬 검증 전용 — Vercel 환경변수에는 등록하지 않는다.
 */
export function yearEndNow(): Date {
  const override = process.env.YEAR_END_NOW_OVERRIDE;
  const d = override ? new Date(override) : new Date();
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

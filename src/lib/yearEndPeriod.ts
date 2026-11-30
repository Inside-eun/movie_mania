/**
 * 2026 연말 결산 기간 정보만 따로 둔 가벼운 모듈.
 * 홈 배너·안내 팝업처럼 후보 목록(JSON)이 필요 없는 곳에서 import한다.
 */
export type YearEndStatus = "upcoming" | "open" | "closed";

/** 투표 기간: 2026-12-01 00:00 ~ 2026-12-31 23:59:59 (KST) */
export const YEAR_END_START = new Date("2026-12-01T00:00:00+09:00");
export const YEAR_END_END = new Date("2027-01-01T00:00:00+09:00");

export function getYearEndStatus(now: Date = new Date()): YearEndStatus {
  if (now < YEAR_END_START) return "upcoming";
  if (now >= YEAR_END_END) return "closed";
  return "open";
}

/** 연말 결산 페이지가 기기에 저장하는 상태 키 (YearEndClient와 공유) */
export const YEAR_END_STATE_KEY = "yearEnd2026:state:v2";

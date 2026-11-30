/**
 * 2026 연말 결산 투표 — 클라이언트/서버 공용 타입·상수·검증.
 * 서버 전용 Redis 로직은 yearEndStore.ts에 있다.
 */
import candidatesJson from "@/data/yearEnd2026Candidates.json";

import type { YearEndStatus } from "./yearEndPeriod";

export { YEAR_END_START, YEAR_END_END, getYearEndStatus } from "./yearEndPeriod";
export type { YearEndStatus } from "./yearEndPeriod";

export interface YearEndCandidate {
  /** KOBIS movieCd(8자리) */
  id: string;
  title: string;
  year?: string;
  director?: string;
  /** 개봉일 YYYYMMDD */
  openDt?: string;
  nation?: string;
  posterUrl: string | null;
  /** 주간 박스오피스 구분. 박스오피스에 못 들고 조회 기록으로만 들어온 영화는 "조회" */
  kind?: "상업" | "다양성" | "조회";
  /** 박스오피스 누적 관객 수 (후보 정렬용) */
  audience?: number;
  /** 2026년 영화방랑자 상세 조회수 */
  views: number;
}

export interface YearEndRankingItem {
  id: string;
  title: string;
  posterUrl: string | null;
  totalScore: number;
  voters: number;
  /** 단순 평균 별점 (소수 첫째 자리) — 화면 표시용 */
  average: number;
  /** 가중 평균(베이지안) 별점 (소수 둘째 자리) — 순위 기준 */
  weighted: number;
}

/** 결과 화면의 "다른 참여자와 비교" 수치 */
export interface YearEndSeenStats {
  /** 본 편수를 제출한 기기 수 */
  participants: number;
  /** 참여자 평균 본 편수 (소수 첫째 자리) */
  average: number;
  /** 요청한 편수가 상위 몇 %인지 (1~100) */
  topPercent: number;
}

/** 참여자가 이보다 적으면 비교 수치를 보여 주지 않는다 (초반 소수 표본 왜곡 방지) */
export const SEEN_STATS_MIN_PARTICIPANTS = 30;

export interface YearEndRanking {
  status: YearEndStatus;
  totalVoters: number;
  ranking: YearEndRankingItem[];
  updatedAt: string;
}

export const MIN_SCORE = 1;
export const MAX_SCORE = 5;

export const YEAR_END_CANDIDATES = candidatesJson as YearEndCandidate[];
const CANDIDATE_IDS = new Set(YEAR_END_CANDIDATES.map((c) => c.id));

export type Ratings = Record<string, number>;

/** 투표 본문 검증. 문제가 있으면 오류 메시지, 정상이면 null. */
export function validateRatings(input: unknown): { ratings: Ratings } | { error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "ratings는 { 영화ID: 점수 } 형태여야 합니다." };
  }
  // 별점 없이 '봤어요'만 체크한 제출도 받는다 (본 편수 집계용). 빈 객체 허용.
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > CANDIDATE_IDS.size) return { error: "후보 수보다 많은 점수가 들어왔습니다." };

  const ratings: Ratings = {};
  for (const [id, score] of entries) {
    if (!CANDIDATE_IDS.has(id)) return { error: `후보에 없는 영화입니다: ${id}` };
    if (typeof score !== "number" || !Number.isInteger(score) || score < MIN_SCORE || score > MAX_SCORE) {
      return { error: `점수는 ${MIN_SCORE}~${MAX_SCORE} 사이 정수여야 합니다: ${id}` };
    }
    ratings[id] = score;
  }
  return { ratings };
}

/**
 * 본 편수 검증. 예전 클라이언트처럼 값이 없으면 별점 수로 본다.
 * 별점 매긴 수보다 작거나, 후보 수보다 크거나, 0이면 거부.
 */
export function validateSeenCount(input: unknown, ratedCount: number): { seenCount: number } | { error: string } {
  const seenCount = input === undefined ? ratedCount : input;
  if (typeof seenCount !== "number" || !Number.isInteger(seenCount)) {
    return { error: "seenCount는 정수여야 합니다." };
  }
  if (seenCount < 1) return { error: "체크한 영화가 없습니다." };
  if (seenCount < ratedCount) return { error: "seenCount가 점수를 매긴 영화 수보다 작습니다." };
  if (seenCount > CANDIDATE_IDS.size) return { error: "후보 수보다 많이 체크했습니다." };
  return { seenCount };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isValidDeviceId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

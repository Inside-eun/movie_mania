/**
 * 2026 연말 결산 투표 — 클라이언트/서버 공용 타입·상수·검증.
 * 서버 전용 Redis 로직은 yearEndStore.ts에 있다.
 */
import candidatesJson from "@/data/yearEnd2026Candidates.json";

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
  average: number;
}

export interface YearEndRanking {
  status: YearEndStatus;
  totalVoters: number;
  ranking: YearEndRankingItem[];
  updatedAt: string;
}

export type YearEndStatus = "upcoming" | "open" | "closed";

/** 투표 기간: 2026-12-01 00:00 ~ 2026-12-31 23:59:59 (KST) */
export const YEAR_END_START = new Date("2026-12-01T00:00:00+09:00");
export const YEAR_END_END = new Date("2027-01-01T00:00:00+09:00");

export const MIN_SCORE = 1;
export const MAX_SCORE = 5;

export const YEAR_END_CANDIDATES = candidatesJson as YearEndCandidate[];
const CANDIDATE_IDS = new Set(YEAR_END_CANDIDATES.map((c) => c.id));

export function getYearEndStatus(now: Date = new Date()): YearEndStatus {
  if (now < YEAR_END_START) return "upcoming";
  if (now >= YEAR_END_END) return "closed";
  return "open";
}

export type Ratings = Record<string, number>;

/** 투표 본문 검증. 문제가 있으면 오류 메시지, 정상이면 null. */
export function validateRatings(input: unknown): { ratings: Ratings } | { error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "ratings는 { 영화ID: 점수 } 형태여야 합니다." };
  }
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length === 0) return { error: "점수를 매긴 영화가 없습니다." };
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isValidDeviceId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

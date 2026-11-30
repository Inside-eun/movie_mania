/**
 * 2026 연말 결산 투표 저장소 (Upstash Redis, 서버 전용).
 *
 * 키 구조 (prefix 기본값 yearend2026):
 * - {p}:ballots  hash  deviceId → 그 기기의 마지막 투표 JSON ({ 영화ID: 점수 })
 * - {p}:sum      hash  영화ID → 점수 합
 * - {p}:count    hash  영화ID → 점수를 준 기기 수
 * - {p}:seen     zset  deviceId → 그 기기가 '봤어요' 체크한 편수 (별점 없는 것 포함)
 * - {p}:seenTotal string  seen 점수의 합 (평균 계산용)
 * - {p}:rl:ip:{ip}:{yyyymmddhh}  string  IP별 시간당 제출 횟수 (1시간 만료)
 * - {p}:rl:new:{ip}:{yyyymmdd}   string  IP별 하루 신규 기기 수 (1일 만료)
 *
 * 같은 기기가 다시 제출하면 이전 점수를 빼고 새 점수를 더한다(Lua로 원자 처리).
 * 별점이 하나도 없는 제출은 ballots에서 빼서 "N명 참여"·순위에는 잡히지 않고, 본 편수(seen)만 남는다.
 */
import { Redis } from "@upstash/redis";
import {
  YEAR_END_CANDIDATES,
  getYearEndStatus,
  type Ratings,
  type YearEndRanking,
  type YearEndSeenStats,
} from "@/lib/yearEnd";

const PREFIX = process.env.YEAR_END_KEY_PREFIX || "yearend2026";
const KEYS = {
  ballots: `${PREFIX}:ballots`,
  sum: `${PREFIX}:sum`,
  count: `${PREFIX}:count`,
  seen: `${PREFIX}:seen`,
  seenTotal: `${PREFIX}:seenTotal`,
};

/** IP당 시간당 제출 횟수 상한 */
const MAX_SUBMITS_PER_IP_HOUR = 30;
/** IP당 하루 신규 기기 상한 (같은 와이파이를 쓰는 여러 명은 허용, 무한 생성은 차단) */
const MAX_NEW_DEVICES_PER_IP_DAY = 20;

export class YearEndStoreError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

let client: Redis | null | undefined;
function getRedis(): Redis {
  if (client === undefined) {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    client = url && token ? new Redis({ url, token }) : null;
  }
  if (!client) throw new YearEndStoreError("투표 저장소가 설정되지 않았습니다.", 503);
  return client;
}

// KEYS: ballots, sum, count, seen, seenTotal / ARGV: deviceId, ratings JSON, seenCount
const SUBMIT_SCRIPT = `
local old = redis.call('HGET', KEYS[1], ARGV[1])
if old then
  for id, s in pairs(cjson.decode(old)) do
    redis.call('HINCRBY', KEYS[2], id, -s)
    redis.call('HINCRBY', KEYS[3], id, -1)
  end
end
local new = cjson.decode(ARGV[2])
for id, s in pairs(new) do
  redis.call('HINCRBY', KEYS[2], id, s)
  redis.call('HINCRBY', KEYS[3], id, 1)
end
if next(new) == nil then
  redis.call('HDEL', KEYS[1], ARGV[1])
else
  redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
end
local prevSeen = redis.call('ZSCORE', KEYS[4], ARGV[1])
local seen = tonumber(ARGV[3])
redis.call('ZADD', KEYS[4], seen, ARGV[1])
redis.call('INCRBY', KEYS[5], seen - tonumber(prevSeen or '0'))
if old or prevSeen then return 0 else return 1 end
`;

function kstStamp(now: Date, withHour: boolean): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString();
  return kst.slice(0, 10).replace(/-/g, "") + (withHour ? kst.slice(11, 13) : "");
}

async function enforceRateLimit(redis: Redis, ip: string, deviceId: string, now: Date) {
  const hourKey = `${PREFIX}:rl:ip:${ip}:${kstStamp(now, true)}`;
  const submits = await redis.incr(hourKey);
  if (submits === 1) await redis.expire(hourKey, 60 * 60);
  if (submits > MAX_SUBMITS_PER_IP_HOUR) {
    throw new YearEndStoreError("잠시 후 다시 시도해 주세요.", 429);
  }

  const [inBallots, seenScore] = await Promise.all([
    redis.hexists(KEYS.ballots, deviceId),
    redis.zscore(KEYS.seen, deviceId),
  ]);
  const isKnownDevice = inBallots === 1 || seenScore !== null;
  if (isKnownDevice) return;

  const dayKey = `${PREFIX}:rl:new:${ip}:${kstStamp(now, false)}`;
  const newDevices = await redis.incr(dayKey);
  if (newDevices === 1) await redis.expire(dayKey, 24 * 60 * 60);
  if (newDevices > MAX_NEW_DEVICES_PER_IP_DAY) {
    throw new YearEndStoreError("같은 네트워크에서 너무 많은 투표가 들어왔습니다. 내일 다시 시도해 주세요.", 429);
  }
}

/** 투표 저장. 처음 투표한 기기면 true. seenCount = 별점 없이 체크만 한 것까지 포함한 본 편수. */
export async function submitBallot(
  deviceId: string,
  ratings: Ratings,
  seenCount: number,
  ip: string,
  now: Date = new Date(),
): Promise<{ isNew: boolean }> {
  // 시작 전에는 막지 않는다 (12/1 전 테스트·배포 후 바로 열림). 12/31이 지나면 마감.
  if (getYearEndStatus(now) === "closed") {
    throw new YearEndStoreError("투표가 마감되었습니다.", 403);
  }
  const redis = getRedis();
  await enforceRateLimit(redis, ip, deviceId, now);
  const result = await redis.eval(
    SUBMIT_SCRIPT,
    [KEYS.ballots, KEYS.sum, KEYS.count, KEYS.seen, KEYS.seenTotal],
    [deviceId, JSON.stringify(ratings), String(seenCount)],
  );
  return { isNew: Number(result) === 1 };
}

const toNum = (v: unknown) => Number(v ?? 0) || 0;

/** 가중 평균의 기준 인원(m) 최솟값 */
const MIN_PRIOR_VOTES = 3;

/**
 * 실시간 순위. 가중 평균(베이지안 평균, IMDb 방식) 순.
 *   weighted = (v / (v + m)) × R + (m / (v + m)) × C
 *   R: 그 영화 평균, v: 그 영화에 별점 준 기기 수, C: 전체 별점 평균,
 *   m: 별점 받은 영화들의 평가 인원 중앙값(최소 3)
 * → 평가 인원이 적을수록 전체 평균 쪽으로 당겨져 1~2명의 몰표로 1위가 되지 않는다.
 * 동점이면 평가 인원 → 단순 평균 순. 한 명도 점수를 안 준 영화는 뺀다.
 */
export async function getRanking(now: Date = new Date()): Promise<YearEndRanking> {
  const redis = getRedis();
  const [sums, counts, totalVoters] = await Promise.all([
    redis.hgetall<Record<string, unknown>>(KEYS.sum),
    redis.hgetall<Record<string, unknown>>(KEYS.count),
    redis.hlen(KEYS.ballots),
  ]);

  const rated = YEAR_END_CANDIDATES.map((c) => ({
    c,
    totalScore: toNum(sums?.[c.id]),
    voters: toNum(counts?.[c.id]),
  })).filter((r) => r.voters > 0);

  const allScore = rated.reduce((a, r) => a + r.totalScore, 0);
  const allVotes = rated.reduce((a, r) => a + r.voters, 0);
  const globalMean = allVotes ? allScore / allVotes : 0;
  const prior = Math.max(MIN_PRIOR_VOTES, median(rated.map((r) => r.voters)));

  const ranking = rated
    .map(({ c, totalScore, voters }) => {
      const mean = totalScore / voters;
      const weighted = (voters / (voters + prior)) * mean + (prior / (voters + prior)) * globalMean;
      return {
        id: c.id,
        title: c.title,
        posterUrl: c.posterUrl,
        totalScore,
        voters,
        average: Math.round(mean * 10) / 10,
        weighted: Math.round(weighted * 100) / 100,
      };
    })
    .sort((a, b) => b.weighted - a.weighted || b.voters - a.voters || b.average - a.average);

  return {
    status: getYearEndStatus(now),
    totalVoters,
    ranking,
    updatedAt: now.toISOString(),
  };
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 본 편수 비교: 참여자 수, 평균, seenCount가 상위 몇 %인지. */
export async function getSeenStats(seenCount: number): Promise<YearEndSeenStats> {
  const redis = getRedis();
  const [participants, total, greater] = await Promise.all([
    redis.zcard(KEYS.seen),
    redis.get<number | string>(KEYS.seenTotal),
    redis.zcount(KEYS.seen, `(${seenCount}`, "+inf"),
  ]);
  if (!participants) return { participants: 0, average: 0, topPercent: 100 };
  const average = Math.round((toNum(total) / participants) * 10) / 10;
  // 나보다 많이 본 사람 수 + 1 = 내 등수 → 상위 %
  const topPercent = Math.min(100, Math.max(1, Math.ceil(((greater + 1) / participants) * 100)));
  return { participants, average, topPercent };
}

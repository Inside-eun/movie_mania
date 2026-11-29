/**
 * 연말 결산 투표 데이터 초기화 (오픈 직전에 테스트 표를 지울 때).
 *
 * 기본은 지울 키 목록만 보여 준다. 실제로 지우려면 --yes를 붙인다.
 *   npm run yearend:reset                         # .env.local의 YEAR_END_KEY_PREFIX(로컬: yearend2026dev) 확인만
 *   npm run yearend:reset -- --prefix=yearend2026 # 운영 키 확인만
 *   npm run yearend:reset -- --prefix=yearend2026 --yes   # 운영 키 삭제 (되돌릴 수 없음)
 */
import dotenv from "dotenv";
import path from "path";
import { Redis } from "@upstash/redis";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

const prefixArg = process.argv.find((a) => a.startsWith("--prefix="));
const prefix = prefixArg ? prefixArg.split("=")[1] : process.env.YEAR_END_KEY_PREFIX || "yearend2026";
const confirmed = process.argv.includes("--yes");

async function main() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("UPSTASH_REDIS_REST_URL/TOKEN이 없습니다.");
  if (!/^yearend\d{4}/.test(prefix)) throw new Error(`연말 결산 키가 아닌 prefix입니다: ${prefix}`);
  const redis = new Redis({ url, token });

  const keys: string[] = [];
  let cursor = 0;
  do {
    const [next, batch] = await redis.scan(cursor, { match: `${prefix}:*`, count: 500 });
    cursor = Number(next);
    keys.push(...batch);
  } while (cursor !== 0);

  const voters = keys.includes(`${prefix}:ballots`) ? await redis.hlen(`${prefix}:ballots`) : 0;
  console.log(`prefix "${prefix}" — 키 ${keys.length}개, 투표한 기기 ${voters}대`);
  for (const k of keys.slice(0, 20)) console.log(`  ${k}`);
  if (keys.length > 20) console.log(`  … 외 ${keys.length - 20}개`);

  if (!confirmed) {
    console.log("\n확인만 했습니다. 지우려면 --yes를 붙여 다시 실행하세요.");
    return;
  }
  if (keys.length) await redis.del(...keys);
  console.log(`\n${keys.length}개 삭제 완료`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

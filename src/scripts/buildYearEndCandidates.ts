/**
 * 2026 연말 결산 투표 후보 목록 생성 → src/data/yearEnd2026Candidates.json
 *
 * 후보 = KOBIS 기준 2026년 1~11월 국내 개봉작 중
 *   (a) 주간 박스오피스 TOP10(상업 또는 다양성)에 한 번이라도 오른 영화
 *   (b) 또는 영화방랑자에서 상세 페이지 조회 기록이 있는 영화 (GA4 pagePath /movie/{movieCd})
 * 제외: 재개봉작, 12월 개봉작, 성인물·공연 장르
 *
 * - KOBIS 영화목록은 성인물이 절반 이상이고 장르 분류도 부정확해 박스오피스/조회 기록으로 거른다.
 * - KOBIS는 재개봉에도 새 movieCd와 2026 개봉일을 준다. 그래서
 *   제목에 4K·리마스터 등이 있거나, 제작연도가 2020년 이전이거나,
 *   같은 제목이 2026년 이전에 개봉한 기록이 KOBIS에 있으면 재개봉으로 본다.
 * - 포스터는 TMDB에서 제목+연도로 찾는다 (KMDb는 운영 사이트와 같은 키라 쓰지 않는다).
 * - KOBIS 호출은 약 200회 (일일 한도 3,000회).
 *
 * 실행: npm run yearend:candidates
 */
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import axios from "axios";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { getGa4Client } from "@/lib/ga4";
import { getTMDBImageUrl } from "@/services/tmdbApi";
import type { YearEndCandidate } from "@/lib/yearEnd";

const OUTPUT = path.resolve(process.cwd(), "src/data/yearEnd2026Candidates.json");
const KOBIS = "http://www.kobis.or.kr/kobisopenapi/webservice/rest";
const YEAR = 2026;
/** 이 날짜 이전 개봉작만 (12월 개봉작 제외) */
const OPEN_BEFORE = "20261201";
const EXCLUDED_GENRES = new Set(["성인물(에로)", "공연"]);
const RERELEASE_TITLE = /4K|리마스터|재개봉|디 오리지널|디렉터스 컷|감독판|파이널 컷|확장판|앙코르|특별판|총집편/i;
/** 영화가 아닌 상영물 (콘서트 실황 등) */
const NON_FILM_TITLE = /콘서트|라이브뷰잉|라이브 뷰잉/;
/** 규칙으로 못 거르는 재편집·재개봉작 (KOBIS 제작연도가 새로 매겨진 경우) */
const MANUAL_EXCLUDE = new Set(["킬 빌: 더 홀 블러디 어페어", "디지몬 어드벤처 : 운명적 만남 & 우리들의 워 게임!"]);
const RERELEASE_BEFORE_YEAR = 2020;

interface KobisMovie {
  movieCd: string;
  movieNm: string;
  movieNmEn: string;
  prdtYear: string;
  openDt: string;
  repGenreNm: string;
  repNationNm: string;
  directors: Array<{ peopleNm: string }>;
}

const kobisKey = () => {
  const key = process.env.KOBIS_API_KEY;
  if (!key) throw new Error("KOBIS_API_KEY가 없습니다.");
  return key;
};

async function kobisMovieList(params: Record<string, string | number>): Promise<{ total: number; list: KobisMovie[] }> {
  const { data } = await axios.get(`${KOBIS}/movie/searchMovieList.json`, {
    params: { key: kobisKey(), itemPerPage: 100, ...params },
    timeout: 15000,
  });
  const r = data?.movieListResult;
  if (!r) throw new Error(`KOBIS 영화목록 응답 이상: ${JSON.stringify(data).slice(0, 150)}`);
  return { total: r.totCnt, list: r.movieList };
}

async function fetchReleases(): Promise<Map<string, KobisMovie>> {
  const map = new Map<string, KobisMovie>();
  for (let page = 1; page <= 60; page++) {
    const { total, list } = await kobisMovieList({ openStartDt: YEAR, openEndDt: YEAR, curPage: page });
    for (const m of list) map.set(m.movieCd, m);
    if (list.length === 0 || map.size >= total) break;
  }
  return map;
}

/** 주간(월~일) 박스오피스 TOP10, 상업(N)/다양성(Y) 각각 */
async function fetchBoxOffice(): Promise<Map<string, { audience: number; kind: "상업" | "다양성" }>> {
  const hits = new Map<string, { audience: number; kind: "상업" | "다양성" }>();
  const fmt = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
  for (let d = new Date(`${YEAR}-01-04T00:00:00Z`); fmt(d) < OPEN_BEFORE; d.setUTCDate(d.getUTCDate() + 7)) {
    for (const multi of ["N", "Y"] as const) {
      const { data } = await axios.get(`${KOBIS}/boxoffice/searchWeeklyBoxOfficeList.json`, {
        params: { key: kobisKey(), targetDt: fmt(d), weekGb: 0, multiMovieYn: multi },
        timeout: 15000,
      });
      for (const x of data?.boxOfficeResult?.weeklyBoxOfficeList ?? []) {
        const prev = hits.get(x.movieCd);
        hits.set(x.movieCd, {
          audience: Math.max(prev?.audience ?? 0, Number(x.audiAcc) || 0),
          kind: multi === "Y" ? "다양성" : "상업",
        });
      }
    }
  }
  return hits;
}

async function fetchMoviePageViews(): Promise<Map<string, number>> {
  const { client, property } = getGa4Client();
  const [report] = await client.runReport({
    property,
    dateRanges: [{ startDate: `${YEAR}-01-01`, endDate: `${YEAR}-11-30` }],
    dimensions: [{ name: "pagePath" }],
    metrics: [{ name: "screenPageViews" }],
    dimensionFilter: {
      filter: { fieldName: "pagePath", stringFilter: { matchType: "BEGINS_WITH", value: "/movie/" } },
    },
    limit: 100000,
  });
  const views = new Map<string, number>();
  for (const row of report.rows ?? []) {
    const slug = (row.dimensionValues?.[0]?.value ?? "").replace(/^\/movie\//, "");
    if (!/^\d{8}$/.test(slug)) continue;
    views.set(slug, (views.get(slug) ?? 0) + Number(row.metricValues?.[0]?.value ?? 0));
  }
  return views;
}

/** KOBIS 제목에 줄거리가 붙어 들어온 경우(예: "너바나 더 밴드 : 전설적 밴드 …") 앞부분만 쓴다. */
function cleanTitle(raw: string): string {
  const t = raw.trim();
  return t.length > 40 && t.includes(" : ") ? t.split(" : ")[0].trim() : t;
}

const normalize = (t: string) => t.replace(/[\s:·\-–—'"‘’“”!?.,()[\]]/g, "").toLowerCase();

/** 재개봉이면 사유, 아니면 null */
async function rereleaseReason(m: KobisMovie): Promise<string | null> {
  if (MANUAL_EXCLUDE.has(m.movieNm.trim())) return "수동 제외";
  if (RERELEASE_TITLE.test(m.movieNm)) return "제목";
  const year = Number(m.prdtYear);
  if (year && year < RERELEASE_BEFORE_YEAR) return `${year}년 제작`;
  if (year && year >= YEAR - 1) return null;
  // 2020~2024년 제작: 같은 영화(제목+제작연도)가 2026년 이전에 개봉했는지 확인
  // (늦게 들어온 해외 예술영화는 유지, 제목만 같은 다른 영화는 무시)
  const { list } = await kobisMovieList({ movieNm: m.movieNm });
  const earlier = list.find(
    (x) =>
      x.movieCd !== m.movieCd &&
      normalize(x.movieNm) === normalize(m.movieNm) &&
      Math.abs(Number(x.prdtYear) - year) <= 1 &&
      x.openDt &&
      x.openDt < `${YEAR}0101`,
  );
  return earlier ? `${earlier.openDt.slice(0, 4)}년 개봉 기록` : null;
}

async function tmdbSearch(query: string): Promise<Array<{ poster_path: string | null; release_date?: string }>> {
  try {
    const { data } = await axios.get("https://api.themoviedb.org/3/search/movie", {
      params: { api_key: process.env.TMDB_API_KEY, query, language: "ko-KR", include_adult: false },
      timeout: 8000,
    });
    return (data?.results ?? []).filter((r: { poster_path: string | null }) => r.poster_path);
  } catch {
    return [];
  }
}

/**
 * KMDb 영화 검색 API(KMDB_DATA_API_KEY — 운영 시간표용 KMDB_API_KEY와 다른 키)에서 같은 개봉일의 포스터.
 * TMDB에 없는 국내 소규모·아동 애니메이션 보완용이라 TMDB 실패 시에만 부른다.
 */
async function kmdbPoster(m: KobisMovie): Promise<string | null> {
  const key = process.env.KMDB_DATA_API_KEY;
  if (!key) return null;
  try {
    const { data } = await axios.get("https://api.koreafilm.or.kr/openapi-data2/wisenut/search_api/search_json2.jsp", {
      params: { collection: "kmdb_new2", detail: "Y", ServiceKey: key, title: cleanTitle(m.movieNm), releaseDts: `${YEAR}0101`, listCount: 10 },
      timeout: 10000,
    });
    const results: Array<{ repRlsDate?: string; posters?: string }> = data?.Data?.[0]?.Result ?? [];
    const match = results.find((r) => r.repRlsDate === m.openDt && r.posters) ?? results.find((r) => r.posters);
    const url = match?.posters?.split("|")[0];
    return url ? url.replace(/^http:\/\//, "https://") : null;
  } catch {
    return null;
  }
}

/** TMDB에서 제목 → 영문 제목 순으로 제작/개봉 연도와 가까운 결과를 찾고, 없으면 KMDb. */
async function findPoster(m: KobisMovie): Promise<string | null> {
  if (process.env.TMDB_API_KEY) {
    const years = [Number(m.prdtYear), Number(m.openDt.slice(0, 4))].filter(Boolean);
    for (const query of [m.movieNm, m.movieNmEn].filter(Boolean)) {
      const results = await tmdbSearch(query);
      const close = results.find((r) => {
        const y = Number(r.release_date?.slice(0, 4));
        return y && years.some((yy) => Math.abs(y - yy) <= 1);
      });
      if (close) return getTMDBImageUrl(close.poster_path, "w342");
    }
  }
  return kmdbPoster(m);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

async function main() {
  const releases = await fetchReleases();
  console.log(`KOBIS ${YEAR} 개봉(예정 포함) ${releases.size}편`);
  const boxOffice = await fetchBoxOffice();
  console.log(`주간 박스오피스 진입 ${boxOffice.size}편`);
  const views = await fetchMoviePageViews();
  console.log(`영화방랑자 조회 기록(KOBIS 코드) ${views.size}편`);

  const pool = [...releases.values()].filter(
    (m) =>
      (boxOffice.has(m.movieCd) || views.has(m.movieCd)) &&
      m.openDt &&
      m.openDt < OPEN_BEFORE &&
      !EXCLUDED_GENRES.has(m.repGenreNm) &&
      !NON_FILM_TITLE.test(m.movieNm),
  );
  console.log(`2026 개봉작 중 박스오피스 또는 조회 기록 있음 (성인물·공연·12월 개봉 제외) ${pool.length}편`);

  const rereleased: string[] = [];
  const kept: KobisMovie[] = [];
  for (const m of pool) {
    const reason = await rereleaseReason(m);
    if (reason) rereleased.push(`${m.movieNm}(${reason})`);
    else kept.push(m);
  }
  console.log(`재개봉 제외 ${rereleased.length}편: ${rereleased.join(", ")}`);

  const candidates: YearEndCandidate[] = await mapLimit(kept, 4, async (m) => {
    const bo = boxOffice.get(m.movieCd);
    return {
      id: m.movieCd,
      title: cleanTitle(m.movieNm),
      year: m.prdtYear || undefined,
      director: m.directors?.[0]?.peopleNm || undefined,
      openDt: m.openDt,
      nation: m.repNationNm || undefined,
      posterUrl: await findPoster(m),
      kind: bo?.kind ?? "조회",
      audience: bo?.audience ?? 0,
      views: views.get(m.movieCd) ?? 0,
    };
  });

  // 관객 수 많은 순 (익숙한 영화가 위로), 박스오피스 밖 작품은 조회수 순으로 뒤에
  candidates.sort((a, b) => (b.audience ?? 0) - (a.audience ?? 0) || b.views - a.views);
  fs.writeFileSync(OUTPUT, JSON.stringify(candidates, null, 2) + "\n");

  const count = (k: string) => candidates.filter((c) => c.kind === k).length;
  console.log(
    `\n후보 ${candidates.length}편 저장 → ${path.relative(process.cwd(), OUTPUT)} ` +
      `(상업 ${count("상업")} / 다양성 ${count("다양성")} / 조회 기록만 ${count("조회")})`,
  );
  const noPoster = candidates.filter((c) => !c.posterUrl);
  console.log(`포스터 없음 ${noPoster.length}편: ${noPoster.map((c) => c.title).join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import PosterImage from "@/components/PosterImage";
import { hapticImpact } from "@/lib/haptics";
import {
  MAX_SCORE,
  MIN_SCORE,
  YEAR_END_CANDIDATES,
  type Ratings,
  type YearEndCandidate,
  type YearEndRanking,
} from "@/lib/yearEnd";
import {
  trackBackButtonClicked,
  trackYearEndImageSaved,
  trackYearEndMovieSeen,
  trackYearEndRankingViewed,
  trackYearEndShared,
  trackYearEndSortChanged,
  trackYearEndVoteSubmitted,
} from "@/utils/gtm";

import { buildCollage } from "./collage";

/** 본 영화 = 키가 있음, 값은 별점 1~5 (아직 안 매겼으면 null — 순위 집계에서 빠진다) */
type Picks = Record<string, number | null>;

interface SavedState {
  picks: Picks;
  /** 마지막으로 서버에 제출한 별점 (변경 여부 비교용) */
  submitted: Ratings | null;
  submittedAt: string | null;
}

type View = "vote" | "summary" | "ranking";

// v2: 별점을 10점 → 5점으로 바꾸면서 키를 올림 (이전 테스트 데이터와 섞이지 않게)
const STATE_KEY = "yearEnd2026:state:v2";
const DEVICE_KEY = "yearEnd2026:deviceId";
const SEED_KEY = "yearEnd2026:shuffleSeed";
const SORT_KEY = "yearEnd2026:sort";
const RANKING_POLL_MS = 15_000;
const SHARE_TITLE = "2026 영화방랑자 결산";

type SortMode = "random" | "title" | "audience";
const SORT_OPTIONS: Array<[SortMode, string]> = [
  ["random", "랜덤"],
  ["title", "가나다순"],
  ["audience", "관객 많은 순"],
];

const EMPTY_STATE: SavedState = { picks: {}, submitted: null, submittedAt: null };
const CANDIDATE_BY_ID = new Map(YEAR_END_CANDIDATES.map((c) => [c.id, c]));

function loadState(): SavedState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<SavedState>;
    const picks: Picks = {};
    for (const [id, score] of Object.entries(parsed.picks ?? {})) {
      if (!CANDIDATE_BY_ID.has(id)) continue;
      picks[id] = typeof score === "number" && score >= MIN_SCORE && score <= MAX_SCORE ? score : null;
    }
    return { picks, submitted: parsed.submitted ?? null, submittedAt: parsed.submittedAt ?? null };
  } catch {
    return EMPTY_STATE;
  }
}

function saveState(state: SavedState) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // 저장 불가(사생활 보호 모드 등) — 이번 세션 동안만 유지
  }
}

function getDeviceId(): string {
  const make = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
          const r = (Math.random() * 16) | 0;
          return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
        });
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved) return saved;
    const id = make();
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return make();
  }
}

/** 시드 고정 셔플 — 기기마다 순서는 다르지만 새로고침해도 같은 순서를 유지한다. */
function seededShuffle<T>(items: T[], seed: number): T[] {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function loadSortPrefs(): { seed: number; sort: SortMode } {
  let seed = Math.floor(Math.random() * 2 ** 32) || 1;
  let sort: SortMode = "random";
  try {
    const savedSeed = Number(localStorage.getItem(SEED_KEY));
    if (Number.isInteger(savedSeed) && savedSeed > 0) seed = savedSeed;
    else localStorage.setItem(SEED_KEY, String(seed));
    const savedSort = localStorage.getItem(SORT_KEY);
    if (SORT_OPTIONS.some(([k]) => k === savedSort)) sort = savedSort as SortMode;
  } catch {
    // 저장 불가 — 이번 세션 동안만 같은 순서
  }
  return { seed, sort };
}

/** 가나다순: 한글 → 영문 → 숫자·기호 순으로 묶은 뒤 같은 묶음 안에서 정렬 */
const titleGroup = (t: string) => (/^[가-힣]/.test(t) ? 0 : /^[A-Za-z]/.test(t) ? 1 : 2);
const byTitle = (a: YearEndCandidate, b: YearEndCandidate) =>
  titleGroup(a.title) - titleGroup(b.title) || a.title.localeCompare(b.title, "ko");
const byAudience = (a: YearEndCandidate, b: YearEndCandidate) =>
  (b.audience ?? 0) - (a.audience ?? 0) || b.views - a.views || byTitle(a, b);

const toRatings = (picks: Picks): Ratings =>
  Object.fromEntries(Object.entries(picks).filter((e): e is [string, number] => typeof e[1] === "number"));

const sameRatings = (a: Ratings | null, b: Ratings) => {
  if (!a) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

export default function YearEndClient() {
  const router = useRouter();
  const [state, setState] = useState<SavedState>(EMPTY_STATE);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>("vote");
  const [onlySeen, setOnlySeen] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("random");
  const [seed, setSeed] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ranking, setRanking] = useState<YearEndRanking | null>(null);
  const [rankingError, setRankingError] = useState(false);

  // 저장된 별점·정렬 복원 (새로고침해도 유지)
  useEffect(() => {
    setState(loadState());
    const prefs = loadSortPrefs();
    setSeed(prefs.seed);
    setSortMode(prefs.sort);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) saveState(state);
  }, [state, loaded]);

  const ratings = useMemo(() => toRatings(state.picks), [state.picks]);
  const seenIds = Object.keys(state.picks);
  const seenCount = seenIds.length;
  const ratedCount = Object.keys(ratings).length;
  const hasSubmitted = state.submittedAt !== null;
  const isDirty = !sameRatings(state.submitted, ratings);

  const fetchRanking = useCallback(async () => {
    try {
      const res = await fetch("/api/year-end/ranking", { cache: "no-store" });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setRanking(json.data);
      setRankingError(false);
    } catch {
      setRankingError(true);
    }
  }, []);

  // 순위 화면에서는 15초마다 갱신
  useEffect(() => {
    if (view !== "ranking") return;
    fetchRanking();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") fetchRanking();
    }, RANKING_POLL_MS);
    return () => clearInterval(timer);
  }, [view, fetchRanking]);

  const goTo = (next: View) => {
    setView(next);
    window.scrollTo({ top: 0 });
  };

  const toggleSeen = (movie: YearEndCandidate) => {
    hapticImpact("light");
    setState((prev) => {
      const picks = { ...prev.picks };
      if (movie.id in picks) {
        delete picks[movie.id];
      } else {
        picks[movie.id] = null;
        trackYearEndMovieSeen(movie.title);
      }
      return { ...prev, picks };
    });
  };

  const setScore = (id: string, score: number) => {
    setState((prev) => (prev.picks[id] === score ? prev : { ...prev, picks: { ...prev.picks, [id]: score } }));
  };

  const changeSort = (mode: SortMode) => {
    setSortMode(mode);
    trackYearEndSortChanged(mode);
    try {
      localStorage.setItem(SORT_KEY, mode);
    } catch {
      // 무시
    }
    window.scrollTo({ top: 0 });
  };

  /** 별점 매긴 영화만 서버로 보낸다. '봤어요'만 한 영화는 내 포스터 모음에만 들어간다. */
  const submit = async () => {
    if (submitting || seenCount === 0) return;
    setError(null);
    if (ratedCount > 0 && isDirty) {
      setSubmitting(true);
      try {
        const res = await fetch("/api/year-end/vote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId: getDeviceId(), ratings }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) throw new Error(json.error || "투표를 저장하지 못했습니다.");
        hapticImpact("medium");
        trackYearEndVoteSubmitted(ratedCount, !hasSubmitted);
        setState((prev) => ({ ...prev, submitted: ratings, submittedAt: new Date().toISOString() }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "투표를 저장하지 못했습니다.");
        return;
      } finally {
        setSubmitting(false);
      }
    }
    goTo("summary");
  };

  const goBack = () => {
    if (view === "ranking") return goTo("summary");
    if (view === "summary") return goTo("vote");
    trackBackButtonClicked("year_end");
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  const sortedMovies = useMemo(() => {
    if (seed === null) return [];
    if (sortMode === "title") return [...YEAR_END_CANDIDATES].sort(byTitle);
    if (sortMode === "audience") return [...YEAR_END_CANDIDATES].sort(byAudience);
    return seededShuffle(YEAR_END_CANDIDATES, seed);
  }, [sortMode, seed]);

  const visibleMovies = useMemo(
    () => (onlySeen ? sortedMovies.filter((m) => m.id in state.picks) : sortedMovies),
    [sortedMovies, onlySeen, state.picks],
  );

  const backLabel = view === "ranking" ? "내 결과" : view === "summary" ? "별점 매기기" : "뒤로";

  return (
    <div
      className={`min-h-screen bg-black text-gray-100 ${
        view === "vote" ? "pb-[calc(8rem_+_env(safe-area-inset-bottom))]" : "pb-[calc(3rem_+_env(safe-area-inset-bottom))]"
      }`}
    >
      <div className="sticky top-0 z-40 bg-black/95 backdrop-blur border-b border-gray-800 pt-[env(safe-area-inset-top)]">
        <div className="container mx-auto max-w-2xl px-4 py-2.5">
          <button
            onClick={goBack}
            className="flex items-center gap-1.5 text-sm text-gray-300 hover:text-orange-400 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            {backLabel}
          </button>
        </div>
        {view === "vote" && (
          <div className="container mx-auto max-w-2xl px-4 pb-2.5 flex items-center gap-1.5">
            <div className="flex gap-1.5" role="radiogroup" aria-label="정렬">
              {SORT_OPTIONS.map(([mode, label]) => (
                <button
                  key={mode}
                  role="radio"
                  aria-checked={sortMode === mode}
                  onClick={() => changeSort(mode)}
                  className={`rounded-full px-3 py-1 text-xs transition-colors ${
                    sortMode === mode
                      ? "bg-gray-100 text-black font-semibold"
                      : "bg-gray-900 text-gray-400 border border-gray-800"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              onClick={() => setOnlySeen((v) => !v)}
              aria-pressed={onlySeen}
              className={`ml-auto flex-shrink-0 rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${
                onlySeen ? "bg-orange-500 border-orange-500 text-black" : "border-gray-700 text-gray-300"
              }`}
            >
              본 영화 {seenCount}
            </button>
          </div>
        )}
      </div>

      <div className="container mx-auto max-w-2xl px-4">
        {view === "vote" && (
          <>
            <header className="pt-5 pb-4">
              <p className="text-xs font-semibold tracking-widest text-orange-500">2026 YEAR-END</p>
              <h1 className="mt-1 text-2xl font-bold text-white">영화방랑자 올해의 영화</h1>
              <p className="mt-2 text-sm text-gray-400 leading-relaxed">
                올해 본 영화의 포스터를 눌러 &lsquo;봤어요&rsquo;를 표시하고 별점을 매겨주세요.
                <br />
                제출하면 내가 본 영화를 한 장의 이미지로 모아드려요.
              </p>
              <p className="mt-3 text-xs text-gray-500">12.1 (화) ~ 12.31 (목) · 별점을 매긴 영화만 순위에 반영돼요</p>
            </header>

            <ul className="grid grid-cols-3 gap-x-2.5 gap-y-5">
              {visibleMovies.map((movie) => (
                <MovieCard
                  key={movie.id}
                  movie={movie}
                  seen={movie.id in state.picks}
                  score={state.picks[movie.id] ?? null}
                  onToggle={() => toggleSeen(movie)}
                  onScore={(s) => setScore(movie.id, s)}
                />
              ))}
            </ul>
            {loaded && visibleMovies.length === 0 && (
              <p className="py-16 text-center text-sm text-gray-500">아직 &lsquo;봤어요&rsquo;를 누른 영화가 없어요.</p>
            )}
          </>
        )}

        {view === "summary" && (
          <SummaryView
            picks={state.picks}
            onRevote={() => goTo("vote")}
            onShowRanking={() => {
              trackYearEndRankingViewed("summary");
              goTo("ranking");
            }}
          />
        )}

        {view === "ranking" && <RankingView ranking={ranking} error={rankingError} myRatings={state.submitted} />}
      </div>

      {view !== "summary" && <ScrollButtons bottomOffset={view === "vote" ? "7.5rem" : "1.5rem"} />}

      {view === "vote" && (
        <SubmitBar
          seenCount={seenCount}
          ratedCount={ratedCount}
          hasSubmitted={hasSubmitted}
          isDirty={isDirty}
          submitting={submitting}
          error={error}
          onSubmit={submit}
        />
      )}
    </div>
  );
}

function MovieCard({
  movie,
  seen,
  score,
  onToggle,
  onScore,
}: {
  movie: YearEndCandidate;
  seen: boolean;
  score: number | null;
  onToggle: () => void;
  onScore: (score: number) => void;
}) {
  const opened = movie.openDt ? `${movie.openDt.slice(0, 4)}.${movie.openDt.slice(4, 6)}` : movie.year;
  return (
    <li className="min-w-0">
      {/* 포스터 전체가 '봤어요' 토글. 봤어요 상태면 반투명 검정 막 위에 별점이 뜬다.
          별점은 토글 버튼 위에 겹친 형제 요소라 별을 눌러도 봤어요가 풀리지 않는다. */}
      <div
        className={`relative w-full aspect-[2/3] overflow-hidden rounded-lg bg-gray-900 transition ${
          seen ? "ring-2 ring-orange-500" : ""
        }`}
      >
        <PosterImage src={movie.posterUrl} alt="" sizes="(max-width: 672px) 34vw, 220px" />
        <button
          onClick={onToggle}
          aria-pressed={seen}
          aria-label={`${movie.title} ${seen ? "봤어요 취소" : "봤어요"}`}
          className={`absolute inset-0 transition-colors ${seen ? "bg-black/60" : "bg-transparent"}`}
        >
          {seen && (
            <span className="absolute top-1.5 left-1.5 flex items-center gap-0.5 rounded-full bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold text-black">
              <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={4} d="M5 13l4 4L19 7" />
              </svg>
              봤어요
            </span>
          )}
        </button>
        {seen && (
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex flex-col items-center px-1 pointer-events-none">
            <StarRating value={score} onChange={onScore} label={movie.title} />
            <span className="text-[11px] font-semibold text-gray-200 drop-shadow">
              {score ? `${score}점` : "별점을 매겨주세요"}
            </span>
          </div>
        )}
      </div>
      {/* 제목이 한 줄이어도 두 줄 높이를 잡아 같은 행의 별 위치를 맞춘다 */}
      <p
        className={`mt-1.5 min-h-[2.75em] text-xs font-semibold leading-snug line-clamp-2 ${
          seen ? "text-white" : "text-gray-200"
        }`}
      >
        {movie.title}
      </p>
      <p className="mt-0.5 text-[10px] text-gray-500 truncate">
        {[opened, movie.director].filter(Boolean).join(" · ")}
      </p>
    </li>
  );
}

const STAR_PATH =
  "M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z";

/** 별 5개, 1~5점. 누르거나 좌우로 끌어서 고른다. */
function StarRating({
  value,
  onChange,
  label,
}: {
  value: number | null;
  onChange: (v: number) => void;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const apply = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const ratio = (clientX - rect.left) / rect.width;
    const s = Math.min(MAX_SCORE, Math.max(MIN_SCORE, Math.ceil(ratio * MAX_SCORE)));
    if (s !== value) {
      onChange(s);
      hapticImpact("light");
    }
  };

  return (
    <div className="w-full">
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={`${label} 별점`}
        aria-valuemin={MIN_SCORE}
        aria-valuemax={MAX_SCORE}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value ? `별 ${value}개` : "별점 없음"}
        className="pointer-events-auto flex w-full cursor-pointer select-none touch-pan-y py-2"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          e.stopPropagation();
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          apply(e.clientX);
        }}
        onPointerMove={(e) => {
          if (dragging.current) apply(e.clientX);
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onChange(Math.min(MAX_SCORE, (value ?? 0) + 1));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.max(MIN_SCORE, (value ?? 2) - 1));
          }
        }}
      >
        {Array.from({ length: MAX_SCORE }, (_, i) => (
          <svg
            key={i}
            viewBox="1.5 1.5 21 21"
            className={`flex-1 aspect-square drop-shadow ${
              value !== null && i < value ? "text-orange-400" : "text-white/30"
            }`}
            fill="currentColor"
            aria-hidden
          >
            <path d={STAR_PATH} />
          </svg>
        ))}
      </div>
    </div>
  );
}

/** 우측 하단 맨 위로 / 맨 아래로 */
function ScrollButtons({ bottomOffset }: { bottomOffset: string }) {
  const [atTop, setAtTop] = useState(true);
  const [atBottom, setAtBottom] = useState(false);

  useEffect(() => {
    const update = () => {
      const doc = document.documentElement;
      setAtTop(window.scrollY < 200);
      setAtBottom(window.innerHeight + window.scrollY >= doc.scrollHeight - 200);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    // 목록이 늦게 그려지거나(정렬 복원 후) 화면 전환으로 페이지 높이가 바뀌어도 다시 계산
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, []);

  const btn =
    "w-10 h-10 flex items-center justify-center rounded-full bg-gray-900/90 border border-gray-700 text-gray-200 shadow-lg backdrop-blur transition-opacity disabled:opacity-0 disabled:pointer-events-none";

  return (
    <div
      className="fixed right-4 z-40 flex flex-col gap-2"
      style={{ bottom: `calc(${bottomOffset} + env(safe-area-inset-bottom))` }}
    >
      <button
        className={btn}
        disabled={atTop}
        aria-label="맨 위로"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
        </svg>
      </button>
      <button
        className={btn}
        disabled={atBottom}
        aria-label="맨 아래로"
        onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" })}
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
    </div>
  );
}

function SubmitBar({
  seenCount,
  ratedCount,
  hasSubmitted,
  isDirty,
  submitting,
  error,
  onSubmit,
}: {
  seenCount: number;
  ratedCount: number;
  hasSubmitted: boolean;
  isDirty: boolean;
  submitting: boolean;
  error: string | null;
  onSubmit: () => void;
}) {
  const unrated = seenCount - ratedCount;
  let label: string;
  if (seenCount === 0) label = "본 영화를 골라주세요";
  else if (hasSubmitted && !isDirty) label = "내 결과 보기";
  else label = `${seenCount}편 제출하기`;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-800 bg-black/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <div className="container mx-auto max-w-2xl px-4 py-3">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="text-gray-400">
            봤어요 <b className="text-gray-100">{seenCount}</b> · 별점 <b className="text-orange-400">{ratedCount}</b>
          </span>
          {unrated > 0 && <span className="text-gray-500">별점 없는 {unrated}편은 순위에서 제외돼요</span>}
        </div>
        {error && <p className="mb-2 text-xs text-red-400">{error}</p>}
        <button
          onClick={onSubmit}
          disabled={seenCount === 0 || submitting}
          className="w-full rounded-xl py-3 text-sm font-bold transition-colors bg-orange-500 text-black disabled:bg-gray-800 disabled:text-gray-500"
        >
          {submitting ? "저장 중…" : label}
        </button>
      </div>
    </div>
  );
}

/** 제출 후 화면: 내가 본 영화 포스터 모음 이미지 + 저장 + 다음 행동 버튼 */
function SummaryView({
  picks,
  onRevote,
  onShowRanking,
}: {
  picks: Picks;
  onRevote: () => void;
  onShowRanking: () => void;
}) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  const items = useMemo(
    () =>
      Object.entries(picks)
        .map(([id, score]) => {
          const c = CANDIDATE_BY_ID.get(id);
          return c ? { title: c.title, posterUrl: c.posterUrl, score } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    [picks],
  );

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    setBlob(null);
    setImageUrl(null);
    setFailed(false);
    buildCollage(items, window.location.host)
      .then((b) => {
        if (cancelled) return;
        url = URL.createObjectURL(b);
        setBlob(b);
        setImageUrl(url);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [items]);

  const file = () => (blob ? new File([blob], "영화방랑자-2026-결산.jpg", { type: "image/jpeg" }) : null);

  /** 휴대폰은 공유 시트의 '이미지 저장', 그 외 브라우저는 다운로드. 둘 다 안 되면(구형 앱 WebView) 길게 눌러 저장 안내. */
  const saveImage = async () => {
    const f = file();
    if (!f || !imageUrl) return;
    setHint(null);
    if (navigator.canShare?.({ files: [f] })) {
      try {
        await navigator.share({ files: [f], title: SHARE_TITLE });
        trackYearEndImageSaved("share", items.length);
      } catch {
        // 공유 시트 취소
      }
      return;
    }
    const a = document.createElement("a");
    a.href = imageUrl;
    a.download = f.name;
    if ("download" in a && !/iPhone|iPad|iPod/.test(navigator.userAgent)) {
      document.body.appendChild(a);
      a.click();
      a.remove();
      trackYearEndImageSaved("download", items.length);
      return;
    }
    setHint("이미지를 길게 눌러 저장해 주세요.");
  };

  const shareResult = async () => {
    const url = `${window.location.origin}/year-end`;
    const text = `올해 본 영화 ${items.length}편! 2026 영화방랑자 결산에서 나만의 올해의 영화를 골라보세요.`;
    trackYearEndShared();
    const f = file();
    try {
      if (f && navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f], title: SHARE_TITLE, text: `${text} ${url}` });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: SHARE_TITLE, text, url });
        return;
      }
    } catch {
      return; // 공유 시트 취소
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setHint("링크가 복사되었어요.");
    } catch {
      // 클립보드 접근 불가
    }
  };

  return (
    <div className="pt-5">
      <p className="text-xs font-semibold tracking-widest text-orange-500">2026 YEAR-END</p>
      <h1 className="mt-1 text-2xl font-bold text-white">올해 본 영화 {items.length}편</h1>
      <p className="mt-1 text-sm text-gray-400">별점을 매긴 영화는 순위에 반영됐어요.</p>

      <div className="mt-4 overflow-hidden rounded-xl border border-gray-800 bg-gray-950">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- canvas로 만든 blob URL이라 next/image 불필요
          <img src={imageUrl} alt={`올해 본 영화 ${items.length}편 포스터 모음`} className="block w-full h-auto" />
        ) : (
          <div className="flex aspect-[4/5] items-center justify-center text-sm text-gray-500">
            {failed ? "이미지를 만들지 못했어요. 잠시 후 다시 시도해 주세요." : "포스터를 모으는 중…"}
          </div>
        )}
      </div>

      <button
        onClick={saveImage}
        disabled={!imageUrl}
        className="mt-3 w-full rounded-xl bg-orange-500 py-3 text-sm font-bold text-black disabled:bg-gray-800 disabled:text-gray-500"
      >
        이미지 저장하기
      </button>
      {hint && <p className="mt-2 text-center text-xs text-orange-300">{hint}</p>}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button onClick={onRevote} className="rounded-xl border border-gray-700 py-3 text-xs font-semibold text-gray-200">
          투표 다시하기
        </button>
        <button onClick={shareResult} className="rounded-xl border border-gray-700 py-3 text-xs font-semibold text-gray-200">
          결과 공유하기
        </button>
        <button onClick={onShowRanking} className="rounded-xl bg-gray-100 py-3 text-xs font-bold text-black">
          영화 순위 보기
        </button>
      </div>
    </div>
  );
}

function RankingView({
  ranking,
  error,
  myRatings,
}: {
  ranking: YearEndRanking | null;
  error: boolean;
  myRatings: Ratings | null;
}) {
  return (
    <>
      <header className="pt-5 pb-3">
        <p className="text-xs font-semibold tracking-widest text-orange-500">2026 YEAR-END</p>
        <h1 className="mt-1 text-2xl font-bold text-white">실시간 순위</h1>
        {ranking && (
          <p className="mt-2 text-xs text-gray-500">
            참여 {ranking.totalVoters.toLocaleString()}명 ·{" "}
            {ranking.status === "closed"
              ? "최종 결과"
              : `${new Date(ranking.updatedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} 기준, 15초마다 갱신`}
          </p>
        )}
      </header>

      {!ranking ? (
        <p className="py-16 text-center text-sm text-gray-500">
          {error ? "순위를 불러오지 못했어요. 잠시 후 다시 시도해 주세요." : "순위를 불러오는 중…"}
        </p>
      ) : ranking.ranking.length === 0 ? (
        <p className="py-16 text-center text-sm text-gray-500">아직 집계된 별점이 없어요.</p>
      ) : (
        <ol>
          {ranking.ranking.map((item, i) => {
            const rank = i + 1;
            const mine = myRatings?.[item.id];
            const top = rank <= 3;
            return (
              <li key={item.id} className="flex items-center gap-3 py-3 border-b border-gray-800/70">
                <span
                  className={`w-7 flex-shrink-0 text-center font-bold tabular-nums ${
                    top ? "text-xl text-orange-400" : "text-sm text-gray-500"
                  }`}
                >
                  {rank}
                </span>
                <div
                  className={`relative flex-shrink-0 overflow-hidden rounded-md bg-gray-900 aspect-[2/3] ${
                    top ? "w-16" : "w-11"
                  }`}
                >
                  <PosterImage src={item.posterUrl} alt="" sizes="64px" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`font-semibold truncate ${top ? "text-base text-white" : "text-sm text-gray-200"}`}>
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    총점 <b className="text-orange-400">{item.totalScore.toLocaleString()}</b> · {item.voters}명 · 평균 ★
                    {item.average.toFixed(1)}
                  </p>
                </div>
                {typeof mine === "number" && (
                  <span className="flex-shrink-0 rounded-full bg-orange-900/30 border border-orange-800 px-2 py-0.5 text-[11px] text-orange-300">
                    내 별점 {mine}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

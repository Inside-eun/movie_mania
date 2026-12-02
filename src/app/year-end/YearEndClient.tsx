"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  DM_Serif_Display,
  Poppins,
} from 'next/font/google';
import Image from 'next/image';
import {
  useRouter,
  useSearchParams,
} from 'next/navigation';

import PosterImage from '@/components/PosterImage';
import { hapticImpact } from '@/lib/haptics';
import {
  MAX_SCORE,
  MIN_SCORE,
  type Ratings,
  SEEN_STATS_MIN_PARTICIPANTS,
  YEAR_END_CANDIDATES,
  type YearEndCandidate,
  type YearEndRanking,
  type YearEndSeenStats,
} from '@/lib/yearEnd';
import { YEAR_END_STATE_KEY } from '@/lib/yearEndPeriod';
import {
  trackYearEndImageFailed,
  trackYearEndImageSaved,
  trackYearEndMovieSeen,
  trackYearEndMovieUnseen,
  trackYearEndNavClicked,
  trackYearEndOnlySeenToggled,
  trackYearEndRankingMoreClicked,
  trackYearEndRankingViewed,
  trackYearEndShared,
  trackYearEndSortChanged,
  trackYearEndSubmitClicked,
  trackYearEndVoteFailed,
  trackYearEndVoteReset,
  trackYearEndVoteStarted,
  trackYearEndVoteSubmitted,
  withShareUtm,
} from '@/utils/gtm';

import { buildCollage } from './collage';
import {
  pickSeenMessage,
  type SeenGroup,
} from './seenMessages';

// 결과 이미지(2026 moviebox) canvas용 폰트 — next/font로 자체 호스팅해 외부 요청 없이 쓴다.
const serifFont = DM_Serif_Display({ weight: "400", style: ["normal", "italic"], subsets: ["latin"], display: "block" });
const numberFont = Poppins({ weight: ["600", "700"], subsets: ["latin"], display: "block" });

/** canvas는 폰트가 로드되기 전에 그리면 기본 글꼴로 나오므로 먼저 불러 둔다. */
async function loadCollageFonts() {
  const serif = serifFont.style.fontFamily;
  const number = numberFont.style.fontFamily;
  try {
    await Promise.all([
      document.fonts.load(`400 104px ${serif}`),
      document.fonts.load(`italic 400 104px ${serif}`),
      document.fonts.load(`700 40px ${number}`),
      document.fonts.load(`600 20px ${number}`),
    ]);
  } catch {
    // 폰트를 못 불러도 대체 글꼴로 그린다
  }
  return { serif, number };
}

/** 본 영화 = 키가 있음, 값은 별점 1~5 (아직 안 매겼으면 null — 순위 집계에서 빠진다) */
type Picks = Record<string, number | null>;

interface SavedState {
  picks: Picks;
  /** 마지막으로 서버에 제출한 별점 (변경 여부 비교용) */
  submitted: Ratings | null;
  /** 마지막으로 서버에 제출한 본 편수 (별점 없이 체크만 한 것 포함) */
  submittedSeen: number | null;
  submittedAt: string | null;
}

/**
 * 화면 단계. URL(?step=)에 담아 히스토리 항목을 만든다.
 * → 앱(WKWebView)의 네이티브 스와이프 뒤로가기와 브라우저 뒤로가기가 단계별로 동작한다.
 * 단계는 home(인트로 + 실시간 순위) → vote(투표 목록) → result(내 결과) 한 방향으로만 깊어진다.
 * 예전 링크 호환: ?step=list → vote, ?step=intro / ?step=ranking → home.
 */
type View = "home" | "vote" | "result";
const VIEW_DEPTH: Record<View, number> = { home: 0, vote: 1, result: 2 };
const PARENT: Record<View, View> = { home: "home", vote: "home", result: "vote" };
const viewFromStep = (step: string | null): View =>
  step === "vote" || step === "list" ? "vote" : step === "result" ? "result" : "home";
const urlFor = (view: View) => (view === "home" ? "/year-end" : `/year-end?step=${view}`);

// v2: 별점을 10점 → 5점으로 바꾸면서 키를 올림 (이전 테스트 데이터와 섞이지 않게)
const STATE_KEY = YEAR_END_STATE_KEY;
const DEVICE_KEY = "yearEnd2026:deviceId";
const SEED_KEY = "yearEnd2026:shuffleSeed";
const SORT_KEY = "yearEnd2026:sort";
const RANKING_POLL_MS = 15_000;
const SHARE_TITLE = "2026년 개봉작 연말정산 | 영화방랑자";

type SortMode = "random" | "title" | "audience";
const SORT_ORDER: SortMode[] = ["random", "title", "audience"];
const SORT_LABEL: Record<SortMode, string> = { random: "랜덤순", title: "가나다순", audience: "관객순" };

const EMPTY_STATE: SavedState = { picks: {}, submitted: null, submittedSeen: null, submittedAt: null };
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
    return {
      picks,
      submitted: parsed.submitted ?? null,
      submittedSeen: typeof parsed.submittedSeen === "number" ? parsed.submittedSeen : null,
      submittedAt: parsed.submittedAt ?? null,
    };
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
    if (SORT_ORDER.includes(savedSort as SortMode)) sort = savedSort as SortMode;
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
  const searchParams = useSearchParams();
  const view = viewFromStep(searchParams.get("step"));

  const [state, setState] = useState<SavedState>(EMPTY_STATE);
  const [loaded, setLoaded] = useState(false);
  const [onlySeen, setOnlySeen] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("random");
  const [seed, setSeed] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ranking, setRanking] = useState<YearEndRanking | null>(null);
  const [rankingError, setRankingError] = useState(false);

  /** 이 페이지에 처음 들어온 단계. 그보다 얕은 단계로는 history.go(-n)로 되돌아간다. */
  const entryDepth = useRef(VIEW_DEPTH[view]);
  const listScrollY = useRef(0);
  const prevView = useRef(view);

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

  // 목록에 있는 동안 스크롤 위치를 계속 기억한다. 단계가 바뀐 뒤에 읽으면
  // 짧은 결과 화면 때문에 이미 줄어든 값이 잡히므로 전환 시점이 아니라 스크롤마다 저장한다.
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    if (view !== "vote") return;
    const onScroll = () => {
      // 결과 화면으로 바뀌며 생긴 스크롤 이벤트는 리스너가 떼어지기 전에 와도 무시한다
      if (viewRef.current === "vote") listScrollY.current = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [view]);

  // 단계가 바뀌면 맨 위로. 목록으로 돌아올 때는 보던 위치로.
  useEffect(() => {
    if (prevView.current === view) return;
    prevView.current = view;
    const y = view === "vote" ? listScrollY.current : 0;
    requestAnimationFrame(() => window.scrollTo({ top: y }));
  }, [view]);

  const ratings = useMemo(() => toRatings(state.picks), [state.picks]);
  const seenCount = Object.keys(state.picks).length;
  const ratedCount = Object.keys(ratings).length;
  const hasSubmitted = state.submittedAt !== null;
  const isDirty = !sameRatings(state.submitted, ratings) || state.submittedSeen !== seenCount;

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
    if (view !== "home") return;
    fetchRanking();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") fetchRanking();
    }, RANKING_POLL_MS);
    return () => clearInterval(timer);
  }, [view, fetchRanking]);

  /** 더 깊은 단계는 push, 얕은 단계는 쌓인 히스토리를 되감는다 (스와이프 뒤로가기와 같은 결과). */
  const goTo = (next: View) => {
    const diff = VIEW_DEPTH[next] - VIEW_DEPTH[view];
    if (diff > 0) {
      router.push(urlFor(next), { scroll: false });
    } else if (diff < 0 && VIEW_DEPTH[next] >= entryDepth.current) {
      window.history.go(diff);
    } else if (diff < 0) {
      // 공유 링크로 중간 단계에 바로 들어온 경우 — 되감을 히스토리가 없다
      router.replace(urlFor(next), { scroll: false });
      entryDepth.current = VIEW_DEPTH[next];
    }
  };

  const toggleSeen = (movie: YearEndCandidate) => {
    hapticImpact("light");
    // 추적은 상태 갱신 함수 밖에서 — 갱신 함수는 React가 두 번 부를 수 있어 이벤트가 중복된다.
    if (movie.id in state.picks) trackYearEndMovieUnseen(movie.title);
    else trackYearEndMovieSeen(movie.title);
    setState((prev) => {
      const picks = { ...prev.picks };
      if (movie.id in picks) {
        delete picks[movie.id];
      } else {
        picks[movie.id] = null;
      }
      return { ...prev, picks };
    });
  };

  const setScore = (id: string, score: number) => {
    setState((prev) => (prev.picks[id] === score ? prev : { ...prev, picks: { ...prev.picks, [id]: score } }));
  };

  const cycleSort = () => {
    const next = SORT_ORDER[(SORT_ORDER.indexOf(sortMode) + 1) % SORT_ORDER.length];
    setSortMode(next);
    trackYearEndSortChanged(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {
      // 무시
    }
  };

  /**
   * 투표 다시하기: 체크·별점을 모두 지운다.
   * 서버에 이미 제출한 표(submitted)는 그대로 두고, 다시 제출하면 그때 새 표로 교체된다.
   */
  const resetPicks = () => {
    hapticImpact("medium");
    trackYearEndVoteReset(seenCount);
    setState((prev) => ({ ...prev, picks: {} }));
    setOnlySeen(false);
    setError(null);
    setResetOpen(false);
  };

  /**
   * 별점은 매긴 영화만 보내고(순위 집계), 본 편수는 체크만 한 것까지 센 숫자를 보낸다(다른 참여자와 비교).
   * 바뀐 게 없으면 서버를 거치지 않고 바로 결과로 간다.
   */
  const submit = async () => {
    if (submitting || seenCount === 0) return;
    setError(null);
    if (isDirty) {
      setSubmitting(true);
      try {
        const res = await fetch("/api/year-end/vote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId: getDeviceId(), ratings, seenCount }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) throw new Error(json.error || "제출하지 못했어요.");
        hapticImpact("medium");
        trackYearEndVoteSubmitted(seenCount, ratedCount, !hasSubmitted);
        setState((prev) => ({
          ...prev,
          submitted: ratings,
          submittedSeen: seenCount,
          submittedAt: new Date().toISOString(),
        }));
      } catch (e) {
        trackYearEndVoteFailed(e instanceof Error ? e.message : "unknown");
        setError(e instanceof Error ? e.message : "제출하지 못했어요.");
        setConfirmOpen(false);
        return;
      } finally {
        setSubmitting(false);
      }
    }
    setConfirmOpen(false);
    goTo("result");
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

  return (
    <div
      className={`min-h-screen bg-neutral-900 text-neutral-100 ${
        view === "result" ? "pb-[calc(3rem_+_env(safe-area-inset-bottom))]" : "pb-[calc(7.5rem_+_env(safe-area-inset-bottom))]"
      }`}
    >
      <header className="sticky top-0 z-40 bg-neutral-900/95 backdrop-blur border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="relative container mx-auto max-w-2xl h-12 flex items-center justify-center px-4">
          {view !== "home" && (
            <button
              onClick={() => {
                trackYearEndNavClicked("back", view);
                goTo(PARENT[view]);
              }}
              aria-label="이전 단계"
              className="absolute left-2 w-10 h-10 flex items-center justify-center text-neutral-400 hover:text-white"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}
          <button
            onClick={() => {
              trackYearEndNavClicked("home", view);
              router.push("/");
            }}
            className="text-[15px] font-bold text-white"
            aria-label="영화방랑자 홈으로"
          >
            영화방랑자
          </button>
        </div>
      </header>

      <main className="container mx-auto max-w-2xl px-4">
        {view === "home" && (
          <>
            <IntroView />
            <RankingView ranking={ranking} error={rankingError} myRatings={state.submitted} />
          </>
        )}

        {view === "vote" && (
          <>
            <div className="pt-6 pb-4">
              <h1 className="text-xl font-bold text-white">2026년 개봉작 {YEAR_END_CANDIDATES.length}편</h1>
              <p className="mt-1 text-[13px] text-neutral-400">본 작품을 체크하고 평점을 매겨주세요.</p>
              <div className="mt-1.5 flex items-center justify-end gap-3 text-[13px] text-neutral-400">
                <button
                  onClick={cycleSort}
                  className="flex items-center gap-0.5 hover:text-white"
                  aria-label={`정렬: ${SORT_LABEL[sortMode]} (누르면 변경)`}
                >
                  {SORT_LABEL[sortMode]}
                  <svg className="h-3.5 w-3.5 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                <span className="text-neutral-700" aria-hidden>
                  |
                </span>
                <button
                  onClick={() => {
                    trackYearEndOnlySeenToggled(!onlySeen);
                    setOnlySeen((v) => !v);
                  }}
                  aria-pressed={onlySeen}
                  className={onlySeen ? "text-orange-400" : "hover:text-white"}
                >
                  본 영화만
                </button>
              </div>
            </div>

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
              <p className="py-16 text-center text-sm text-neutral-500">아직 체크한 영화가 없어요.</p>
            )}
          </>
        )}

        {view === "result" && (
          <ResultView
            picks={state.picks}
            onBackToList={() => goTo("vote")}
            onShowRanking={() => {
              trackYearEndRankingViewed("result");
              goTo("home");
            }}
          />
        )}
      </main>

      {view !== "result" && <ScrollButtons bottomOffset="6.5rem" />}

      {view === "home" && (
        <VoteCtaBar
          onVote={() => {
            trackYearEndVoteStarted(hasSubmitted);
            goTo("vote");
          }}
        />
      )}

      {view === "vote" && (
        <SubmitBar
          seenCount={seenCount}
          error={error}
          onSubmit={() => {
            trackYearEndSubmitClicked(seenCount, ratedCount);
            setError(null);
            setConfirmOpen(true);
          }}
          onReset={() => setResetOpen(true)}
        />
      )}

      {confirmOpen && (
        <ConfirmDialog
          title="정말 제출하시겠어요?"
          confirmLabel={submitting ? "제출 중…" : "제출"}
          busy={submitting}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={submit}
        >
          <p className="mt-2 text-sm text-neutral-300">
            총 <b className="text-orange-400">{seenCount}</b>작품을 체크했어요.
          </p>
          {seenCount > ratedCount && (
            <p className="mt-1 text-xs text-neutral-500">
              평점이 없는 {seenCount - ratedCount}작품은 순위에 반영되지 않아요.
            </p>
          )}
        </ConfirmDialog>
      )}

      {resetOpen && (
        <ConfirmDialog
          title="투표를 처음부터 다시 할까요?"
          confirmLabel="다시하기"
          onCancel={() => setResetOpen(false)}
          onConfirm={resetPicks}
        >
          <p className="mt-2 text-sm text-neutral-300">
            체크한 <b className="text-orange-400">{seenCount}</b>작품과 평점이 모두 지워져요.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

const INTRO_IMAGE_MASK =
  "linear-gradient(to right, transparent, #000 12%, #000 88%, transparent), " +
  "linear-gradient(to bottom, transparent, #000 6%, #000 94%, transparent)";

function IntroView() {
  return (
    <section className="pt-8 pb-8 text-center">
      <h1 className="text-[26px] font-extrabold leading-tight text-white">2026년 개봉작 연말정산</h1>
      {/* 이미지 배경(#0B0B0C)이 페이지 배경(#171717)보다 어두워 네 변을 흐려 경계를 없앤다 */}
      <div
        className="relative mx-auto mt-4 mb-4 w-full max-w-[340px] aspect-[4/5]"
        style={{
          maskImage: INTRO_IMAGE_MASK,
          WebkitMaskImage: INTRO_IMAGE_MASK,
          maskComposite: "intersect",
          WebkitMaskComposite: "source-in",
        }}
      >
        <Image
          src="/images/year-end-2026-intro.webp"
          alt="2026년 영화 포스터 폴라로이드로 쌓은 트리, 2026 movie wrap from 영화방랑자"
          fill
          priority
          sizes="340px"
        />
      </div>
      <p className="text-[15px] leading-relaxed text-neutral-200">
        2026년 개봉작 중에 몇 작품이나 관람하셨나요?
        <br />
        올해 최고의 영화를 뽑아주세요
        </p>
      <p className="mt-4 text-[13px] text-neutral-500">이벤트 기간 · 12월 1일 ~ 12월 31일</p>
    </section>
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
      {/* 포스터 전체가 '봤어요' 토글. 체크하면 반투명 검정 막 위에 별점이 뜬다.
          별점은 토글 버튼 위에 겹친 형제 요소라 별을 눌러도 체크가 풀리지 않는다. */}
      <div
        className={`relative w-full aspect-[2/3] overflow-hidden rounded-md bg-neutral-800 ${
          seen ? "outline outline-2 outline-orange-500" : ""
        }`}
      >
        <PosterImage src={movie.posterUrl} alt="" sizes="(max-width: 672px) 34vw, 220px" />
        <button
          onClick={onToggle}
          aria-pressed={seen}
          aria-label={`${movie.title} ${seen ? "체크 해제" : "봤어요"}`}
          className={`absolute inset-0 transition-colors ${seen ? "bg-black/60" : "bg-transparent"}`}
        >
          {seen && (
            <span className="absolute top-1.5 right-1.5 w-5 h-5 flex items-center justify-center rounded-full bg-orange-500 text-black">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={4} d="M5 13l4 4L19 7" />
              </svg>
            </span>
          )}
        </button>
        {seen && (
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex flex-col items-center px-1 pointer-events-none">
            <StarRating value={score} onChange={onScore} label={movie.title} />
            <span className="text-[11px] text-neutral-300">{score ? `${score}점` : "평점을 매겨주세요"}</span>
          </div>
        )}
      </div>
      <p className={`mt-1.5 text-xs font-medium leading-snug line-clamp-2 ${seen ? "text-white" : "text-neutral-200"}`}>
        {movie.title}
      </p>
      <p className="mt-0.5 text-[10px] text-neutral-500 truncate">{[opened, movie.director].filter(Boolean).join(" · ")}</p>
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
        aria-label={`${label} 평점`}
        aria-valuemin={MIN_SCORE}
        aria-valuemax={MAX_SCORE}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value ? `별 ${value}개` : "평점 없음"}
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
            className={`flex-1 aspect-square ${value !== null && i < value ? "text-orange-400" : "text-white/25"}`}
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
    // 목록이 늦게 그려지거나 단계 전환으로 페이지 높이가 바뀌어도 다시 계산
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, []);

  const btn =
    "w-10 h-10 flex items-center justify-center rounded-full bg-neutral-800/90 text-neutral-200 shadow-md backdrop-blur transition-opacity disabled:opacity-0 disabled:pointer-events-none";

  return (
    <div className="fixed right-4 z-40 flex flex-col gap-2" style={{ bottom: `calc(${bottomOffset} + env(safe-area-inset-bottom))` }}>
      <button className={btn} disabled={atTop} aria-label="맨 위로" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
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

/** 첫 화면 하단 고정: 투표 화면으로 */
function VoteCtaBar({ onVote }: { onVote: () => void }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-neutral-900/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <div className="container mx-auto max-w-2xl px-4 py-3">
        <button
          onClick={onVote}
          className="h-12 w-full rounded-lg bg-orange-500 text-[15px] font-bold text-black active:bg-orange-600"
        >
          나도 투표하기
        </button>
      </div>
    </div>
  );
}

function SubmitBar({
  seenCount,
  error,
  onSubmit,
  onReset,
}: {
  seenCount: number;
  error: string | null;
  onSubmit: () => void;
  onReset: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-neutral-900/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <div className="container mx-auto max-w-2xl px-4 py-3">
        {error && <p className="mb-1 text-xs text-red-400">{error}</p>}
        <div className="flex gap-2">
          <button
            onClick={onReset}
            disabled={seenCount === 0}
            aria-label="투표 다시하기 (체크·평점 모두 지우기)"
            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-neutral-800 text-neutral-300 active:bg-neutral-700 disabled:text-neutral-600"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.8}
                d="M16.023 9.348h4.992V4.356M2.985 19.644v-4.992h4.992M3.04 14.652l3.18 3.183a8.25 8.25 0 0013.804-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.183"
              />
            </svg>
          </button>
          <button
            onClick={onSubmit}
            disabled={seenCount === 0}
            className="h-12 flex-1 rounded-lg bg-orange-500 text-[15px] font-bold text-black active:bg-orange-600 disabled:bg-neutral-800 disabled:text-neutral-500"
          >
            제출하기
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmDialog({
  title,
  confirmLabel,
  busy = false,
  onCancel,
  onConfirm,
  children,
}: {
  title: string;
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children?: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-8" onClick={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ye-confirm-title"
        className="w-full max-w-[300px] rounded-xl bg-neutral-800 p-5 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <p id="ye-confirm-title" className="text-base font-bold text-white">
          {title}
        </p>
        {children}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={onCancel} className="rounded-lg bg-neutral-700 py-2.5 text-sm text-neutral-200">
            취소
          </button>
          <button
            onClick={onConfirm}
            disabled={busy}
            className="rounded-lg bg-orange-500 py-2.5 text-sm font-bold text-black disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 공유용 이벤트 링크 — 공유 경로(source)와 버튼(content)별 UTM을 붙여 유입을 구분한다. */
const shareLink = (source: "share_sheet" | "copy_link", content: "event" | "result") =>
  withShareUtm(`${window.location.origin}/year-end`, { source, campaign: "year_end_2026", content });

/** 클립보드 복사. 막힌 환경(구형 WebView 등)은 textarea + execCommand로 한 번 더 시도한다. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** 제출 후 화면: 내가 본 영화 포스터 모음 이미지 + 저장 + 다음 행동 버튼 */
function ResultView({
  picks,
  onBackToList,
  onShowRanking,
}: {
  picks: Picks;
  onBackToList: () => void;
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
    if (items.length === 0) return;
    let cancelled = false;
    let url: string | null = null;
    setBlob(null);
    setImageUrl(null);
    setFailed(false);
    loadCollageFonts()
      .then((fonts) => buildCollage(items, fonts))
      .then((b) => {
        if (cancelled) return;
        url = URL.createObjectURL(b);
        setBlob(b);
        setImageUrl(url);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        trackYearEndImageFailed(items.length);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [items]);

  const file = () => (blob ? new File([blob], "영화방랑자-2026-연말정산.jpg", { type: "image/jpeg" }) : null);

  /** 휴대폰은 공유 시트의 '이미지 저장', 그 외 브라우저는 다운로드. 둘 다 안 되면 길게 눌러 저장 안내. */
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
    if (!/iPhone|iPad|iPod/.test(navigator.userAgent)) {
      const a = document.createElement("a");
      a.href = imageUrl;
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      trackYearEndImageSaved("download", items.length);
      return;
    }
    setHint("이미지를 길게 눌러 저장해 주세요.");
  };

  /** 이벤트 페이지 링크만 클립보드에 복사 */
  const shareEvent = async () => {
    const ok = await copyText(shareLink("copy_link", "event"));
    trackYearEndShared("event", ok ? "copy" : "failed");
    setHint(ok ? "이벤트 링크를 복사했어요." : "링크를 복사하지 못했어요.");
  };

  const shareResult = async () => {
    const text = `2026년 개봉작 중 ${items.length}편을 봤어요. 여러분은 몇 편 보셨나요?`;
    const f = file();
    try {
      if (f && navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f], title: SHARE_TITLE, text: `${text} ${shareLink("share_sheet", "result")}` });
        trackYearEndShared("result", "share_image");
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: SHARE_TITLE, text, url: shareLink("share_sheet", "result") });
        trackYearEndShared("result", "share_link");
        return;
      }
    } catch {
      trackYearEndShared("result", "cancelled");
      return; // 공유 시트 취소
    }
    const ok = await copyText(`${text} ${shareLink("copy_link", "result")}`);
    trackYearEndShared("result", ok ? "copy" : "failed");
    if (ok) setHint("링크를 복사했어요.");
  };

  if (items.length === 0) {
    return (
      <section className="py-20 text-center">
        <p className="text-sm text-neutral-400">아직 체크한 영화가 없어요.</p>
        <button onClick={onBackToList} className="mt-5 rounded-lg bg-orange-500 px-6 py-3 text-sm font-bold text-black">
          투표하러 가기
        </button>
      </section>
    );
  }

  return (
    <section className="pt-6">
      <h1 className="text-[26px] font-extrabold leading-tight text-white">올해 본 개봉작 {items.length}편</h1>
      <SeenComparison seenCount={items.length} />

      <div className="mt-4 overflow-hidden rounded-lg bg-neutral-950">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- canvas로 만든 blob URL이라 next/image 불필요
          <img src={imageUrl} alt={`올해 본 개봉작 ${items.length}편 포스터 모음`} className="block w-full h-auto" />
        ) : (
          <div className="flex aspect-[4/5] items-center justify-center text-sm text-neutral-500">
            {failed ? "이미지를 만들지 못했어요. 잠시 후 다시 시도해 주세요." : "포스터를 모으는 중…"}
          </div>
        )}
      </div>

      <button
        onClick={onShowRanking}
        className="mt-3 w-full rounded-lg bg-orange-500 py-3 text-[15px] font-bold text-black active:bg-orange-600"
      >
        영화 순위 보기
      </button>

      <div className="mt-2 grid grid-cols-3 gap-2 text-[13px]">
        <button
          onClick={saveImage}
          disabled={!imageUrl}
          className="rounded-lg bg-neutral-800 py-3 text-neutral-200 disabled:text-neutral-500"
        >
          이미지 저장하기
        </button>
        <button onClick={shareEvent} className="rounded-lg bg-neutral-800 py-3 text-neutral-200">
          이벤트 공유하기
        </button>
        <button onClick={shareResult} className="rounded-lg bg-neutral-800 py-3 text-neutral-200">
          결과 공유하기
        </button>
      </div>
      {hint && <p className="mt-3 text-center text-xs text-orange-300">{hint}</p>}
    </section>
  );
}

/** 배수는 소수 첫째 자리까지, 2.0 → 2 */
const formatRatio = (r: number) => String(Math.round(r * 10) / 10);

/**
 * 결과 화면 제목 아래 두 줄.
 * 1) 평균 초과일 때만: "참여자 평균 5.6편보다 2.1배 더 보셨어요 · 상위 3%"
 *    (평균의 1.2배 미만이면 "조금 더", 상위 %는 항상 붙인다)
 * 2) 랜덤 문구 한 줄 (seenMessages.ts) — 평균 초과/이하/알 수 없음에 따라 후보가 다르다.
 *
 * 통계 응답을 받은 뒤에 그룹을 정한다(도중에 문구가 바뀌지 않게).
 * 참여자 30명 미만이거나 조회에 실패하면 비교 줄 없이 공통 문구만.
 */
/** 비교 줄과 랜덤 문구 줄이 같은 모양으로 보이도록 공유하는 글자 스타일 */
const SEEN_LINE_CLASS = "break-keep text-[15px] leading-snug text-neutral-200";

function SeenComparison({ seenCount }: { seenCount: number }) {
  const [stats, setStats] = useState<YearEndSeenStats | null>(null);
  const [settled, setSettled] = useState(false);
  // 페이지 진입 시 한 번만 뽑는다 → 리렌더링·통계 갱신에도 문구 고정
  const [roll] = useState(() => Math.random());

  useEffect(() => {
    let cancelled = false;
    setSettled(false);
    fetch(`/api/year-end/stats?seen=${seenCount}`)
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled && json.success) setStats(json.data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setSettled(true);
      });
    return () => {
      cancelled = true;
    };
  }, [seenCount]);

  const usable = !!stats && stats.participants >= SEEN_STATS_MIN_PARTICIPANTS && stats.average > 0;
  const group: SeenGroup = !usable ? "unknown" : seenCount > stats.average ? "above" : "below";
  const message = settled ? pickSeenMessage(seenCount, group, roll) : null;

  let comparison: React.ReactNode = null;
  if (usable && group === "above") {
    const avg = <b className="font-bold text-white">{stats.average}편</b>;
    const ratio = seenCount / stats.average;
    const top = (
      <>
        {" · "}상위 <b className="font-bold text-orange-400">{stats.topPercent}%</b>
      </>
    );
    comparison =
      ratio >= 1.2 ? (
        <>
          참여자 평균 {avg}보다 <b className="font-bold text-orange-400">{formatRatio(ratio)}배</b> 더 보셨어요{top}
        </>
      ) : (
        <>
          참여자 평균 {avg}보다 조금 더 보셨어요{top}
        </>
      );
  }

  return (
    <>
      {comparison && <p className={`mt-2 ${SEEN_LINE_CLASS}`}>{comparison}</p>}
      {/* 응답 전에도 한 줄 높이를 잡아 두어 문구가 뜰 때 아래 내용이 밀리지 않게 한다 */}
      <p className={`${comparison ? "mt-1" : "mt-2"} min-h-[1.375rem] ${SEEN_LINE_CLASS}`}>{message}</p>
    </>
  );
}

/** 순위는 처음에 30위까지, '더보기'마다 30개씩 더 펼친다 */
const RANKING_PAGE = 30;

function RankingView({
  ranking,
  error,
  myRatings,
}: {
  ranking: YearEndRanking | null;
  error: boolean;
  myRatings: Ratings | null;
}) {
  const [shown, setShown] = useState(RANKING_PAGE);
  const items = ranking?.ranking ?? [];
  const remaining = items.length - shown;

  return (
    <section className="border-t border-white/5">
      <div className="pt-6 pb-3">
        <h2 className="text-xl font-bold text-white">실시간 순위</h2>
        {ranking && (
          <p className="mt-1 text-[13px] text-neutral-400">
            {ranking.totalVoters.toLocaleString()}명 참여 ·{" "}
            {ranking.status === "closed"
              ? "최종 결과"
              : `${new Date(ranking.updatedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} 기준`}
          </p>
        )}
        <p className="mt-0.5 break-keep text-xs text-neutral-500">
          평가한 사람이 적은 영화는 전체 평균 쪽으로 보정해 순위를 매겨요.
        </p>
      </div>

      {!ranking ? (
        <p className="py-16 text-center text-sm text-neutral-500">
          {error ? "순위를 불러오지 못했어요. 잠시 후 다시 시도해 주세요." : "순위를 불러오는 중…"}
        </p>
      ) : ranking.ranking.length === 0 ? (
        <p className="py-16 text-center text-sm text-neutral-500">아직 집계된 평점이 없어요.</p>
      ) : (
        <>
          <ol>
            {items.slice(0, shown).map((item, i) => {
              const rank = i + 1;
              const mine = myRatings?.[item.id];
              const top = rank <= 3;
              return (
                <li key={item.id} className="flex items-center gap-3 py-3 border-b border-white/5">
                  <span className={`w-6 flex-shrink-0 text-center font-bold tabular-nums ${top ? "text-lg text-orange-400" : "text-sm text-neutral-500"}`}>
                    {rank}
                  </span>
                  <div className={`relative flex-shrink-0 overflow-hidden rounded bg-neutral-800 aspect-[2/3] ${top ? "w-14" : "w-10"}`}>
                    <PosterImage src={item.posterUrl} alt="" sizes="56px" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`truncate ${top ? "text-[15px] font-bold text-white" : "text-sm font-medium text-neutral-200"}`}>{item.title}</p>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      평균 <span className="text-orange-400">★ {item.average.toFixed(1)}</span> · {item.voters.toLocaleString()}명
                    </p>
                  </div>
                  {typeof mine === "number" && (
                    <span className="flex-shrink-0 text-sm font-bold text-orange-400">내 별점 {mine}</span>
                  )}
                </li>
              );
            })}
          </ol>
          {remaining > 0 && (
            <button
              onClick={() => {
                trackYearEndRankingMoreClicked(shown);
                setShown((n) => n + RANKING_PAGE);
              }}
              className="mt-4 flex w-full items-center justify-center gap-1 rounded-lg bg-neutral-800 py-3 text-sm text-neutral-200 active:bg-neutral-700"
            >
              더보기 <span className="text-neutral-500">({remaining.toLocaleString()}개 더)</span>
              <svg className="h-4 w-4 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 9l6 6 6-6" />
              </svg>
            </button>
          )}
        </>
      )}
    </section>
  );
}

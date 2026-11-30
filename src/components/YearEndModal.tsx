"use client";

import { useEffect, useState } from "react";

import Image from "next/image";
import { useRouter } from "next/navigation";

import { YEAR_END_STATE_KEY, getYearEndStatus } from "@/lib/yearEndPeriod";
import { getLocalDateString } from "@/utils/date";
import { trackYearEndModalClicked, trackYearEndModalDismissed } from "@/utils/gtm";

// 닫은 날짜(YYYY-MM-DD, 로컬 기준). 같은 날에는 다시 띄우지 않는다.
const DISMISSED_DATE_KEY = "yearEndModalDismissedDate";

interface YearEndModalProps {
  /** 스플래시가 걷힌 뒤에만 띄우기 위한 신호 */
  ready: boolean;
}

function hasSubmitted(): boolean {
  try {
    const raw = localStorage.getItem(YEAR_END_STATE_KEY);
    // 제출하면 submittedAt(ISO 문자열)이 찍힌다. submitted는 별점 객체라 true가 될 일이 없다.
    return !!raw && typeof JSON.parse(raw)?.submittedAt === "string";
  } catch {
    return false;
  }
}

/**
 * 홈 진입 시 2026 연말정산 이벤트를 알리는 팝업 (웹·앱 공통).
 *
 * 투표가 마감됐거나, 이 기기에서 이미 제출했거나, 오늘 이미 닫은 사용자에게는 띄우지 않는다.
 */
export default function YearEndModal({ ready }: YearEndModalProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (getYearEndStatus() === "closed") return;
    if (hasSubmitted()) return;
    try {
      if (localStorage.getItem(DISMISSED_DATE_KEY) === getLocalDateString(new Date())) return;
    } catch {
      // 스토리지 접근이 막힌 환경에서는 그냥 띄운다.
    }
    setOpen(true);
  }, [ready]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // 닫기(✕, 바깥 클릭, ESC, 닫기 버튼)와 '투표하러 가기' 모두 오늘 하루는 다시 띄우지 않는다.
  const close = (reason?: "go") => {
    setOpen(false);
    if (reason !== "go") trackYearEndModalDismissed();
    try {
      localStorage.setItem(DISMISSED_DATE_KEY, getLocalDateString(new Date()));
    } catch {
      // 저장 실패 시 이번 방문에서만 닫힌다.
    }
  };

  const goVote = () => {
    trackYearEndModalClicked();
    close("go");
    router.push("/year-end");
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="year-end-modal-title"
    >
      <div className="absolute inset-0 bg-black/70" onClick={() => close()} />

      <div className="relative w-full max-w-xs border border-neutral-800 bg-neutral-900 px-6 pt-6 pb-5 text-center shadow-2xl">
        <button
          onClick={() => close()}
          aria-label="닫기"
          className="absolute top-3 right-3 z-10 p-1 text-neutral-500 hover:text-neutral-300 transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <p className="text-[11px] font-semibold tracking-wide text-orange-400">12월 1일 ~ 12월 31일</p>
        <h2 id="year-end-modal-title" className="mt-1 text-lg font-extrabold text-white">
          2026년 개봉작 연말정산
        </h2>

        {/* 이미지 배경(#171717)과 팝업 배경의 미세한 차이를 가장자리 페이드로 숨긴다 */}
        <div
          className="relative mx-auto mt-1 aspect-square w-48"
          style={{
            maskImage: "radial-gradient(closest-side, #000 88%, transparent 100%)",
            WebkitMaskImage: "radial-gradient(closest-side, #000 88%, transparent 100%)",
          }}
        >
          <Image src="/images/year-end-2026.webp" alt="" fill sizes="192px" />
        </div>

        <p className="text-[13px] leading-relaxed text-neutral-300">
          올해 본 개봉작에 별점을 매겨주세요.
          <br />
          12월 31일, 최고의 개봉작이 선정됩니다!
        </p>

        <button
          onClick={goVote}
          className="mt-5 block w-full bg-orange-500 py-2.5 text-sm font-bold text-black hover:bg-orange-400 transition-colors"
        >
          투표하러 가기
        </button>
        <button
          onClick={() => close()}
          className="mt-2 w-full py-2 text-xs text-neutral-500 hover:text-neutral-300 transition-colors"
        >
          닫기
        </button>
      </div>
    </div>
  );
}

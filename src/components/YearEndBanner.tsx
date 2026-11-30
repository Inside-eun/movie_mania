"use client";

import Image from "next/image";
import Link from "next/link";

import { trackYearEndBannerClicked } from "@/utils/gtm";

const IMAGE_MASK = "radial-gradient(closest-side, #000 88%, transparent 100%)";

/**
 * 연말정산 배너의 내용(부모 기준 absolute inset-0).
 * 웹은 MovieBanner 캐러셀의 첫 슬라이드로, 앱은 YearEndBanner 단독으로 쓴다.
 */
export function YearEndSlide({ fading = false, priority = false }: { fading?: boolean; priority?: boolean }) {
  return (
    <div
      className="absolute inset-0 flex items-center justify-between gap-2 pl-5 pr-2"
      style={{ backgroundColor: "#171717", opacity: fading ? 0 : 1, transition: "opacity 0.25s" }}
    >
      <div className="min-w-0 flex-1">
        <span className="inline-block bg-orange-500 text-black text-[10px] font-black px-2 py-0.5 mb-2 tracking-widest">
          연말정산
        </span>
        <h2 className="text-white font-extrabold text-xl leading-snug">
          2026년 개봉작
          <br />
          연말정산
        </h2>
        <p className="mt-1 text-gray-400 text-xs">12월 1일 ~ 12월 31일</p>
        <p className="mt-3 text-gray-300 text-xs leading-relaxed">
          올해 본 영화에 별점을 매기고
          <br />
          최고의 개봉작을 뽑아주세요
        </p>
        <p className="mt-3 text-orange-400 text-xs font-bold">투표하러 가기 →</p>
      </div>
      {/* 이미지 배경(#171717)과 배너 배경의 경계를 가장자리 페이드로 숨긴다 */}
      <div
        className="relative flex-shrink-0 h-48 w-48 sm:h-56 sm:w-56"
        style={{ maskImage: IMAGE_MASK, WebkitMaskImage: IMAGE_MASK }}
      >
        <Image src="/images/year-end-2026.webp" alt="팝콘과 영화표를 든 문어" fill sizes="224px" priority={priority} />
      </div>
    </div>
  );
}

/** 앱 홈 전용 단독 배너 (앱에는 기획전 캐러셀이 없어서 따로 띄운다) */
export default function YearEndBanner() {
  return (
    <Link
      href="/year-end"
      onClick={() => trackYearEndBannerClicked()}
      aria-label="2026년 개봉작 연말정산 투표하러 가기"
      className="relative block w-full overflow-hidden"
      style={{ height: "260px" }}
    >
      <YearEndSlide />
    </Link>
  );
}

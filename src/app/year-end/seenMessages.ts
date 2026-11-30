/**
 * 결과 화면 "올해 본 개봉작 N편" 아래에 랜덤으로 한 줄 띄우는 문구.
 * 편수의 많고 적음보다 각자의 관람 경험을 짚는 톤으로 쓴다. 추가·수정은 배열만 고치면 된다.
 *
 * - 참여자 평균 초과: ABOVE + COMMON 중 하나
 * - 참여자 평균 이하: BELOW + COMMON 중 하나
 * - 평균을 알 수 없을 때(참여자 30명 미만, 통계 조회 실패): COMMON 중 하나
 */

/** 평균 이하 사용자 전용 */
export const SEEN_MESSAGES_BELOW = [
  "올해도 좋은 영화 몇 편을 만나셨네요.",
  "편수보다 중요한 건 어떤 영화를 만났느냐죠.",
  "바쁜 일상 속에서도 영화관을 찾으셨네요.",
  "한 편을 보더라도 제대로 즐기는 영화방랑자!",
  "올해의 영화 취향을 조금씩 쌓아가고 있어요.",
  "적지만 알찬 영화 생활을 보내셨네요.",
  "올해도 스크린 앞에서 시간을 보내셨군요.",
  "오래 기억에 남는 영화가 있었나요?",
  "내년에는 또 어떤 영화를 만나게 될까요?",
  "보고 싶었던 영화는 모두 만나셨나요?",
] as const;

/** 평균 초과 사용자 전용 */
export const SEEN_MESSAGES_ABOVE = [
  "올해 영화관을 꽤 자주 찾으셨네요!",
  "이 정도면 영화관 단골 아닌가요?",
  "올해도 부지런히 영화를 챙겨 보셨네요.",
  "놓치고 싶지 않은 영화가 많았던 한 해였군요.",
  "영화관에서 보낸 시간이 제법 많았네요.",
  "영화관 나들이가 일상의 일부가 되었군요.",
  "올해도 제대로 영화방랑을 즐기셨네요.",
  "개봉 소식을 그냥 지나치지 않는 편이시군요.",
  "극장 시간표를 꽤 자주 들여다보셨겠어요.",
  "올해의 영화 생활, 꽤 알차게 보내셨네요!",
] as const;

/** 전체 사용자 공통 */
export const SEEN_MESSAGES_COMMON = [
  "올해 가장 좋았던 영화는 무엇인가요?",
  "올해도 취향을 따라 이곳저곳 방랑하셨군요.",
  "엔딩 크레딧까지 기억에 남는 영화가 있었나요?",
  "올해의 영화 취향을 모아봤어요.",
  "극장을 나서고도 한참 생각났던 영화가 있나요?",
  "올해도 각자의 속도로 영화방랑 중!",
  "다시 한번 극장에서 보고 싶은 영화가 있나요?",
  "한 편씩 모아보니 나만의 영화 목록이 완성됐어요.",
  "올해는 어떤 이야기에 마음이 움직였나요?",
  "내년에도 극장에서 만나요.",
] as const;

export type SeenGroup = "above" | "below" | "unknown";

/**
 * 그룹에 맞는 후보 중 하나를 고른다. roll은 0 이상 1 미만의 고정값(페이지 진입 시 한 번 뽑음)이라
 * 리렌더링해도 같은 문구가 나온다. 0편 이하는 본 경험이 없으므로 문구를 주지 않는다.
 */
export function pickSeenMessage(seenCount: number, group: SeenGroup, roll: number): string | null {
  if (seenCount <= 0) return null;
  const pool: readonly string[] =
    group === "above"
      ? [...SEEN_MESSAGES_ABOVE, ...SEEN_MESSAGES_COMMON]
      : group === "below"
        ? [...SEEN_MESSAGES_BELOW, ...SEEN_MESSAGES_COMMON]
        : SEEN_MESSAGES_COMMON;
  return pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))];
}

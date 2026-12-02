/**
 * GA4 이벤트 추적 유틸리티 (gtag.js로 직접 전송, GTM 태그 설정 불필요)
 */

declare global {
  interface Window {
    dataLayer: any[];
    gtag?: (...args: unknown[]) => void;
  }
}

export const GTM_EVENTS = {
  // 날짜 선택 관련
  DATE_CHANGED: 'date_changed',
  SEARCH_CLICKED: 'search_clicked',

  // 찜 기능 관련
  WISHLIST_ADDED: 'wishlist_added',
  WISHLIST_REMOVED: 'wishlist_removed',
  WISHLIST_CLEARED: 'wishlist_cleared',

  // 다크모드 관련

  // 정렬 관련
  SORT_CHANGED: 'sort_changed',

  // 영화 상세 관련
  MOVIE_DETAIL_OPENED: 'movie_detail_opened',
  MOVIE_DETAIL_LOAD_TIME: 'movie_detail_load_time',

  // 예매 관련
  BOOKING_CLICKED: 'booking_clicked',

  // 카카오톡 공유 관련
  MOVIE_SHARE_CLICKED: 'movie_share_clicked',

  // 배너 관련
  QUIZ_BANNER_CLICKED: 'quiz_banner_clicked',
  APP_DOWNLOAD_MODAL_CLICKED: 'app_download_modal_clicked',
  APP_DOWNLOAD_MODAL_DISMISSED: 'app_download_modal_dismissed',

  // 영화관 즐겨찾기 관련
  FAVORITE_THEATER_SAVED: 'favorite_theater_saved',

  // 체류 시간 관련
  ENGAGEMENT_TIME: 'engagement_time',

  // 하단 네비게이션 탭 전환
  TAB_CHANGED: 'tab_changed',

  // 찜 뷰(달력/리스트) 전환
  WISHLIST_VIEW_MODE_CHANGED: 'wishlist_view_mode_changed',

  // 추천작 클릭
  RECOMMENDATION_CLICKED: 'recommendation_clicked',

  // 뒤로가기 버튼
  BACK_BUTTON_CLICKED: 'back_button_clicked',

  // 영화관명 클릭
  THEATER_NAME_CLICKED: 'theater_name_clicked',

  // 지도(소요시간) 아이콘 클릭
  MAP_ICON_CLICKED: 'map_icon_clicked',

  // 필터 관련
  FILTER_OPENED: 'filter_opened',
  FILTER_TAB_CHANGED: 'filter_tab_changed',
  FILTER_RESET: 'filter_reset',
  FAVORITE_GROUP_FILTER_CLICKED: 'favorite_group_filter_clicked',

  // 설정 화면 관련
  SETTINGS_SECTION_TOGGLED: 'settings_section_toggled',
  FAVORITE_VIEW_MODE_CHANGED: 'favorite_view_mode_changed',
  NOTIFICATIONS_TOGGLED: 'notifications_toggled',

  // 기획전 관련
  EVENT_LIST_ITEM_CLICKED: 'event_list_item_clicked',
  EVENT_MOVIE_CLICKED: 'event_movie_clicked',

  // 배너 인디케이터 클릭
  BANNER_INDICATOR_CLICKED: 'banner_indicator_clicked',

  // 홈 배너의 기획전 슬라이드 클릭
  EVENT_BANNER_CLICKED: 'event_banner_clicked',

  // 2026 연말 결산 투표
  YEAR_END_MOVIE_SEEN: 'year_end_movie_seen',
  YEAR_END_VOTE_SUBMITTED: 'year_end_vote_submitted',
  YEAR_END_RANKING_VIEWED: 'year_end_ranking_viewed',
  YEAR_END_SHARED: 'year_end_shared',
  YEAR_END_IMAGE_SAVED: 'year_end_image_saved',
  YEAR_END_SORT_CHANGED: 'year_end_sort_changed',
  YEAR_END_BANNER_CLICKED: 'year_end_banner_clicked',
  YEAR_END_MODAL_CLICKED: 'year_end_modal_clicked',
  YEAR_END_MODAL_DISMISSED: 'year_end_modal_dismissed',
  YEAR_END_VOTE_STARTED: 'year_end_vote_started',
  YEAR_END_MOVIE_UNSEEN: 'year_end_movie_unseen',
  YEAR_END_ONLY_SEEN_TOGGLED: 'year_end_only_seen_toggled',
  YEAR_END_SUBMIT_CLICKED: 'year_end_submit_clicked',
  YEAR_END_VOTE_FAILED: 'year_end_vote_failed',
  YEAR_END_VOTE_RESET: 'year_end_vote_reset',
  YEAR_END_RANKING_MORE_CLICKED: 'year_end_ranking_more_clicked',
  YEAR_END_IMAGE_FAILED: 'year_end_image_failed',
  YEAR_END_NAV_CLICKED: 'year_end_nav_clicked',

  // 찜 목록 캘린더 관련
  CALENDAR_MONTH_CHANGED: 'calendar_month_changed',
  CALENDAR_DATE_CLICKED: 'calendar_date_clicked',

  // 지도 확대/축소
  MAP_ZOOM_CLICKED: 'map_zoom_clicked',

  // SPA 라우트/탭 전환 시 수동 페이지뷰
  PAGE_VIEW: 'page_view',

  // 상영 알림 권한/예약 관련
  NOTIFICATION_PERMISSION_RESULT: 'notification_permission_result',
  NOTIFICATION_SCHEDULED: 'notification_scheduled',
  NOTIFICATION_SCHEDULE_FAILED: 'notification_schedule_failed',
  NOTIFICATION_OPENED: 'notification_opened',

  // 앱 백그라운드 전환 / 포그라운드 복귀
  APP_BACKGROUND: 'app_background',
  APP_FOREGROUND: 'app_foreground',

  // 앱 에러 / API 로딩 실패
  APP_ERROR: 'app_error',
  API_LOAD_FAILED: 'api_load_failed',
} as const;

interface GTMEventParams {
  [key: string]: string | number | boolean | undefined;
}

/**
 * GA4 이벤트 전송
 *
 * gtag.js를 통해 GA4로 바로 전송한다. GTM 태그/트리거 설정 없이도
 * 코드에서 새 이벤트를 추가하는 즉시 GA4로 파라미터가 자동으로 실린다.
 * (GTM에서 관리하는 마케팅 픽셀용 dataLayer는 건드리지 않는다.)
 */
export const trackEvent = (
  eventName: string,
  params?: GTMEventParams
) => {
  if (typeof window !== 'undefined' && window.gtag) {
    window.gtag('event', eventName, params);
  }
};

/**
 * 앱/웹 사용자 구분용 사용자 속성(app_platform) 설정.
 *
 * 앱은 웹과 같은 배포본을 WebView로 띄우므로 GA4에는 전부 platform=web으로 들어온다.
 * 런타임에만 구분할 수 있어 여기서 'ios_app' | 'web'을 사용자 속성으로 심는다.
 * GA4에서 사용자 범위 맞춤 측정기준으로 등록해야 보고서/Data API에 노출된다.
 */
export const setAppPlatformProperty = async () => {
  if (typeof window === 'undefined') return;

  const { Capacitor } = await import('@capacitor/core');
  const appPlatform = Capacitor.isNativePlatform()
    ? `${Capacitor.getPlatform()}_app`
    : 'web';

  // gtag를 정의하는 스크립트가 afterInteractive라 이 시점에 아직 없을 수 있다.
  for (let i = 0; i < 20 && !window.gtag; i++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  window.gtag?.('set', 'user_properties', { app_platform: appPlatform });
};

/**
 * 날짜 변경 이벤트
 */
export const trackDateChange = (selectedDate: string) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const selected = new Date(selectedDate);
  selected.setHours(0, 0, 0, 0);

  const daysFromToday = Math.floor(
    (selected.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );

  trackEvent(GTM_EVENTS.DATE_CHANGED, {
    date: selectedDate,
    days_from_today: daysFromToday,
    is_today: daysFromToday === 0,
  });
};

/**
 * 조회 버튼 클릭 이벤트
 */
export const trackSearchClick = (selectedDate: string) => {
  trackEvent(GTM_EVENTS.SEARCH_CLICKED, {
    date: selectedDate,
  });
};

/**
 * 찜 추가 이벤트
 */
export const trackWishlistAdd = (
  movieTitle: string,
  theater: string,
  time: string
) => {
  trackEvent(GTM_EVENTS.WISHLIST_ADDED, {
    movie_title: movieTitle,
    theater,
    time,
  });
};

/**
 * 찜 제거 이벤트
 */
export const trackWishlistRemove = (
  movieTitle: string,
  theater: string,
  time: string
) => {
  trackEvent(GTM_EVENTS.WISHLIST_REMOVED, {
    movie_title: movieTitle,
    theater,
    time,
  });
};

/**
 * 찜 목록 전체 삭제 이벤트
 */
export const trackWishlistClear = (count: number) => {
  trackEvent(GTM_EVENTS.WISHLIST_CLEARED, {
    items_count: count,
  });
};

/**
 * 정렬 변경 이벤트
 */
export const trackSortChanged = (sortType: 'time' | 'distance') => {
  trackEvent(GTM_EVENTS.SORT_CHANGED, { sort_type: sortType });
};

/**
 * 영화 상세 오픈 이벤트
 */
export const trackMovieDetailOpened = (movieTitle: string, theater: string) => {
  trackEvent(GTM_EVENTS.MOVIE_DETAIL_OPENED, {
    movie_title: movieTitle,
    theater,
  });
};

/**
 * 영화 상세 API 로딩 완료 이벤트 (대기 시간 ms)
 */
export const trackMovieDetailLoadTime = (
  movieTitle: string,
  loadTimeMs: number
) => {
  trackEvent(GTM_EVENTS.MOVIE_DETAIL_LOAD_TIME, {
    movie_title: movieTitle,
    load_time_ms: loadTimeMs,
  });
};

/**
 * 예매/극장 바로가기 클릭 이벤트
 */
export const trackBookingClicked = (
  movieTitle: string,
  theater: string,
  isFallback: boolean
) => {
  trackEvent(GTM_EVENTS.BOOKING_CLICKED, {
    movie_title: movieTitle,
    theater,
    button_type: isFallback ? 'theater_link' : 'booking',
  });
};

/**
 * 영화 상세 카카오톡 공유 클릭 이벤트
 */
export const trackMovieShareClicked = (movieTitle: string, theater: string) => {
  trackEvent(GTM_EVENTS.MOVIE_SHARE_CLICKED, {
    movie_title: movieTitle,
    theater,
  });
};

/**
 * 퀴즈 배너 클릭 이벤트
 */
export const trackQuizBannerClicked = () => {
  trackEvent(GTM_EVENTS.QUIZ_BANNER_CLICKED);
};

/**
 * 웹 앱 출시 안내 모달 - 'App Store에서 받기' 클릭 / 닫기
 */
export const trackAppDownloadModalClicked = () => {
  trackEvent(GTM_EVENTS.APP_DOWNLOAD_MODAL_CLICKED);
};

export const trackAppDownloadModalDismissed = () => {
  trackEvent(GTM_EVENTS.APP_DOWNLOAD_MODAL_DISMISSED);
};

/**
 * 영화관 즐겨찾기 저장 이벤트
 */
export const trackFavoriteTheaterSaved = (theaterCount: number) => {
  trackEvent(GTM_EVENTS.FAVORITE_THEATER_SAVED, {
    theater_count: theaterCount,
  });
};

/**
 * 체류 시간 이벤트 (초 단위)
 */
export const trackEngagementTime = (durationSec: number) => {
  trackEvent(GTM_EVENTS.ENGAGEMENT_TIME, {
    duration_sec: durationSec,
  });
};

/**
 * 하단 네비게이션 탭 전환 이벤트
 *
 * 탭 전환은 URL이 바뀌지 않으므로(client state), page_view도 함께 수동 전송한다.
 */
export const trackTabChanged = (tabName: 'home' | 'wishlist' | 'events' | 'settings') => {
  trackEvent(GTM_EVENTS.TAB_CHANGED, { tab_name: tabName });
  trackPageView(`/?tab=${tabName}`);
};

/**
 * SPA 라우트/탭 전환 시 GA4 page_view 수동 전송
 *
 * layout.tsx의 gtag('config', ...)에서 send_page_view: false로
 * 자동 전송을 꺼두었기 때문에, 라우트가 바뀔 때마다 이 함수로 직접 보낸다.
 */
export const trackPageView = (pagePath: string, pageTitle?: string) => {
  trackEvent(GTM_EVENTS.PAGE_VIEW, {
    page_path: pagePath,
    page_title: pageTitle ?? (typeof document !== 'undefined' ? document.title : undefined),
    page_location: typeof window !== 'undefined' ? window.location.origin + pagePath : undefined,
  });
};

/**
 * 찜 목록 뷰(달력/리스트) 전환 이벤트
 */
export const trackWishlistViewModeChanged = (viewMode: 'calendar' | 'list') => {
  trackEvent(GTM_EVENTS.WISHLIST_VIEW_MODE_CHANGED, { view_mode: viewMode });
};

/**
 * 추천작 클릭 이벤트
 */
export const trackRecommendationClicked = (movieTitle: string) => {
  trackEvent(GTM_EVENTS.RECOMMENDATION_CLICKED, { movie_title: movieTitle });
};

/**
 * 뒤로가기 버튼 클릭 이벤트
 */
export const trackBackButtonClicked = (page: string) => {
  trackEvent(GTM_EVENTS.BACK_BUTTON_CLICKED, { page });
};

/**
 * 영화관명 클릭 이벤트
 */
export const trackTheaterNameClicked = (theater: string) => {
  trackEvent(GTM_EVENTS.THEATER_NAME_CLICKED, { theater });
};

/**
 * 지도(소요시간) 아이콘 클릭 이벤트
 */
export const trackMapIconClicked = (theater: string) => {
  trackEvent(GTM_EVENTS.MAP_ICON_CLICKED, { theater });
};

/**
 * 필터 바텀시트 열기 이벤트
 */
export const trackFilterOpened = () => {
  trackEvent(GTM_EVENTS.FILTER_OPENED);
};

/**
 * 필터 탭(영화별/영화관별) 전환 이벤트
 */
export const trackFilterTabChanged = (tab: 'movie' | 'theater') => {
  trackEvent(GTM_EVENTS.FILTER_TAB_CHANGED, { tab });
};

/**
 * 필터 초기화 이벤트
 */
export const trackFilterReset = () => {
  trackEvent(GTM_EVENTS.FILTER_RESET);
};

/**
 * 즐겨찾기 영화관 그룹 필터 클릭 이벤트
 */
export const trackFavoriteGroupFilterClicked = (activated: boolean) => {
  trackEvent(GTM_EVENTS.FAVORITE_GROUP_FILTER_CLICKED, { activated });
};

/**
 * 설정 화면 아코디언 섹션 토글 이벤트
 */
export const trackSettingsSectionToggled = (section: string) => {
  trackEvent(GTM_EVENTS.SETTINGS_SECTION_TOGGLED, { section });
};

/**
 * 즐겨찾는 영화관 목록/지도 뷰 전환 이벤트
 */
export const trackFavoriteViewModeChanged = (viewMode: 'list' | 'map') => {
  trackEvent(GTM_EVENTS.FAVORITE_VIEW_MODE_CHANGED, { view_mode: viewMode });
};

/**
 * 상영 알림 켜기/끄기 토글 이벤트
 */
export const trackNotificationsToggled = (enabled: boolean) => {
  trackEvent(GTM_EVENTS.NOTIFICATIONS_TOGGLED, { enabled });
};

/**
 * 기획전 목록에서 개별 기획전 클릭 이벤트
 */
export const trackEventListItemClicked = (eventTitle: string) => {
  trackEvent(GTM_EVENTS.EVENT_LIST_ITEM_CLICKED, { event_title: eventTitle });
};

/**
 * 기획전 상세 내 상영작 클릭 이벤트
 */
export const trackEventMovieClicked = (movieTitle: string, eventTitle: string) => {
  trackEvent(GTM_EVENTS.EVENT_MOVIE_CLICKED, {
    movie_title: movieTitle,
    event_title: eventTitle,
  });
};

/**
 * 홈 배너에서 기획전 슬라이드 클릭 이벤트 (index = 배너 내 슬라이드 위치, 0부터)
 */
export const trackEventBannerClicked = (eventTitle: string, index: number) => {
  trackEvent(GTM_EVENTS.EVENT_BANNER_CLICKED, { event_title: eventTitle, index });
};

/**
 * 공유 링크에 UTM을 붙인다. 카카오톡·클립보드로 들어온 방문이 '직접 방문'으로 묻히지 않게
 * 공유 경로별로 구분한다. utm_medium=social이라 GA4 기본 채널 그룹에서는 'Organic Social'로 잡힌다.
 *
 * source: kakaotalk(카카오 공유) | share_sheet(OS 공유 시트) | copy_link(클립보드 복사)
 */
export const withShareUtm = (
  url: string,
  utm: { source: 'kakaotalk' | 'share_sheet' | 'copy_link'; campaign: string; content?: string }
): string => {
  const u = new URL(url);
  u.searchParams.set('utm_source', utm.source);
  u.searchParams.set('utm_medium', 'social');
  u.searchParams.set('utm_campaign', utm.campaign);
  if (utm.content) u.searchParams.set('utm_content', utm.content);
  return u.toString();
};

/**
 * 배너 인디케이터(페이지네이션 점) 클릭 이벤트
 */
export const trackBannerIndicatorClicked = (bannerType: 'event' | 'news', index: number) => {
  trackEvent(GTM_EVENTS.BANNER_INDICATOR_CLICKED, { banner_type: bannerType, index });
};

/**
 * 찜 목록 캘린더 월 이동 이벤트
 */
export const trackCalendarMonthChanged = (direction: 'prev' | 'next') => {
  trackEvent(GTM_EVENTS.CALENDAR_MONTH_CHANGED, { direction });
};

/**
 * 찜 목록 캘린더 날짜 클릭 이벤트
 */
export const trackCalendarDateClicked = (movieCount: number) => {
  trackEvent(GTM_EVENTS.CALENDAR_DATE_CLICKED, { movie_count: movieCount });
};

/**
 * 지도 확대/축소 버튼 클릭 이벤트
 */
export const trackMapZoomClicked = (direction: 'in' | 'out') => {
  trackEvent(GTM_EVENTS.MAP_ZOOM_CLICKED, { direction });
};

/**
 * 상영 알림 권한 확인/요청 결과 이벤트
 *
 * source: 이전에 허용/거부되어 캐시된 값인지, 소프트 애스크를 거절했는지,
 * 시스템 권한 팝업을 통해 얻은 결과인지 구분한다.
 */
export const trackNotificationPermissionResult = (
  granted: boolean,
  source: 'cached' | 'soft_ask_declined' | 'system_prompt'
) => {
  trackEvent(GTM_EVENTS.NOTIFICATION_PERMISSION_RESULT, { granted, source });
};

/**
 * 상영 알림 예약 성공 이벤트
 */
export const trackNotificationScheduled = (movieTitle: string, theater: string) => {
  trackEvent(GTM_EVENTS.NOTIFICATION_SCHEDULED, {
    movie_title: movieTitle,
    theater,
  });
};

/**
 * 상영 알림 예약 실패 이벤트
 */
export const trackNotificationScheduleFailed = (movieTitle: string, theater: string) => {
  trackEvent(GTM_EVENTS.NOTIFICATION_SCHEDULE_FAILED, {
    movie_title: movieTitle,
    theater,
  });
};

/**
 * 상영 알림을 눌러 앱에 진입한 이벤트
 */
export const trackNotificationOpened = (movieTitle?: string, theater?: string) => {
  trackEvent(GTM_EVENTS.NOTIFICATION_OPENED, {
    movie_title: movieTitle,
    theater,
  });
};

/**
 * 앱이 백그라운드로 전환된 이벤트
 */
export const trackAppBackground = (screenPath: string) => {
  trackEvent(GTM_EVENTS.APP_BACKGROUND, { screen_path: screenPath });
};

/**
 * 앱이 포그라운드로 복귀한 이벤트
 */
export const trackAppForeground = (screenPath: string) => {
  trackEvent(GTM_EVENTS.APP_FOREGROUND, { screen_path: screenPath });
};

/**
 * React 렌더링 중 잡히지 않은 에러 (ErrorBoundary) 이벤트
 */
export const trackAppError = (message: string, componentStack?: string) => {
  trackEvent(GTM_EVENTS.APP_ERROR, {
    message: message.slice(0, 150),
    component_stack: componentStack?.slice(0, 150),
  });
};

/**
 * API 데이터 로딩 실패 이벤트
 */
export const trackApiLoadFailed = (endpoint: string, reason: string) => {
  trackEvent(GTM_EVENTS.API_LOAD_FAILED, { endpoint, reason });
};

/**
 * 연말 결산: '봤어요' 표시
 */
export const trackYearEndMovieSeen = (movieTitle: string) => {
  trackEvent(GTM_EVENTS.YEAR_END_MOVIE_SEEN, { movie_title: movieTitle });
};

/**
 * 연말 결산: '봤어요' 체크 해제
 */
export const trackYearEndMovieUnseen = (movieTitle: string) => {
  trackEvent(GTM_EVENTS.YEAR_END_MOVIE_UNSEEN, { movie_title: movieTitle });
};

/**
 * 연말 결산: 첫 화면 '나도 투표하기' 클릭 (has_submitted = 이미 제출한 적 있는 기기인지)
 */
export const trackYearEndVoteStarted = (hasSubmitted: boolean) => {
  trackEvent(GTM_EVENTS.YEAR_END_VOTE_STARTED, { has_submitted: hasSubmitted });
};

/**
 * 연말 결산: '본 영화만' 필터 켜기/끄기
 */
export const trackYearEndOnlySeenToggled = (enabled: boolean) => {
  trackEvent(GTM_EVENTS.YEAR_END_ONLY_SEEN_TOGGLED, { enabled });
};

/**
 * 연말 결산: 하단 '제출하기' 클릭(확인 팝업 열림). 실제 제출(vote_submitted)과 비교하면 팝업 이탈률이 나온다.
 */
export const trackYearEndSubmitClicked = (seenCount: number, ratedCount: number) => {
  trackEvent(GTM_EVENTS.YEAR_END_SUBMIT_CLICKED, { seen_count: seenCount, rated_count: ratedCount });
};

/**
 * 연말 결산: 투표 제출 (seen_count = 체크한 영화 수, rated_count = 점수 매긴 영화 수,
 * is_first = 이 기기의 첫 제출 여부)
 */
export const trackYearEndVoteSubmitted = (seenCount: number, ratedCount: number, isFirst: boolean) => {
  trackEvent(GTM_EVENTS.YEAR_END_VOTE_SUBMITTED, {
    seen_count: seenCount,
    rated_count: ratedCount,
    is_first: isFirst,
  });
};

/**
 * 연말 결산: 투표 제출 실패 (reason = 서버/네트워크 오류 메시지 앞부분)
 */
export const trackYearEndVoteFailed = (reason: string) => {
  trackEvent(GTM_EVENTS.YEAR_END_VOTE_FAILED, { reason: reason.slice(0, 100) });
};

/**
 * 연말 결산: '투표 다시하기'로 체크·평점 초기화
 */
export const trackYearEndVoteReset = (seenCount: number) => {
  trackEvent(GTM_EVENTS.YEAR_END_VOTE_RESET, { seen_count: seenCount });
};

/**
 * 연말 결산: 결과 화면에서 '영화 순위 보기' 클릭 (from = result)
 */
export const trackYearEndRankingViewed = (from: string) => {
  trackEvent(GTM_EVENTS.YEAR_END_RANKING_VIEWED, { from });
};

/**
 * 연말 결산: 실시간 순위 '더보기' (shown = 누르기 전까지 보이던 순위 개수)
 */
export const trackYearEndRankingMoreClicked = (shown: number) => {
  trackEvent(GTM_EVENTS.YEAR_END_RANKING_MORE_CLICKED, { shown });
};

/**
 * 연말 결산: 공유 버튼
 * method = share_image(이미지 첨부 공유 시트) | share_link(링크 공유 시트) | copy(클립보드)
 *        | cancelled(공유 시트 닫음) | failed(복사 실패)
 */
export const trackYearEndShared = (
  target: "event" | "result",
  method: "share_image" | "share_link" | "copy" | "cancelled" | "failed"
) => {
  trackEvent(GTM_EVENTS.YEAR_END_SHARED, { target, method });
};

/**
 * 연말 결산: 결과 포스터 모음 이미지 생성 실패
 */
export const trackYearEndImageFailed = (movieCount: number) => {
  trackEvent(GTM_EVENTS.YEAR_END_IMAGE_FAILED, { movie_count: movieCount });
};

/**
 * 연말 결산: 상단 '이전 단계' / '영화방랑자'(홈) 버튼 — 어느 단계에서 나가는지 본다.
 */
export const trackYearEndNavClicked = (action: "back" | "home", step: string) => {
  trackEvent(GTM_EVENTS.YEAR_END_NAV_CLICKED, { action, step });
};

/**
 * 연말 결산: 후보 정렬 변경 (sort = random | title | audience)
 */
export const trackYearEndSortChanged = (sort: string) => {
  trackEvent(GTM_EVENTS.YEAR_END_SORT_CHANGED, { sort });
};

/**
 * 연말 결산: 포스터 모음 이미지 저장
 * method = share(공유 시트로 저장 완료) | download — 성공한 경우만 보낸다.
 */
export const trackYearEndImageSaved = (method: string, movieCount: number) => {
  trackEvent(GTM_EVENTS.YEAR_END_IMAGE_SAVED, { method, movie_count: movieCount });
};

/**
 * 연말 결산: 홈 배너 클릭
 */
export const trackYearEndBannerClicked = () => {
  trackEvent(GTM_EVENTS.YEAR_END_BANNER_CLICKED);
};

/**
 * 연말 결산: 홈 안내 팝업 - '투표하러 가기' 클릭 / 닫기
 */
export const trackYearEndModalClicked = () => {
  trackEvent(GTM_EVENTS.YEAR_END_MODAL_CLICKED);
};

export const trackYearEndModalDismissed = () => {
  trackEvent(GTM_EVENTS.YEAR_END_MODAL_DISMISSED);
};

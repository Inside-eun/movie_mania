/**
 * 연말정산 결과 이미지 "2026 moviebox" — 어드벤트 박스 모양의 포스터 모음 (브라우저 canvas).
 *
 * - 칸 크기 = 내 평점 (★5가 가장 큰 서랍, 평점 없이 체크만 한 영화는 가장 작은 서랍)
 * - 서랍 번호 = 내 평점 순위 (1번이 베스트)
 * - 24편 이하는 전부 크기가 다른 서랍(길로틴 분할), 그 이상은 상위 16편만 큰 서랍 +
 *   나머지는 작은 서랍 벽. 마지막 줄 남는 칸은 닫힌 빈 서랍으로 채운다.
 * - 같은 선택이면 항상 같은 배치(제목으로 시드 고정).
 *
 * 포스터는 TMDB·한국영상자료원 등 다른 도메인이라 그대로 canvas에 그리면 오염(tainted)되어
 * 저장이 안 된다. 그래서 같은 출처인 Next 이미지 최적화(/_next/image)를 거쳐 불러온다
 * (next.config.js remotePatterns에 등록된 도메인만 가능).
 */
export interface CollageItem {
  title: string;
  posterUrl: string | null;
  /** 1~5, 평점 없이 '봤어요'만 한 영화는 null */
  score: number | null;
}

export interface CollageFonts {
  /** 로고용 세리프 (next/font의 style.fontFamily) */
  serif: string;
  /** 서랍 번호용 */
  number: string;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Drawer extends CollageItem {
  no: number;
  weight: number;
  rect: Rect;
  small: boolean;
}

/** 영화방랑자 다크 & 오렌지 */
const THEME = {
  outer: "#171717",
  box: "#212121",
  line: "#fb923c",
  number: "#fafafa",
  star: "#fb923c",
  muted: "rgba(250,250,250,0.45)",
  title: "#fafafa",
  titleAccent: "#fb923c",
  sub: "#d4d4d4",
  foot: "#737373",
};

const WIDTH = 1080;
const MARGIN = 72;
const INSET = 12;
const LINE = 3.5;
const TOP = 120;
const BOTTOM = 300;
const HERO_MAX = 24;
const HERO_WHEN_MANY = 16;
/** iOS Safari canvas 최대 면적(약 16.7M px) 아래로 유지 */
const MAX_AREA = 16_000_000;
const KR = `-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;
/** 평점 → 칸 크기 가중치 (★5가 훨씬 크게) */
const WEIGHT = [0.75, 1, 1.3, 1.8, 2.8, 4.5];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hashString = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** 한 편짜리 칸은 포스터 비율에 가깝게, 여러 편이 들어갈 칸은 너무 길쭉하지 않게 */
function childCost(r: Rect, count: number): number {
  const aspect = r.w / r.h;
  if (count === 1) return Math.abs(Math.log(aspect / 0.72)) * 3;
  return Math.abs(Math.log(aspect / Math.min(2.2, Math.max(0.4, aspect)))) * 1.2;
}

/** 가중치 비율로 사각형을 재귀 분할(길로틴). 분할선은 lines에 모은다. */
function partition<T extends { weight: number }>(
  items: T[],
  rect: Rect,
  rand: () => number,
  lines: number[][],
): Array<T & { rect: Rect }> {
  if (items.length === 1) return [{ ...items[0], rect }];
  const total = items.reduce((s, i) => s + i.weight, 0);
  let best: { k: number; dir: "v" | "h"; a: Rect; b: Rect; cost: number } | null = null;
  let acc = 0;
  for (let k = 1; k < items.length; k++) {
    acc += items[k - 1].weight;
    const f = acc / total;
    for (const dir of ["v", "h"] as const) {
      const a = dir === "v" ? { ...rect, w: rect.w * f } : { ...rect, h: rect.h * f };
      const b =
        dir === "v"
          ? { x: rect.x + a.w, y: rect.y, w: rect.w - a.w, h: rect.h }
          : { x: rect.x, y: rect.y + a.h, w: rect.w, h: rect.h - a.h };
      const cost = childCost(a, k) + childCost(b, items.length - k) + rand() * 0.35;
      if (!best || cost < best.cost) best = { k, dir, a, b, cost };
    }
  }
  const { k, dir, a, b } = best!;
  lines.push(dir === "v" ? [a.x + a.w, a.y, a.x + a.w, a.y + a.h] : [a.x, a.y + a.h, a.x + a.w, a.y + a.h]);
  return [...partition(items.slice(0, k), a, rand, lines), ...partition(items.slice(k), b, rand, lines)];
}

/** 손그림 느낌으로 살짝 흔들리는 선 */
function wobblyLine(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, rand: () => number) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 1) return;
  const steps = Math.max(2, Math.round(len / 28));
  const nx = -(y2 - y1) / len;
  const ny = (x2 - x1) / len;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const j = i === 0 || i === steps ? 0 : (rand() - 0.5) * 2.4;
    const px = x1 + (x2 - x1) * t + nx * j;
    const py = y1 + (y2 - y1) * t + ny * j;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadPosters(drawers: Drawer[]): Promise<Array<HTMLImageElement | null>> {
  const out: Array<HTMLImageElement | null> = new Array(drawers.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (next < drawers.length) {
        const i = next++;
        const d = drawers[i];
        // Next 기본 이미지 폭(imageSizes) 중 하나를 써야 한다.
        const w = d.rect.w <= 128 ? 128 : d.rect.w <= 256 ? 256 : 384;
        out[i] = d.posterUrl ? await loadImage(`/_next/image?url=${encodeURIComponent(d.posterUrl)}&w=${w}&q=75`) : null;
      }
    }),
  );
  return out;
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, r: Rect) {
  const s = Math.max(r.w / img.naturalWidth, r.h / img.naturalHeight);
  const sw = r.w / s;
  const sh = r.h / s;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, r.x, r.y, r.w, r.h);
}

/** 작은 서랍 벽의 열 수. 편수가 많으면 열을 늘리고, 그래도 너무 길면 면적 한도에 맞게 더 늘린다. */
function restColumns(count: number, frameW: number, heroH: number): number {
  if (count === 0) return 0;
  let cols = count <= 40 ? 6 : count <= 150 ? 8 : count <= 320 ? 10 : 12;
  while (cols < 20) {
    const cellH = (frameW / cols) * 1.42;
    const height = TOP + BOTTOM + INSET * 2 + heroH + Math.ceil(count / cols) * cellH;
    if (WIDTH * height <= MAX_AREA) break;
    cols++;
  }
  return cols;
}

export async function buildCollage(items: CollageItem[], siteLabel: string, fonts: CollageFonts): Promise<Blob> {
  const n = items.length;
  const rand = mulberry32(hashString(items.map((i) => i.title).join("|")));

  // 내 평점 순위 = 서랍 번호 (1번이 베스트)
  const ranked = [...items]
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.title.localeCompare(b.title, "ko"))
    .map((it, i) => ({ ...it, no: i + 1, weight: WEIGHT[it.score ?? 0] }));

  const heroCount = n <= HERO_MAX ? n : HERO_WHEN_MANY;
  const hero = ranked.slice(0, heroCount);
  const rest = ranked.slice(heroCount);
  // 큰 서랍 순서를 섞어 큰 칸이 한쪽에 몰리지 않게 (어드벤트 박스처럼 번호가 흩어진다)
  for (let i = hero.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [hero[i], hero[j]] = [hero[j], hero[i]];
  }

  const boxW = WIDTH - MARGIN * 2;
  const frameW = boxW - INSET * 2;
  const heroH = n <= 3 ? frameW * 0.95 : n <= HERO_MAX ? frameW * 1.22 : frameW * 1.05;
  const cols = restColumns(rest.length, frameW, heroH);
  const cellW = cols ? frameW / cols : 0;
  const cellH = cellW * 1.42;
  const restRows = cols ? Math.ceil(rest.length / cols) : 0;
  const restH = restRows * cellH;
  const boxH = heroH + restH + INSET * 2;
  const height = Math.round(TOP + boxH + BOTTOM);

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas를 쓸 수 없습니다.");

  ctx.fillStyle = THEME.outer;
  ctx.fillRect(0, 0, WIDTH, height);

  ctx.fillStyle = THEME.line;
  ctx.font = `800 30px ${KR}`;
  ctx.textAlign = "center";
  ctx.fillText("영화방랑자", WIDTH / 2, 78);
  ctx.textAlign = "left";

  const box: Rect = { x: MARGIN, y: TOP, w: boxW, h: boxH };
  const frame: Rect = { x: box.x + INSET, y: box.y + INSET, w: frameW, h: boxH - INSET * 2 };
  ctx.fillStyle = THEME.box;
  ctx.fillRect(box.x, box.y, box.w, box.h);

  // 배치
  const lines: number[][] = [];
  const drawers: Drawer[] = partition(hero, { x: frame.x, y: frame.y, w: frame.w, h: heroH }, rand, lines).map((d) => ({
    ...d,
    small: false,
  }));
  rest.forEach((it, i) => {
    drawers.push({
      ...it,
      small: true,
      rect: { x: frame.x + (i % cols) * cellW, y: frame.y + heroH + Math.floor(i / cols) * cellH, w: cellW, h: cellH },
    });
  });
  const emptyDrawers: Rect[] = [];
  for (let i = rest.length; cols && i < restRows * cols; i++) {
    emptyDrawers.push({ x: frame.x + (i % cols) * cellW, y: frame.y + heroH + Math.floor(i / cols) * cellH, w: cellW, h: cellH });
  }
  if (rest.length) {
    lines.push([frame.x, frame.y + heroH, frame.x + frame.w, frame.y + heroH]);
    for (let r = 1; r < restRows; r++) lines.push([frame.x, frame.y + heroH + r * cellH, frame.x + frame.w, frame.y + heroH + r * cellH]);
    for (let k = 1; k < cols; k++) lines.push([frame.x + k * cellW, frame.y + heroH, frame.x + k * cellW, frame.y + heroH + restH]);
  }

  // 포스터 + 번호/별
  const images = await loadPosters(drawers);
  drawers.forEach((d, i) => {
    const pad = d.small ? 6 : 10;
    const top = d.small ? 4 : 8; // 손잡이 자리
    const r: Rect = { x: d.rect.x + pad, y: d.rect.y + pad + top, w: d.rect.w - pad * 2, h: d.rect.h - pad * 2 - top };
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    const img = images[i];
    if (img) drawCover(ctx, img, r);
    else {
      ctx.fillStyle = "#2e2e2e";
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    const band = Math.min(r.h * 0.45, 220);
    const g = ctx.createLinearGradient(0, r.y + r.h - band, 0, r.y + r.h);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.8)");
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y + r.h - band, r.w, band);
    ctx.restore();

    const numSize = d.small
      ? Math.max(14, Math.min(26, r.w * 0.24))
      : Math.max(30, Math.min(96, Math.min(r.w, r.h) * 0.3));
    const capSize = Math.max(10, Math.min(20, numSize * 0.24));
    const cx = r.x + r.w / 2;
    const baseY = r.y + r.h - (d.small ? 8 : capSize * 1.9 + 8);
    ctx.textAlign = "center";
    ctx.fillStyle = THEME.number;
    ctx.font = `700 ${numSize}px ${fonts.number}, ${KR}`;
    ctx.fillText(String(d.no), cx, baseY);
    if (!d.small) {
      ctx.font = `600 ${capSize}px ${fonts.number}, ${KR}`;
      ctx.fillStyle = d.score ? THEME.star : THEME.muted;
      ctx.fillText(d.score ? "★".repeat(d.score) : "WATCHED", cx, baseY + capSize * 1.6);
    }
    ctx.textAlign = "left";
  });

  // 칸 경계 + 바깥 테두리 (손그림 선)
  ctx.strokeStyle = THEME.line;
  ctx.lineWidth = LINE;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const fx2 = frame.x + frame.w;
  const fy2 = frame.y + frame.h;
  wobblyLine(ctx, frame.x, frame.y, fx2, frame.y, rand);
  wobblyLine(ctx, fx2, frame.y, fx2, fy2, rand);
  wobblyLine(ctx, fx2, fy2, frame.x, fy2, rand);
  wobblyLine(ctx, frame.x, fy2, frame.x, frame.y, rand);
  for (const [x1, y1, x2, y2] of lines) wobblyLine(ctx, x1, y1, x2, y2, rand);

  // 서랍 손잡이 (칸 위쪽 가운데 반원)
  const handles: Array<{ rect: Rect; small: boolean }> = [...drawers, ...emptyDrawers.map((rect) => ({ rect, small: true }))];
  for (const { rect, small } of handles) {
    const pr = small ? Math.max(5, Math.min(9, rect.w * 0.08)) : Math.max(9, Math.min(18, rect.w * 0.07));
    const px = rect.x + rect.w / 2;
    ctx.fillStyle = THEME.box;
    ctx.beginPath();
    ctx.arc(px, rect.y, pr, 0, Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, rect.y, pr, 0, Math.PI);
    ctx.stroke();
  }

  // 빈 서랍과 선 위 반짝이
  ctx.fillStyle = THEME.muted;
  emptyDrawers.forEach((r, i) => {
    if (i % 2 === 0) sparkle(ctx, r.x + r.w / 2, r.y + r.h / 2, Math.min(14, r.w * 0.12));
  });
  ctx.fillStyle = THEME.line;
  const sparkCount = Math.min(6, 2 + Math.floor(lines.length / 6));
  for (let s = 0; s < sparkCount && lines.length; s++) {
    const [x1, y1, x2, y2] = lines[Math.floor(rand() * lines.length)];
    const t = 0.2 + rand() * 0.6;
    sparkle(ctx, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 9 + rand() * 5);
  }

  // 하단 로고 "2026 movie" + 기울인 "box"
  const ty = TOP + boxH + 130;
  const size = 104;
  ctx.font = `400 ${size}px ${fonts.serif}, Georgia, serif`;
  const w1 = ctx.measureText("2026 movie").width;
  ctx.font = `italic 400 ${size}px ${fonts.serif}, Georgia, serif`;
  const w2 = ctx.measureText("box").width;
  const startX = (WIDTH - w1 - w2) / 2;
  ctx.fillStyle = THEME.title;
  ctx.font = `400 ${size}px ${fonts.serif}, Georgia, serif`;
  ctx.fillText("2026 movie", startX, ty);
  ctx.fillStyle = THEME.titleAccent;
  ctx.font = `italic 400 ${size}px ${fonts.serif}, Georgia, serif`;
  ctx.fillText("box", startX + w1, ty);

  const rated = items.filter((i) => i.score);
  const avg = rated.length ? rated.reduce((s, i) => s + (i.score ?? 0), 0) / rated.length : 0;
  ctx.textAlign = "center";
  ctx.fillStyle = THEME.sub;
  ctx.font = `600 28px ${KR}`;
  ctx.fillText(`올해 본 개봉작 ${n}편${rated.length ? ` · 평균 ★ ${avg.toFixed(1)}` : ""}`, WIDTH / 2, ty + 62);
  ctx.fillStyle = THEME.foot;
  ctx.font = `500 22px ${KR}`;
  ctx.fillText(siteLabel, WIDTH / 2, ty + 104);
  ctx.textAlign = "left";

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지 생성 실패"))), "image/jpeg", 0.9),
  );
}

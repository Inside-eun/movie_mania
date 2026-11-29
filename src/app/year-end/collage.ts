/**
 * 연말 결산 "올해 본 영화" 포스터 모음 이미지 (브라우저 canvas).
 *
 * 포스터는 TMDB·한국영상자료원 등 다른 도메인이라 그대로 canvas에 그리면 오염(tainted)되어
 * 저장이 안 된다. 그래서 같은 출처인 Next 이미지 최적화(/_next/image)를 거쳐 불러온다
 * (next.config.js remotePatterns에 등록된 도메인만 가능).
 */
export interface CollageItem {
  title: string;
  posterUrl: string | null;
  /** 1~5, 별점 없이 '봤어요'만 한 영화는 null */
  score: number | null;
}

const WIDTH = 1080;
const PAD = 56;
const GAP = 14;
const HEADER = 250;
const FOOTER = 150;
/** iOS Safari canvas 최대 면적(약 16.7M px) 아래로 유지 */
const MAX_AREA = 16_000_000;

const ORANGE = "#fb923c";
const FONT = `-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;

function pickColumns(count: number): number {
  let cols = count <= 4 ? 2 : count <= 9 ? 3 : count <= 16 ? 4 : count <= 30 ? 5 : count <= 60 ? 6 : 8;
  while (cols < 12) {
    const cell = (WIDTH - PAD * 2 - GAP * (cols - 1)) / cols;
    const rows = Math.ceil(count / cols);
    const height = HEADER + FOOTER + rows * cell * 1.5 + (rows - 1) * GAP;
    if (WIDTH * height <= MAX_AREA) break;
    cols++;
  }
  return cols;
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

async function loadPosters(items: CollageItem[], width: number): Promise<Array<HTMLImageElement | null>> {
  // Next 기본 이미지 폭(imageSizes/deviceSizes) 중 하나를 써야 한다.
  const w = width <= 128 ? 128 : width <= 256 ? 256 : 384;
  const out: Array<HTMLImageElement | null> = new Array(items.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (next < items.length) {
        const i = next++;
        const url = items[i].posterUrl;
        out[i] = url ? await loadImage(`/_next/image?url=${encodeURIComponent(url)}&w=${w}&q=75`) : null;
      }
    }),
  );
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/** 이미지를 칸에 꽉 채워(cover) 그린다. */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

function wrapTitle(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxWidth) {
      lines.push(line);
      line = ch;
      if (lines.length === maxLines) break;
    } else {
      line += ch;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && lines.join("").length < text.length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + "…";
  }
  return lines;
}

export async function buildCollage(items: CollageItem[], siteLabel: string): Promise<Blob> {
  // 별점 높은 순 → 별점 없는 영화
  const sorted = [...items].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const cols = pickColumns(sorted.length);
  const cell = Math.floor((WIDTH - PAD * 2 - GAP * (cols - 1)) / cols);
  const cellH = Math.round(cell * 1.5);
  const rows = Math.ceil(sorted.length / cols);
  const height = HEADER + FOOTER + rows * cellH + (rows - 1) * GAP;

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas를 쓸 수 없습니다.");

  ctx.fillStyle = "#171717";
  ctx.fillRect(0, 0, WIDTH, height);

  // 머리글
  const rated = sorted.filter((i) => i.score);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = ORANGE;
  ctx.font = `700 30px ${FONT}`;
  ctx.fillText("2026년 개봉작 연말정산 · 영화방랑자", PAD, PAD + 34);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 72px ${FONT}`;
  ctx.fillText(`올해 본 개봉작 ${sorted.length}편`, PAD, PAD + 120);
  ctx.fillStyle = "#9ca3af";
  ctx.font = `500 30px ${FONT}`;
  const avg = rated.length ? rated.reduce((s, i) => s + (i.score ?? 0), 0) / rated.length : 0;
  ctx.fillText(rated.length ? `평균 평점 ★ ${avg.toFixed(1)} · 평점 매긴 작품 ${rated.length}편` : "", PAD, PAD + 170);

  const images = await loadPosters(sorted, cell);

  sorted.forEach((item, i) => {
    const x = PAD + (i % cols) * (cell + GAP);
    const y = HEADER + Math.floor(i / cols) * (cellH + GAP);
    const radius = Math.max(6, cell * 0.05);

    ctx.save();
    roundRect(ctx, x, y, cell, cellH, radius);
    ctx.clip();
    const img = images[i];
    if (img) {
      drawCover(ctx, img, x, y, cell, cellH);
    } else {
      // 포스터를 못 불러오면 제목 카드
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(x, y, cell, cellH);
      ctx.fillStyle = "#e5e7eb";
      const size = Math.max(14, Math.round(cell * 0.1));
      ctx.font = `700 ${size}px ${FONT}`;
      ctx.textAlign = "center";
      wrapTitle(ctx, item.title, cell * 0.8, 4).forEach((line, li) => {
        ctx.fillText(line, x + cell / 2, y + cellH * 0.4 + li * size * 1.3);
      });
      ctx.textAlign = "left";
    }

    if (item.score) {
      const band = Math.max(28, cellH * 0.16);
      const grad = ctx.createLinearGradient(0, y + cellH - band * 1.6, 0, y + cellH);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(0,0,0,0.85)");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y + cellH - band * 1.6, cell, band * 1.6);
      const starSize = Math.max(12, Math.min(34, cell * 0.14));
      ctx.font = `700 ${starSize}px ${FONT}`;
      const stars = "★".repeat(item.score);
      const empty = "★".repeat(5 - item.score);
      const sx = x + cell * 0.07;
      const sy = y + cellH - cellH * 0.045;
      ctx.fillStyle = ORANGE;
      ctx.fillText(stars, sx, sy);
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillText(empty, sx + ctx.measureText(stars).width, sy);
    }
    ctx.restore();
  });

  // 바닥글
  ctx.fillStyle = "#6b7280";
  ctx.font = `500 28px ${FONT}`;
  ctx.fillText("영화방랑자 · 서울 예술영화관 상영시간표", PAD, height - PAD - 8);
  ctx.textAlign = "right";
  ctx.fillText(siteLabel, WIDTH - PAD, height - PAD - 8);
  ctx.textAlign = "left";

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지 생성 실패"))), "image/jpeg", 0.9),
  );
}

import { COLS, ROWS } from "./constants";
import type { CellData, GridBox, LabeledPiecePayload, PieceEn, PieceKey } from "./types";

/** Map internal English piece key -> romanized Thai key sent to backend */
const PIECE_EN_TO_KEY: Record<PieceEn, PieceKey> = {
  king: "khun",
  queen: "met",
  bishop: "khon",
  knight: "ma",
  rook: "rua",
  pawn: "bia",
  promoted_pawn: "bia_up",
  empty: "empty",
};

/** Create a fresh 8x8 grid of 64 empty cells */
export function createEmpty64Cells(): CellData[] {
  const cells: CellData[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      cells.push({
        row: r,
        col: c,
        coord: `${COLS[c]}${ROWS[r]}`,
        side: "none",
        piece: "ว่าง",
        pieceEn: "empty",
      });
    }
  }
  return cells;
}

/** "mm:ss" / "hh:mm:ss" / raw seconds -> seconds */
export function parseTimeToSeconds(input: string): number {
  const trimmed = input.trim();
  if (!trimmed) return 0;
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);

  const parts = trimmed.split(":").map((n) => parseInt(n, 10) || 0);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

/** seconds -> "mm:ss" (or "h:mm:ss" if >= 1 hour) */
export function formatSeconds(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function extractYoutubeId(url: string): string {
  const match = url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : "";
}

/** Build a youtu.be link with a ?t= timestamp */
export function buildYoutubeTimestampUrl(url: string, seconds: number): string {
  const id = extractYoutubeId(url);
  if (!id) return url.trim();
  return `https://youtu.be/${id}?t=${Math.max(0, Math.floor(seconds))}`;
}

/**
 * Parse a full YouTube URL that may already contain a timestamp.
 * Supports:
 *   - https://youtu.be/g52IEA7Bmo0?t=621
 *   - https://youtu.be/g52IEA7Bmo0?t=10m21s
 *   - https://www.youtube.com/watch?v=g52IEA7Bmo0&t=621s
 *   - https://www.youtube.com/watch?v=g52IEA7Bmo0&t=10m21s
 *   - https://youtu.be/g52IEA7Bmo0 (ไม่มี t)
 *
 * Returns the bare "canonical" URL (without timestamp), the extracted seconds
 * (0 if none), and a ready-to-use timestamped link.
 */
export function parseYoutubeUrl(rawUrl: string): {
  videoId: string;
  cleanUrl: string;
  seconds: number;
  timestampUrl: string;
} {
  const url = rawUrl.trim();
  const videoId = extractYoutubeId(url);
  const cleanUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : url;

  // Grab the t= / start= value (e.g. "621", "621s", "10m21s", "1h2m3s")
  let seconds = 0;
  const timeMatch = url.match(/[?&#](?:t|start)=([0-9hms]+)/i);
  if (timeMatch) {
    seconds = parseTimeParam(timeMatch[1]);
  }
  // Also handle short youtu.be?t=621s form where value includes trailing 's'
  const timestampUrl = videoId
    ? `https://youtu.be/${videoId}?t=${Math.max(0, Math.floor(seconds))}`
    : url;

  return { videoId, cleanUrl, seconds, timestampUrl };
}

/** Parse a YouTube time parameter like "621", "621s", "10m21s", "1h2m3s" -> seconds */
function parseTimeParam(value: string): number {
  const v = value.trim().toLowerCase();
  if (/^\d+$/.test(v)) return parseInt(v, 10); // pure seconds

  // h/m/s components, e.g. 1h2m3s, 10m21s, 45s
  const hMatch = v.match(/(\d+)h/);
  const mMatch = v.match(/(\d+)m/);
  const sMatch = v.match(/(\d+)s/);
  const h = hMatch ? parseInt(hMatch[1], 10) : 0;
  const m = mMatch ? parseInt(mMatch[1], 10) : 0;
  const s = sMatch ? parseInt(sMatch[1], 10) : 0;
  if (h || m || s) return h * 3600 + m * 60 + s;

  // fallback: leading digits
  const lead = v.match(/^\d+/);
  return lead ? parseInt(lead[0], 10) : 0;
}

/**
 * Crop the board region (gridBox) into 64 individual 96x96 cell images.
 *
 * The image is displayed with CSS `object-contain` inside a stage, so the
 * visible image is letterboxed (centered with black margins). `gridBox` is
 * expressed in CSS px relative to the STAGE, while the image is centered
 * inside it. We therefore subtract the image's offset (renderedRect) and scale
 * from displayed CSS px to the image's NATURAL pixel space.
 *
 * @param img     the loaded <img> element
 * @param gridBox board region in CSS px relative to the stage container
 * @param baseCells the 64 cells to receive croppedImage data URLs
 * @param renderedRect offset + displayed size of the contained image within the stage
 */
export async function crop64Cells(
  img: HTMLImageElement,
  gridBox: GridBox,
  baseCells: CellData[],
  renderedRect: { offsetX: number; offsetY: number; width: number; height: number }
): Promise<CellData[]> {
  // Ensure the image is decoded & has natural dimensions
  if (!img.complete || img.naturalWidth === 0) {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("image load failed"));
    });
  }

  // Scale factor from displayed (CSS) px -> natural pixels
  const scaleX = img.naturalWidth / renderedRect.width;
  const scaleY = img.naturalHeight / renderedRect.height;

  // Convert stage-relative gridBox into image-natural coordinates
  const boardLeft = (gridBox.x - renderedRect.offsetX) * scaleX;
  const boardTop = (gridBox.y - renderedRect.offsetY) * scaleY;
  const cellW = (gridBox.width / 8) * scaleX;
  const cellH = (gridBox.height / 8) * scaleY;

  return baseCells.map((cell) => {
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(
        img,
        boardLeft + cell.col * cellW,
        boardTop + cell.row * cellH,
        cellW,
        cellH,
        0,
        0,
        96,
        96
      );
    }
    return { ...cell, croppedImage: canvas.toDataURL("image/png") };
  });
}

/** Convert marked cells into the exact payload shape GAS expects */
export function toLabeledPieces(cells: CellData[]): LabeledPiecePayload[] {
  return cells
    .filter((c) => c.piece !== "ว่าง" && c.side !== "none")
    .map((c) => {
      const key = PIECE_EN_TO_KEY[c.pieceEn] ?? "empty";
      return {
        coord: c.coord,
        side: c.side as "white" | "red",
        piece_th: c.piece,
        piece_en: key,
        class_name: `${c.side}_${key}`,
      };
    });
}

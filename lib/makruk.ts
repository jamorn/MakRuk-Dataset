import { COLS, ROWS } from "./constants";
import type { CellData, GridBox, LabeledPiecePayload } from "./types";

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

function extractYoutubeId(url: string): string {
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
 * Crop the board region (gridBox) into 64 individual 96x96 cell images.
 *
 * IMPORTANT: `gridBox` is expressed in *rendered CSS pixels* relative to the
 * displayed image element. We must scale from CSS px to the image's *natural*
 * pixel space (naturalWidth / clientWidth). This fixes the original bug where
 * stage bounds and gridBox were mixed inconsistently.
 *
 * @param img    the loaded <img> element showing the captured frame
 * @param gridBox board region in CSS px relative to the image element
 * @param baseCells the 64 cells to receive croppedImage data URLs
 */
export async function crop64Cells(
  img: HTMLImageElement,
  gridBox: GridBox,
  baseCells: CellData[]
): Promise<CellData[]> {
  // Ensure the image is decoded & has layout
  if (!img.complete || img.naturalWidth === 0) {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("image load failed"));
    });
  }

  const displayedW = img.clientWidth;
  const displayedH = img.clientHeight;
  const scaleX = img.naturalWidth / displayedW;
  const scaleY = img.naturalHeight / displayedH;

  const boardLeft = gridBox.x * scaleX;
  const boardTop = gridBox.y * scaleY;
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
    .map((c) => ({
      coord: c.coord,
      side: c.side as "white" | "red",
      piece_th: c.piece,
      piece_en: c.pieceEn,
      class_name: `${c.side}_${c.pieceEn}`,
    }));
}

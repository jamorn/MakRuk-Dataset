import type { PieceOption } from "./types";

export const COLS = ["ก", "ข", "ค", "ง", "จ", "ฉ", "ช", "ญ"] as const;
export const ROWS = ["8", "7", "6", "5", "4", "3", "2", "1"] as const;

/**
 * GAS Web App URL อ่านจาก environment variable เท่านั้น (ไม่ hardcode)
 *
 * - ตั้งค่าใน `.env.local` (ตอน dev) และใน Vercel → Settings → Environment Variables (ตอน deploy)
 * - ต้องขึ้นต้นด้วย `NEXT_PUBLIC_` เพราะถูกใช้ใน client component (MakrukLabeler)
 *   Next.js จะ inline ค่านี้เข้า bundle ตอน build
 * - ถ้าเป็นค่าว่าง/ไม่ได้ตั้ง -> จะได้ "" และ submitBatch() จะ throw error ที่อ่านง่าย
 */
export const GAS_API_URL: string = process.env.NEXT_PUBLIC_GAS_API_URL ?? "";

const WHITE_BUTTON = "bg-sky-100 text-sky-950 border-sky-400";
const RED_BUTTON = "bg-rose-100 text-rose-950 border-rose-400";
const WHITE_MARK = "bg-sky-500/45 border-sky-300 text-white";
const RED_MARK = "bg-rose-600/50 border-rose-300 text-white";

/**
 * Build the 15 piece options (1 empty + 7 white + 7 red).
 * Kept as a factory so we can generate them without repeating code.
 */
function buildPieceOptions(): PieceOption[] {
  const whitePieces: { th: PieceOption["piece"]; en: PieceOption["pieceEn"] }[] = [
    { th: "ขุน", en: "king" },
    { th: "เม็ด", en: "queen" },
    { th: "โคน", en: "bishop" },
    { th: "ม้า", en: "knight" },
    { th: "เรือ", en: "rook" },
    { th: "เบี้ย", en: "pawn" },
    { th: "เบี้ยหงาย", en: "promoted_pawn" },
  ];

  const options: PieceOption[] = [
    {
      label: "ล้างเป็นว่าง (ไม่ระบุ)",
      side: "none",
      piece: "ว่าง",
      pieceEn: "empty",
      buttonClass: "bg-slate-800 text-slate-200 border-slate-600",
      markClass: "",
    },
  ];

  for (const p of whitePieces) {
    options.push({
      label: `${p.th} (ขาว)`,
      side: "white",
      piece: p.th,
      pieceEn: p.en,
      buttonClass: WHITE_BUTTON,
      markClass: WHITE_MARK,
    });
  }
  for (const p of whitePieces) {
    options.push({
      label: `${p.th} (แดง)`,
      side: "red",
      piece: p.th,
      pieceEn: p.en,
      buttonClass: RED_BUTTON,
      markClass: RED_MARK,
    });
  }

  return options;
}

export const PIECE_OPTIONS: PieceOption[] = buildPieceOptions();

/** Default brush = "ขุน (ขาว)" (index 1) */
export const DEFAULT_BRUSH: PieceOption = PIECE_OPTIONS[1];

/**
 * Standard starting inventory per side (Thai chess). Promoted pawns are a
 * transformation of pawns, so we allow up to 8 of them on board.
 */
export const PIECE_COUNTS: Record<string, number> = {
  king: 1,
  queen: 1,
  bishop: 2,
  knight: 2,
  rook: 2,
  pawn: 8,
  promoted_pawn: 8,
};

/** Tray piece descriptors in display order (side-agnostic) */
export const TRAY_PIECES: {
  piece: PieceOption["piece"];
  pieceEn: PieceOption["pieceEn"];
}[] = [
  { piece: "ขุน", pieceEn: "king" },
  { piece: "เม็ด", pieceEn: "queen" },
  { piece: "โคน", pieceEn: "bishop" },
  { piece: "ม้า", pieceEn: "knight" },
  { piece: "เรือ", pieceEn: "rook" },
  { piece: "เบี้ย", pieceEn: "pawn" },
  { piece: "เบี้ยหงาย", pieceEn: "promoted_pawn" },
];

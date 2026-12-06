// ==== Core domain types for Makruk (Thai chess) dataset labeler ====

export type Side = "white" | "red" | "none";

export type PieceType =
  | "ขุน"
  | "เม็ด"
  | "โคน"
  | "ม้า"
  | "เรือ"
  | "เบี้ย"
  | "เบี้ยหงาย"
  | "ว่าง";

/** English key used internally (tray / colour logic). NOT sent to backend. */
export type PieceEn =
  | "king"
  | "queen"
  | "bishop"
  | "knight"
  | "rook"
  | "pawn"
  | "promoted_pawn"
  | "empty";

/** Romanized Thai piece key sent to the GAS backend / ML pipeline */
export type PieceKey =
  | "khun" // ขุน (king)
  | "met" // เม็ด (queen)
  | "khon" // โคน (bishop)
  | "ma" // ม้า (knight)
  | "rua" // เรือ (rook)
  | "bia" // เบี้ย (pawn)
  | "bia_up" // เบี้ยหงาย (promoted pawn)
  | "empty";

export interface CellData {
  row: number;
  col: number;
  coord: string;
  side: Side;
  piece: PieceType;
  pieceEn: PieceEn;
  /** data URL of the cropped 96x96 cell image */
  croppedImage?: string;
}

export interface PieceOption {
  label: string;
  side: Side;
  piece: PieceType;
  pieceEn: PieceEn;
  buttonClass: string;
  markClass: string;
}

export interface GridBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** GridBox as sent to backend, with the stage dimensions it was measured in */
export interface GridBoxPayload extends GridBox {
  stage_width: number;
  stage_height: number;
}

/** A labeled piece row exactly as the GAS backend expects it */
export interface LabeledPiecePayload {
  coord: string;
  side: Exclude<Side, "none">;
  piece_th: PieceType;
  piece_en: PieceKey;
  class_name: string; // e.g. "white_khun"
}

/** Payload sent to GAS doPost */
export interface BatchPayload {
  frame_id: string;
  batch_id: string;
  source_name: string;
  youtube_url: string;
  video_time_sec: number;
  stop_time_formatted: string;
  youtube_link_time: string;
  grid_box_64: GridBoxPayload;
  capture_image: {
    base64: string; // full data URL
    mime_type: string;
    width: number;
    height: number;
  };
  labeled_pieces: LabeledPiecePayload[];
  unlabeled_as_empty_rule?: string;
  /** เมื่อ true = อัปเดต dataset เดิม (ใช้ dataset_batch ระบุ) แทนการสร้างใหม่ */
  edit?: boolean;
  /** ลำดับ dataset (1, 2, 3, ...) — ใช้ระบุตอน edit */
  dataset_batch?: number | string;
}

/** One dataset entry returned by GAS doGet */
export interface DatasetItem {
  dataset: number | string;
  capture_image_url: string;
  youtube_link_time: string;
  grid_box_64: GridBoxPayload;
  labeled_pieces: LabeledPiecePayload[];
  /** batch_id / frame_id (optional — helps trace back) */
  batch_id?: string;
  frame_id?: string;
}

export interface GasResponse {
  status: "success" | "error";
  message?: string;
  batch_id?: string;
  frame_id?: string;
  folder_name?: string;
  capture_drive_file_id?: string;
  capture_image_url?: string;
  labeled_count?: number;
  /** Non-fatal warning, e.g. Drive permission/share issue */
  drive_warning?: string;
  savedCount?: number;
}

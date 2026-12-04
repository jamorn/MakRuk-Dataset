"use client";

import type { CellData } from "@/lib/types";

interface PreviewModalProps {
  open: boolean;
  cells: CellData[];
  markedCount: number;
  emptyCount: number;
  stopTimeInput: string;
  generatedYtLink: string;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
}

export default function PreviewModal({
  open,
  cells,
  markedCount,
  emptyCount,
  stopTimeInput,
  generatedYtLink,
  isSubmitting,
  onClose,
  onSubmit,
}: PreviewModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col">
        <div className="p-4 border-b border-slate-800 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-emerald-400">
              ตรวจสอบผล 64 ช่องก่อน Submit
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              ระบุตัวหมากแล้ว <strong className="text-white">{markedCount}</strong> ช่อง | ว่าง (ไม่ได้ระบุ){" "}
              <strong className="text-white">{emptyCount}</strong> ช่อง | เวลาหยุด:{" "}
              <strong className="text-emerald-300">{stopTimeInput || "00:00"}</strong>
            </p>
            <p className="text-[11px] text-slate-500 truncate max-w-2xl">{generatedYtLink}</p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white text-xl px-2 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-4 overflow-y-auto grid grid-cols-8 gap-2 bg-slate-950/60">
          {cells.map((cell) => {
            const isMarked = cell.piece !== "ว่าง";
            return (
              <div
                key={cell.coord}
                className={`p-1.5 rounded-lg border flex flex-col items-center ${
                  !isMarked
                    ? "border-slate-800 bg-slate-900/50 opacity-55"
                    : cell.side === "white"
                    ? "border-sky-400 bg-sky-950/40"
                    : "border-rose-500 bg-rose-950/40"
                }`}
              >
                <span className="text-[10px] font-mono text-slate-400 mb-1">{cell.coord}</span>
                {cell.croppedImage && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cell.croppedImage}
                    alt={cell.coord}
                    className="w-12 h-12 object-cover rounded border border-slate-700 mb-1"
                  />
                )}
                <span className="text-[10px] font-bold text-center leading-tight">
                  {isMarked
                    ? `${cell.piece} (${cell.side === "white" ? "ขาว" : "แดง"})`
                    : "ว่าง"}
                </span>
              </div>
            );
          })}
        </div>

        <div className="p-4 border-t border-slate-800 flex justify-end gap-3">
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-sm cursor-pointer"
          >
            กลับไปแก้ไข
          </button>
          <button
            onClick={onSubmit}
            disabled={isSubmitting}
            className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-600 text-slate-950 font-bold rounded-xl text-sm cursor-pointer"
          >
            {isSubmitting ? "กำลังส่งข้อมูล..." : "Submit ข้อมูล"}
          </button>
        </div>
      </div>
    </div>
  );
}

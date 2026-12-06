"use client";

import React, { useCallback, useMemo, useState } from "react";
import type { CellData } from "@/lib/types";
import { toLabeledPieces } from "@/lib/makruk";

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

// จำนวนขุนทั้งหมดบนกระดานควรเป็น 2 ตัวเสมอ (ขาว 1 + แดง 1)
const EXPECTED_KINGS = 2;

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
  const [copied, setCopied] = useState(false);
  const [showJson, setShowJson] = useState(false);

  // JSON ของการวางตำแหน่งหมาก — ใช้ toLabeledPieces() ให้ตรงกับ payload ที่ส่ง backend
  const piecesJson = useMemo(
    () => JSON.stringify(toLabeledPieces(cells), null, 2),
    [cells]
  );

  // นับขุน (king) ทั้งหมดที่วางไว้
  const kingCount = useMemo(
    () => cells.filter((c) => c.pieceEn === "king" && c.side !== "none").length,
    [cells]
  );
  const kingsIncomplete = kingCount < EXPECTED_KINGS;

  const copyJson = useCallback(async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(piecesJson);
      } else {
        throw new Error("no clipboard");
      }
    } catch {
      // Fallback: hidden textarea + execCommand
      const ta = document.createElement("textarea");
      ta.value = piecesJson;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }, [piecesJson]);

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

        {/* คำเตือน: จำนวนขุนไม่ครบ (ปกติต้องมี 2 ตัว: ขาว 1 + แดง 1) */}
        {kingsIncomplete && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-amber-950/70 border border-amber-600 text-amber-200 text-xs flex items-start gap-2">
            <span className="text-base leading-none">⚠️</span>
            <span>
              พบขุนเพียง <strong>{kingCount}</strong> ตัว (ปกติกระดานต้องมี{" "}
              <strong>{EXPECTED_KINGS}</strong> ตัว: ขาว 1 + แดง 1) —{" "}
              <strong>อาจลืมเลือกขุน</strong> ตรวจสอบอีกครั้งก่อน Submit
            </span>
          </div>
        )}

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

        {/* JSON ของการวางตำแหน่งหมาก */}
        <div className="px-4 py-3 border-t border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowJson((v) => !v)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-medium cursor-pointer"
            >
              {showJson ? "▾ ซ่อน JSON ตำแหน่งหมาก" : "▸ แสดง JSON ตำแหน่งหมาก"}
            </button>
            <button
              onClick={copyJson}
              className="px-3 py-1.5 bg-fuchsia-600 hover:bg-fuchsia-500 rounded-lg text-xs font-medium cursor-pointer"
            >
              {copied ? "✅ คัดลอกแล้ว" : "📋 คัดลอก JSON"}
            </button>
            <span className="text-[11px] text-slate-500">
              {toLabeledPieces(cells).length} ชิ้น
            </span>
            <span
              className={`text-[11px] ${kingsIncomplete ? "text-amber-400" : "text-slate-500"}`}
            >
              · ขุน {kingCount}/{EXPECTED_KINGS}
            </span>
          </div>
          {showJson && (
            <pre className="max-h-48 overflow-auto rounded-lg bg-slate-950 border border-slate-800 p-3 text-[11px] font-mono text-emerald-300 whitespace-pre">
              {piecesJson}
            </pre>
          )}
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

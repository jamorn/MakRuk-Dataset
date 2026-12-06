"use client";

import { PIECE_COUNTS, TRAY_PIECES } from "@/lib/constants";
import type { CellData, PieceEn, Side } from "@/lib/types";

interface PieceTrayProps {
  cells: CellData[];
  onDragStart: (side: Side, pieceEn: PieceEn) => void;
  onDragEnd: () => void;
}
function countPlaced(cells: CellData[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const c of cells) {
    if (c.piece === "ว่าง" || c.side === "none") continue;
    const key = `${c.side}:${c.pieceEn}`;
    map[key] = (map[key] ?? 0) + 1;
  }
  return map;
}

export default function PieceTray({ cells, onDragStart, onDragEnd }: PieceTrayProps) {
  const placed = countPlaced(cells);

  const renderRow = (side: Side, title: string, accent: string, bg: string) => (
    <div className={`rounded-xl ${bg} border p-2`}>
      <div className={`text-[11px] font-bold mb-1.5 ${accent}`}>{title}</div>
      <div className="flex flex-wrap gap-1.5">
        {TRAY_PIECES.map((p) => {
          const total = PIECE_COUNTS[p.pieceEn] ?? 0;
          const used = placed[`${side}:${p.pieceEn}`] ?? 0;
          const remaining = total - used;
          const disabled = remaining <= 0;
          const pieceColor =
            side === "white"
              ? "bg-white text-slate-900 border-sky-500 ring-1 ring-sky-400"
              : "bg-rose-600 text-white border-rose-300 ring-1 ring-rose-300";
          return (
            <div
              key={`${side}-${p.pieceEn}`}
              draggable={!disabled}
              onDragStart={(e) => {
                if (disabled) {
                  e.preventDefault();
                  return;
                }
                e.dataTransfer.effectAllowed = "copyMove";
                e.dataTransfer.setData("text/plain", `${side}:${p.pieceEn}`);
                onDragStart(side, p.pieceEn);
              }}
              onDragEnd={onDragEnd}
              className={`select-none px-1.5 py-1 rounded-lg border text-[11px] font-semibold text-center leading-tight ${
                disabled
                  ? "bg-slate-800 text-slate-600 border-slate-700 cursor-not-allowed"
                  : `${pieceColor} cursor-grab active:cursor-grabbing`
              }`}
              title={`${p.piece} (${side === "white" ? "ขาว" : "แดง"}) เหลือ ${remaining}/${total}`}
            >
              <div>{p.piece}</div>
              <div className="text-[9px] opacity-80">
                {remaining}/{total}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-3 mb-4">
      <div className="text-xs text-slate-400 mb-2">
        ลากตัวหมากจากกองกลางไปวางในช่อง — ช่องที่มีตัวอยู่แล้วต้องเป็น{" "}
        <strong className="text-emerald-400">สีเดียวกัน</strong> จึงแทนที่ได้ (ตัวเก่ากลับกอง)
        • ดับเบิลคลิกช่องเพื่อคืนตัวหมากเข้ากอง
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {renderRow("white", "♔ กองขาว", "text-sky-300", "bg-sky-950/40 border-sky-800/50")}
        {renderRow("red", "♚ กองแดง", "text-rose-300", "bg-rose-950/40 border-rose-800/50")}
      </div>
    </div>
  );
}

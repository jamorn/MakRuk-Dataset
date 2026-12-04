"use client";

import { PIECE_OPTIONS } from "@/lib/constants";
import type { PieceOption } from "@/lib/types";

interface BrushBarProps {
  activeBrush: PieceOption;
  onSelect: (opt: PieceOption) => void;
  markedCount: number;
  emptyCount: number;
}

export default function BrushBar({
  activeBrush,
  onSelect,
  markedCount,
  emptyCount,
}: BrushBarProps) {
  return (
    <div className="max-w-6xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-3 mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <span className="text-xs text-slate-400">
          ระบุตัวหมากแล้ว{" "}
          <strong className="text-emerald-400">{markedCount}</strong> ช่อง | ว่าง (ไม่ได้ระบุ){" "}
          <strong className="text-slate-300">{emptyCount}</strong> ช่อง / รวม 64 ช่อง
        </span>
        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded-sm bg-sky-500/60 border border-sky-300 inline-block" />
            Mark ฝ่ายขาว
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded-sm bg-rose-600/60 border border-rose-300 inline-block" />
            Mark ฝ่ายแดง
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {PIECE_OPTIONS.map((opt) => {
          const active = activeBrush.label === opt.label;
          return (
            <button
              key={opt.label}
              onClick={() => onSelect(opt)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                opt.buttonClass
              } ${active ? "ring-2 ring-emerald-400 scale-105" : "opacity-85 hover:opacity-100"}`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

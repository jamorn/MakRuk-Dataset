"use client";

import { PIECE_OPTIONS } from "@/lib/constants";
import type { CellData } from "@/lib/types";

interface CellGridProps {
  cells: CellData[];
  onCellClick: (index: number) => void;
  onCellRightClick: (e: React.MouseEvent, index: number) => void;
}

function getCellStyle(cell: CellData): string {
  if (cell.piece === "ว่าง") {
    return "border-emerald-400/50 hover:bg-emerald-400/15 text-emerald-200/50";
  }
  const found = PIECE_OPTIONS.find((o) => o.side === cell.side && o.piece === cell.piece);
  return found?.markClass || "bg-emerald-500/45 border-emerald-300 text-white";
}

export default function CellGrid({ cells, onCellClick, onCellRightClick }: CellGridProps) {
  return (
    <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
      {cells.map((cell, idx) => {
        const isMarked = cell.piece !== "ว่าง";
        return (
          <div
            key={cell.coord}
            onClick={() => onCellClick(idx)}
            onContextMenu={(e) => onCellRightClick(e, idx)}
            className={`relative flex flex-col items-center justify-center cursor-pointer border transition ${getCellStyle(
              cell
            )}`}
          >
            <span className="absolute top-0.5 left-1 text-[9px] font-mono opacity-75">
              {cell.coord}
            </span>
            {isMarked && (
              <span className="px-1.5 py-0.5 rounded bg-slate-950/85 text-[10px] font-bold shadow text-center leading-tight">
                {cell.piece}
                <br />
                <span className="text-[9px] font-normal">
                  {cell.side === "white" ? "ขาว" : "แดง"}
                </span>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

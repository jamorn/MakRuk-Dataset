"use client";

import { PIECE_OPTIONS } from "@/lib/constants";
import type { CellData } from "@/lib/types";

interface CellGridProps {
  cells: CellData[];
  onCellDoubleClick: (index: number) => void;
  /** Called on drop with the parsed "side:pieceEn" data string */
  onDropPiece: (index: number, data: string) => void;
  /** Called during dragenter to know which cell is targeted */
  onDragEnterCell: (index: number) => void;
  /** Called during dragleave */
  onDragLeaveCell: (index: number) => void;
  /** Index currently hovered while dragging (for highlight), or null */
  hoveredIndex: number | null;
  /** Whether the hovered cell accepts the dragged piece (green) or not (red) */
  hoveredValid: boolean;
}

function getCellStyle(cell: CellData): string {
  if (cell.piece === "ว่าง") {
    // Unmarked cell: transparent so the photo shows through.
    return "bg-transparent";
  }
  const found = PIECE_OPTIONS.find((o) => o.side === cell.side && o.piece === cell.piece);
  return found?.markClass || "bg-emerald-500/45 text-white";
}

export default function CellGrid({
  cells,
  onCellDoubleClick,
  onDropPiece,
  onDragEnterCell,
  onDragLeaveCell,
  hoveredIndex,
  hoveredValid,
}: CellGridProps) {
  return (
    <div className="relative w-full h-full">
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {cells.map((cell, idx) => {
          const isMarked = cell.piece !== "ว่าง" && cell.side !== "none";
          const isHovered = hoveredIndex === idx;
          // Highlight = translucent fill only. It never touches the grid lines
          // because those are drawn by the overlay layer ON TOP (see below).
          const highlight = isHovered
            ? hoveredValid
              ? "bg-emerald-400/55"
              : "bg-rose-500/55"
            : "";
          return (
            <div
              key={cell.coord}
              data-cell-index={idx}
              onDoubleClick={() => onCellDoubleClick(idx)}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }}
              onDragEnter={() => onDragEnterCell(idx)}
              onDragLeave={() => onDragLeaveCell(idx)}
              onDrop={(e) => {
                e.preventDefault();
                const data = e.dataTransfer.getData("text/plain") || "";
                onDropPiece(idx, data);
              }}
              className={`relative flex flex-col items-center justify-center transition ${getCellStyle(
                cell
              )} ${highlight}`}
            >
              <span className="absolute top-0.5 left-1 text-[9px] font-mono font-bold text-white [text-shadow:0_0_2px_#000,0_1px_2px_#000]">
                {cell.coord}
              </span>
              {isMarked && (
                <span
                  className={`px-1 py-0.5 rounded text-[10px] font-bold shadow text-center leading-tight pointer-events-none ${
                    cell.side === "white"
                      ? "bg-sky-100 text-sky-950 ring-1 ring-sky-400"
                      : "bg-rose-600 text-white ring-1 ring-rose-300"
                  }`}
                >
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

      {/*
        Grid-line overlay: drawn on TOP of the cells with pointer-events-none,
        so a highlighted cell's fill can never cover a line. Uses a white line
        plus a dark shadow for contrast on any board colour.
      */}
      <div
        className="pointer-events-none absolute inset-0 z-20"
        style={{
          backgroundImage: [
            "linear-gradient(to right, rgba(255,255,255,0.9) 1px, transparent 1px)",
            "linear-gradient(to bottom, rgba(255,255,255,0.9) 1px, transparent 1px)",
            "linear-gradient(to right, rgba(0,0,0,0.55) 2px, transparent 2px)",
            "linear-gradient(to bottom, rgba(0,0,0,0.55) 2px, transparent 2px)",
          ].join(","),
          backgroundSize: [
            "12.5% 100%",
            "100% 12.5%",
            "12.5% 100%",
            "100% 12.5%",
          ].join(","),
          backgroundPosition: [
            "0 0",
            "0 0",
            "1px 0",
            "0 1px",
          ].join(","),
        }}
      />
    </div>
  );
}

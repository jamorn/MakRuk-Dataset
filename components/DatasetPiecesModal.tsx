"use client";

import React, { useCallback, useMemo, useState } from "react";
import { COLS, ROWS } from "@/lib/constants";
import { driveThumbUrl } from "@/lib/gas";
import type { DatasetItem, LabeledPiecePayload } from "@/lib/types";

interface DatasetPiecesModalProps {
  item: DatasetItem;
  onClose: () => void;
}

// Canonical board order: ROWS (8..1) x COLS (ก..ญ) -> 64 cells
const BOARD_ORDER: string[] = ROWS.flatMap((r) => COLS.map((c) => `${c}${r}`));

/** Sort labeled pieces by board order so the sheet mirrors the board. */
function sortByBoard(pieces: LabeledPiecePayload[]): LabeledPiecePayload[] {
  const order = new Map(BOARD_ORDER.map((coord, i) => [coord, i]));
  return [...pieces].sort(
    (a, b) => (order.get(a.coord) ?? 999) - (order.get(b.coord) ?? 999)
  );
}

export default function DatasetPiecesModal({ item, onClose }: DatasetPiecesModalProps) {
  const [copied, setCopied] = useState<"tsv" | "json" | null>(null);

  const pieces = useMemo(
    () => sortByBoard(item.labeled_pieces ?? []),
    [item.labeled_pieces]
  );

  // "ds+coord" key used for each sheet cell, e.g. "ds1_ก8"
  const cellKey = useCallback(
    (coord: string) => `ds${item.dataset}_${coord}`,
    [item.dataset]
  );

  // TSV: coord<TAB>key<TAB>side<TAB>piece_en<TAB>class  (paste straight into a sheet)
  const tsv = useMemo(() => {
    const header = ["coord", "cell_key", "side", "piece_en", "class_name"].join("\t");
    const rows = pieces.map((p) =>
      [p.coord, cellKey(p.coord), p.side, p.piece_en, p.class_name].join("\t")
    );
    return [header, ...rows].join("\n");
  }, [pieces, cellKey]);

  // JSON: { "ds+coord": "class_name" } handy for training scripts
  const json = useMemo(() => {
    const map: Record<string, string> = {};
    pieces.forEach((p) => {
      map[cellKey(p.coord)] = p.class_name;
    });
    return JSON.stringify(map, null, 2);
  }, [pieces, cellKey]);

  const copy = useCallback(async (text: string, kind: "tsv" | "json") => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for browsers without clipboard API / insecure context
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 1500);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={driveThumbUrl(item.capture_image_url, 128)}
              alt={`dataset ${item.dataset}`}
              className="w-14 h-14 rounded-lg object-cover bg-black"
            />
            <div>
              <h2 className="text-base font-bold text-emerald-400">
                ตารางช่อง — Dataset {String(item.dataset)}
              </h2>
              <p className="text-xs text-slate-400">
                {pieces.length} ช่อง · sheet key ={" "}
                <code className="text-fuchsia-300">ds{String(item.dataset)}_&lt;coord&gt;</code>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="px-2 py-1 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm font-bold cursor-pointer"
            aria-label="ปิด"
          >
            ✕
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-slate-800">
          <button
            onClick={() => copy(tsv, "tsv")}
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-sm font-medium cursor-pointer"
          >
            {copied === "tsv" ? "✅ คัดลอกแล้ว" : "📋 คัดลอกตาราง (TSV → Sheet)"}
          </button>
          <button
            onClick={() => copy(json, "json")}
            className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-medium cursor-pointer"
          >
            {copied === "json" ? "✅ คัดลอกแล้ว" : "📋 คัดลอก JSON"}
          </button>
        </div>

        {/* Table */}
        <div className="overflow-auto p-4">
          {pieces.length === 0 ? (
            <div className="text-sm text-slate-400 text-center py-8">
              ยังไม่มีช่องที่ระบุตัวหมาก
            </div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="text-slate-400 text-left">
                  <th className="px-2 py-1.5 border-b border-slate-700">#</th>
                  <th className="px-2 py-1.5 border-b border-slate-700">coord</th>
                  <th className="px-2 py-1.5 border-b border-slate-700">sheet key (ds+coord)</th>
                  <th className="px-2 py-1.5 border-b border-slate-700">side</th>
                  <th className="px-2 py-1.5 border-b border-slate-700">piece</th>
                  <th className="px-2 py-1.5 border-b border-slate-700">class_name</th>
                </tr>
              </thead>
              <tbody>
                {pieces.map((p, i) => (
                  <tr key={`${p.coord}-${i}`} className="hover:bg-slate-800/60">
                    <td className="px-2 py-1 text-slate-500">{i + 1}</td>
                    <td className="px-2 py-1 font-mono">{p.coord}</td>
                    <td className="px-2 py-1 font-mono text-fuchsia-300">{cellKey(p.coord)}</td>
                    <td className="px-2 py-1">
                      <span className={p.side === "white" ? "text-sky-300" : "text-rose-300"}>
                        {p.side === "white" ? "ขาว" : "แดง"}
                      </span>
                    </td>
                    <td className="px-2 py-1">{p.piece_th}</td>
                    <td className="px-2 py-1 font-mono text-emerald-300">{p.class_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import { GAS_API_URL } from "@/lib/constants";
import { driveThumbUrl, fetchDatasetsCached } from "@/lib/gas";
import type { DatasetItem } from "@/lib/types";
import DatasetPiecesModal from "@/components/DatasetPiecesModal";

interface DatasetManagerProps {
  onEdit: (item: DatasetItem) => void;
  onBack: () => void;
}

export default function DatasetManager({ onEdit, onBack }: DatasetManagerProps) {
  const [items, setItems] = useState<DatasetItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // dataset ที่กำลังเปิดดูตารางช่อง (null = ปิด modal)
  const [piecesItem, setPiecesItem] = useState<DatasetItem | null>(null);

  const load = useCallback(async (opts: { force?: boolean } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDatasetsCached(GAS_API_URL, opts);
      const sorted = [...data].sort((a, b) => Number(a.dataset) - Number(b.dataset));
      setItems(sorted);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-lg font-bold text-emerald-400">จัดการ Dataset</h1>
            <p className="text-xs text-slate-400">
              เลือก dataset ที่ต้องการแก้ไข แล้วกด &quot;แก้ไข&quot;
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => load({ force: true })}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-700 hover:bg-slate-600 disabled:bg-slate-800 rounded-xl text-sm font-medium cursor-pointer"
            >
              ↻ รีเฟรช
            </button>
            <button
              onClick={onBack}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-medium cursor-pointer"
            >
              ← กลับหน้า Labeler
            </button>
          </div>
        </div>

        {error && (
          <div className="text-xs px-3 py-2 rounded-lg bg-rose-950/60 border border-rose-700 text-rose-300 mb-4">
            ❌ {error}
          </div>
        )}

        {loading && (
          <div className="text-sm text-slate-400 py-10 text-center">กำลังโหลดรายการ…</div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="text-sm text-slate-400 py-10 text-center">ยังไม่มี dataset</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {items.map((item) => (
            <div
              key={String(item.dataset)}
              className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="relative bg-black aspect-square">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={driveThumbUrl(item.capture_image_url, 512)}
                  alt={`dataset ${item.dataset}`}
                  className="w-full h-full object-contain"
                  loading="lazy"
                />
                <span className="absolute top-2 left-2 bg-emerald-500 text-slate-950 text-xs font-bold px-2 py-0.5 rounded">
                  Dataset {String(item.dataset)}
                </span>
              </div>
              <div className="p-3 space-y-2 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-400 truncate">
                    {(item.labeled_pieces?.length ?? 0)} ชิ้น
                  </div>
                  <button
                    onClick={() => setPiecesItem(item)}
                    className="px-2 py-1 bg-fuchsia-600 hover:bg-fuchsia-500 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap"
                    title="ดูตารางช่อง (ds+coord)"
                  >
                    📋 ดู
                  </button>
                </div>
                <a
                  href={item.youtube_link_time}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-emerald-400 underline truncate"
                >
                  {item.youtube_link_time}
                </a>
                <button
                  onClick={() => onEdit(item)}
                  className="mt-auto w-full px-3 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-sm cursor-pointer"
                >
                  ✏️ แก้ไข
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {piecesItem && (
        <DatasetPiecesModal item={piecesItem} onClose={() => setPiecesItem(null)} />
      )}
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import BrushBar from "./BrushBar";
import CellGrid from "./CellGrid";
import PreviewModal from "./PreviewModal";
import { DEFAULT_BRUSH, GAS_API_URL } from "@/lib/constants";
import {
  buildYoutubeTimestampUrl,
  createEmpty64Cells,
  crop64Cells,
  formatSeconds,
  parseTimeToSeconds,
  parseYoutubeUrl,
  toLabeledPieces,
} from "@/lib/makruk";
import { submitBatch } from "@/lib/gas";
import type { BatchPayload, CellData, GridBox, PieceOption } from "@/lib/types";

type DragMode = "move" | "resize" | null;

export default function MakrukLabeler() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);

  const [youtubeUrl, setYoutubeUrl] = useState(
    "https://youtu.be/g52IEA7Bmo0?t=621"
  );
  // Optional override: ถ้าเว้นว่าง = ใช้วินาทีจาก timestamp ใน URL
  const [stopTimeInput, setStopTimeInput] = useState("");

  // Board region (green box), in CSS px relative to the displayed image
  const [gridBox, setGridBox] = useState<GridBox>({
    x: 470,
    y: 45,
    width: 400,
    height: 400,
  });
  const [lockSquare, setLockSquare] = useState(true);
  const [dragMode, setDragMode] = useState<DragMode>(null);
  const dragStart = useRef({ x: 0, y: 0 });

  const [cells, setCells] = useState<CellData[]>(() => createEmpty64Cells());
  const [activeBrush, setActiveBrush] = useState<PieceOption>(DEFAULT_BRUSH);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // --- Screen capture ---
  const startScreenShare = useCallback(async () => {
    setStatusMessage(null);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setIsStreaming(true);
        setCapturedImage(null);
      }
    } catch (err) {
      console.error("Screen share cancelled:", err);
    }
  }, []);

  // Capture the current video frame, then crop the 64 cells once the <img>
  // has been rendered (we wait for onLoad via a pending state).
  const handleCaptureAndCrop64 = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const snap = document.createElement("canvas");
    snap.width = video.videoWidth;
    snap.height = video.videoHeight;
    const ctx = snap.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, snap.width, snap.height);
    setCapturedImage(snap.toDataURL("image/png"));
    setCells(createEmpty64Cells());
    setStatusMessage(
      "Capture แล้ว — ปรับกรอบสีเขียวให้ตรงกระดาน แล้วกด 'ตรวจสอบ & Submit'"
    );
  }, []);

  // When the captured <img> finishes loading, crop the cells for the preview.
  const handleImageLoaded = useCallback(async () => {
    if (!imgRef.current) return;
    const cropped = await crop64Cells(imgRef.current, gridBox, cells);
    setCells(cropped);
  }, [gridBox, cells]);

  // Re-crop when the user opens the preview (captures latest gridBox position)
  const handleOpenPreviewModal = useCallback(async () => {
    if (!capturedImage || !imgRef.current) return;
    const cropped = await crop64Cells(imgRef.current, gridBox, cells);
    setCells(cropped);
    setIsModalOpen(true);
  }, [capturedImage, gridBox, cells]);

  // --- Drag handling for the board box ---
  const handleMouseDown = (e: React.MouseEvent, mode: Exclude<DragMode, null>) => {
    e.stopPropagation();
    setDragMode(mode);
    dragStart.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!dragMode) return;
      const dx = e.clientX - dragStart.current.x;
      const dy = e.clientY - dragStart.current.y;

      if (dragMode === "move") {
        setGridBox((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      } else if (dragMode === "resize") {
        setGridBox((prev) => {
          const nextW = Math.max(160, prev.width + dx);
          const nextH = lockSquare ? nextW : Math.max(160, prev.height + dy);
          return { ...prev, width: nextW, height: nextH };
        });
      }
      dragStart.current = { x: e.clientX, y: e.clientY };
    },
    [dragMode, lockSquare]
  );

  const handleMouseUp = useCallback(() => setDragMode(null), []);

  // --- Cell marking ---
  const handleCellClick = (index: number) => {
    setCells((prev) =>
      prev.map((cell, idx) =>
        idx === index
          ? {
              ...cell,
              side: activeBrush.side,
              piece: activeBrush.piece,
              pieceEn: activeBrush.pieceEn,
            }
          : cell
      )
    );
  };

  const handleCellRightClick = (e: React.MouseEvent, index: number) => {
    e.preventDefault();
    setCells((prev) =>
      prev.map((cell, idx) =>
        idx === index
          ? { ...cell, side: "none", piece: "ว่าง", pieceEn: "empty" }
          : cell
      )
    );
  };

  // --- Submit ---
  const handleSubmitDataset = async () => {
    if (!capturedImage) {
      setStatusMessage("ยังไม่มีภาพ Capture กรุณา Capture ก่อน");
      return;
    }
    setIsSubmitting(true);
    setStatusMessage(null);

    const frameId = `frame_${Date.now()}`;
    const batchId = `batch_${Date.now()}`;
    const img = imgRef.current;

    // Use the timestamp parsed from the URL (or the mm:ss override if typed).
    const parsed = parseYoutubeUrl(youtubeUrl);
    const sec = stopTimeInput.trim()
      ? parseTimeToSeconds(stopTimeInput)
      : parsed.seconds;
    const stopFormatted = stopTimeInput.trim()
      ? stopTimeInput.trim()
      : formatSeconds(sec);
    const linkWithTime = parsed.videoId
      ? buildYoutubeTimestampUrl(parsed.cleanUrl, sec)
      : youtubeUrl.trim();

    const payload: BatchPayload = {
      frame_id: frameId,
      batch_id: batchId,
      source_name: `${frameId}.png`,
      youtube_url: parsed.cleanUrl || youtubeUrl.trim(),
      video_time_sec: sec,
      stop_time_formatted: stopFormatted,
      youtube_link_time: linkWithTime,
      grid_box_64: gridBox,
      capture_image: {
        base64: capturedImage,
        mime_type: "image/png",
        width: img?.naturalWidth ?? 0,
        height: img?.naturalHeight ?? 0,
      },
      labeled_pieces: toLabeledPieces(cells),
    };

    try {
      const data = await submitBatch(GAS_API_URL, payload);
      if (data.status === "success") {
        setIsModalOpen(false);
        const count = data.labeled_count ?? payload.labeled_pieces.length;
        setStatusMessage(
          `Submit สำเร็จ (${frameId}) — บันทึก ${count} ช่องขึ้น Drive & Sheet แล้ว`
        );
      } else {
        setStatusMessage(`เกิดข้อผิดพลาด: ${data.message ?? "ไม่ทราบสาเหตุ"}`);
      }
    } catch (err) {
      console.error(err);
      setStatusMessage(
        `ส่งข้อมูลไม่สำเร็จ: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const markedCount = cells.filter((c) => c.piece !== "ว่าง").length;
  const emptyCount = 64 - markedCount;

  // Parse the full URL (may contain ?t=) once; stopTimeInput overrides if present.
  const parsedUrl = parseYoutubeUrl(youtubeUrl);
  const stopSeconds = stopTimeInput.trim()
    ? parseTimeToSeconds(stopTimeInput)
    : parsedUrl.seconds;
  const generatedYtLink = parsedUrl.videoId
    ? buildYoutubeTimestampUrl(parsedUrl.cleanUrl, stopSeconds)
    : youtubeUrl.trim();
  const stopTimeDisplay = stopTimeInput.trim()
    ? stopTimeInput.trim()
    : formatSeconds(stopSeconds);

  return (
    <div
      className="min-h-screen bg-slate-950 text-slate-100 p-4 select-none"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Top control bar */}
      <div className="max-w-6xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-4 mb-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-emerald-400">
              Makruk 64-Cell Grid Labeler
            </h1>
            <p className="text-xs text-slate-400">
              กรอบสีเขียวครอบเฉพาะ 64 ช่อง | ไม่ได้ระบุ = ว่าง | คลิกซ้าย = Mark | คลิกขวา = ล้าง
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs bg-slate-800 px-3 py-2 rounded-xl border border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={lockSquare}
                onChange={(e) => setLockSquare(e.target.checked)}
                className="accent-emerald-400"
              />
              ล็อกกรอบจัตุรัส (1:1)
            </label>
            <button
              onClick={startScreenShare}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl text-sm font-medium cursor-pointer"
            >
              1. เลือกจอ YouTube
            </button>
            <button
              onClick={handleCaptureAndCrop64}
              disabled={!isStreaming}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 text-slate-950 font-bold rounded-xl text-sm cursor-pointer"
            >
              2. Capture
            </button>
            <button
              onClick={handleOpenPreviewModal}
              disabled={!capturedImage}
              className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:bg-slate-700 text-slate-950 font-bold rounded-xl text-sm cursor-pointer"
            >
              3. ตรวจสอบ & Submit
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-800">
          <div className="md:col-span-7">
            <label className="block text-xs text-slate-400 mb-1">
              YouTube URL (วางลิงก์ที่มี timestamp ได้เลย เช่น{" "}
              <span className="font-mono text-emerald-400">https://youtu.be/g52IEA7Bmo0?t=621</span>)
            </label>
            <input
              type="text"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://youtu.be/g52IEA7Bmo0?t=621"
              className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-sm focus:outline-none focus:border-emerald-400"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">
              แก้เวลา (ไม่บังคับ)
            </label>
            <input
              type="text"
              value={stopTimeInput}
              onChange={(e) => setStopTimeInput(e.target.value)}
              placeholder="mm:ss"
              className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono focus:outline-none focus:border-emerald-400"
            />
          </div>
          <div className="md:col-span-3 flex flex-col justify-end">
            <div className="text-xs text-slate-400 truncate">
              {parsedUrl.videoId ? (
                <>
                  วิดีโอ <span className="font-mono text-slate-300">{parsedUrl.videoId}</span>{" "}
                  @ {stopSeconds}s ({stopTimeDisplay})
                  <br />
                  ลิงก์:{" "}
                  <a
                    href={generatedYtLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-400 underline"
                  >
                    เปิด
                  </a>
                </>
              ) : (
                <span className="text-rose-400">ยังไม่พบ Video ID ที่ถูกต้อง</span>
              )}
            </div>
          </div>
        </div>

        {statusMessage && (
          <div className="text-xs px-3 py-2 rounded-lg bg-emerald-950/60 border border-emerald-700 text-emerald-300">
            {statusMessage}
          </div>
        )}
      </div>

      <BrushBar
        activeBrush={activeBrush}
        onSelect={setActiveBrush}
        markedCount={markedCount}
        emptyCount={emptyCount}
      />

      {/* Video / captured image + green board box */}
      <div className="relative w-full max-w-6xl mx-auto aspect-video bg-black rounded-2xl overflow-hidden border border-slate-800">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className={`w-full h-full object-fill ${capturedImage ? "hidden" : "block"}`}
        />
        {capturedImage && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={capturedImage}
            alt="Captured Board"
            onLoad={handleImageLoaded}
            className="w-full h-full object-fill"
          />
        )}

        {/* Green 64-cell box */}
        <div
          style={{
            left: `${gridBox.x}px`,
            top: `${gridBox.y}px`,
            width: `${gridBox.width}px`,
            height: `${gridBox.height}px`,
          }}
          className="absolute border-2 border-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.35)]"
        >
          <div
            onMouseDown={(e) => handleMouseDown(e, "move")}
            className="absolute -top-6 left-0 bg-emerald-400 text-slate-950 text-[11px] font-bold px-2 py-0.5 rounded-t cursor-move whitespace-nowrap"
          >
            ⠿ กรอบ 64 ช่อง (ลากย้าย)
          </div>

          <CellGrid
            cells={cells}
            onCellClick={handleCellClick}
            onCellRightClick={handleCellRightClick}
          />

          <div
            onMouseDown={(e) => handleMouseDown(e, "resize")}
            className="absolute -bottom-2.5 -right-2.5 w-5 h-5 bg-emerald-400 border-2 border-slate-950 rounded-full cursor-nwse-resize"
            title="ลากปรับขนาดกรอบ 64 ช่อง"
          />
        </div>
      </div>

      <PreviewModal
        open={isModalOpen}
        cells={cells}
        markedCount={markedCount}
        emptyCount={emptyCount}
        stopTimeInput={stopTimeDisplay}
        generatedYtLink={generatedYtLink}
        isSubmitting={isSubmitting}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSubmitDataset}
      />
    </div>
  );
}

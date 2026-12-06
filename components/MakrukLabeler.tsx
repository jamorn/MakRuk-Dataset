"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import CellGrid from "./CellGrid";
import PieceTray from "./PieceTray";
import PreviewModal from "./PreviewModal";
import { GAS_API_URL } from "@/lib/constants";
import {
  buildYoutubeTimestampUrl,
  createEmpty64Cells,
  crop64Cells,
  formatSeconds,
  parseTimeToSeconds,
  parseYoutubeUrl,
  toLabeledPieces,
} from "@/lib/makruk";
import { driveFileIdFromUrl, submitBatch, updateDatasetInCache } from "@/lib/gas";
import type { BatchPayload, CellData, DatasetItem, GridBox, PieceEn, Side } from "@/lib/types";
import { COLS, ROWS } from "@/lib/constants";

type DragMode = "move" | "resize" | null;

// Fallback initial box; it gets repositioned to fit the real rendered image
// once an image is loaded (so portrait / landscape both work).
const DEFAULT_GRID: GridBox = { x: 0, y: 0, width: 300, height: 300 };

interface MakrukLabelerProps {
  editItem?: DatasetItem | null;
  onClearEdit?: () => void;
  onOpenManager?: () => void;
}

// romanized key -> internal (pieceEn, th, side-agnostic)
const KEY_TO_PIECE: Record<string, { pieceEn: PieceEn; piece: CellData["piece"] }> = {
  khun: { pieceEn: "king", piece: "ขุน" },
  met: { pieceEn: "queen", piece: "เม็ด" },
  khon: { pieceEn: "bishop", piece: "โคน" },
  ma: { pieceEn: "knight", piece: "ม้า" },
  rua: { pieceEn: "rook", piece: "เรือ" },
  bia: { pieceEn: "pawn", piece: "เบี้ย" },
  bia_up: { pieceEn: "promoted_pawn", piece: "เบี้ยหงาย" },
};

function coordToIndex(coord: string): number {
  const col = coord[0];
  const row = coord.slice(1);
  const c = COLS.indexOf(col as (typeof COLS)[number]);
  const r = ROWS.indexOf(row as (typeof ROWS)[number]);
  if (c < 0 || r < 0) return -1;
  return r * 8 + c;
}

export default function MakrukLabeler({
  editItem,
  onClearEdit,
  onOpenManager,
}: MakrukLabelerProps) {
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
  const [gridBox, setGridBox] = useState<GridBox>(DEFAULT_GRID);
  const [lockSquare, setLockSquare] = useState(true);
  // Zoom of the image+grid (1 = 100%). Implemented as CSS transform: scale on
  // the wrapper; crop math uses getBoundingClientRect so it stays correct.
  const [zoom, setZoom] = useState(1);
  const [dragMode, setDragMode] = useState<DragMode>(null);
  const dragStart = useRef({ x: 0, y: 0 });

  // cells = source of truth for the board (1 piece per cell, no mixed colours)
  const [cells, setCells] = useState<CellData[]>(() => createEmpty64Cells());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  // dataset ที่กำลังแก้ไข (null = สร้างใหม่)
  const [editingDataset, setEditingDataset] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  // Robust drag payload: HTML5 dataTransfer can be empty on drop in some
  // browsers (esp. macOS Safari/Chrome). We mirror the payload in a ref.
  const dragDataRef = useRef<{ side: Side; pieceEn: PieceEn } | null>(null);

  // Highlight state while dragging over the grid
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  /**
   * Compute the actual drawn rect of the image inside the stage container,
   * given `object-contain` behaviour. Returns offsets (left/top) + size of the
   * visible image, in CSS px relative to the stage.
   */
  const getRenderedRect = useCallback((): {
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
  } | null => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img || !img.naturalWidth || !img.naturalHeight) return null;
    // The wrapper is scaled by `zoom` with transform-origin: center center.
    // getBoundingClientRect gives us SCREEN px; we invert the scale about the
    // stage centre to recover the wrapper's LOCAL (unscaled) coordinate space,
    // so gridBox coords and crop math stay consistent at any zoom level.
    const stageRect = stage.getBoundingClientRect();
    const imgRect = img.getBoundingClientRect();
    const cx = stageRect.width / 2;
    const cy = stageRect.height / 2;
    // local = center + (screen - stageOrigin - center) / zoom
    const localLeft = cx + (imgRect.left - stageRect.left - cx) / zoom;
    const localTop = cy + (imgRect.top - stageRect.top - cy) / zoom;
    const width = imgRect.width / zoom;
    const height = imgRect.height / zoom;
    if (width <= 0 || height <= 0) return null;
    return { offsetX: localLeft, offsetY: localTop, width, height };
  }, [zoom]);

  // Fit the board box to the FULL rendered image on first load, so the grid
  // exactly covers the uploaded image. A square box is used (board is 1:1);
  // it is sized to the shorter side and centred on the image.
  const autoFitGrid = useCallback(() => {
    const rect = getRenderedRect();
    if (!rect) return;
    const side = Math.round(Math.min(rect.width, rect.height));
    setGridBox({
      x: Math.round(rect.offsetX + (rect.width - side) / 2),
      y: Math.round(rect.offsetY + (rect.height - side) / 2),
      width: side,
      height: side,
    });
  }, [getRenderedRect]);

  const applyCapturedImage = useCallback((dataUrl: string) => {
    setCapturedImage(dataUrl);
    setStatusMessage(
      "โหลดรูปแล้ว — ลากกรอบสีเขียวให้ตรงกระดาน แล้วมาร์คตัวหมากในช่อง"
    );
  }, []);

  // โหลด dataset เดิมมาแก้ไข: ดึงรูปจาก Drive → dataURL, เติมหมาก/URL/เวลา/grid
  useEffect(() => {
    if (!editItem) return;
    let cancelled = false;
    (async () => {
      setStatusMessage(`กำลังโหลด dataset ${editItem.dataset} …`);
      try {
        const fileId = driveFileIdFromUrl(editItem.capture_image_url);
        const imgUrl = fileId
          ? `https://lh3.googleusercontent.com/d/${fileId}=w2000`
          : editItem.capture_image_url;
        const resp = await fetch(imgUrl);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        const dataUrl: string = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.onerror = () => reject(fr.error);
          fr.readAsDataURL(blob);
        });
        if (cancelled) return;

        // เติมช่องจาก labeled_pieces
        const nextCells = createEmpty64Cells();
        editItem.labeled_pieces.forEach((p) => {
          const idx = coordToIndex(p.coord);
          const map = KEY_TO_PIECE[p.piece_en as string];
          if (idx < 0 || !map) return;
          nextCells[idx] = {
            ...nextCells[idx],
            side: p.side as Side,
            piece: map.piece,
            pieceEn: map.pieceEn,
          };
        });

        // URL + เวลา
        setYoutubeUrl(editItem.youtube_link_time);
        const parsedEdit = parseYoutubeUrl(editItem.youtube_link_time);
        if (parsedEdit.videoId) {
          setStopTimeInput(formatSeconds(parsedEdit.seconds));
        }

        setEditingDataset(String(editItem.dataset));
        setCells(nextCells);
        setCapturedImage(dataUrl);
        setStatusMessage(
          `✏️ กำลังแก้ไข dataset ${editItem.dataset} — แก้ไขแล้วกด "ตรวจสอบ & Submit"`
        );
      } catch (err) {
        if (!cancelled) {
          setStatusMessage(
            `❌ โหลดรูป dataset ไม่สำเร็จ: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editItem]);

  // --- Screen capture (optional path) ---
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

  const handleCaptureFromVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const snap = document.createElement("canvas");
    snap.width = video.videoWidth;
    snap.height = video.videoHeight;
    const ctx = snap.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, snap.width, snap.height);
    applyCapturedImage(snap.toDataURL("image/png"));
  }, [applyCapturedImage]);

  // --- Upload / paste image ---
  const handleFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        setStatusMessage("กรุณาเลือกไฟล์รูปภาพ");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") applyCapturedImage(reader.result);
      };
      reader.readAsDataURL(file);
      e.target.value = ""; // allow re-selecting the same file
    },
    [applyCapturedImage]
  );

  // Paste image from clipboard (Cmd+V / Ctrl+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith("image/")) {
          const file = items[i].getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === "string") applyCapturedImage(reader.result);
          };
          reader.readAsDataURL(file);
          e.preventDefault();
          break;
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [applyCapturedImage]);

  // --- Drag handling for the board box (window listeners so drag never "sticks") ---
  const handleMouseDown = (e: React.MouseEvent, mode: Exclude<DragMode, null>) => {
    e.stopPropagation();
    e.preventDefault();
    setDragMode(mode);
    dragStart.current = { x: e.clientX, y: e.clientY };
  };

  useEffect(() => {
    if (!dragMode) return;
    const onMove = (e: MouseEvent) => {
      const dx = (e.clientX - dragStart.current.x) / zoom;
      const dy = (e.clientY - dragStart.current.y) / zoom;
      if (dragMode === "move") {
        setGridBox((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      } else if (dragMode === "resize") {
        setGridBox((prev) => {
          const nextW = Math.max(120, prev.width + dx);
          const nextH = lockSquare ? nextW : Math.max(120, prev.height + dy);
          return { ...prev, width: nextW, height: nextH };
        });
      }
      dragStart.current = { x: e.clientX, y: e.clientY };
    };
    const onUp = () => setDragMode(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [dragMode, lockSquare, zoom]);

  const resetGridBox = useCallback(() => {
    autoFitGrid();
    setStatusMessage("จัดกรอบให้พอดีรูปใหม่แล้ว (การมาร์คยังอยู่)");
  }, [autoFitGrid]);

  // --- Drag & drop placement ---
  // Map pieceEn -> Thai piece label
  const pieceEnToTh = useCallback((en: PieceEn) => {
    const map: Record<PieceEn, CellData["piece"]> = {
      king: "ขุน",
      queen: "เม็ด",
      bishop: "โคน",
      knight: "ม้า",
      rook: "เรือ",
      pawn: "เบี้ย",
      promoted_pawn: "เบี้ยหงาย",
      empty: "ว่าง",
    };
    return map[en] ?? "ว่าง";
  }, []);

    // Check whether a cell accepts a given (side) piece: empty or same colour.
  const cellAccepts = (index: number, side: Side) => {
    const target = cells[index];
    if (!target) return false;
    return target.piece === "ว่าง" || target.side === "none" || target.side === side;
  };

  const handleDragEnterCell = (index: number) => {
    setHoveredIndex(index);
  };
  const handleDragLeaveCell = (index: number) => {
    setHoveredIndex((cur) => (cur === index ? null : cur));
  };

  const handleDropPiece = (index: number, dataRaw: string) => {
    // Parse dataTransfer "side:pieceEn"; fall back to the ref mirror.
    const [sideRaw, pieceEnRaw] = (dataRaw || "").split(":");
    let side = (sideRaw || dragDataRef.current?.side) as Side | undefined;
    let pieceEn = (pieceEnRaw || dragDataRef.current?.pieceEn) as PieceEn | undefined;
    setHoveredIndex(null);
    if (side !== "white" && side !== "red") return;
    if (!pieceEn) return;

    setCells((prev) => {
      const target = prev[index];
      // Reject if target already holds a DIFFERENT colour (no mixing colours)
      if (target.piece !== "ว่าง" && target.side !== "none" && target.side !== side) {
        setStatusMessage(
          "วางไม่ได้: ช่องนี้มีตัวหมากอีกสีอยู่ (ห้ามสีปนกัน) — ดับเบิลคลิกเพื่อลบก่อน"
        );
        return prev;
      }
      // Same colour or empty -> replace (old piece implicitly returns to tray)
      return prev.map((cell, idx) =>
        idx === index
          ? {
              ...cell,
              side: side as Side,
              piece: pieceEnToTh(pieceEn as PieceEn),
              pieceEn: pieceEn as PieceEn,
            }
          : cell
    );
    });
  };

  // Double-click a cell -> return its piece to the tray (clear the cell)
  const handleCellDoubleClick = (index: number) => {
    setCells((prev) =>
      prev.map((cell, idx) =>
        idx === index
          ? { ...cell, side: "none", piece: "ว่าง", pieceEn: "empty" }
          : cell
      )
    );
  };

  const clearAllMarks = () => {
    setCells(createEmpty64Cells());
    setStatusMessage("ล้างการวางทั้งหมดแล้ว (ตัวหมากกลับเข้ากองครบ)");
  };

  // Reset back to a clean "first page" ready for the next frame:
  // clears the image + marks, re-centres the grid, keeps the YouTube URL/time
  // so the user can just paste the next screenshot and submit again.
  const resetForNext = useCallback(() => {
    setCapturedImage(null);
    setCells(createEmpty64Cells());
    setHoveredIndex(null);
    setZoom(1);
    setGridBox(DEFAULT_GRID);
    setIsModalOpen(false);
    setEditingDataset(null);
    if (onClearEdit) onClearEdit();
  }, [onClearEdit]);

  // ยกเลิกการแก้ไข: reset แล้วกลับไปหน้า "จัดการ Dataset"
  const cancelEdit = useCallback(() => {
    resetForNext();
    if (onOpenManager) onOpenManager();
  }, [resetForNext, onOpenManager]);

  // --- Open preview modal with freshly cropped images (labels preserved) ---
  const handleOpenPreviewModal = useCallback(async () => {
    if (!capturedImage || !imgRef.current) return;
    const rect = getRenderedRect();
    if (!rect) return;
    const cropped = await crop64Cells(imgRef.current, gridBox, cells, rect);
    setCells(cropped); // keeps side/piece; only adds croppedImage
    setIsModalOpen(true);
  }, [capturedImage, gridBox, cells, getRenderedRect]);

  // --- Submit ---
  const handleSubmitDataset = async () => {
    if (!capturedImage) {
      setStatusMessage("ยังไม่มีรูป กรุณาวาง/อัปโหลดรูปก่อน");
      return;
    }
    setIsSubmitting(true);
    setStatusMessage(null);

    const frameId = `frame_${Date.now()}`;
    const batchId = `batch_${Date.now()}`;
    const img = imgRef.current;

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

    const isEditMode = editingDataset != null;

    const payload: BatchPayload = {
      frame_id: frameId,
      batch_id: batchId,
      source_name: `${frameId}.png`,
      youtube_url: parsed.cleanUrl || youtubeUrl.trim(),
      video_time_sec: sec,
      stop_time_formatted: stopFormatted,
      youtube_link_time: linkWithTime,
      grid_box_64: {
        ...gridBox,
        stage_width: Math.round(stageRef.current?.clientWidth ?? 0),
        stage_height: Math.round(stageRef.current?.clientHeight ?? 0),
      },
      // edit mode: ไม่ส่ง base64 → GAS คงรูปเดิมไว้ (ไม่แตะรูป)
      capture_image: {
        base64: isEditMode ? "" : capturedImage,
        mime_type: "image/png",
        width: isEditMode ? 0 : img?.naturalWidth ?? 0,
        height: isEditMode ? 0 : img?.naturalHeight ?? 0,
      },
      labeled_pieces: toLabeledPieces(cells),
    };

    if (isEditMode) {
      payload.edit = true;
      payload.dataset_batch = editingDataset as string;
    }

    try {
      const data = await submitBatch(GAS_API_URL, payload);
      if (data.status === "success") {
        const count = data.labeled_count ?? payload.labeled_pieces.length;
        const driveIssue = data.drive_warning;
        const wasEdit = editingDataset != null;
        const editedDataset = editingDataset;
        if (wasEdit) {
          // จำค่าที่เพิ่งส่ง: pieces/grid/url/time = ค่าจริงใน Sheet แล้ว (200 OK)
          // merge เก็บ capture_image_url และ property อื่นเดิมไว้
          updateDatasetInCache(editedDataset as string, {
            dataset: editedDataset as string,
            youtube_link_time: payload.youtube_link_time,
            grid_box_64: payload.grid_box_64,
            labeled_pieces: payload.labeled_pieces,
          });
        }
        // Back to a fresh page for the next frame, then show the result.
        resetForNext();
        if (wasEdit && onOpenManager) {
          // edit mode: กลับไปหน้า "จัดการ Dataset" ทันที
          onOpenManager();
          return;
        }
        if (driveIssue) {
          setStatusMessage(
            `✅ ${wasEdit ? "อัปเดต" : "บันทึก"} ${count} ช่อง${wasEdit ? ` (dataset ${editedDataset})` : " ขึ้น Sheet"} — Ready ชิ้นถัดไป | ⚠️ Drive: ${driveIssue}`
          );
        } else {
          setStatusMessage(
            `✅ ${wasEdit ? `อัปเดต dataset ${editedDataset} สำเร็จ` : "Submit สำเร็จ"} — ${wasEdit ? "" : "บันทึก "}${count} ช่อง${wasEdit ? "" : " ขึ้น Drive & Sheet แล้ว"} — Ready ชิ้นถัดไป`
          );
        }
      } else {
        setStatusMessage(
          `❌ เกิดข้อผิดพลาดจากเซิร์ฟเวอร์: ${data.message ?? "ไม่ทราบสาเหตุ"}`
        );
      }
    } catch (err) {
      console.error(err);
      setStatusMessage(
        `❌ ส่งข้อมูลไม่สำเร็จ: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const markedCount = cells.filter((c) => c.piece !== "ว่าง").length;
  const emptyCount = 64 - markedCount;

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
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4">
      {/* Top control bar */}
      <div className="max-w-6xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-4 mb-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-emerald-400">
              Makruk 64-Cell Grid Labeler
            </h1>
            <p className="text-xs text-slate-400">
              วาง/อัปโหลดรูป → ลากกรอบสีเขียวทับกระดาน → คลิกซ้ายมาร์ค / คลิกขวาล้าง → Submit
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenManager && (
              <button
                onClick={onOpenManager}
                className="px-3.5 py-2 bg-fuchsia-600 hover:bg-fuchsia-500 rounded-xl text-sm font-medium cursor-pointer"
              >
                🗂 จัดการ Dataset
              </button>
            )}
            {/* Paste via Ctrl/Cmd+V */}
            <button
              onClick={() =>
                setStatusMessage(
                  "กด Cmd+V (Mac) หรือ Ctrl+V (Windows) เพื่อวางรูปจาก clipboard"
                )
              }
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-medium cursor-pointer"
            >
              📋 วางรูป (Cmd+V)
            </button>

            {/* Upload file */}
            <label className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl text-sm font-medium cursor-pointer">
              📁 อัปโหลดรูป
              <input
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            {/* Optional: screen share capture (desktop only) */}
            <button
              onClick={startScreenShare}
              className="px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-xl text-xs cursor-pointer"
              title="จับภาพหน้าจอ (desktop เท่านั้น)"
            >
              จับภาพหน้าจอ
            </button>
            <button
              onClick={handleCaptureFromVideo}
              disabled={!isStreaming || !!capturedImage}
              className="px-3 py-2 bg-slate-700 hover:bg-slate-600 disabled:bg-slate-800 disabled:text-slate-600 rounded-xl text-xs cursor-pointer"
            >
              Capture
            </button>

            <button
              onClick={handleOpenPreviewModal}
              disabled={!capturedImage}
              className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:bg-slate-700 text-slate-950 font-bold rounded-xl text-sm cursor-pointer"
            >
              ตรวจสอบ & Submit
            </button>
          </div>
        </div>

        {/* URL + time */}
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
                  @ {stopSeconds}s ({stopTimeDisplay}){" "}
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

        {/* Toolbar: lock + zoom + reset box + clear marks */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
          <label className="inline-flex items-center gap-1.5 text-xs bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={lockSquare}
              onChange={(e) => setLockSquare(e.target.checked)}
              className="accent-emerald-400"
            />
            ล็อกกรอบจัตุรัส (1:1)
          </label>

          {/* Zoom control */}
          <div className="inline-flex items-center gap-2 text-xs bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-700">
            <span className="text-slate-300">🔍 ซูม</span>
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="accent-emerald-400 w-28"
            />
            <span className="font-mono text-emerald-300 w-10 text-right">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom(1)}
              className="text-[11px] bg-slate-700 hover:bg-slate-600 px-2 py-0.5 rounded cursor-pointer"
              title="รีเซ็ตซูมเป็น 100%"
            >
              100%
            </button>
          </div>

          <button
            onClick={resetGridBox}
            className="text-xs bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg border border-slate-700 cursor-pointer"
          >
            ↺ รีเซ็ตกรอบ (พอดีรูป)
          </button>
          <button
            onClick={clearAllMarks}
            className="text-xs bg-rose-900/60 hover:bg-rose-800 border border-rose-700 px-3 py-1.5 rounded-lg cursor-pointer"
          >
            🗑 ล้างการมาร์คทั้งหมด
          </button>
        </div>

        {editingDataset != null && (
          <div className="text-xs px-3 py-2 rounded-lg bg-amber-950/60 border border-amber-700 text-amber-300 flex items-center justify-between gap-2">
            <span>✏️ กำลังแก้ไข dataset {editingDataset}</span>
            <button
              onClick={cancelEdit}
              className="px-2 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded cursor-pointer"
            >
              ยกเลิกการแก้ไข
            </button>
          </div>
        )}

        {statusMessage && (
          <div className="text-xs px-3 py-2 rounded-lg bg-emerald-950/60 border border-emerald-700 text-emerald-300">
            {statusMessage}
          </div>
        )}
      </div>

      <PieceTray
        cells={cells}
        onDragStart={(side, pieceEn) => {
          dragDataRef.current = { side, pieceEn };
        }}
        onDragEnd={() => {
          dragDataRef.current = null;
          setHoveredIndex(null);
        }}
      />

      {/* Image stage + green board box */}
      <div ref={stageRef} className="relative w-full max-w-6xl mx-auto min-h-[70vh] h-[70vh] bg-black rounded-2xl overflow-hidden border border-slate-800">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className={`absolute inset-0 w-full h-full object-contain ${capturedImage || !isStreaming ? "hidden" : "block"}`}
        />

        {/* Zoom layer: scales the image + green grid box together (centred). */}
        <div
          className="absolute inset-0"
          style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
        >
          {capturedImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imgRef}
              src={capturedImage}
              alt="ปลากรอบกระดาน"
              className="absolute inset-0 w-full h-full object-contain"
              draggable={false}
              onLoad={() => {
                if (editItem && editItem.grid_box_64) {
                  const g = editItem.grid_box_64;
                  setGridBox({
                    x: g.x,
                    y: g.y,
                    width: g.width,
                    height: g.height,
                  });
                } else {
                  autoFitGrid();
                }
              }}
            />
          ) : (
            !isStreaming && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center gap-2 text-slate-500 text-sm">
                <span className="text-3xl">📋</span>
                <span>วางรูปด้วย Cmd+V / Ctrl+V หรือกดปุ่ม "อัปโหลดรูป"</span>
              </div>
            )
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
              onCellDoubleClick={handleCellDoubleClick}
              onDropPiece={handleDropPiece}
              onDragEnterCell={handleDragEnterCell}
              onDragLeaveCell={handleDragLeaveCell}
              hoveredIndex={hoveredIndex}
              hoveredValid={
                hoveredIndex !== null &&
                !!dragDataRef.current &&
                cellAccepts(hoveredIndex, dragDataRef.current.side)
              }
            />

            <div
              onMouseDown={(e) => handleMouseDown(e, "resize")}
              className="absolute -bottom-2.5 -right-2.5 w-5 h-5 bg-emerald-400 border-2 border-slate-950 rounded-full cursor-nwse-resize"
              title="ลากปรับขนาดกรอบ 64 ช่อง"
            />
          </div>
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


/**
 * Google Apps Script สำหรับ Makruk Dataset:
 * - doPost(e): อัปโหลดรูปจากการ Capture (1 รูปต่อ 1 ชุด) ลงโฟลเดอร์ใน Google Drive + บันทึกลงชีต Batches และ Labeled_Pieces
 * - doGet(e): ส่งออกข้อมูล JSON สำหรับ Python / Next.js (รองรับ ?batch_id=... หรือ ?frame_id=... หรือดึงทั้งหมด)
 */

const ROOT_DRIVE_FOLDER_ID = "1GoNttgWzEq55svYCYjraAm6TkKt2a62h";
const BATCHES_SHEET_NAME = "Batches";
const PIECES_SHEET_NAME = "Labeled_Pieces";
const ORGANIZE_BY_VIDEO = false; // false = เก็บรูปทั้งหมดในโฟลเดอร์ MarkrukImage ตรง ๆ (ไม่แยก subfolder yt_xxx)
// เปิดไฟล์ให้ดูได้แบบ "Anyone with the link" เพื่อให้ Python/Colab ดึงรูปผ่าน
// capture_image_url ได้ตรง ๆ (ต้องสอดคล้องกับสิทธิ์ของโฟลเดอร์ MarkrukImage ด้วย)
// ถ้าไม่ต้องการให้ใครเปิดดูได้ ให้เปลี่ยนเป็น false (แล้วไฟล์จะสืบทอดสิทธิ์จากโฟลเดอร์)
const SHARE_FILES_PUBLICLY = true;

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ status: "error", message: "ไม่พบข้อมูล postData" });
    }

    const payload = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const batchesSheet = ss.getSheetByName(BATCHES_SHEET_NAME);
    const piecesSheet = ss.getSheetByName(PIECES_SHEET_NAME);

    if (!batchesSheet || !piecesSheet) {
      return jsonResponse_({
        status: "error",
        message: "ไม่พบชีต Batches หรือ Labeled_Pieces กรุณารัน setupMakrukDatasetSheets ก่อน"
      });
    }

    const nowIso = new Date().toISOString();
    // edit mode: payload.edit === true + payload.dataset_batch = dataset ที่จะแก้
    const isEdit = payload.edit === true;
    let mapping = null;
    if (isEdit) {
      mapping = findBatchMappingByDataset_(batchesSheet, payload.dataset_batch);
      if (!mapping) {
        return jsonResponse_({
          status: "error",
          message: "ไม่พบ dataset ที่จะแก้ไข: " + String(payload.dataset_batch)
        });
      }
    }

    const frameId = String(payload.frame_id || (mapping ? mapping.row.frame_id : `frame_${Date.now()}`));
    const batchId = String(payload.batch_id || (mapping ? mapping.row.batch_id : `batch_${Date.now()}`));
    // dataset = ลำดับอัตโนมัติตามจำนวนแถวที่มีอยู่แล้วในชีต Batches (+1)
    // (ถ้าส่ง dataset_batch มาเอง จะใช้ค่านั้นก่อน)
    const existingRows = Math.max(0, batchesSheet.getLastRow() - 1);
    const datasetBatch = isEdit
      ? payload.dataset_batch
      : payload.dataset_batch != null && payload.dataset_batch !== ""
        ? payload.dataset_batch
        : existingRows + 1;
    const sourceName = String(payload.source_name || `${frameId}.jpg`);

    const youtubeUrl = String(payload.youtube_url || "");
    const videoTimeSec = Number(payload.video_time_sec || 0);
    const stopTimeFormatted = String(payload.stop_time_formatted || formatSeconds_(videoTimeSec));
    const youtubeLinkTime = String(
      payload.youtube_link_time || buildYoutubeLink_(youtubeUrl, videoTimeSec)
    );

    const gridBox64 = payload.grid_box_64 || {};
    const gridBoxJson = JSON.stringify(gridBox64);

    // 1. จัดการโฟลเดอร์ปลายทางใน Google Drive และอัปโหลดรูปจากการ Capture เพียง 1 รูป
    //    NOTE: การอัปโหลด/แชร์ไฟล์ Drive ถูกห่อด้วย try/catch แยก เพื่อไม่ให้ปัญหา
    //    สิทธิ์ของโฟลเดอร์ (ต้องตั้งแชร์ใหม่) ทำให้ทั้งคำขอล้มเหลว — ข้อมูลจะยัง
    //    ถูกบันทึกลงชีตได้ พร้อมแนบข้อความเตือนกลับไปให้ frontend แสดง
    const captureObj = payload.capture_image || {};
    const base64Raw = String(captureObj.base64 || payload.capture_image_base64 || "");

    let captureDriveFileId = "";
    let captureImageUrl = "";
    let mimeType = String(captureObj.mime_type || "image/jpeg");
    const imgWidth = captureObj.width ?? "";
    const imgHeight = captureObj.height ?? "";
    let driveWarning = "";
    let folderName = "";

    // ใน edit mode ถ้าไม่ได้ส่ง base64 มาใหม่ = คงรูปเดิมไว้
    if (isEdit && !base64Raw && mapping) {
      captureDriveFileId = String(mapping.row.capture_drive_file_id || "");
      captureImageUrl = String(mapping.row.capture_image_url || "");
      mimeType = String(mapping.row.capture_mime_type || mimeType);
    }

    if (base64Raw) {
      try {
        const targetFolder = resolveTargetFolder_(ROOT_DRIVE_FOLDER_ID, youtubeUrl);
        folderName = targetFolder.getName();
        const parsed = parseBase64DataUrl_(base64Raw, mimeType);
        mimeType = parsed.mimeType;
        const ext = mimeType.includes("png") ? "png" : "jpg";
        const safeBaseName = sourceName.replace(/\.(png|jpg|jpeg|webp)$/i, "");
        const fileName = `${frameId}_${safeBaseName}.${ext}`;

        const blob = Utilities.newBlob(
          Utilities.base64Decode(parsed.base64Data),
          mimeType,
          fileName
        );
        const file = targetFolder.createFile(blob);
        file.setDescription(
          `frame_id=${frameId} | time=${stopTimeFormatted} (${videoTimeSec}s) | url=${youtubeLinkTime}`
        );

        // เปิดสิทธิ์ดูผ่านลิงก์เฉพาะเมื่อตั้งใจให้เป็น public (ใช้คนเดียว = false)
        // ถ้าโฟลเดอร์เป็น Restricted ไฟล์จะสืบทอดสิทธิ์จากโฟลเดอร์อัตโนมัติ
        if (SHARE_FILES_PUBLICLY) {
          try {
            file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
          } catch (shareErr) {
            driveWarning =
              "อัปโหลดรูปสำเร็จ แต่ตั้งสิทธิ์แชร์ไฟล์ไม่ได้ (อาจถูก org policy บล็อก): " +
              (shareErr && shareErr.message ? shareErr.message : String(shareErr));
          }
        }

        captureDriveFileId = file.getId();
        // Direct-download URL (works when the file is shared publicly). This is
        // what Python / Colab / the ML pipeline can fetch straight into PIL/OpenCV.
        captureImageUrl = `https://drive.google.com/uc?export=download&id=${captureDriveFileId}`;
      } catch (driveErr) {
        // สิทธิ์โฟลเดอร์ Drive มีปัญหา (เช่น ยังไม่ตั้งแชร์ให้บัญชีที่รันสคริปต์)
        driveWarning =
          "อัปโหลดรูปไป Google Drive ไม่สำเร็จ (ตรวจสอบการแชร์โฟลเดอร์ ROOT_DRIVE_FOLDER_ID ว่าบัญชีที่รันสคริปต์มีสิทธิ์แก้ไข): " +
          (driveErr && driveErr.message ? driveErr.message : String(driveErr));
        console.error(driveWarning);
      }
    }

    // 2. เตรียมรายการตัวหมากที่ระบุ (ช่องที่ไม่ได้ระบุถือเป็นว่าง)
    const rawLabeled = Array.isArray(payload.labeled_pieces) ? payload.labeled_pieces : [];
    const normalizedPieces = rawLabeled
      .filter((item) => item && item.coord && item.piece_en !== "ว่าง" && item.side !== "none")
      .map((item) => {
        const side = String(item.side || "");
        const pieceEn = String(item.piece_en || "");
        const pieceTh = String(item.piece_th || "");
        const className = String(item.class_name || `${side}_${pieceEn}`);
        return {
          coord: String(item.coord).trim(),
          side,
          piece_th: pieceTh,
          piece_en: pieceEn,
          class_name: className
        };
      });

    const unlabeledRule = String(
      payload.unlabeled_as_empty_rule ||
        "ช่องที่ไม่ได้ระบุใน labeled_pieces ถือว่าเป็นว่าง (ไม่มีตัวหมากหรือถูกกินออกไปแล้ว)"
    );

    // 3. บันทึกลงชีต Batches (1 แถวต่อ 1 ชุด Capture ที่มีรูปเดียว)
    //    NOTE: ไม่เก็บ base64 ลงชีต (ใหญ่เกินไป ~MB/รูป) — เก็บเฉพาะลิงก์ Drive
    //    รูปจริงอยู่ใน Drive แล้ว; Python/Colab ดึงจาก capture_image_url
    const batchRow = [
      batchId,
      datasetBatch,
      frameId,
      sourceName,
      isEdit && mapping ? mapping.row.created_at || nowIso : nowIso,
      youtubeUrl,
      videoTimeSec,
      stopTimeFormatted,
      youtubeLinkTime,
      mimeType,
      imgWidth || (isEdit && mapping ? mapping.row.capture_width : ""),
      imgHeight || (isEdit && mapping ? mapping.row.capture_height : ""),
      captureDriveFileId,
      captureImageUrl,
      "", // capture_image_base64 — intentionally left blank (use capture_image_url)
      gridBoxJson,
      JSON.stringify(normalizedPieces),
      normalizedPieces.length,
      unlabeledRule
    ];

    if (isEdit && mapping) {
      // อัปเดตแถวเดิม: เขียนทับทั้งแถวที่ rowIndex
      batchesSheet
        .getRange(mapping.rowIndex, 1, 1, batchRow.length)
        .setValues([batchRow]);
    } else {
      batchesSheet.appendRow(batchRow);
    }

    // 4. บันทึกลงชีต Labeled_Pieces (เฉพาะช่องที่ระบุตัวหมาก)
    //    - new: ต่อท้ายแถวใหม่
    //    - edit: ลบแถวเก่าของ batch นี้ทิ้งก่อน แล้วเขียนใหม่
    if (isEdit && mapping) {
      deletePieceRowsForBatch_(piecesSheet, mapping.row.batch_id);
    }
    if (normalizedPieces.length > 0) {
      const pieceRows = normalizedPieces.map((p) => [
        batchId,
        frameId,
        youtubeUrl,
        videoTimeSec,
        youtubeLinkTime,
        p.coord,
        p.side,
        p.piece_th,
        p.piece_en,
        p.class_name,
        captureDriveFileId,
        captureImageUrl,
        gridBoxJson
      ]);
      const startRow = piecesSheet.getLastRow() + 1;
      piecesSheet.getRange(startRow, 1, pieceRows.length, pieceRows[0].length).setValues(pieceRows);
    }

    return jsonResponse_({
      status: "success",
      updated: isEdit,
      dataset: datasetBatch,
      batch_id: batchId,
      frame_id: frameId,
      folder_name: folderName,
      capture_drive_file_id: captureDriveFileId,
      capture_image_url: captureImageUrl,
      labeled_count: normalizedPieces.length,
      drive_warning: driveWarning
    });
  } catch (err) {
    return jsonResponse_({
      status: "error",
      message: err && err.message ? err.message : String(err)
    });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const batchesSheet = ss.getSheetByName(BATCHES_SHEET_NAME);
    const piecesSheet = ss.getSheetByName(PIECES_SHEET_NAME);

    const filterBatchId = e && e.parameter ? String(e.parameter.batch_id || "").trim() : "";
    const filterFrameId = e && e.parameter ? String(e.parameter.frame_id || "").trim() : "";

    const batches = sheetToObjects_(batchesSheet).filter((row) => {
      if (filterBatchId && String(row.batch_id) !== filterBatchId) return false;
      if (filterFrameId && String(row.frame_id) !== filterFrameId) return false;
      return true;
    });

    const pieces = sheetToObjects_(piecesSheet).filter((row) => {
      if (filterBatchId && String(row.batch_id) !== filterBatchId) return false;
      if (filterFrameId && String(row.frame_id) !== filterFrameId) return false;
      return true;
    });

    // Group pieces by batch_id and keep only the compact fields.
    const piecesByBatch = {};
    pieces.forEach((p) => {
      const bid = String(p.batch_id);
      (piecesByBatch[bid] = piecesByBatch[bid] || []).push({
        coord: p.coord,
        side: p.side,
        piece_th: p.piece_th,
        piece_en: p.piece_en,
        class_name: p.class_name
      });
    });

    // Compact output: one entry per dataset = dataset number + image URL + pieces only.
    const data = batches.map((b) => ({
      dataset: b.dataset_batch,
      capture_image_url: b.capture_image_url,
      youtube_link_time: b.youtube_link_time,
      grid_box_64: parseJsonSafe_(b.grid_box_64_json),
      labeled_pieces: piecesByBatch[String(b.batch_id)] || []
    }));

    return jsonResponse_({
      status: "success",
      total_datasets: data.length,
      total_labeled_pieces: pieces.length,
      data: data
    });
  } catch (err) {
    return jsonResponse_({
      status: "error",
      message: err && err.message ? err.message : String(err)
    });
  }
}

/**
 * หาหรือสร้างโฟลเดอร์ปลายทางใน Google Drive
 */
function resolveTargetFolder_(rootFolderId, youtubeUrl) {
  const rootFolder = DriveApp.getFolderById(rootFolderId);
  if (!ORGANIZE_BY_VIDEO) return rootFolder;

  const videoId = extractYoutubeId_(youtubeUrl);
  const subFolderName = videoId ? `yt_${videoId}` : "yt_general";

  const existing = rootFolder.getFoldersByName(subFolderName);
  if (existing.hasNext()) {
    return existing.next();
  }
  return rootFolder.createFolder(subFolderName);
}

function extractYoutubeId_(url) {
  if (!url) return "";
  const match = String(url).match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : "";
}

function buildYoutubeLink_(url, seconds) {
  const vid = extractYoutubeId_(url);
  const sec = Math.max(0, Math.floor(Number(seconds) || 0));
  return vid ? `https://youtu.be/${vid}?t=${sec}` : String(url || "");
}

function formatSeconds_(sec) {
  const total = Math.max(0, Math.floor(Number(sec) || 0));
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function parseBase64DataUrl_(dataUrl, fallbackMime) {
  const str = String(dataUrl).trim();
  const match = str.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64Data: match[2] };
  }
  return { mimeType: fallbackMime || "image/jpeg", base64Data: str };
}

/** Parse a JSON string safely; return {} on empty/invalid. */
function parseJsonSafe_(str) {
  try {
    if (!str) return {};
    return JSON.parse(str);
  } catch (e) {
    return {};
  }
}

/**
 * หาแถวในชีต Batches ที่ตรงกับ dataset ที่ต้องการแก้ไข
 * คืน { rowIndex (1-based), row (object) } หรือ null ถ้าไม่พบ
 */
function findBatchMappingByDataset_(batchesSheet, dataset) {
  if (!batchesSheet || batchesSheet.getLastRow() < 2) return null;
  const values = batchesSheet.getDataRange().getValues();
  const headers = values[0];
  const idx = {};
  headers.forEach((h, i) => (idx[h] = i));
  const target = String(dataset).trim();
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][idx["dataset_batch"]]).trim() === target) {
      const row = {};
      headers.forEach((h, i) => (row[h] = values[r][i]));
      return { rowIndex: r + 1, row };
    }
  }
  return null;
}

/**
 * ลบทุกแถวในชีต Labeled_Pieces ที่ batch_id ตรงกัน (สำหรับEDIT แล้วเขียนใหม่)
 * ลบจากล่างขึ้นบนเพื่อไม่ให้ index เลื่อน
 */
function deletePieceRowsForBatch_(piecesSheet, batchId) {
  if (!piecesSheet || piecesSheet.getLastRow() < 2) return;
  const values = piecesSheet.getDataRange().getValues();
  const headers = values[0];
  const bidCol = headers.indexOf("batch_id");
  if (bidCol < 0) return;
  const target = String(batchId);
  for (let r = values.length - 1; r >= 1; r--) {
    if (String(values[r][bidCol]) === target) {
      piecesSheet.deleteRow(r + 1);
    }
  }
}

function sheetToObjects_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getDataRange().getValues();
  const headers = values[0];
  return values.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = row[i];
    });
    return obj;
  });
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
/**
 * สคริปต์สร้าง Google Sheet และใส่ Header Table สำหรับ Makruk Dataset
 * สามารถรันผ่านเมนู Run ใน Apps Script ได้โดยตรง
 */

const SPREADSHEET_NAME = "Makruk_Thai_Dataset_Sheets"; // ชื่อไฟล์ Google Sheet (ใช้กรณีสร้างไฟล์ใหม่)
// NOTE: BATCHES_SHEET_NAME / PIECES_SHEET_NAME are declared ONCE in code.js.
// Apps Script shares one global scope across all files, so re-declaring them
// here with `const` would throw "Identifier has already been declared".
// We simply reuse the constants from code.js.

const BATCHES_HEADERS = [
  "batch_id",
  "dataset_batch",
  "frame_id",
  "source_name",
  "created_at",
  "youtube_url",
  "video_time_sec",
  "stop_time_formatted",
  "youtube_link_time",
  "capture_mime_type",
  "capture_width",
  "capture_height",
  "capture_drive_file_id",
  "capture_image_url",
  "capture_image_base64", // kept for schema stability but left blank (images live in Drive; use capture_image_url)
  "grid_box_64_json",
  "labeled_pieces_json",
  "labeled_count",
  "unlabeled_rule"
];

const PIECES_HEADERS = [
  "batch_id",
  "frame_id",
  "youtube_url",
  "video_time_sec",
  "youtube_link_time",
  "coord",
  "side",
  "piece_th",
  "piece_en",
  "class_name",
  "capture_drive_file_id",
  "capture_image_url",
  "grid_box_64_json"
];

function setupMakrukDatasetSheets() {
  // ถ้าเปิด Apps Script จากในไฟล์ Sheet อยู่แล้วจะใช้ไฟล์ปัจจุบัน แต่ถ้าเป็น Standalone Script จะสร้างไฟล์ใหม่ให้
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    ss = SpreadsheetApp.create(SPREADSHEET_NAME);
  }

  const batchesSheet = ensureSheetWithHeaders_(ss, BATCHES_SHEET_NAME, BATCHES_HEADERS, "#065f46");
  const piecesSheet  = ensureSheetWithHeaders_(ss, PIECES_SHEET_NAME, PIECES_HEADERS, "#1e3a8a");

  // ลบ Sheet1 เริ่มต้นออกถ้ามีชีตอื่นอยู่แล้วและ Sheet1 ว่างเปล่า
  const defaultSheet = ss.getSheetByName("Sheet1");
  if (defaultSheet && ss.getSheets().length > 2 && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
  }

  Logger.log("สร้างชีตและ Header เรียบร้อยแล้ว: " + ss.getUrl());
  return {
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    sheets: [batchesSheet.getName(), piecesSheet.getName()]
  };
}

/**
 *  Helper: สร้างชีตถ้ายังไม่มี และเขียน Header + จัดรูปแบบแถวหัวตาราง
 */
function ensureSheetWithHeaders_(ss, sheetName, headers, headerBgColor) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  // เขียน Header ลงแถวที่ 1
  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setValues([headers]);

  // จัดรูปแบบ Header ให้ดูง่ายและตรึงแถวบนสุด
  headerRange
    .setBackground(headerBgColor)
    .setFontColor("#ffffff")
    .setFontWeight("bold")
    .setFontSize(10)
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);

  sheet.setRowHeight(1, 32);
  sheet.setFrozenRows(1);

  // ปรับความกว้างคอลัมน์เบื้องต้น (จำกัดไม่ให้คอลัมน์ JSON/Base64 กว้างเกินไปจนล้นจอ)
  for (let col = 1; col <= headers.length; col++) {
    const colName = headers[col - 1];
    if (colName.endsWith("_json") || colName.endsWith("_base64")) {
      sheet.setColumnWidth(col, 220);
    } else if (colName.endsWith("_url") || colName.endsWith("_link_time")) {
      sheet.setColumnWidth(col, 200);
    } else {
      sheet.setColumnWidth(col, 140);
    }
  }

  // เปิด Filter ที่แถว Header
  if (!sheet.getFilter() && sheet.getMaxRows() >= 1) {
    sheet.getRange(1, 1, Math.max(2, sheet.getMaxRows()), headers.length).createFilter();
  }

  return sheet;
}
import type { BatchPayload, GasResponse } from "./types";

/**
 * POST a batch to the Google Apps Script web app.
 * GAS requires the request to be a "simple" request, so we send
 * Content-Type: text/plain to avoid a CORS preflight.
 */
export async function submitBatch(
  apiUrl: string,
  payload: BatchPayload
): Promise<GasResponse> {
  if (!apiUrl) {
    throw new Error(
      "ยังไม่ได้ตั้งค่า GAS API URL — กรุณาใส่ NEXT_PUBLIC_GAS_API_URL ใน .env.local (ตอน dev) หรือใน Vercel Environment Variables (ตอน deploy) แล้ว redeploy"
    );
  }

  const res = await fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
    // GAS redirects to googleusercontent; follow it
    redirect: "follow",
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }

  // GAS normally replies with JSON, but when following the redirect chain the
  // final body can occasionally be an HTML page (e.g. a Drive interstitial)
  // even though doPost already committed the row. Read as text first and try
  // to parse JSON; if it isn't JSON, throw a clear, actionable error.
  const text = await res.text();
  let data: GasResponse;
  try {
    data = JSON.parse(text) as GasResponse;
  } catch {
    throw new Error(
      "เซิร์ฟเวอร์ตอบกลับไม่ใช่ JSON (อาจเป็นหน้า redirect ของ Google) " +
        "— ตรวจสอบว่า Deploy เป็น 'Anyone' และ doPost ไม่ error " +
        `(HTTP ${res.status}, ตัวอย่างตอบกลับ: ${text.slice(0, 120).replace(/\s+/g, " ")}…)`
    );
  }
  return data;
}

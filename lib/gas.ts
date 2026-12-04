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

  const data = (await res.json()) as GasResponse;
  return data;
}

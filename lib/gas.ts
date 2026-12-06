import type { BatchPayload, DatasetItem, GasResponse } from "./types";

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

export async function fetchDatasets(apiUrl: string): Promise<DatasetItem[]> {
  if (!apiUrl) {
    throw new Error(
      "ยังไม่ได้ตั้งค่า GAS API URL — กรุณาใส่ NEXT_PUBLIC_GAS_API_URL ใน .env.local"
    );
  }
  const res = await fetch(apiUrl, { method: "GET", redirect: "follow" });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }
  const text = await res.text();
  let data: { status: string; data?: DatasetItem[]; message?: string };
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      "เซิร์ฟเวอร์ตอบกลับไม่ใช่ JSON — ตรวจสอบว่า Deploy เป็น 'Anyone' " +
        `(ตัวอย่าง: ${text.slice(0, 120).replace(/\s+/g, " ")}…)`
    );
  }
  if (data.status !== "success") {
    throw new Error(data.message || "โหลดรายการ dataset ไม่สำเร็จ");
  }
  return Array.isArray(data.data) ? data.data : [];
}

export function driveFileIdFromUrl(url: string): string {
  const m = String(url).match(/[?&]id=([^&]+)/) || String(url).match(/\/d\/([^/]+)/);
  return m ? m[1] : "";
}

export function driveThumbUrl(url: string, size = 512): string {
  const id = driveFileIdFromUrl(url);
  return id ? `https://lh3.googleusercontent.com/d/${id}=w${size}` : url;
}

const CACHE_KEY = "makruk_datasets_cache_v1";

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof sessionStorage !== "undefined";
}

export async function fetchDatasetsCached(
  apiUrl: string,
  opts: { force?: boolean } = {}
): Promise<DatasetItem[]> {
  if (!opts.force && isBrowser()) {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as DatasetItem[];
        if (Array.isArray(parsed)) return parsed;
      } catch {
        sessionStorage.removeItem(CACHE_KEY);
      }
    }
  }
  const data = await fetchDatasets(apiUrl);
  if (isBrowser()) {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(data));
  }
  return data;
}

export function updateDatasetInCache(
  dataset: number | string,
  updatedItem: Partial<DatasetItem>
): void {
  if (!isBrowser()) return;
  const raw = sessionStorage.getItem(CACHE_KEY);
  if (!raw) return;
  let list: DatasetItem[];
  try {
    list = JSON.parse(raw) as DatasetItem[];
  } catch {
    return;
  }
  if (!Array.isArray(list)) return;
  const idx = list.findIndex((d) => String(d.dataset) === String(dataset));
  if (idx < 0) return;
  list[idx] = { ...list[idx], ...updatedItem };
  sessionStorage.setItem(CACHE_KEY, JSON.stringify(list));
}

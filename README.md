# Makruk Thai Dataset Annotator (Next.js + TypeScript)

เว็บแอปสำหรับติดป้ายกำกับ (label) ชุดข้อมูลหมากรุกไทย กระดาน 8×8 = 64 ช่อง จากวิดีโอ YouTube
Capture เพียง 1 รูปต่อชุด → ตัดเป็น 64 ช่อง → บันทึกภาพลง Google Drive + ข้อมูลลง Google Sheets
ผ่าน Google Apps Script (GAS) Web App

Frontend: **Next.js 15 (App Router) + TypeScript + Tailwind CSS** — build เป็น static, deploy บน **Vercel**
Backend: **Google Apps Script** (`GAS/`) — deploy แยกต่างหาก

---

## โครงสร้างโปรเจกต์

```text
.
├── app/
│   ├── layout.tsx          # Root layout + metadata
│   ├── page.tsx            # หน้าแรก -> <MakrukLabeler/>
│   └── globals.css         # Tailwind directives
├── components/
│   ├── MakrukLabeler.tsx   # คอมโพเนนต์หลัก (state + logic ทั้งหมด)
│   ├── PieceTray.tsx       # กองกลางตัวหมาก 2 กอง (ขาว/แดง) + drag source
│   ├── CellGrid.tsx        # ตาราง 8×8 = 64 ช่อง บนกรอบเขียว + drop target + highlight
│   └── PreviewModal.tsx    # Modal ตรวจสอบก่อน Submit
├── lib/
│   ├── types.ts            # TypeScript types (CellData, BatchPayload, ...)
│   ├── constants.ts        # COLS, ROWS, PIECE_OPTIONS, GAS_API_URL (อ่านจาก env)
│   ├── makruk.ts           # helpers: crop64Cells, parseTimeToSeconds, ...
│   └── gas.ts              # submitBatch() -> POST ไปยัง GAS
├── GAS/                    # Google Apps Script backend (deploy แยก)
│   ├── code.js             # doPost / doGet
│   └── init_sheet.js       # สร้าง Google Sheet + header tables
├── next.config.js
├── tailwind.config.ts
├── tsconfig.json
└── vercel.json
```

---

## สถาปัตยกรรมระบบ

```text
[Next.js (Vercel) → static client]
        │  POST (JSON + capture_image base64)
        ▼
[Google Apps Script Web App (doPost / doGet)]
        ├──► Google Drive (เก็บรูป 1 รูป/ชุด, แยกโฟลเดอร์ตาม yt_<videoId>)
        └──► Google Sheets
                  ├── Sheet: Batches        (ข้อมูลระดับเฟรม)
                  └── Sheet: Labeled_Pieces  (ตัวหมากแต่ละช่อง)
        │  GET (JSON)
        ▼
[Python / Colab training pipeline]
```

---

## เริ่มต้นใช้งาน (Local)

```bash
npm install
# สร้างไฟล์ .env.local แล้วใส่ GAS URL (ดูหัวข้อถัดไป)
npm run dev          # http://localhost:3000
```

### ตั้งค่า GAS API URL (เก็บใน .env เท่านั้น)

สร้างไฟล์ **`.env.local`** ที่ root ของโปรเจกต์ (ไฟล์นี้อยู่ใน `.gitignore` ไม่ถูก commit):

```bash
NEXT_PUBLIC_GAS_API_URL=https://script.google.com/macros/s/XXXXXXXX/exec
```

> โค้ดอ่านค่าผ่าน `process.env.NEXT_PUBLIC_GAS_API_URL` ใน `lib/constants.ts`
> — **ไม่มี** hardcode URL สำรอง ถ้ายังไม่ตั้งค่า ปุ่ม Submit จะแจ้ง error ชัดเจน
> (prefix `NEXT_PUBLIC_` จำเป็น เพราะถูกใช้ใน client component)

---

## ตั้งค่า Backend (Google Apps Script)

1. เปิด Google Sheet → **Extensions → Apps Script**
2. วางโค้ดจาก `GAS/init_sheet.js` แล้วรันฟังก์ชัน `setupMakrukDatasetSheets`
   → จะสร้างชีต `Batches` และ `Labeled_Pieces` พร้อม header
3. วางโค้ดจาก `GAS/code.js` (แทนที่/รวมในไฟล์เดียวกันได้)
4. แก้ `ROOT_DRIVE_FOLDER_ID` ใน `code.js` ให้เป็นโฟลเดอร์ Drive ของคุณ
5. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
6. คัดลอก Web App URL (`.../exec`) มาใส่ใน `.env.local`

---

## Deploy บน Vercel

### วิธีที่ 1 — ผ่าน GitHub (แนะนำ)

```bash
git init
git add .
git commit -m "feat: Makruk labeler in Next.js + TypeScript"
git branch -M main
git remote add origin https://github.com/<your-username>/markruk-thai.git
git push -u origin main
```

จากนั้น:
1. เข้า [vercel.com/new](https://vercel.com/new) → Import repository
2. Framework Preset: **Next.js** (ตรวจอัตโนมัติ)
3. เพิ่ม **Environment Variable**:
   - Key: `NEXT_PUBLIC_GAS_API_URL`
   - Value: Web App URL ของคุณ (`.../exec`)
4. กด **Deploy**

### วิธีที่ 2 — ผ่าน Vercel CLI

```bash
npm i -g vercel
vercel                          # deploy preview
vercel env add NEXT_PUBLIC_GAS_API_URL   # ใส่ค่า env (ทำครั้งเดียว)
vercel --prod                   # deploy production
```

> **สำคัญ:** ค่า `NEXT_PUBLIC_*` ถูกฝังตอน build — ถ้าเปลี่ยนค่า ต้อง **redeploy** ใหม่ทุกครั้ง

---

## คุณสมบัติหลัก

| ฟีเจอร์ | รายละเอียด |
|---|---|
| วาง/อัปโหลดรูป | วางจาก clipboard (Cmd+V / Ctrl+V) หรืออัปโหลดไฟล์ — เปลี่ยนรูปทับได้ตลอดจนพอใจ |
| Capture 1 รูป | ตัดเฉพาะกรอบ 64 ช่อง (optional: จับภาพหน้าจอแบบเดิม) |
| Grid 8×8 | ลากย้าย/ปรับขนาดกรอบ (ล็อกจัตุรัสได้) + auto-fit ตามรูป (portrait/landscape) |
| กองกลาง 2 กอง | ลากตัวหมากจากกองขาว/แดงไปวางในช่อง (จำนวนเหลือแสดงต่อตัว) |
| Highlight เป้าหมาย | ระหว่างลาก ช่องเป้าหมายติดเขียว = วางได้, แดง = วางไม่ได้ (สีต่าง) |
| กฎสี | 1 ช่อง = 1 ตัว · แทนที่ได้เฉพาะสีเดียวกัน (ตัวเก่ากลับกอง) · ห้ามสีปนกัน |
| คืนตัวหมาก | ดับเบิลคลิกช่อง = คืนตัวหมากเข้ากอง |
| Crop 64 ช่อง | ตัดภาพย่อย 96×96 ต่อช่องสำหรับตรวจสอบ |
| YouTube timestamp | แปลง `mm:ss` → `youtu.be/...?t=xxx` |
| Submit → GAS | POST JSON + base64 ไปบันทึก Drive & Sheets |

---

## แก้ไขบั๊กสำคัญจากเวอร์ชันเดิม (`index.md`)

1. **ฟิลด์ไม่ตรงกับ GAS** — เดิมส่ง `frameId`/`cells` แต่ GAS ต้องการ
   `frame_id`/`labeled_pieces`/`capture_image`; ตอนนี้แปลงให้ตรงใน `lib/makruk.ts` (`toLabeledPieces`)
2. **ภาพ Capture ไม่เคยถูกส่ง** — เดิมเก็บใน state อย่างเดียว;
   ตอนนี้แนบ `capture_image.base64` ไปกับ payload
3. **Crop คำนวณสเกลผิด** — เดิมใช้ `stage.getBoundingClientRect()` ปนกับ `gridBox`;
   ตอนนี้ใช้ `clientWidth/naturalWidth` ของ `<img>` โดยตรง (`crop64Cells`)
4. **เป็นไฟล์ `.md`** — เดิมเป็น component เดียวใน markdown รันไม่ได้;
   ตอนนี้เป็นโปรเจกต์ Next.js + TS ที่ build ได้จริง

---

## Scripts

```bash
npm run dev         # dev server
npm run build       # production build (static)
npm run start       # run production build
npm run lint        # eslint
npm run type-check  # tsc --noEmit
```

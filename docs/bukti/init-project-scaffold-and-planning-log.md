# Log sesi: perencanaan dan scaffold proyek

> **Catatan:** log ini dirangkum oleh Claude (Claude Code) dari percakapan satu sesi, tanggal 2026-12-17. Prompt pengguna dikutip apa adanya dari transkrip sesi. Bagian lain adalah ringkasan Claude. Log ini tidak memuat password maupun isi `.env`.

## Ringkasan alur

| # | Prompt (singkat) | Hasil utama |
|---|---|---|
| 1 | Wawancara (maks. 8 pertanyaan) → PRD | `docs/prd.md` |
| 2 | Rancang ERD PostgreSQL | `docs/erd.md` |
| 3 | Review ERD terhadap PRD (tanpa ubah file) | Daftar masalah, urut prioritas |
| 4 | "Perbaiki semua" | `docs/erd.md` v0.2, `docs/prd.md` disesuaikan |
| 5 | Tulis kontrak REST API | `docs/api-contract.md` |
| 6 | Review kontrak API | Daftar masalah |
| 7 | "Perbaiki semua" | `docs/api-contract.md` v0.2 |
| 8 | `/init` | `CLAUDE.md` |
| 9 | Pecah CLAUDE.md menjadi tiga file | `CLAUDE.md`, `frontend/CLAUDE.md`, `backend/CLAUDE.md` |
| 10 | "Ya, perbarui PRD" | Pertanyaan stack di PRD ditutup |
| 11 | Selesaikan pertanyaan terbuka | PRD §8 tanpa pertanyaan terbuka |
| 12 | Lengkapi endpoint yang belum ada | `docs/api-contract.md` v0.3 (16 endpoint) |
| 13 | Scaffold frontend, backend, Docker | Proyek bisa dijalankan dan diuji |
| 14 | Tulis log ini | File ini |

## 1. Daftar prompt (berurutan, dikutip apa adanya)

### Prompt 1 (12:39 UTC)

```text
Saya ingin membuat aplikasi "Generator Picking List" untuk gudang toko online (1 gudang, tanpa login).

Masalah: saat banyak pesanan masuk, picker mengambil barang per order dan bolak-balik ke rak yang sama, sehingga waktu terbuang.
Tujuan: menggabungkan beberapa pesanan menjadi satu daftar ambil barang yang diurutkan berdasarkan lokasi rak.

Wawancarai saya dulu: ajukan maksimal 8 pertanyaan tentang fitur dengan tools ask question, alur kerja picker, dan batasan. Setelah saya jawab, tulis PRD singkat di docs/prd.md berisi: tujuan, user story, fitur MVP, fitur tambahan, fitur di luar cakupan.
```

### Prompt 2 (12:52 UTC)

```text
Berdasarkan @docs/prd.md, rancang ERD untuk PostgreSQL. Tulis di docs/erd.md sebagai blok mermaid erDiagram, lengkap dengan PK, FK, tipe data, dan kardinalitas relasi.

Tabel untuk MVP saja: products (sku, nama, lokasi_rak, stok), orders (nomor, pelanggan, created_at), order_items (qty), picking_lists (created_at), picking_list_orders (penghubung, order_id UNIQUE agar satu pesanan hanya masuk satu picking list).

Jangan simpan total qty di tabel: total dihitung dari order_items. Tulis constraint di bawah diagram. Jangan buat tabel untuk fitur tambahan dulu.
```

### Prompt 3 (13:00 UTC)

```text
Review @docs/erd.md terhadap @docs/prd.md memakai checklist ini:
- Kelengkapan: semua entitas di PRD sudah ada?
- Kardinalitas: bisakah pesanan tanpa item? Bisakah satu pesanan masuk dua picking list?
- Tipe data: qty dan stok integer? Waktu pakai timestamptz?
- Pengurutan: apakah format lokasi_rak menjamin A-02 tampil sebelum A-10?
- Constraint: qty minimal 1, stok tidak negatif, satu barang tidak dobel dalam satu pesanan?
Daftar masalah urut prioritas. Jangan ubah file dulu.
```

### Prompt 4 (13:02 UTC)

```text
Perbaiki semua
```

### Prompt 5 (13:15 UTC)

```text
Tulis kontrak REST API di docs/api-contract.md berdasarkan @docs/prd.md dan @docs/erd.md. Ikuti standar dan contoh di bawah ini persis, dan tulis request serta response (sukses dan error) untuk SETIAP endpoint.

=== STANDAR UMUM ===
- URL memakai kata benda jamak dan kebab-case. Aksi ditentukan oleh method HTTP.
- Request dan response: Content-Type application/json. Semua field camelCase.
- Waktu: ISO 8601 UTC. Qty dan id: number, bukan string.
- Sukses satu data: { "data": {...} }
- Sukses daftar: { "data": [...], "meta": { "page", "limit", "total", "totalPages" } }. Daftar kosong tetap 200 dengan data [].
- Error: { "error": { "code", "message", "details", "requestId" } }
  - code: UPPER_SNAKE_CASE, stabil, dipakai oleh program
  - message: Bahasa Indonesia, aman ditampilkan ke pengguna
  - details: array { field, message }, [] jika tidak ada
  - requestId: sama dengan header response X-Request-Id, dipakai untuk mencari log
- Setiap response menyertakan header X-Request-Id.
- Error 500 tidak membocorkan SQL, stack trace, atau nama tabel.
- Client hanya mengirim orderIds. Qty dan lokasi rak selalu diambil server dari database.

=== KODE ERROR ===
400 VALIDATION_ERROR          input tidak valid atau JSON rusak
404 ORDER_NOT_FOUND           ada orderId yang tidak dikenal
404 PICKING_LIST_NOT_FOUND    picking list tidak ada
404 ROUTE_NOT_FOUND           endpoint tidak ada
409 ORDER_ALREADY_PROCESSED   pesanan sudah masuk picking list lain
500 INTERNAL_ERROR            kesalahan server

=== 1. GET /api/orders ===
Query: status = baru | diproses (opsional), page (default 1), limit (1-100, default 100)
Status dihitung: "baru" jika belum masuk picking list, "diproses" jika sudah.

Request:
GET /api/orders?status=baru&page=1&limit=100

Response 200:
{
  "data": [
    {
      "id": 1,
      "nomor": "ORD-001",
      "pelanggan": "Toko Melati",
      "status": "baru",
      "createdAt": "2026-12-17T03:00:00.000Z",
      "items": [
        { "productId": 4, "sku": "BRG-004", "nama": "Beras 5 kg", "qty": 2 }
      ]
    }
  ],
  "meta": { "page": 1, "limit": 100, "total": 8, "totalPages": 1 }
}

Error: 400 VALIDATION_ERROR

=== 2. POST /api/picking-lists ===
Body: orderIds = array integer positif, minimal 1, tanpa duplikat

Request:
POST /api/picking-lists
Content-Type: application/json
{ "orderIds": [1, 2, 3] }

Response 201, dengan header Location: /api/picking-lists/1
(contoh dipendekkan, hasil sebenarnya 6 lines; lines selalu urut lokasiRak lalu sku)
{
  "data": {
    "id": 1,
    "createdAt": "2026-12-17T03:15:00.000Z",
    "orders": [
      { "id": 1, "nomor": "ORD-001", "pelanggan": "Toko Melati" },
      { "id": 2, "nomor": "ORD-002", "pelanggan": "Warung Bu Sri" },
      { "id": 3, "nomor": "ORD-003", "pelanggan": "Toko Berkah" }
    ],
    "lines": [
      {
        "productId": 4,
        "sku": "BRG-004",
        "nama": "Beras 5 kg",
        "lokasiRak": "A-01-01",
        "totalQty": 3,
        "orders": [
          { "orderId": 1, "nomor": "ORD-001", "qty": 2 },
          { "orderId": 3, "nomor": "ORD-003", "qty": 1 }
        ]
      }
    ]
  }
}

Response 400:
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "orderIds", "message": "Pilih minimal 1 pesanan" }],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}

Response 404:
{
  "error": {
    "code": "ORDER_NOT_FOUND",
    "message": "Pesanan tidak ditemukan",
    "details": [{ "field": "orderIds", "message": "ID 999 tidak ditemukan" }],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}

Response 409:
{
  "error": {
    "code": "ORDER_ALREADY_PROCESSED",
    "message": "ORD-001 sudah masuk picking list lain",
    "details": [{ "field": "orderIds", "message": "ORD-001 sudah diproses" }],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}

=== 3. GET /api/picking-lists ===
Query: page (default 1), limit (1-100, default 20). Urut terbaru dulu.

Request:
GET /api/picking-lists?page=1&limit=20

Response 200:
{
  "data": [
    { "id": 1, "createdAt": "2026-12-17T03:15:00.000Z", "orderCount": 3, "lineCount": 6, "totalQty": 22 }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}

Error: 400 VALIDATION_ERROR

=== 4. GET /api/picking-lists/:id ===
Request:
GET /api/picking-lists/1

Response 200: bentuknya sama persis dengan response 201 di nomor 2, tanpa header Location. Tulis lengkap di dokumen.

Response 404:
{
  "error": {
    "code": "PICKING_LIST_NOT_FOUND",
    "message": "Picking list tidak ditemukan",
    "details": [],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}

Error lain: 400 VALIDATION_ERROR jika id bukan integer positif.

=== BERLAKU DI SEMUA ENDPOINT ===
Response 500:
{
  "error": {
    "code": "INTERNAL_ERROR",
    "message": "Terjadi kesalahan pada server. Coba lagi.",
    "details": [],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}

Akhiri dokumen dengan definisi tipe TypeScript: Order, PickingList, PickingListSummary, ApiSuccess<T>, ApiList<T>, ApiErrorBody. Jangan menulis kode aplikasi dulu.
```

### Prompt 6 (13:19 UTC)

```text
Review api-contract.md terhadap prd.md dan erd.md
```

### Prompt 7 (13:20 UTC)

```text
Perbaiki semua
```

### Prompt 8 (13:29 UTC)

_Slash command._

```text
/init
```

### Prompt 9 (13:31 UTC)

_Ditempel (pasted) oleh pengguna; isinya dikutip di bawah._

```text
Rapikan CLAUDE.md menjadi tiga file.

1. CLAUDE.md (root):
- Struktur: frontend/ React + shadcn/ui (5173), backend/ Express + PostgreSQL (3000), docs/ prd, erd, api-contract sebagai ACUAN
- Perintah: docker compose up -d, npm run dev (frontend + backend), npm run test (test kedua sisi), npm run db:reset
- Aturan: ikuti @docs/erd.md dan @docs/api-contract.md; ubah dokumen dulu baru kode; qty = integer; teks UI & error Bahasa Indonesia; jangan baca/commit .env; fungsi/komponen baru wajib ada test

2. frontend/CLAUDE.md:
- UI pakai shadcn/ui dari @/components/ui, tambah dengan npx shadcn@latest add <nama>
- Komponen fitur di src/features, class pakai cn(), warna via variabel tema
- API lewat src/api/client.ts, tombol minimal 44x44 px karena dipakai di tablet

3. backend/CLAUDE.md:
- Validasi input dengan Zod di route, logika bisnis di src/services/, format data/meta/error sesuai docs/api-contract.md
- Qty dan lokasi rak selalu dari database
- BEGIN/COMMIT + SELECT ... FOR UPDATE saat membuat picking list
- Query berparameter ($1, $2); ubah schema → update docs/erd.md

Isi singkat, hanya fakta dan aturan. Jangan mengarang file yang belum ada.
```

### Prompt 10 (13:33 UTC)

```text
Ya, perbarui PRD
```

### Prompt 11 (13:34 UTC)

```text
selesaikan pertanyaan terbuka dengan tools ask question
```

### Prompt 12 (13:38 UTC)

```text
lengkapi kontrak API untuk endpoint yang belum ada berdasarkan @docs/erd.md @docs/prd.md
```

### Prompt 13 (13:45 UTC)

_Ditempel (pasted) oleh pengguna; isinya dikutip di bawah._

```text
Berdasarkan @CLAUDE.md, @docs/erd.md, dan @docs/api-contract.md, scaffold:
- frontend/ (Vite + React + TypeScript + Tailwind + shadcn/ui + Vitest + Testing Library)
- backend/ (Express + TypeScript + pg + Zod + Vitest + Supertest)
- docker-compose.yml, .env.example, .gitignore (wajib memuat .env, node_modules, .claude/settings.local.json)
- script root: dev (frontend & backend dengan concurrently), test (kedua sisi berurutan), db:reset (docker compose down -v lalu up -d --wait)
Jangan implementasi fitur dulu.
```

### Prompt 14 (14:17 UTC)

```text
Tulis docs/bukti/init-project-scaffold-and-planning-log.md dari percakapan sesi ini saja:
- Daftar prompt saya, berurutan, dikutip apa adanya
- Jawaban dan keputusan yang saya ambil
- File yang dibuat atau diubah
- Masalah yang muncul dan cara menyelesaikannya
Jangan mengarang. Kalau ada bagian percakapan yang sudah tidak terlihat olehmu, tulis "tidak tersedia". Jangan menyertakan password atau isi .env. Beri catatan di atas bahwa log ini dirangkum oleh Claude.
```

## 2. Jawaban dan keputusan pengguna

### Wawancara PRD (prompt #1)

Jawaban atas pertanyaan wawancara, dikutip dari jawaban pengguna:

| Pertanyaan | Jawaban |
|---|---|
| Bagaimana data pesanan masuk ke aplikasi Generator Picking List? | Input manual |
| Seperti apa format kode lokasi rak di gudang Anda saat ini? | Zona-Lorong-Rak-Level |
| Bagaimana picker akan memakai picking list saat mengambil barang? | HP/tablet di gudang |
| Berapa banyak pesanan yang biasanya digabung dalam satu picking list (satu batch)? | Sampai 20 order |
| Dari mana aplikasi tahu lokasi rak setiap SKU (data master produk)? | Kelola di aplikasi |
| Setelah barang diambil secara gabungan, bagaimana barang dipisah kembali per pesanan? | Tampilkan rincian per order |
| Fitur apa saja yang Anda inginkan selain menggabungkan & mengurutkan per rak? | Centang item terambil, Tandai stok kurang, Riwayat picking list, Scan barcode |
| Apa batasan teknis untuk aplikasi ini? | Web app + server/database |

### Keputusan lain

| Prompt | Keputusan |
|---|---|
| #3 | Review saja; file tidak boleh diubah dulu. |
| #4, #7 | Semua masalah hasil review diperbaiki ("Perbaiki semua"). |
| #9 | CLAUDE.md dipecah menjadi tiga file: hanya fakta dan aturan, tanpa mengarang file yang belum ada. |
| #10 | PRD diperbarui untuk menutup pertanyaan stack (React + shadcn/ui, Express, PostgreSQL, Docker Compose). |
| #11 | SKU baru **wajib lewat master produk**. |
| #11 | Pesanan **boleh dikeluarkan dari picking list yang masih berjalan**; centang direset. |
| #11 | Server di-hosting di **PC lokal di gudang**. |
| #13 | Dependency dikelola dengan **npm workspaces**. |
| #13 | Skema database dari ERD **ikut dibuat** di scaffold. |
| #13 | Contoh test menguji **infrastruktur kontrak** (X-Request-Id, 404/400/500), bukan fitur. |
| #13 | Rencana scaffold disetujui pengguna dari plan mode sebelum file dibuat. |

Tidak ada aksi Claude yang ditolak pengguna selama sesi ini.

## 3. File yang dibuat atau diubah

| Prompt | File | Keterangan |
|---|---|---|
| #1 | `docs/prd.md` | Dibuat: tujuan, user story, fitur MVP, fitur tambahan, di luar cakupan. |
| #2 | `docs/erd.md` | Dibuat: diagram mermaid, constraint di bawah diagram. |
| #4 | `docs/erd.md` | Ditulis ulang menjadi v0.2. |
| #4 | `docs/prd.md` | Disesuaikan: `stok` hanya informasi, `pelanggan` di M2. |
| #5 | `docs/api-contract.md` | Dibuat: endpoint 1–4 dan tipe TypeScript. |
| #7 | `docs/api-contract.md` | Diperbaiki menjadi v0.2. |
| #8 | `CLAUDE.md` | Dibuat lewat `/init`. |
| #9 | `CLAUDE.md`, `frontend/CLAUDE.md`, `backend/CLAUDE.md` | Ditulis ulang menjadi tiga file. |
| #10 | `docs/prd.md` | Stack ditetapkan (M9). |
| #11 | `docs/prd.md` | §8 diisi tabel keputusan. |
| #11 | `docs/api-contract.md` | Disesuaikan dengan keputusan tersebut. |
| #12 | `docs/api-contract.md` | v0.3: endpoint 5–16, enam kode error baru, bagian Peta endpoint dan Konkurensi. |
| #13 | `package.json`, `docker-compose.yml`, `.env.example`, `.gitignore` | Dibuat: workspaces dan script `dev`/`test`/`db:reset`, PostgreSQL 16 + healthcheck, contoh variabel environment (nilai contoh, bukan rahasia), ignore `.env`/`node_modules`/`.claude/settings.local.json`. |
| #13 | `backend/package.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts` | Dibuat: konfigurasi backend. |
| #13 | `backend/src/app.ts`, `server.ts`, `routes/index.ts`, `services/.gitkeep` | Dibuat: aplikasi Express; router masih kosong tanpa endpoint fitur. |
| #13 | `backend/src/http/errors.ts`, `request-id.ts`, `json-body.ts`, `error-handler.ts` | Dibuat: aturan umum kontrak API. |
| #13 | `backend/src/db/pool.ts` | Dibuat: pool PostgreSQL; `bigint` dibaca sebagai number. |
| #13 | `backend/db/init/001_schema.sql`, `002_triggers.sql` | Dibuat: disalin dari `docs/erd.md`. |
| #13 | `backend/test/app.test.ts`, `pool.test.ts` | Dibuat: 20 test backend. |
| #13 | `frontend/package.json`, `vite.config.ts`, `tsconfig*.json`, `components.json`, `index.html` | Dibuat: konfigurasi frontend. |
| #13 | `frontend/src/main.tsx`, `App.tsx`, `index.css`, `lib/utils.ts`, `test/setup.ts`, `features/.gitkeep` | Dibuat: kerangka aplikasi tanpa layar fitur. |
| #13 | `frontend/src/components/ui/button.tsx` | Dibuat oleh `npx shadcn@latest add button`, lalu diubah agar semua ukuran minimal 44×44 px. |
| #13 | `frontend/src/api/client.ts`, `api/types.ts` | Dibuat: klien API; tipe disalin dari kontrak. |
| #13 | `frontend/src/App.test.tsx`, `api/client.test.ts`, `components/ui/button.test.tsx`, `lib/utils.test.ts` | Dibuat: 19 test frontend. |
| #13 | `package-lock.json` | Dibuat oleh `npm install`. |
| #13 | `CLAUDE.md`, `backend/CLAUDE.md` | Diubah: perintah setup, cara menjalankan satu test, aturan `jsonBody`/`ApiError`. |
| #13 | `.env` | Disalin dari `.env.example` untuk verifikasi; tidak dibaca dan diabaikan git. |
| #14 | `docs/bukti/init-project-scaffold-and-planning-log.md` | File ini. |

Belum ada commit selama sesi ini.

## 4. Masalah yang muncul dan penyelesaiannya

### Dokumen (prompt #3–#12)

| Masalah | Penyelesaian |
|---|---|
| Review ERD (#3) menemukan 8 masalah. | Semua diperbaiki di ERD v0.2 (#4). Perubahannya tercatat di bagian "Riwayat perubahan" `docs/erd.md`, antara lain: <br>• item pesanan dalam batch dikunci (T-5); <br>• pesanan minimal 1 item (T-1); <br>• centang direset saat pesanan keluar dari batch (T-6); <br>• UPDATE `picking_list_orders` dilarang (T-4); <br>• picking list minimal 1 pesanan (T-2); <br>• regex lokasi diperketat dan urutan zona dibuat tidak bergantung locale. |
| Trigger ERD perlu dibuktikan berjalan. | SQL diuji di container sementara `postgres:16-alpine`. Semua kasus berperilaku sesuai harapan, lalu container dihapus. Ada satu catatan: menghapus pesanan yang ada di batch ditolak dengan pesan T-5, bukan pesan FK. |
| Contoh `lokasiRak: "A-01-01"` di prompt #5 tidak cocok dengan format ERD (Zona-Lorong-Rak-Level). | Contoh diubah menjadi `A-01-01-1`, dan perubahan ini diberitahukan ke pengguna. |
| Lebih dari 20 `orderIds` akan ditolak trigger T-3 dan berakhir sebagai 500. | Ditambah validasi maksimal 20 (400 `VALIDATION_ERROR`). |
| Balapan dua request membuat picking list dari pesanan yang sama. | Dipetakan ke 409 `ORDER_ALREADY_PROCESSED`. Di v0.3 dibuat bagian Konkurensi yang memetakan semua pelanggaran constraint/trigger ke 4xx. |
| Review kontrak API (#6) menemukan 9 masalah. | Semua diperbaiki di v0.2 (#7) dan tercatat di "Riwayat perubahan" `docs/api-contract.md`. |
| Konsistensi contoh JSON di kontrak perlu dicek. | Skrip validasi di folder scratchpad mengecek JSON, `requestId`, total qty, urutan rak, progres, kode error (contoh = tabel = union TypeScript), dan anchor tautan. v0.2 dan v0.3 lulus tanpa kegagalan. |
| Blok TypeScript di kontrak belum pernah dikompilasi, karena `tsc` belum terpasang saat itu. | Dicatat sebagai keterbatasan. Di scaffold (#13), tipe yang sama dipakai di `frontend/src/api/types.ts` dan lolos `tsc -b` saat build. |
| Saat `/init` (#8), ditemukan konfigurasi Codex di folder home pengguna. | Isinya tidak dibaca. Pengguna disarankan memakai `/import` atau `claude import`. |
| Memuat dokumen acuan dengan `@` di CLAUDE.md akan menambah sekitar 1.300 baris ke setiap sesi. | CLAUDE.md root memakai path biasa, bukan import `@`. Alasannya dijelaskan ke pengguna. |
| Saran tombol commit di akhir giliran ditolak aplikasi karena aksi commit sedang tidak tersedia. | Ringkasan akhir dikirim ulang tanpa tombol commit. Tidak ada commit yang dibuat. |

### Scaffold (prompt #13)

| Masalah | Penyelesaian |
|---|---|
| npm memasang TypeScript 7, yang menghapus opsi `baseUrl` (`TS5102`), sehingga build frontend gagal. | `baseUrl` dihapus dari `frontend/tsconfig.json` dan `tsconfig.app.json`; `paths` tetap relatif. |
| Typecheck backend gagal (`TS7006`, `req`/`res` bertipe `any`) karena `jsonBody` diberikan sebagai array ke `router.post`. | Ditulis `...jsonBody` (di-*spread*), termasuk di contoh pemakaian di komentar. |
| `npx shadcn@latest add button` menambah paket npm `cn` yang tidak dikenal. | Paket diperiksa dulu: maintainer-nya shadcn, repo-nya `shadcn-ui/cn`, pengganti clsx + tailwind-merge. `@/lib/utils` dijadikan re-export dari `cn`, lalu `clsx` dan `tailwind-merge` dihapus agar hanya ada satu implementasi. |
| `button.tsx` memakai `class-variance-authority` yang tidak ikut terpasang. | Dipasang manual dengan `npm install -w frontend class-variance-authority`. |
| npm 11 menahan script postinstall `esbuild` (allow-scripts). | Setting tidak diubah. Dicek bahwa `tsx` tetap berjalan, karena binary datang dari `@esbuild/win32-x64`. Pengguna diberi tahu opsi `npm approve-scripts esbuild`. |
| Uji koneksi database lewat `tsx -e` menggantung. | Proses dihentikan. Diuji ulang dengan skrip berisi timeout koneksi. Muncul dua error lanjutan, yaitu top-level await di format CJS dan path Windows yang tidak didukung sebagai URL ESM. Keduanya diatasi dengan ekstensi `.mts` dan import `file:///`. Hasilnya, query berhasil dan `id` bertipe number. Skrip uji kemudian dihapus. |
| Setelah `npm run dev` dihentikan, proses node anak (tsx, vite, concurrently) masih memegang port 3000/5173 di Windows. | Setiap PID diperiksa dulu untuk memastikan semuanya berasal dari `npm run dev` sesi ini, lalu dihentikan. Port 3000/5173 dipastikan bebas. |
| Baris uji tertinggal di database setelah verifikasi trigger. | `npm run db:reset` dijalankan lagi; jumlah pesanan kembali 0. |
| Server dev Vite hanya mendengar di localhost, padahal PRD §7 menyebut akses lewat LAN/Wi-Fi gudang. | Belum diubah. Dicatat untuk pengguna: perlu `--host` atau pengaturan deploy nanti. |

### Hasil verifikasi akhir scaffold

| Pemeriksaan | Hasil |
|---|---|
| `npm run test` | Lulus: backend 20 test, frontend 19 test. |
| `npm run typecheck -w backend` dan `npm run build -w frontend` | Lulus. |
| `npm run db:reset` | 5 tabel dan 8 trigger terbentuk; T-1 menolak pesanan tanpa item. |
| `npm run dev` | `GET /api/tidak-ada` dijawab 404 `ROUTE_NOT_FOUND` dengan `X-Request-Id`, langsung ke port 3000 maupun lewat proxy Vite; halaman frontend tampil dengan `lang="id"`. |
| `git check-ignore` | `.env`, `node_modules`, dan `.claude/settings.local.json` terabaikan. |

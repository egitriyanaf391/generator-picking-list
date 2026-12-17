# Kontrak REST API — Generator Picking List

**Versi:** 0.4 · Rujukan: [prd.md](prd.md) v0.3, [erd.md](erd.md) v0.3

Dokumen ini mencakup seluruh endpoint untuk fitur MVP (PRD M1–M9): pesanan, produk, dan picking list beserta aksi centang dan pengeluaran pesanan dari batch.

## Daftar isi

- [Standar umum](#standar-umum)
- [Kode error](#kode-error)
- [Berlaku di semua endpoint](#berlaku-di-semua-endpoint)
- [Peta endpoint](#peta-endpoint)
- Picking list: [1. GET /api/orders](#1-get-apiorders) · [2. POST /api/picking-lists](#2-post-apipicking-lists) · [3. GET /api/picking-lists](#3-get-apipicking-lists) · [4. GET /api/picking-lists/:id](#4-get-apipicking-listsid)
- Pesanan: [5. GET /api/orders/:id](#5-get-apiordersid) · [6. POST /api/orders](#6-post-apiorders) · [7. PUT /api/orders/:id](#7-put-apiordersid) · [8. DELETE /api/orders/:id](#8-delete-apiordersid)
- Produk: [9. GET /api/products](#9-get-apiproducts) · [10. GET /api/products/:id](#10-get-apiproductsid) · [11. POST /api/products](#11-post-apiproducts) · [12. PUT /api/products/:id](#12-put-apiproductsid) · [13. DELETE /api/products/:id](#13-delete-apiproductsid)
- Aksi picking list: [14. PATCH /api/picking-lists/:id/lines/:productId](#14-patch-apipicking-listsidlinesproductid) · [15. DELETE /api/picking-lists/:id/orders/:orderId](#15-delete-apipicking-listsidordersorderid) · [16. DELETE /api/picking-lists/:id](#16-delete-apipicking-listsid)
- [Di luar dokumen ini](#di-luar-dokumen-ini)
- [Riwayat perubahan](#riwayat-perubahan)
- [Tipe TypeScript](#tipe-typescript)

## Standar umum

| Aspek | Aturan |
|---|---|
| URL | Kata benda jamak, kebab-case, diawali `/api`. Aksi ditentukan oleh method HTTP. |
| Format | Request dan response memakai `Content-Type: application/json`. Semua field camelCase. |
| Waktu | ISO 8601 UTC dengan milidetik, mis. `2026-12-17T03:15:00.000Z`. |
| Angka | `id`, `qty`, `stok`, `totalQty`, dan semua hitungan bertipe number, bukan string. Setiap ID dan `page` yang diterima dari client harus bilangan bulat **1 sampai 9007199254740991** (`Number.MAX_SAFE_INTEGER`). `qty` harus **1 sampai 2147483647** dan `stok` **0 sampai 2147483647** (batas kolom `integer` PostgreSQL). Nilai di luar rentang ditolak dengan 400, sehingga tidak pernah sampai ke database dan tidak kehilangan presisi di JavaScript. |
| Teks | Semua field teks dari client di-*trim* (spasi di awal dan akhir dibuang) sebelum divalidasi. Teks yang kosong setelah di-*trim* dianggap tidak diisi. |
| Sukses satu data | `{ "data": { ... } }` |
| Sukses daftar | `{ "data": [ ... ], "meta": { "page", "limit", "total", "totalPages" } }`. Daftar kosong tetap 200 dengan `"data": []`. |
| Sukses tanpa isi | `DELETE` yang menghapus sumber daya utama menjawab **204 No Content** tanpa body, tetap dengan header `X-Request-Id`. |
| Error | `{ "error": { "code", "message", "details", "requestId" } }` |
| Request ID | Setiap response (sukses maupun error) membawa header `X-Request-Id` berisi UUID. Nilainya sama dengan `error.requestId` dan dipakai untuk mencari log. Jika client mengirim header `X-Request-Id` berisi UUID yang valid, server memakai nilai itu supaya log frontend dan backend bisa dicocokkan. Nilai lain (bukan UUID, kosong, atau terlalu panjang) diabaikan dan server membuat UUID baru, sehingga teks sembarangan tidak bisa masuk ke log. |
| Sumber kebenaran | Client hanya mengirim ID dan nilai yang memang diinput pengguna. Untuk picking list: hanya `orderIds`. Untuk item pesanan: hanya `productId` dan `qty`. SKU, nama produk, lokasi rak, dan semua total selalu diambil server dari database. |

### Field error

| Field | Tipe | Aturan |
|---|---|---|
| `code` | string | UPPER_SNAKE_CASE, stabil, dipakai oleh program. |
| `message` | string | Bahasa Indonesia, aman ditampilkan ke pengguna. |
| `details` | `{ field, message }[]` | Rincian per field; `[]` jika tidak ada. Field bersarang ditulis sebagai path, mis. `items[1].qty`. |
| `requestId` | string | Sama dengan header `X-Request-Id`. |

### Paginasi

| Query | Aturan |
|---|---|
| `page` | Bilangan bulat ≥ 1, default `1`. Halaman di atas `totalPages` → 200 dengan `"data": []`. |
| `limit` | Bilangan bulat 1–100. Default berbeda per endpoint. |
| `meta.total` | Jumlah seluruh data yang cocok dengan filter. |
| `meta.totalPages` | `ceil(total / limit)`; `0` jika `total` = 0. |

### Aturan request

| Kasus | Perilaku |
|---|---|
| `POST`, `PUT`, atau `PATCH` tanpa header `Content-Type: application/json` | 400 `VALIDATION_ERROR`, `field: "body"`, "Content-Type harus application/json". Parameter seperti `; charset=utf-8` boleh ditambahkan. |
| Body kosong, atau JSON valid tetapi bukan objek (mis. `[1, 2]`, `null`, `"abc"`) | 400 `VALIDATION_ERROR`, `field: "body"`, "Body harus berupa objek JSON". |
| JSON rusak | 400 `VALIDATION_ERROR`, `field: "body"`, "Format JSON tidak valid". |
| Body pada `GET` atau `DELETE` | Diabaikan. |
| Field body yang tidak dikenal | Diabaikan. |
| Query parameter yang tidak dikenal | Diabaikan. |
| Query parameter yang dikenal dikirim lebih dari sekali (mis. `?status=baru&status=diproses`) | 400 `VALIDATION_ERROR` untuk field tersebut, mis. "Parameter status dikirim lebih dari sekali". |

### Urutan lokasi rak

Di semua response, urutan menurut `lokasiRak` mengikuti [erd.md](erd.md#nilai-turunan-tidak-disimpan):

1. Zona menurut **panjangnya** dulu, lalu urutan huruf A–Z. Jadi `A … Z`, lalu `AA, AB …`.
2. Lorong, rak, dan level dibandingkan **sebagai angka**, jadi `A-02` sebelum `A-10`. Lokasi tanpa level dianggap level 0.
3. Bila lokasinya sama, diurutkan menurut `sku`.

Pengurutan dilakukan oleh server. Implementasi di JavaScript tidak boleh memakai perbandingan string biasa, karena hasilnya akan menaruh `AA` sebelum `B`.

### Konkurensi

Perubahan yang bergantung pada status pesanan (membuat picking list, mengubah atau menghapus pesanan, mengeluarkan pesanan dari batch) dijalankan dalam satu transaksi yang mengunci baris pesanan terkait dengan `SELECT ... FOR UPDATE`. Pelanggaran constraint atau trigger di database yang tetap lolos akibat balapan dipetakan ke kode 4xx yang sama dengan pemeriksaan di aplikasi, **tidak pernah** menjadi 500:

| Pelanggaran di database | Dipetakan ke |
|---|---|
| PK `picking_list_orders(order_id)`, trigger T-5 (item terkunci) | 409 `ORDER_ALREADY_PROCESSED` |
| `UNIQUE (sku)` | 409 `SKU_ALREADY_EXISTS` |
| `UNIQUE (nomor)` | 409 `ORDER_NUMBER_ALREADY_EXISTS` |
| FK `order_items.product_id` (`ON DELETE RESTRICT`) | 409 `PRODUCT_IN_USE` |
| FK `order_items.product_id` saat insert (produk terhapus di tengah jalan) | 404 `PRODUCT_NOT_FOUND` |
| Trigger T-2 (picking list minimal 1 pesanan) | 409 `LAST_ORDER_IN_PICKING_LIST` |
| Trigger T-3 (maks. 20 pesanan) | 400 `VALIDATION_ERROR` |

## Kode error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Input tidak valid (query, path, atau body) atau JSON rusak. |
| 404 | `ORDER_NOT_FOUND` | Ada `orderId` yang tidak dikenal, atau pesanan tidak ada di picking list yang dimaksud. |
| 404 | `PRODUCT_NOT_FOUND` | Ada `productId` yang tidak dikenal. |
| 404 | `PICKING_LIST_NOT_FOUND` | Picking list tidak ada. |
| 404 | `LINE_NOT_FOUND` | Produk tidak ada di picking list yang dimaksud. |
| 404 | `ROUTE_NOT_FOUND` | Endpoint (kombinasi method + path) tidak ada. |
| 409 | `ORDER_ALREADY_PROCESSED` | Pesanan sudah masuk picking list, sehingga tidak bisa dimasukkan ke picking list lain, diubah, atau dihapus. |
| 409 | `ORDER_NUMBER_ALREADY_EXISTS` | Nomor pesanan sudah dipakai pesanan lain. |
| 409 | `SKU_ALREADY_EXISTS` | SKU sudah dipakai produk lain. |
| 409 | `PRODUCT_IN_USE` | Produk sudah pernah dipesan, sehingga tidak bisa dihapus. |
| 409 | `LAST_ORDER_IN_PICKING_LIST` | Pesanan adalah satu-satunya pesanan di picking list, sehingga tidak bisa dikeluarkan. |
| 500 | `INTERNAL_ERROR` | Kesalahan server. |

## Berlaku di semua endpoint

### Response 500

Error 500 tidak membocorkan SQL, stack trace, nama tabel, atau nama constraint. Detail teknis hanya ditulis ke log server bersama `requestId`.

```http
HTTP/1.1 500 Internal Server Error
Content-Type: application/json
X-Request-Id: 0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11

{
  "error": {
    "code": "INTERNAL_ERROR",
    "message": "Terjadi kesalahan pada server. Coba lagi.",
    "details": [],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}
```

### Response 404 — endpoint tidak ada

Berlaku untuk path yang tidak dikenal maupun method yang tidak didukung pada path yang ada (mis. `PATCH /api/orders`).

Method yang tidak didukung sengaja dijawab 404, bukan 405 Method Not Allowed. Daftar kode error dibuat sekecil mungkin, dan client tidak perlu membedakan kedua kasus itu. Bila nanti dibutuhkan, 405 bisa ditambahkan sebagai kode baru (`METHOD_NOT_ALLOWED`) beserta header `Allow`, tanpa mengubah kode yang sudah ada.

```http
GET /api/pesanan
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: 0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11

{
  "error": {
    "code": "ROUTE_NOT_FOUND",
    "message": "Endpoint tidak ditemukan",
    "details": [],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}
```

### Urutan validasi

Server memeriksa request dengan urutan berikut dan berhenti di kesalahan pertama:

1. Route ada → kalau tidak, **404 `ROUTE_NOT_FOUND`**.
2. JSON valid dan input lolos validasi → kalau tidak, **400 `VALIDATION_ERROR`**, berisi *semua* kesalahan field di `details`.
3. Data yang dirujuk ada → kalau tidak, **404 `*_NOT_FOUND`**. Sumber daya di path diperiksa sebelum ID di body.
4. Aturan bisnis → kalau dilanggar, **409**.

## Peta endpoint

| # | Method & path | Fitur PRD | Sukses |
|---|---|---|---|
| 1 | `GET /api/orders` | M2, M3 | 200 `ApiList<Order>` |
| 2 | `POST /api/picking-lists` | M3–M5 | 201 `ApiSuccess<PickingList>` |
| 3 | `GET /api/picking-lists` | M8 | 200 `ApiList<PickingListSummary>` |
| 4 | `GET /api/picking-lists/:id` | M4–M7 | 200 `ApiSuccess<PickingList>` |
| 5 | `GET /api/orders/:id` | M2 | 200 `ApiSuccess<Order>` |
| 6 | `POST /api/orders` | M2 | 201 `ApiSuccess<Order>` |
| 7 | `PUT /api/orders/:id` | M2 | 200 `ApiSuccess<Order>` |
| 8 | `DELETE /api/orders/:id` | M2 | 204 |
| 9 | `GET /api/products` | M1, M2 | 200 `ApiList<Product>` |
| 10 | `GET /api/products/:id` | M1 | 200 `ApiSuccess<Product>` |
| 11 | `POST /api/products` | M1 | 201 `ApiSuccess<Product>` |
| 12 | `PUT /api/products/:id` | M1 | 200 `ApiSuccess<Product>` |
| 13 | `DELETE /api/products/:id` | M1 | 204 |
| 14 | `PATCH /api/picking-lists/:id/lines/:productId` | M7 | 200 `ApiSuccess<PickingList>` |
| 15 | `DELETE /api/picking-lists/:id/orders/:orderId` | M3 | 200 `ApiSuccess<PickingList>` |
| 16 | `DELETE /api/picking-lists/:id` | M3 | 204 |

**Alur contoh di dokumen ini.** Picking list 1 dibuat dari ORD-001, ORD-002, dan ORD-003 (nomor 2). Picker mencentang 2 line (nomor 4), lalu line Gula Pasir (nomor 14, progres 3/6). Setelah itu admin mengeluarkan ORD-003 (nomor 15, progres 3/5).

---

## 1. GET /api/orders

Daftar pesanan beserta itemnya. Dipakai admin untuk memilih pesanan sebelum membuat picking list.

### Query

| Parameter | Tipe | Wajib | Aturan |
|---|---|---|---|
| `status` | `"baru"` \| `"diproses"` | Tidak | Tanpa parameter ini, semua pesanan ditampilkan. |
| `page` | integer | Tidak | 1 – 9007199254740991, default `1`. |
| `limit` | integer | Tidak | 1–100, default `100`. |

**Status dihitung, tidak disimpan:**

| `status` | `pickingListId` | Kondisi di database | Status PRD |
|---|---|---|---|
| `"baru"` | `null` | Pesanan belum ada di `picking_list_orders`. | *Baru* |
| `"diproses"` | ID picking list | Pesanan sudah ada di `picking_list_orders`. | *Dalam picking* dan *Sudah di-pick* |

`pickingListId` diambil dari `picking_list_orders.picking_list_id`, supaya admin bisa langsung membuka `GET /api/picking-lists/{pickingListId}` untuk memantau batch (PRD US-05).

**Urutan:**

| Filter | Urutan | Alasan |
|---|---|---|
| `status=baru` atau tanpa `status` | `createdAt` naik, lalu `id` naik (terlama dulu) | Pesanan terlama diproses lebih dulu (FIFO). |
| `status=diproses` | `createdAt` turun, lalu `id` turun (terbaru dulu) | Untuk pemantauan, batch yang baru berjalan paling relevan. |

`items` diurutkan menurut `sku`.

### Request

```http
GET /api/orders?status=baru&page=1&limit=100
```

### Response 200

Contoh di bawah diambil sebelum picking list 1 dibuat, jadi ORD-001 masih berstatus `"baru"`. Isi `data` dipendekkan menjadi 1 dari 8 pesanan.

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: 7b1e4c2a-3d5f-4a8b-9c0d-1e2f3a4b5c6d

{
  "data": [
    {
      "id": 1,
      "nomor": "ORD-001",
      "pelanggan": "Toko Melati",
      "status": "baru",
      "pickingListId": null,
      "createdAt": "2026-12-17T03:00:00.000Z",
      "items": [
        { "productId": 1, "sku": "BRG-001", "nama": "Minyak Goreng 2 L", "qty": 4 },
        { "productId": 4, "sku": "BRG-004", "nama": "Beras 5 kg", "qty": 2 },
        { "productId": 9, "sku": "BRG-009", "nama": "Kopi Bubuk 200 g", "qty": 1 }
      ]
    }
  ],
  "meta": { "page": 1, "limit": 100, "total": 8, "totalPages": 1 }
}
```

### Response 200 — pesanan diproses

Contoh setelah picking list 1 dibuat dari ORD-001, ORD-002, dan ORD-003. Isi `data` dipendekkan menjadi 1 dari 3 pesanan.

```http
GET /api/orders?status=diproses
```

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: e1d2c3b4-a5f6-4e7d-8c9b-0a1f2e3d4c5b

{
  "data": [
    {
      "id": 3,
      "nomor": "ORD-003",
      "pelanggan": "Toko Berkah",
      "status": "diproses",
      "pickingListId": 1,
      "createdAt": "2026-12-17T03:10:00.000Z",
      "items": [
        { "productId": 2, "sku": "BRG-002", "nama": "Teh Celup isi 25", "qty": 2 },
        { "productId": 4, "sku": "BRG-004", "nama": "Beras 5 kg", "qty": 1 },
        { "productId": 9, "sku": "BRG-009", "nama": "Kopi Bubuk 200 g", "qty": 1 }
      ]
    }
  ],
  "meta": { "page": 1, "limit": 100, "total": 3, "totalPages": 1 }
}
```

### Response 200 — daftar kosong

```http
GET /api/orders?status=baru&page=1&limit=100
```

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: 2a9d7e61-0c4b-4f3e-8d21-5b6c7a8e9f00

{
  "data": [],
  "meta": { "page": 1, "limit": 100, "total": 0, "totalPages": 0 }
}
```

### Response 400

```http
GET /api/orders?status=selesai&limit=500
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [
      { "field": "status", "message": "Status harus baru atau diproses" },
      { "field": "limit", "message": "Limit harus bilangan bulat 1–100" }
    ],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `status` bukan `baru`/`diproses`; `page` bukan bilangan bulat 1 – 9007199254740991; `limit` bukan bilangan bulat 1–100; parameter yang sama dikirim lebih dari sekali. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 2. POST /api/picking-lists

Membuat satu picking list dari beberapa pesanan. Item digabung per SKU, qty dijumlahkan, dan hasilnya diurutkan menurut lokasi rak.

### Body

| Field | Tipe | Wajib | Aturan |
|---|---|---|---|
| `orderIds` | integer[] | Ya | Array bilangan bulat 1 – 9007199254740991, minimal 1 dan **maksimal 20** (batas PRD, juga ditegakkan trigger T-3 di ERD), tanpa duplikat. |

Field lain di body diabaikan. Qty, SKU, dan lokasi rak tidak diterima dari client.

### Perilaku

- Semua pesanan dan baris `picking_list_orders` dibuat **dalam satu transaksi**. Jika satu pesanan gagal, tidak ada yang tersimpan.
- `orders` di response diurutkan sesuai urutan `nomor` (panjang lalu isi), sama dengan urutan `lines[].orders`.
- `lines` diurutkan sesuai [Urutan lokasi rak](#urutan-lokasi-rak).
- `totalQty` = jumlah `lines[].orders[].qty`. Nilainya dihitung dari `order_items`, tidak disimpan.
- `lines[].picked` bernilai `true` bila semua `order_items` untuk SKU itu di picking list ini sudah punya `picked_at` (ERD M7). Pada picking list yang baru dibuat, semuanya `false`.
- `progress.picked` = jumlah line dengan `picked: true`; `progress.total` = jumlah line.
- `status` bernilai `"selesai"` bila `progress.picked === progress.total`; selain itu `"berjalan"` (PRD M7–M8).
- **Data dihitung saat dibaca.** Response 201 adalah keadaan saat picking list dibuat. Setelah itu, `nama`, `lokasiRak`, `nomor`, `pelanggan`, `picked`, `progress`, dan `status` bisa berubah (lihat [erd.md](erd.md#catatan-desain)), sedangkan `qty` tetap karena item pesanan dalam batch dikunci. Client tidak boleh menganggap response 201 sebagai data final; tampilan picker selalu memuat ulang dari `GET /api/picking-lists/:id`.
- Bila dua request berebut pesanan yang sama, yang kalah menerima **409** (lihat [Konkurensi](#konkurensi)).

### Request

```http
POST /api/picking-lists
Content-Type: application/json

{ "orderIds": [1, 2, 3] }
```

### Response 201

Header `Location` berisi URL picking list baru. Contoh dipendekkan menjadi 1 dari 6 lines. Isi lengkapnya sama dengan [response 200 di nomor 4](#response-200-2), kecuali `picked`, `progress`, dan `status`: saat baru dibuat, belum ada line yang dicentang.

```http
HTTP/1.1 201 Created
Content-Type: application/json
Location: /api/picking-lists/1
X-Request-Id: 5f3c2b1a-9e8d-4c7b-a6f5-4e3d2c1b0a99

{
  "data": {
    "id": 1,
    "createdAt": "2026-12-17T03:15:00.000Z",
    "status": "berjalan",
    "progress": { "picked": 0, "total": 6 },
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
        "lokasiRak": "A-01-01-1",
        "totalQty": 3,
        "picked": false,
        "orders": [
          { "orderId": 1, "nomor": "ORD-001", "qty": 2 },
          { "orderId": 3, "nomor": "ORD-003", "qty": 1 }
        ]
      }
    ]
  }
}
```

### Response 400 — `orderIds` kosong

```http
POST /api/picking-lists
Content-Type: application/json

{ "orderIds": [] }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "orderIds", "message": "Pilih minimal 1 pesanan" }],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}
```

### Response 400 — isi `orderIds` tidak valid

```http
POST /api/picking-lists
Content-Type: application/json

{ "orderIds": [1, "2", -3, 1, 9007199254740993] }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 9c8b7a6f-5e4d-4c3b-8a29-1f0e9d8c7b6a

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [
      { "field": "orderIds", "message": "Nilai \"2\" harus bilangan bulat positif" },
      { "field": "orderIds", "message": "Nilai -3 harus bilangan bulat positif" },
      { "field": "orderIds", "message": "ID 1 dikirim lebih dari sekali" },
      { "field": "orderIds", "message": "Nilai ke-5 melebihi batas 9007199254740991" }
    ],
    "requestId": "9c8b7a6f-5e4d-4c3b-8a29-1f0e9d8c7b6a"
  }
}
```

### Response 400 — lebih dari 20 pesanan

```http
POST /api/picking-lists
Content-Type: application/json

{ "orderIds": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 3e2d1c0b-a9f8-4e7d-b6c5-a4b3c2d1e0f9

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "orderIds", "message": "Maksimal 20 pesanan per picking list" }],
    "requestId": "3e2d1c0b-a9f8-4e7d-b6c5-a4b3c2d1e0f9"
  }
}
```

### Response 400 — JSON rusak

```http
POST /api/picking-lists
Content-Type: application/json

{ "orderIds": [1, 2,
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 6a5b4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c2d

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "body", "message": "Format JSON tidak valid" }],
    "requestId": "6a5b4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c2d"
  }
}
```

### Response 400 — Content-Type salah

```http
POST /api/picking-lists
Content-Type: text/plain

orderIds=1,2,3
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: b7a6c5d4-e3f2-4a1b-9c0d-8e7f6a5b4c3d

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "body", "message": "Content-Type harus application/json" }],
    "requestId": "b7a6c5d4-e3f2-4a1b-9c0d-8e7f6a5b4c3d"
  }
}
```

### Response 400 — body bukan objek

```http
POST /api/picking-lists
Content-Type: application/json

[1, 2, 3]
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: c8b7a6f5-d4e3-4f2a-8b1c-0d9e8f7a6b5c

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "body", "message": "Body harus berupa objek JSON" }],
    "requestId": "c8b7a6f5-d4e3-4f2a-8b1c-0d9e8f7a6b5c"
  }
}
```

### Response 404

Satu entri `details` untuk setiap ID yang tidak ditemukan.

```http
POST /api/picking-lists
Content-Type: application/json

{ "orderIds": [1, 999] }
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: 0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11

{
  "error": {
    "code": "ORDER_NOT_FOUND",
    "message": "Pesanan tidak ditemukan",
    "details": [{ "field": "orderIds", "message": "ID 999 tidak ditemukan" }],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}
```

### Response 409

Satu entri `details` untuk setiap pesanan yang sudah diproses. Bila hanya satu pesanan, `message` menyebut nomornya; bila lebih dari satu, `message` menjadi "N pesanan sudah masuk picking list lain".

```http
POST /api/picking-lists
Content-Type: application/json

{ "orderIds": [1, 4] }
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/json
X-Request-Id: 0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11

{
  "error": {
    "code": "ORDER_ALREADY_PROCESSED",
    "message": "ORD-001 sudah masuk picking list lain",
    "details": [{ "field": "orderIds", "message": "ORD-001 sudah diproses" }],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `Content-Type` bukan `application/json`; body kosong, rusak, atau bukan objek; `orderIds` tidak ada, bukan array, kosong, berisi lebih dari 20 ID, berisi nilai yang bukan bilangan bulat 1 – 9007199254740991, atau berisi duplikat. |
| 404 | `ORDER_NOT_FOUND` | Ada `orderId` yang tidak ada di database. |
| 409 | `ORDER_ALREADY_PROCESSED` | Ada pesanan yang sudah masuk picking list lain, termasuk karena kalah berebut dengan request lain. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 3. GET /api/picking-lists

Daftar ringkas picking list, terbaru dulu.

### Query

| Parameter | Tipe | Wajib | Aturan |
|---|---|---|---|
| `page` | integer | Tidak | 1 – 9007199254740991, default `1`. |
| `limit` | integer | Tidak | 1–100, default `20`. |

**Urutan:** `createdAt` turun (terbaru dulu), lalu `id` turun.

| Field | Arti |
|---|---|
| `status` | `"berjalan"` atau `"selesai"`, dengan aturan yang sama seperti di [nomor 2](#perilaku) (PRD M8). |
| `progress` | `{ picked, total }`: jumlah line tercentang / jumlah line (PRD M7–M8). `progress.total` selalu sama dengan `lineCount`. |
| `orderCount` | Jumlah pesanan di picking list. |
| `lineCount` | Jumlah SKU berbeda (jumlah baris `lines`). |
| `totalQty` | Jumlah seluruh qty dari semua baris. |

### Request

```http
GET /api/picking-lists?page=1&limit=20
```

### Response 200

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: 8d7c6b5a-4f3e-4d2c-b1a0-9f8e7d6c5b4a

{
  "data": [
    {
      "id": 1,
      "createdAt": "2026-12-17T03:15:00.000Z",
      "status": "berjalan",
      "progress": { "picked": 2, "total": 6 },
      "orderCount": 3,
      "lineCount": 6,
      "totalQty": 22
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

### Response 200 — daftar kosong

```http
GET /api/picking-lists?page=2&limit=20
```

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: 1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e

{
  "data": [],
  "meta": { "page": 2, "limit": 20, "total": 1, "totalPages": 1 }
}
```

### Response 400

```http
GET /api/picking-lists?page=0&limit=abc
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [
      { "field": "page", "message": "Page harus bilangan bulat minimal 1" },
      { "field": "limit", "message": "Limit harus bilangan bulat 1–100" }
    ],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `page` bukan bilangan bulat 1 – 9007199254740991; `limit` bukan bilangan bulat 1–100; parameter yang sama dikirim lebih dari sekali. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 4. GET /api/picking-lists/:id

Detail satu picking list untuk tampilan picker. Bentuk response sama persis dengan response 201 di [nomor 2](#2-post-apipicking-lists), tanpa header `Location`. Isinya selalu dihitung dari data terbaru (lihat [Perilaku](#perilaku)), jadi layar picker memuat ulang endpoint ini untuk melihat centang dan progres terkini.

### Path

| Parameter | Tipe | Aturan |
|---|---|---|
| `id` | integer | Bilangan bulat 1 – 9007199254740991. |

### Request

```http
GET /api/picking-lists/1
```

### Response 200

Contoh lengkap dengan 6 lines (`totalQty` keseluruhan 22), diambil setelah picker mencentang 2 line pertama. Perhatikan `A-10-02-1` muncul setelah `A-02-01-1` karena lorong dibandingkan sebagai angka.

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: 4c3b2a19-0f8e-4d7c-a6b5-c4d3e2f1a0b9

{
  "data": {
    "id": 1,
    "createdAt": "2026-12-17T03:15:00.000Z",
    "status": "berjalan",
    "progress": { "picked": 2, "total": 6 },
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
        "lokasiRak": "A-01-01-1",
        "totalQty": 3,
        "picked": true,
        "orders": [
          { "orderId": 1, "nomor": "ORD-001", "qty": 2 },
          { "orderId": 3, "nomor": "ORD-003", "qty": 1 }
        ]
      },
      {
        "productId": 1,
        "sku": "BRG-001",
        "nama": "Minyak Goreng 2 L",
        "lokasiRak": "A-01-03-2",
        "totalQty": 6,
        "picked": true,
        "orders": [
          { "orderId": 1, "nomor": "ORD-001", "qty": 4 },
          { "orderId": 2, "nomor": "ORD-002", "qty": 2 }
        ]
      },
      {
        "productId": 7,
        "sku": "BRG-007",
        "nama": "Gula Pasir 1 kg",
        "lokasiRak": "A-02-01-1",
        "totalQty": 5,
        "picked": false,
        "orders": [
          { "orderId": 2, "nomor": "ORD-002", "qty": 5 }
        ]
      },
      {
        "productId": 2,
        "sku": "BRG-002",
        "nama": "Teh Celup isi 25",
        "lokasiRak": "A-10-02-1",
        "totalQty": 2,
        "picked": false,
        "orders": [
          { "orderId": 3, "nomor": "ORD-003", "qty": 2 }
        ]
      },
      {
        "productId": 9,
        "sku": "BRG-009",
        "nama": "Kopi Bubuk 200 g",
        "lokasiRak": "B-01-01-3",
        "totalQty": 3,
        "picked": false,
        "orders": [
          { "orderId": 1, "nomor": "ORD-001", "qty": 1 },
          { "orderId": 2, "nomor": "ORD-002", "qty": 1 },
          { "orderId": 3, "nomor": "ORD-003", "qty": 1 }
        ]
      },
      {
        "productId": 5,
        "sku": "BRG-005",
        "nama": "Mi Instan 1 dus",
        "lokasiRak": "B-03-04-1",
        "totalQty": 3,
        "picked": false,
        "orders": [
          { "orderId": 2, "nomor": "ORD-002", "qty": 3 }
        ]
      }
    ]
  }
}
```

### Response 400

```http
GET /api/picking-lists/abc
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "id", "message": "ID harus bilangan bulat 1 sampai 9007199254740991" }],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}
```

### Response 404

```http
GET /api/picking-lists/999
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: 0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11

{
  "error": {
    "code": "PICKING_LIST_NOT_FOUND",
    "message": "Picking list tidak ditemukan",
    "details": [],
    "requestId": "0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` bukan bilangan bulat 1 – 9007199254740991 (mis. `abc`, `0`, `-1`, `1.5`, `99999999999999999999`). |
| 404 | `PICKING_LIST_NOT_FOUND` | Tidak ada picking list dengan `id` tersebut. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 5. GET /api/orders/:id

Detail satu pesanan. Bentuk `data` sama dengan satu elemen di [nomor 1](#1-get-apiorders).

### Path

| Parameter | Tipe | Aturan |
|---|---|---|
| `id` | integer | Bilangan bulat 1 – 9007199254740991. |

### Request

```http
GET /api/orders/2
```

### Response 200

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: 1f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f1

{
  "data": {
    "id": 2,
    "nomor": "ORD-002",
    "pelanggan": "Warung Bu Sri",
    "status": "diproses",
    "pickingListId": 1,
    "createdAt": "2026-12-17T03:05:00.000Z",
    "items": [
      { "productId": 1, "sku": "BRG-001", "nama": "Minyak Goreng 2 L", "qty": 2 },
      { "productId": 5, "sku": "BRG-005", "nama": "Mi Instan 1 dus", "qty": 3 },
      { "productId": 7, "sku": "BRG-007", "nama": "Gula Pasir 1 kg", "qty": 5 },
      { "productId": 9, "sku": "BRG-009", "nama": "Kopi Bubuk 200 g", "qty": 1 }
    ]
  }
}
```

### Response 400

```http
GET /api/orders/0
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 2e3d4c5b-6a79-4886-97a5-b4c3d2e1f0a2

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "id", "message": "ID harus bilangan bulat 1 sampai 9007199254740991" }],
    "requestId": "2e3d4c5b-6a79-4886-97a5-b4c3d2e1f0a2"
  }
}
```

### Response 404

```http
GET /api/orders/999
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: 3d4c5b6a-7988-4597-a6b4-c3d2e1f0a1b3

{
  "error": {
    "code": "ORDER_NOT_FOUND",
    "message": "Pesanan tidak ditemukan",
    "details": [],
    "requestId": "3d4c5b6a-7988-4597-a6b4-c3d2e1f0a1b3"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` bukan bilangan bulat 1 – 9007199254740991. |
| 404 | `ORDER_NOT_FOUND` | Tidak ada pesanan dengan `id` tersebut. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 6. POST /api/orders

Menginput pesanan baru beserta itemnya (PRD M2). Pesanan dan semua itemnya dibuat dalam satu transaksi, sesuai trigger T-1 di ERD (pesanan minimal 1 item).

### Body

| Field | Tipe | Wajib | Aturan |
|---|---|---|---|
| `nomor` | string | Ya | 1–50 karakter setelah di-*trim*. Unik. |
| `pelanggan` | string | Ya | 1–150 karakter setelah di-*trim*. |
| `items` | array | Ya | Minimal 1 elemen. |
| `items[].productId` | integer | Ya | 1 – 9007199254740991, harus produk yang sudah ada di master. **Produk baru tidak bisa dibuat dari sini** (PRD §8); buat dulu lewat [nomor 11](#11-post-apiproducts). Tidak boleh ada `productId` yang sama dua kali (ERD `UNIQUE (order_id, product_id)`); gabungkan qty-nya. |
| `items[].qty` | integer | Ya | 1 – 2147483647. |

Field lain di body diabaikan, termasuk `sku`, `nama`, atau `lokasiRak` di dalam `items`.

### Request

```http
POST /api/orders
Content-Type: application/json

{
  "nomor": "ORD-009",
  "pelanggan": "Toko Sinar Jaya",
  "items": [
    { "productId": 7, "qty": 2 },
    { "productId": 4, "qty": 1 }
  ]
}
```

### Response 201

Header `Location` berisi URL pesanan baru. Pesanan baru selalu berstatus `"baru"`.

```http
HTTP/1.1 201 Created
Content-Type: application/json
Location: /api/orders/9
X-Request-Id: 4c5b6a79-8897-46a8-b5c3-d2e1f0a1b2c4

{
  "data": {
    "id": 9,
    "nomor": "ORD-009",
    "pelanggan": "Toko Sinar Jaya",
    "status": "baru",
    "pickingListId": null,
    "createdAt": "2026-12-17T04:00:00.000Z",
    "items": [
      { "productId": 4, "sku": "BRG-004", "nama": "Beras 5 kg", "qty": 1 },
      { "productId": 7, "sku": "BRG-007", "nama": "Gula Pasir 1 kg", "qty": 2 }
    ]
  }
}
```

### Response 400

```http
POST /api/orders
Content-Type: application/json

{
  "nomor": "  ",
  "pelanggan": "Toko Sinar Jaya",
  "items": [
    { "productId": 7, "qty": 0 },
    { "productId": 7, "qty": 3 }
  ]
}
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 5b6a7988-97a6-47b9-a4d2-e1f0a1b2c3d5

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [
      { "field": "nomor", "message": "Nomor pesanan wajib diisi, maksimal 50 karakter" },
      { "field": "items[0].qty", "message": "Qty harus bilangan bulat 1–2147483647" },
      { "field": "items[1].productId", "message": "Produk ID 7 muncul lebih dari sekali; gabungkan qty-nya" }
    ],
    "requestId": "5b6a7988-97a6-47b9-a4d2-e1f0a1b2c3d5"
  }
}
```

### Response 400 — tanpa item

```http
POST /api/orders
Content-Type: application/json

{ "nomor": "ORD-010", "pelanggan": "Toko Sinar Jaya", "items": [] }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: 6a798897-a6b5-48ca-93e1-f0a1b2c3d4e6

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "items", "message": "Isi minimal 1 item" }],
    "requestId": "6a798897-a6b5-48ca-93e1-f0a1b2c3d4e6"
  }
}
```

### Response 404

Satu entri `details` untuk setiap `productId` yang tidak ditemukan.

```http
POST /api/orders
Content-Type: application/json

{ "nomor": "ORD-010", "pelanggan": "Toko Sinar Jaya", "items": [{ "productId": 999, "qty": 1 }] }
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: 798897a6-b5c4-49db-82f0-a1b2c3d4e5f7

{
  "error": {
    "code": "PRODUCT_NOT_FOUND",
    "message": "Produk tidak ditemukan",
    "details": [{ "field": "items[0].productId", "message": "ID 999 tidak ditemukan" }],
    "requestId": "798897a6-b5c4-49db-82f0-a1b2c3d4e5f7"
  }
}
```

### Response 409

```http
POST /api/orders
Content-Type: application/json

{ "nomor": "ORD-001", "pelanggan": "Toko Sinar Jaya", "items": [{ "productId": 4, "qty": 1 }] }
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/json
X-Request-Id: 8897a6b5-c4d3-4aec-91a1-b2c3d4e5f6a8

{
  "error": {
    "code": "ORDER_NUMBER_ALREADY_EXISTS",
    "message": "Nomor pesanan ORD-001 sudah dipakai",
    "details": [{ "field": "nomor", "message": "ORD-001 sudah dipakai pesanan lain" }],
    "requestId": "8897a6b5-c4d3-4aec-91a1-b2c3d4e5f6a8"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Lihat [Aturan request](#aturan-request); `nomor` atau `pelanggan` kosong atau terlalu panjang; `items` tidak ada, bukan array, atau kosong; `productId` atau `qty` di luar rentang; `productId` ganda. |
| 404 | `PRODUCT_NOT_FOUND` | Ada `productId` yang tidak ada di master produk. |
| 409 | `ORDER_NUMBER_ALREADY_EXISTS` | `nomor` sudah dipakai pesanan lain. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 7. PUT /api/orders/:id

Mengganti seluruh isi pesanan: `nomor`, `pelanggan`, dan **seluruh** `items`. Item yang tidak dikirim akan dihapus. Hanya untuk pesanan berstatus `"baru"`.

### Perilaku

- Body sama dengan [nomor 6](#6-post-apiorders), dengan aturan yang sama.
- Pesanan dikunci (`SELECT ... FOR UPDATE`) dan seluruh perubahan dilakukan dalam satu transaksi.
- Pesanan berstatus `"diproses"` ditolak dengan 409, meskipun hanya `nomor` atau `pelanggan` yang berubah. ERD masih mengizinkan kedua kolom itu diubah saat pesanan ada di batch, tetapi API sengaja lebih ketat agar aturannya sederhana: keluarkan dulu pesanan dari batch ([nomor 15](#15-delete-apipicking-listsidordersorderid)), lalu ubah.
- `nomor` boleh sama dengan nomor pesanan ini sendiri.

### Request

```http
PUT /api/orders/9
Content-Type: application/json

{
  "nomor": "ORD-009",
  "pelanggan": "Toko Sinar Jaya",
  "items": [
    { "productId": 7, "qty": 4 }
  ]
}
```

### Response 200

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: 97a6b5c4-d3e2-4bfd-80b2-c3d4e5f6a7b9

{
  "data": {
    "id": 9,
    "nomor": "ORD-009",
    "pelanggan": "Toko Sinar Jaya",
    "status": "baru",
    "pickingListId": null,
    "createdAt": "2026-12-17T04:00:00.000Z",
    "items": [
      { "productId": 7, "sku": "BRG-007", "nama": "Gula Pasir 1 kg", "qty": 4 }
    ]
  }
}
```

### Response 400

```http
PUT /api/orders/9
Content-Type: application/json

{ "nomor": "ORD-009", "pelanggan": "Toko Sinar Jaya", "items": [{ "productId": 7, "qty": 3000000000 }] }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: a6b5c4d3-e2f1-4c0e-9fc3-d4e5f6a7b8ca

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "items[0].qty", "message": "Qty harus bilangan bulat 1–2147483647" }],
    "requestId": "a6b5c4d3-e2f1-4c0e-9fc3-d4e5f6a7b8ca"
  }
}
```

### Response 404

```http
PUT /api/orders/999
Content-Type: application/json

{ "nomor": "ORD-999", "pelanggan": "Toko Sinar Jaya", "items": [{ "productId": 7, "qty": 1 }] }
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: b5c4d3e2-f1a0-4d1f-8ed4-e5f6a7b8c9db

{
  "error": {
    "code": "ORDER_NOT_FOUND",
    "message": "Pesanan tidak ditemukan",
    "details": [],
    "requestId": "b5c4d3e2-f1a0-4d1f-8ed4-e5f6a7b8c9db"
  }
}
```

`PRODUCT_NOT_FOUND` untuk `productId` yang tidak ada berlaku sama seperti di [nomor 6](#6-post-apiorders).

### Response 409 — pesanan sudah diproses

```http
PUT /api/orders/1
Content-Type: application/json

{ "nomor": "ORD-001", "pelanggan": "Toko Melati", "items": [{ "productId": 4, "qty": 3 }] }
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/json
X-Request-Id: c4d3e2f1-a0b9-4e2a-9de5-f6a7b8c9d0ec

{
  "error": {
    "code": "ORDER_ALREADY_PROCESSED",
    "message": "ORD-001 sudah masuk picking list dan tidak bisa diubah",
    "details": [],
    "requestId": "c4d3e2f1-a0b9-4e2a-9de5-f6a7b8c9d0ec"
  }
}
```

### Response 409 — nomor sudah dipakai

```http
PUT /api/orders/9
Content-Type: application/json

{ "nomor": "ORD-002", "pelanggan": "Toko Sinar Jaya", "items": [{ "productId": 7, "qty": 4 }] }
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/json
X-Request-Id: d3e2f1a0-b9c8-4f3b-8cf6-a7b8c9d0e1fd

{
  "error": {
    "code": "ORDER_NUMBER_ALREADY_EXISTS",
    "message": "Nomor pesanan ORD-002 sudah dipakai",
    "details": [{ "field": "nomor", "message": "ORD-002 sudah dipakai pesanan lain" }],
    "requestId": "d3e2f1a0-b9c8-4f3b-8cf6-a7b8c9d0e1fd"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` tidak valid, atau body tidak valid seperti di [nomor 6](#6-post-apiorders). |
| 404 | `ORDER_NOT_FOUND` | Tidak ada pesanan dengan `id` tersebut. |
| 404 | `PRODUCT_NOT_FOUND` | Ada `productId` yang tidak ada di master produk. |
| 409 | `ORDER_ALREADY_PROCESSED` | Pesanan sudah masuk picking list. |
| 409 | `ORDER_NUMBER_ALREADY_EXISTS` | `nomor` sudah dipakai pesanan lain. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 8. DELETE /api/orders/:id

Menghapus pesanan berstatus `"baru"` beserta semua itemnya (ERD: `ON DELETE CASCADE` ke `order_items`).

### Request

```http
DELETE /api/orders/9
```

### Response 204

```http
HTTP/1.1 204 No Content
X-Request-Id: e2f1a0b9-c8d7-4a4c-9b07-b8c9d0e1f2ae
```

### Response 400

```http
DELETE /api/orders/abc
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: f1a0b9c8-d7e6-4b5d-8a18-c9d0e1f2a3bf

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "id", "message": "ID harus bilangan bulat 1 sampai 9007199254740991" }],
    "requestId": "f1a0b9c8-d7e6-4b5d-8a18-c9d0e1f2a3bf"
  }
}
```

### Response 404

```http
DELETE /api/orders/999
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: a0b9c8d7-e6f5-4c6e-9b29-d0e1f2a3b4c0

{
  "error": {
    "code": "ORDER_NOT_FOUND",
    "message": "Pesanan tidak ditemukan",
    "details": [],
    "requestId": "a0b9c8d7-e6f5-4c6e-9b29-d0e1f2a3b4c0"
  }
}
```

### Response 409

```http
DELETE /api/orders/1
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/json
X-Request-Id: b9c8d7e6-f5a4-4d7f-8a3a-e1f2a3b4c5d1

{
  "error": {
    "code": "ORDER_ALREADY_PROCESSED",
    "message": "ORD-001 sudah masuk picking list dan tidak bisa dihapus",
    "details": [],
    "requestId": "b9c8d7e6-f5a4-4d7f-8a3a-e1f2a3b4c5d1"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` bukan bilangan bulat 1 – 9007199254740991. |
| 404 | `ORDER_NOT_FOUND` | Tidak ada pesanan dengan `id` tersebut. |
| 409 | `ORDER_ALREADY_PROCESSED` | Pesanan sudah masuk picking list (ERD: FK `picking_list_orders.order_id` `ON DELETE RESTRICT`). |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 9. GET /api/products

Daftar master produk. Dipakai halaman master produk (M1) dan pemilih SKU di form pesanan (M2).

### Query

| Parameter | Tipe | Wajib | Aturan |
|---|---|---|---|
| `q` | string | Tidak | Kata kunci, dicari di `sku` atau `nama` (mengandung, tidak peka huruf besar/kecil). Maksimal 100 karakter setelah di-*trim*; kosong berarti tanpa filter. |
| `page` | integer | Tidak | 1 – 9007199254740991, default `1`. |
| `limit` | integer | Tidak | 1–100, default `100`. |

**Urutan:** `sku` naik.

### Request

```http
GET /api/products?q=beras&page=1&limit=100
```

### Response 200

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: c8d7e6f5-a4b3-4e80-9b4b-f2a3b4c5d6e2

{
  "data": [
    {
      "id": 4,
      "sku": "BRG-004",
      "nama": "Beras 5 kg",
      "lokasiRak": "A-01-01-1",
      "stok": 40,
      "createdAt": "2026-12-16T02:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 100, "total": 1, "totalPages": 1 }
}
```

### Response 200 — daftar kosong

```http
GET /api/products?q=sabun
```

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: d7e6f5a4-b3c2-4f91-8c5c-a3b4c5d6e7f3

{
  "data": [],
  "meta": { "page": 1, "limit": 100, "total": 0, "totalPages": 0 }
}
```

### Response 400

```http
GET /api/products?limit=0
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: e6f5a4b3-c2d1-4aa2-9d6d-b4c5d6e7f8a4

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "limit", "message": "Limit harus bilangan bulat 1–100" }],
    "requestId": "e6f5a4b3-c2d1-4aa2-9d6d-b4c5d6e7f8a4"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `q` lebih dari 100 karakter; `page` atau `limit` di luar rentang; parameter yang sama dikirim lebih dari sekali. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 10. GET /api/products/:id

Detail satu produk.

### Request

```http
GET /api/products/4
```

### Response 200

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: f5a4b3c2-d1e0-4bb3-8e7e-c5d6e7f8a9b5

{
  "data": {
    "id": 4,
    "sku": "BRG-004",
    "nama": "Beras 5 kg",
    "lokasiRak": "A-01-01-1",
    "stok": 40,
    "createdAt": "2026-12-16T02:00:00.000Z"
  }
}
```

### Response 400

```http
GET /api/products/1.5
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: a4b3c2d1-e0f9-4cc4-9f8f-d6e7f8a9b0c6

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "id", "message": "ID harus bilangan bulat 1 sampai 9007199254740991" }],
    "requestId": "a4b3c2d1-e0f9-4cc4-9f8f-d6e7f8a9b0c6"
  }
}
```

### Response 404

```http
GET /api/products/999
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: b3c2d1e0-f9a8-4dd5-8a90-e7f8a9b0c1d7

{
  "error": {
    "code": "PRODUCT_NOT_FOUND",
    "message": "Produk tidak ditemukan",
    "details": [],
    "requestId": "b3c2d1e0-f9a8-4dd5-8a90-e7f8a9b0c1d7"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` bukan bilangan bulat 1 – 9007199254740991. |
| 404 | `PRODUCT_NOT_FOUND` | Tidak ada produk dengan `id` tersebut. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 11. POST /api/products

Menambah produk ke master (PRD M1).

### Body

| Field | Tipe | Wajib | Aturan |
|---|---|---|---|
| `sku` | string | Ya | 1–50 karakter setelah di-*trim*. Unik. |
| `nama` | string | Ya | 1–200 karakter setelah di-*trim*. |
| `lokasiRak` | string | Ya | Diubah ke huruf kapital oleh server, lalu harus cocok dengan `^[A-Z]{1,2}-[0-9]{2}-[0-9]{2}(-[0-9]{1,2})?$` (ERD), mis. `A-01-03` atau `A-01-03-2`. |
| `stok` | integer | Tidak | 0 – 2147483647, default `0`. Hanya informasi; tidak dikurangi saat picking (PRD M1). |

### Request

```http
POST /api/products
Content-Type: application/json

{ "sku": "BRG-010", "nama": "Tepung Terigu 1 kg", "lokasiRak": "a-02-03-1", "stok": 25 }
```

### Response 201

Header `Location` berisi URL produk baru. Perhatikan `lokasiRak` sudah diubah ke huruf kapital.

```http
HTTP/1.1 201 Created
Content-Type: application/json
Location: /api/products/10
X-Request-Id: c2d1e0f9-a8b7-4ee6-9ba1-f8a9b0c1d2e8

{
  "data": {
    "id": 10,
    "sku": "BRG-010",
    "nama": "Tepung Terigu 1 kg",
    "lokasiRak": "A-02-03-1",
    "stok": 25,
    "createdAt": "2026-12-17T04:10:00.000Z"
  }
}
```

### Response 400

```http
POST /api/products
Content-Type: application/json

{ "sku": "BRG-011", "nama": "", "lokasiRak": "A-1-3", "stok": -5 }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: d1e0f9a8-b7c6-4ff7-8cb2-a9b0c1d2e3f9

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [
      { "field": "nama", "message": "Nama wajib diisi, maksimal 200 karakter" },
      { "field": "lokasiRak", "message": "Format lokasi rak harus Zona-Lorong-Rak atau Zona-Lorong-Rak-Level, mis. A-01-03 atau A-01-03-2" },
      { "field": "stok", "message": "Stok harus bilangan bulat 0–2147483647" }
    ],
    "requestId": "d1e0f9a8-b7c6-4ff7-8cb2-a9b0c1d2e3f9"
  }
}
```

### Response 409

```http
POST /api/products
Content-Type: application/json

{ "sku": "BRG-004", "nama": "Beras 10 kg", "lokasiRak": "A-01-01-2" }
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/json
X-Request-Id: e0f9a8b7-c6d5-4a08-9dc3-b0c1d2e3f4a0

{
  "error": {
    "code": "SKU_ALREADY_EXISTS",
    "message": "SKU BRG-004 sudah dipakai",
    "details": [{ "field": "sku", "message": "BRG-004 sudah dipakai produk lain" }],
    "requestId": "e0f9a8b7-c6d5-4a08-9dc3-b0c1d2e3f4a0"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Lihat [Aturan request](#aturan-request); `sku` atau `nama` kosong atau terlalu panjang; format `lokasiRak` salah; `stok` di luar rentang. |
| 409 | `SKU_ALREADY_EXISTS` | `sku` sudah dipakai produk lain. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 12. PUT /api/products/:id

Mengganti seluruh data produk. Body sama dengan [nomor 11](#11-post-apiproducts), tetapi `stok` **wajib** dikirim.

### Perilaku

- Produk boleh diubah meskipun sedang dipakai di picking list yang berjalan. Karena data picking list dihitung saat dibaca, `nama` dan `lokasiRak` yang baru langsung tampil di layar picker, dan urutan line bisa berubah bila `lokasiRak` berubah.
- `sku` boleh sama dengan SKU produk ini sendiri.

### Request

```http
PUT /api/products/10
Content-Type: application/json

{ "sku": "BRG-010", "nama": "Tepung Terigu 1 kg", "lokasiRak": "A-02-04-1", "stok": 30 }
```

### Response 200

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: f9a8b7c6-d5e4-4b19-8ed4-c1d2e3f4a5b1

{
  "data": {
    "id": 10,
    "sku": "BRG-010",
    "nama": "Tepung Terigu 1 kg",
    "lokasiRak": "A-02-04-1",
    "stok": 30,
    "createdAt": "2026-12-17T04:10:00.000Z"
  }
}
```

### Response 400

```http
PUT /api/products/10
Content-Type: application/json

{ "sku": "BRG-010", "nama": "Tepung Terigu 1 kg", "lokasiRak": "A-02-04-1" }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: a8b7c6d5-e4f3-4c2a-9fe5-d2e3f4a5b6c2

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "stok", "message": "Stok wajib diisi" }],
    "requestId": "a8b7c6d5-e4f3-4c2a-9fe5-d2e3f4a5b6c2"
  }
}
```

### Response 404

```http
PUT /api/products/999
Content-Type: application/json

{ "sku": "BRG-999", "nama": "Tidak Ada", "lokasiRak": "A-01-01-1", "stok": 0 }
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: b7c6d5e4-f3a2-4d3b-8af6-e3f4a5b6c7d3

{
  "error": {
    "code": "PRODUCT_NOT_FOUND",
    "message": "Produk tidak ditemukan",
    "details": [],
    "requestId": "b7c6d5e4-f3a2-4d3b-8af6-e3f4a5b6c7d3"
  }
}
```

### Response 409

```http
PUT /api/products/10
Content-Type: application/json

{ "sku": "BRG-001", "nama": "Tepung Terigu 1 kg", "lokasiRak": "A-02-04-1", "stok": 30 }
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/json
X-Request-Id: c6d5e4f3-a2b1-4e4c-9b07-f4a5b6c7d8e4

{
  "error": {
    "code": "SKU_ALREADY_EXISTS",
    "message": "SKU BRG-001 sudah dipakai",
    "details": [{ "field": "sku", "message": "BRG-001 sudah dipakai produk lain" }],
    "requestId": "c6d5e4f3-a2b1-4e4c-9b07-f4a5b6c7d8e4"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` tidak valid, atau body tidak valid seperti di [nomor 11](#11-post-apiproducts); `stok` tidak dikirim. |
| 404 | `PRODUCT_NOT_FOUND` | Tidak ada produk dengan `id` tersebut. |
| 409 | `SKU_ALREADY_EXISTS` | `sku` sudah dipakai produk lain. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 13. DELETE /api/products/:id

Menghapus produk yang **belum pernah dipesan**. Produk yang sudah ada di `order_items` (di pesanan mana pun, termasuk yang sudah selesai di-pick) tidak bisa dihapus (ERD: FK `ON DELETE RESTRICT`).

### Request

```http
DELETE /api/products/10
```

### Response 204

```http
HTTP/1.1 204 No Content
X-Request-Id: d5e4f3a2-b1c0-4f5d-8c18-a5b6c7d8e9f5
```

### Response 400

```http
DELETE /api/products/-1
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: e4f3a2b1-c0d9-4a6e-9d29-b6c7d8e9f0a6

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "id", "message": "ID harus bilangan bulat 1 sampai 9007199254740991" }],
    "requestId": "e4f3a2b1-c0d9-4a6e-9d29-b6c7d8e9f0a6"
  }
}
```

### Response 404

```http
DELETE /api/products/999
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: f3a2b1c0-d9e8-4b7f-8e3a-c7d8e9f0a1b7

{
  "error": {
    "code": "PRODUCT_NOT_FOUND",
    "message": "Produk tidak ditemukan",
    "details": [],
    "requestId": "f3a2b1c0-d9e8-4b7f-8e3a-c7d8e9f0a1b7"
  }
}
```

### Response 409

```http
DELETE /api/products/4
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/json
X-Request-Id: a2b1c0d9-e8f7-4c80-9f4b-d8e9f0a1b2c8

{
  "error": {
    "code": "PRODUCT_IN_USE",
    "message": "Produk BRG-004 sudah pernah dipesan dan tidak bisa dihapus",
    "details": [],
    "requestId": "a2b1c0d9-e8f7-4c80-9f4b-d8e9f0a1b2c8"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` bukan bilangan bulat 1 – 9007199254740991. |
| 404 | `PRODUCT_NOT_FOUND` | Tidak ada produk dengan `id` tersebut. |
| 409 | `PRODUCT_IN_USE` | Produk sudah ada di item pesanan mana pun. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 14. PATCH /api/picking-lists/:id/lines/:productId

Mencentang atau membatalkan centang satu line di layar picker (PRD M7). Line diidentifikasi oleh `productId` karena setiap SKU hanya muncul sekali per picking list.

### Path dan body

| Field | Lokasi | Tipe | Wajib | Aturan |
|---|---|---|---|---|
| `id` | path | integer | Ya | 1 – 9007199254740991. |
| `productId` | path | integer | Ya | 1 – 9007199254740991. |
| `picked` | body | boolean | Ya | `true` = centang, `false` = batal centang. |

### Perilaku

- `picked: true` mengisi `picked_at = now()`, dan `picked: false` mengisi `picked_at = NULL`, untuk **semua** `order_items` SKU itu di picking list ini (query centang di [erd.md](erd.md#nilai-turunan-tidak-disimpan)).
- Operasi ini **idempoten**: mengirim `picked: true` dua kali hasilnya sama. Client boleh mengulang request bila koneksi terputus.
- Centang tetap bisa dibatalkan setelah picking list `"selesai"`; status kembali `"berjalan"`.
- Response berisi picking list lengkap yang sudah diperbarui, sehingga layar picker bisa langsung memperbarui progres tanpa request kedua.

### Request

Lanjutan dari [nomor 4](#4-get-apipicking-listsid): picker mencentang Gula Pasir.

```http
PATCH /api/picking-lists/1/lines/7
Content-Type: application/json

{ "picked": true }
```

### Response 200

Bentuk sama dengan [nomor 4](#4-get-apipicking-listsid). Contoh dipendekkan menjadi line yang berubah saja; response sebenarnya berisi semua 6 lines.

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: b1c0d9e8-f7a6-4d91-8a5c-e9f0a1b2c3d9

{
  "data": {
    "id": 1,
    "createdAt": "2026-12-17T03:15:00.000Z",
    "status": "berjalan",
    "progress": { "picked": 3, "total": 6 },
    "orders": [
      { "id": 1, "nomor": "ORD-001", "pelanggan": "Toko Melati" },
      { "id": 2, "nomor": "ORD-002", "pelanggan": "Warung Bu Sri" },
      { "id": 3, "nomor": "ORD-003", "pelanggan": "Toko Berkah" }
    ],
    "lines": [
      {
        "productId": 7,
        "sku": "BRG-007",
        "nama": "Gula Pasir 1 kg",
        "lokasiRak": "A-02-01-1",
        "totalQty": 5,
        "picked": true,
        "orders": [
          { "orderId": 2, "nomor": "ORD-002", "qty": 5 }
        ]
      }
    ]
  }
}
```

### Response 400

```http
PATCH /api/picking-lists/1/lines/7
Content-Type: application/json

{ "picked": "ya" }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: c0d9e8f7-a6b5-4ea2-9b6d-f0a1b2c3d4ea

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "picked", "message": "Picked harus true atau false" }],
    "requestId": "c0d9e8f7-a6b5-4ea2-9b6d-f0a1b2c3d4ea"
  }
}
```

### Response 404 — picking list tidak ada

```http
PATCH /api/picking-lists/999/lines/7
Content-Type: application/json

{ "picked": true }
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: d9e8f7a6-b5c4-4fb3-8c7e-a1b2c3d4e5fb

{
  "error": {
    "code": "PICKING_LIST_NOT_FOUND",
    "message": "Picking list tidak ditemukan",
    "details": [],
    "requestId": "d9e8f7a6-b5c4-4fb3-8c7e-a1b2c3d4e5fb"
  }
}
```

### Response 404 — produk tidak ada di picking list

```http
PATCH /api/picking-lists/1/lines/10
Content-Type: application/json

{ "picked": true }
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: e8f7a6b5-c4d3-4ac4-9d8f-b2c3d4e5f6ac

{
  "error": {
    "code": "LINE_NOT_FOUND",
    "message": "Produk tidak ada di picking list ini",
    "details": [{ "field": "productId", "message": "Produk ID 10 tidak ada di picking list 1" }],
    "requestId": "e8f7a6b5-c4d3-4ac4-9d8f-b2c3d4e5f6ac"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` atau `productId` tidak valid; `picked` tidak ada atau bukan boolean; lihat juga [Aturan request](#aturan-request). |
| 404 | `PICKING_LIST_NOT_FOUND` | Tidak ada picking list dengan `id` tersebut. |
| 404 | `LINE_NOT_FOUND` | Tidak ada item dengan `productId` tersebut di pesanan mana pun dalam picking list ini. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 15. DELETE /api/picking-lists/:id/orders/:orderId

Mengeluarkan satu pesanan dari picking list yang masih berjalan (PRD M3, keputusan PRD §8).

### Perilaku

- Baris `picking_list_orders` dihapus dalam satu transaksi. Trigger T-6 di ERD mereset `picked_at` semua item pesanan itu, dan pesanan kembali berstatus `"baru"` dengan `pickingListId: null`.
- Picking list harus tetap berisi minimal 1 pesanan (trigger T-2). Untuk membatalkan seluruh batch, pakai [nomor 16](#16-delete-apipicking-listsid).
- Line yang hanya berisi pesanan yang dikeluarkan akan hilang. `totalQty`, `picked`, dan `progress` line lain dihitung ulang: sebuah line bisa berubah menjadi `picked: true` bila satu-satunya item yang belum dicentang ikut dikeluarkan.
- Response berisi picking list yang sudah diperbarui (200, bukan 204), karena picking list itu sendiri masih ada.

### Request

Lanjutan dari [nomor 14](#14-patch-apipicking-listsidlinesproductid) (progres 3/6): admin mengeluarkan ORD-003.

```http
DELETE /api/picking-lists/1/orders/3
```

### Response 200

Contoh lengkap. Line Teh Celup (hanya dari ORD-003) hilang, Beras dan Kopi Bubuk berkurang qty-nya, dan progres menjadi 3/5.

```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Request-Id: f7a6b5c4-d3e2-4bd5-8ea0-c3d4e5f6a7bd

{
  "data": {
    "id": 1,
    "createdAt": "2026-12-17T03:15:00.000Z",
    "status": "berjalan",
    "progress": { "picked": 3, "total": 5 },
    "orders": [
      { "id": 1, "nomor": "ORD-001", "pelanggan": "Toko Melati" },
      { "id": 2, "nomor": "ORD-002", "pelanggan": "Warung Bu Sri" }
    ],
    "lines": [
      {
        "productId": 4,
        "sku": "BRG-004",
        "nama": "Beras 5 kg",
        "lokasiRak": "A-01-01-1",
        "totalQty": 2,
        "picked": true,
        "orders": [
          { "orderId": 1, "nomor": "ORD-001", "qty": 2 }
        ]
      },
      {
        "productId": 1,
        "sku": "BRG-001",
        "nama": "Minyak Goreng 2 L",
        "lokasiRak": "A-01-03-2",
        "totalQty": 6,
        "picked": true,
        "orders": [
          { "orderId": 1, "nomor": "ORD-001", "qty": 4 },
          { "orderId": 2, "nomor": "ORD-002", "qty": 2 }
        ]
      },
      {
        "productId": 7,
        "sku": "BRG-007",
        "nama": "Gula Pasir 1 kg",
        "lokasiRak": "A-02-01-1",
        "totalQty": 5,
        "picked": true,
        "orders": [
          { "orderId": 2, "nomor": "ORD-002", "qty": 5 }
        ]
      },
      {
        "productId": 9,
        "sku": "BRG-009",
        "nama": "Kopi Bubuk 200 g",
        "lokasiRak": "B-01-01-3",
        "totalQty": 2,
        "picked": false,
        "orders": [
          { "orderId": 1, "nomor": "ORD-001", "qty": 1 },
          { "orderId": 2, "nomor": "ORD-002", "qty": 1 }
        ]
      },
      {
        "productId": 5,
        "sku": "BRG-005",
        "nama": "Mi Instan 1 dus",
        "lokasiRak": "B-03-04-1",
        "totalQty": 3,
        "picked": false,
        "orders": [
          { "orderId": 2, "nomor": "ORD-002", "qty": 3 }
        ]
      }
    ]
  }
}
```

### Response 400

```http
DELETE /api/picking-lists/1/orders/abc
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: a6b5c4d3-e2f1-4ce6-9fb1-d4e5f6a7b8ce

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "orderId", "message": "ID harus bilangan bulat 1 sampai 9007199254740991" }],
    "requestId": "a6b5c4d3-e2f1-4ce6-9fb1-d4e5f6a7b8ce"
  }
}
```

### Response 404 — picking list tidak ada

```http
DELETE /api/picking-lists/999/orders/3
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: b5c4d3e2-f1a0-4df7-8ac2-e5f6a7b8c9df

{
  "error": {
    "code": "PICKING_LIST_NOT_FOUND",
    "message": "Picking list tidak ditemukan",
    "details": [],
    "requestId": "b5c4d3e2-f1a0-4df7-8ac2-e5f6a7b8c9df"
  }
}
```

### Response 404 — pesanan tidak ada di picking list

Berlaku juga bila pesanannya ada tetapi berada di picking list lain atau berstatus `"baru"`.

```http
DELETE /api/picking-lists/1/orders/9
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: c4d3e2f1-a0b9-4e08-9bd3-f6a7b8c9d0e0

{
  "error": {
    "code": "ORDER_NOT_FOUND",
    "message": "Pesanan tidak ada di picking list ini",
    "details": [{ "field": "orderId", "message": "Pesanan ID 9 tidak ada di picking list 1" }],
    "requestId": "c4d3e2f1-a0b9-4e08-9bd3-f6a7b8c9d0e0"
  }
}
```

### Response 409

Contoh pada picking list 2 yang hanya berisi satu pesanan.

```http
DELETE /api/picking-lists/2/orders/5
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/json
X-Request-Id: d3e2f1a0-b9c8-4f19-8ae4-a7b8c9d0e1f1

{
  "error": {
    "code": "LAST_ORDER_IN_PICKING_LIST",
    "message": "ORD-005 adalah satu-satunya pesanan di picking list ini. Hapus picking list jika ingin membatalkannya.",
    "details": [],
    "requestId": "d3e2f1a0-b9c8-4f19-8ae4-a7b8c9d0e1f1"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` atau `orderId` bukan bilangan bulat 1 – 9007199254740991. |
| 404 | `PICKING_LIST_NOT_FOUND` | Tidak ada picking list dengan `id` tersebut. |
| 404 | `ORDER_NOT_FOUND` | Pesanan tidak ada di picking list ini. |
| 409 | `LAST_ORDER_IN_PICKING_LIST` | Pesanan adalah satu-satunya pesanan di picking list. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## 16. DELETE /api/picking-lists/:id

Menghapus seluruh picking list. Semua pesanannya kembali berstatus `"baru"` dan semua centangnya direset (ERD: FK `ON DELETE CASCADE` ke `picking_list_orders`, lalu trigger T-6). Pesanan dan itemnya sendiri **tidak** dihapus.

Picking list berstatus `"selesai"` juga boleh dihapus; pesanannya kembali `"baru"` dan bisa dimasukkan ke batch baru.

### Request

```http
DELETE /api/picking-lists/2
```

### Response 204

```http
HTTP/1.1 204 No Content
X-Request-Id: e2f1a0b9-c8d7-4a2a-9bf5-b8c9d0e1f2a2
```

### Response 400

```http
DELETE /api/picking-lists/0
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
X-Request-Id: f1a0b9c8-d7e6-4b3b-8c06-c9d0e1f2a3b3

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [{ "field": "id", "message": "ID harus bilangan bulat 1 sampai 9007199254740991" }],
    "requestId": "f1a0b9c8-d7e6-4b3b-8c06-c9d0e1f2a3b3"
  }
}
```

### Response 404

```http
DELETE /api/picking-lists/999
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Request-Id: a0b9c8d7-e6f5-4c4c-9d17-d0e1f2a3b4c4

{
  "error": {
    "code": "PICKING_LIST_NOT_FOUND",
    "message": "Picking list tidak ditemukan",
    "details": [],
    "requestId": "a0b9c8d7-e6f5-4c4c-9d17-d0e1f2a3b4c4"
  }
}
```

### Error

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` bukan bilangan bulat 1 – 9007199254740991. |
| 404 | `PICKING_LIST_NOT_FOUND` | Tidak ada picking list dengan `id` tersebut. |
| 500 | `INTERNAL_ERROR` | Lihat [Berlaku di semua endpoint](#berlaku-di-semua-endpoint). |

---

## Di luar dokumen ini

Semua fitur MVP (PRD M1–M9) sudah punya endpoint. Fitur tambahan PRD T1–T7 (tandai stok kurang, riwayat lengkap, scan barcode, cetak, import CSV, rute zig-zag, ringkasan kinerja) belum dimodelkan di ERD, sehingga belum dikontrakkan.

## Riwayat perubahan

**v0.4:** Level di `lokasiRak` opsional (ERD v0.3); pesan validasinya ikut disesuaikan. Lokasi tanpa level diurutkan sebagai level 0.

**v0.3** (melengkapi endpoint MVP berdasarkan PRD v0.2 dan ERD v0.2):

1. Endpoint pesanan: `GET /api/orders/:id`, `POST /api/orders`, `PUT /api/orders/:id`, `DELETE /api/orders/:id` (M2). Ubah dan hapus hanya untuk pesanan `"baru"`.
2. Endpoint produk: `GET /api/products`, `GET/PUT/DELETE /api/products/:id`, `POST /api/products` (M1).
3. Aksi picking list: centang per line (`PATCH .../lines/:productId`, M7), keluarkan pesanan (`DELETE .../orders/:orderId`, M3), dan hapus picking list (`DELETE /api/picking-lists/:id`).
4. Kode error baru: `PRODUCT_NOT_FOUND`, `LINE_NOT_FOUND`, `ORDER_NUMBER_ALREADY_EXISTS`, `SKU_ALREADY_EXISTS`, `PRODUCT_IN_USE`, `LAST_ORDER_IN_PICKING_LIST`. Arti `ORDER_NOT_FOUND` dan `ORDER_ALREADY_PROCESSED` diperluas.
5. Standar umum: batas `qty` dan `stok` (kolom `integer`), aturan *trim* teks, response 204, `details` dengan path bersarang, aturan Content-Type untuk `PUT`/`PATCH`, serta bagian [Konkurensi](#konkurensi) dan [Peta endpoint](#peta-endpoint).

**v0.2** (hasil review terhadap PRD dan ERD):

1. `PickingList` dan `PickingListSummary` mendapat `status` dan `progress`; setiap line mendapat `picked` (PRD M6–M8).
2. Semua ID dan `page` dibatasi 1 – 9007199254740991; nilai di luar rentang ditolak dengan 400, bukan berakhir sebagai 500.
3. `Order` mendapat `pickingListId` (PRD US-05).
4. Aturan [Urutan lokasi rak](#urutan-lokasi-rak) ditulis lengkap, termasuk zona dua huruf.
5. Ditegaskan bahwa data picking list dihitung saat dibaca, sehingga response 201 bukan data final.
6. Bagian [Aturan request](#aturan-request) baru: Content-Type, body bukan objek, parameter ganda, dan field atau parameter tak dikenal.
7. Method yang tidak didukung tetap 404 `ROUTE_NOT_FOUND`, sebagai keputusan yang dicatat.
8. `X-Request-Id` dari client dipakai bila berupa UUID valid; selain itu diabaikan.
9. `GET /api/orders?status=diproses` diurutkan terbaru dulu.

## Tipe TypeScript

```ts
/** Waktu ISO 8601 UTC, mis. "2026-12-17T03:15:00.000Z". */
export type IsoDateTime = string;

// ---------- Produk ----------

export interface Product {
  id: number;
  sku: string;
  nama: string;
  /** Format Zona-Lorong-Rak[-Level], huruf kapital, mis. "A-01-03" atau "A-01-03-2". */
  lokasiRak: string;
  /** 0 – 2147483647. Hanya informasi; tidak dikurangi saat picking. */
  stok: number;
  createdAt: IsoDateTime;
}

// ---------- Pesanan ----------

export type OrderStatus = "baru" | "diproses";

export interface OrderItem {
  productId: number;
  sku: string;
  nama: string;
  qty: number;
}

export interface Order {
  id: number;
  nomor: string;
  pelanggan: string;
  status: OrderStatus;
  /** null jika status "baru"; ID picking list jika status "diproses". */
  pickingListId: number | null;
  createdAt: IsoDateTime;
  /** Urut menurut sku. Minimal 1 item. */
  items: OrderItem[];
}

// ---------- Picking list ----------

/** "selesai" jika progress.picked === progress.total. */
export type PickingListStatus = "berjalan" | "selesai";

export interface PickingListProgress {
  /** Jumlah line dengan picked: true. */
  picked: number;
  /** Jumlah line. */
  total: number;
}

export interface PickingListOrder {
  id: number;
  nomor: string;
  pelanggan: string;
}

export interface PickingListLineOrder {
  orderId: number;
  nomor: string;
  qty: number;
}

export interface PickingListLine {
  productId: number;
  sku: string;
  nama: string;
  /** Format Zona-Lorong-Rak[-Level], mis. "A-01-03" atau "A-01-03-2". */
  lokasiRak: string;
  /** Jumlah orders[].qty. */
  totalQty: number;
  /** true bila semua item SKU ini di picking list sudah dicentang. */
  picked: boolean;
  orders: PickingListLineOrder[];
}

export interface PickingList {
  id: number;
  createdAt: IsoDateTime;
  status: PickingListStatus;
  progress: PickingListProgress;
  /** 1–20 pesanan. */
  orders: PickingListOrder[];
  /** Urut lokasiRak: zona (panjang, lalu huruf), lorong/rak/level sebagai angka, lalu sku. */
  lines: PickingListLine[];
}

export interface PickingListSummary {
  id: number;
  createdAt: IsoDateTime;
  status: PickingListStatus;
  /** progress.total selalu sama dengan lineCount. */
  progress: PickingListProgress;
  orderCount: number;
  lineCount: number;
  totalQty: number;
}

// ---------- Request ----------

export interface CreatePickingListRequest {
  /** 1–20 bilangan bulat 1 – Number.MAX_SAFE_INTEGER, tanpa duplikat. */
  orderIds: number[];
}

export interface OrderItemInput {
  /** Produk yang sudah ada di master. Tidak boleh ganda dalam satu pesanan. */
  productId: number;
  /** 1 – 2147483647. */
  qty: number;
}

/** Body POST /api/orders dan PUT /api/orders/:id. */
export interface OrderInput {
  /** 1–50 karakter, unik. */
  nomor: string;
  /** 1–150 karakter. */
  pelanggan: string;
  /** Minimal 1 item. */
  items: OrderItemInput[];
}

/** Body POST /api/products (stok opsional) dan PUT /api/products/:id (stok wajib). */
export interface ProductInput {
  /** 1–50 karakter, unik. */
  sku: string;
  /** 1–200 karakter. */
  nama: string;
  /** Diubah ke huruf kapital oleh server sebelum divalidasi. */
  lokasiRak: string;
  /** 0 – 2147483647. */
  stok?: number;
}

export interface UpdatePickingListLineRequest {
  picked: boolean;
}

// ---------- Amplop response ----------

export interface ApiSuccess<T> {
  data: T;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiList<T> {
  data: T[];
  meta: PaginationMeta;
}

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "ORDER_NOT_FOUND"
  | "PRODUCT_NOT_FOUND"
  | "PICKING_LIST_NOT_FOUND"
  | "LINE_NOT_FOUND"
  | "ROUTE_NOT_FOUND"
  | "ORDER_ALREADY_PROCESSED"
  | "ORDER_NUMBER_ALREADY_EXISTS"
  | "SKU_ALREADY_EXISTS"
  | "PRODUCT_IN_USE"
  | "LAST_ORDER_IN_PICKING_LIST"
  | "INTERNAL_ERROR";

export interface ApiErrorDetail {
  /** Nama field atau path bersarang, mis. "items[1].qty". */
  field: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    /** Bahasa Indonesia, aman ditampilkan ke pengguna. */
    message: string;
    /** [] jika tidak ada rincian. */
    details: ApiErrorDetail[];
    /** Sama dengan header X-Request-Id. */
    requestId: string;
  };
}

// ---------- Ringkasan per endpoint ----------
// GET    /api/orders                                 -> ApiList<Order>
// POST   /api/picking-lists                          -> ApiSuccess<PickingList>          (201)
// GET    /api/picking-lists                          -> ApiList<PickingListSummary>
// GET    /api/picking-lists/:id                      -> ApiSuccess<PickingList>
// GET    /api/orders/:id                             -> ApiSuccess<Order>
// POST   /api/orders                                 -> ApiSuccess<Order>                (201)
// PUT    /api/orders/:id                             -> ApiSuccess<Order>
// DELETE /api/orders/:id                             -> 204
// GET    /api/products                               -> ApiList<Product>
// GET    /api/products/:id                           -> ApiSuccess<Product>
// POST   /api/products                               -> ApiSuccess<Product>              (201)
// PUT    /api/products/:id                           -> ApiSuccess<Product>
// DELETE /api/products/:id                           -> 204
// PATCH  /api/picking-lists/:id/lines/:productId     -> ApiSuccess<PickingList>
// DELETE /api/picking-lists/:id/orders/:orderId      -> ApiSuccess<PickingList>
// DELETE /api/picking-lists/:id                      -> 204
// Semua error                                        -> ApiErrorBody
```

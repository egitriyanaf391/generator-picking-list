# Acceptance criteria — Generator Picking List

Data acuan: [data-contoh.md](data-contoh.md) (seed `npm run db:reset`). Semua AC diuji pada aplikasi yang sedang berjalan (backend `http://localhost:3000`, frontend `http://localhost:5173`) atau dengan test otomatis yang benar-benar dijalankan.

## Pesanan

| ID | Kriteria |
|---|---|
| AC-ORD-01 | Setelah `db:reset` ada 8 pesanan berstatus baru. |
| AC-ORD-02 | Pesanan yang sudah diproses tidak muncul lagi di `status=baru`. |
| AC-ORD-03 | Mencari "melati" hanya menampilkan ORD-001. |
| AC-ORD-04 | Tombol nonaktif saat 0 pesanan dipilih. |

## Picking list

| ID | Kriteria |
|---|---|
| AC-PICK-01 | ORD-001+002+003 menghasilkan tepat 6 baris, total qty 22. |
| AC-PICK-02 | Gula Pasir total 5, dari ORD-001 (3) dan ORD-002 (2). |
| AC-PICK-03 | Urutan rak A-01-01, A-02-01, A-10-01, B-03-01, C-01-03, C-02-01. |
| AC-PICK-04 | Setiap baris menunjukkan nomor pesanan dan qty masing-masing. |
| AC-PICK-05 | Pesanan yang sudah diproses ditolak 409 dan tidak ada picking list baru. |
| AC-PICK-06 | `orderIds` kosong ditolak 400, id tidak dikenal ditolak 404. |
| AC-PICK-07 | Picking list masih bisa dibuka setelah halaman dimuat ulang. |

# backend/CLAUDE.md

Aturan khusus backend (Express + PostgreSQL). Aturan umum ada di `CLAUDE.md` root.

- Validasi input dengan Zod di route. Logika bisnis ditaruh di `src/services/`.
- Route `POST`/`PUT`/`PATCH` memasang `...jsonBody` (`src/http/json-body.ts`) per route, bukan global, agar route yang tidak ada tetap 404 lebih dulu. Error bisnis dilempar sebagai `ApiError` (`src/http/errors.ts`); error lain otomatis menjadi 500 tanpa bocor detail.
- Format response (`data`, `meta`, `error`) mengikuti `docs/api-contract.md`.
- Qty dan lokasi rak selalu diambil dari database, tidak pernah dari request client.
- Membuat picking list dilakukan dalam satu transaksi `BEGIN`/`COMMIT`, dengan `SELECT ... FOR UPDATE` pada pesanan yang dipilih.
- Query selalu berparameter (`$1`, `$2`, …); jangan menyambung nilai ke string SQL.
- Setiap perubahan schema juga harus memperbarui `docs/erd.md`.

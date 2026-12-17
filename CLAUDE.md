# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Generator Picking List: aplikasi web untuk satu gudang toko online (tanpa login) yang menggabungkan hingga 20 pesanan menjadi satu picking list, diurutkan menurut lokasi rak.

## Struktur

| Folder | Isi | Port |
|---|---|---|
| `frontend/` | React + shadcn/ui. Aturan khusus: `frontend/CLAUDE.md` | 5173 |
| `backend/` | Express + PostgreSQL. Aturan khusus: `backend/CLAUDE.md` | 3000 |
| `docs/` | **Acuan**: `prd.md` (fitur), `erd.md` (skema database), `api-contract.md` (REST API) | — |

Monorepo npm workspaces (`backend`, `frontend`). Skema database ada di `backend/db/init/*.sql` (salinan `docs/erd.md`) dan hanya dijalankan saat volume Docker masih kosong.

## Perintah

```bash
npm install            # sekali, dari root (semua workspace)
cp .env.example .env   # sekali, lalu sesuaikan
docker compose up -d   # jalankan PostgreSQL
npm run dev            # frontend + backend
npm run test           # test backend lalu frontend
npm run db:reset       # hapus volume, buat ulang database dari backend/db/init
npx vitest run test/app.test.ts        # satu file test (jalankan di backend/ atau frontend/)
npm run typecheck -w backend           # cek tipe; frontend: npm run build -w frontend
```

## Aturan

- Kode mengikuti `docs/erd.md` dan `docs/api-contract.md`. Bila perilaku perlu berubah, **ubah dokumen dulu, baru kode**. Ikut perbarui salinannya: `backend/db/init/*.sql` dan `frontend/src/api/types.ts`.
- `qty` selalu integer.
- Semua teks UI dan pesan error memakai Bahasa Indonesia.
- Jangan membaca atau meng-commit `.env`.
- Setiap fungsi atau komponen baru wajib punya test.

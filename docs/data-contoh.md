# Data contoh

Data latihan untuk seed database (`backend/db/init/003_seed.sql`) dan test backend. Ubah file ini dulu bila data contoh berubah, lalu samakan seed-nya.

Format rak memakai `Zona-Lorong-Rak` tanpa level (diizinkan sejak [erd.md](erd.md) v0.3).

## Barang

ID mengikuti urutan baris (BRG-001 = id 1, dst.).

| SKU | Nama | Rak | Stok |
|---|---|---|---|
| BRG-001 | Kopi Bubuk 200 g | C-02-01 | 40 |
| BRG-002 | Teh Celup isi 25 | C-01-03 | 50 |
| BRG-003 | Gula Pasir 1 kg | A-02-01 | 30 |
| BRG-004 | Beras 5 kg | A-01-01 | 20 |
| BRG-005 | Minyak Goreng 1 L | A-10-01 | 25 |
| BRG-006 | Sabun Mandi | B-01-02 | 60 |
| BRG-007 | Sampo 170 ml | B-01-01 | 35 |
| BRG-008 | Deterjen 800 g | B-03-01 | 5 |
| BRG-009 | Tisu Wajah | D-01-01 | 45 |
| BRG-010 | Susu UHT 1 L | C-03-02 | 24 |
| BRG-011 | Mi Instan | D-02-02 | 100 |
| BRG-012 | Kecap Manis | A-03-02 | 18 |

## Pesanan

Semua pesanan berstatus *baru* setelah `npm run db:reset`. ID mengikuti urutan baris (ORD-001 = id 1, dst.).

| Nomor | Pelanggan | Isi |
|---|---|---|
| ORD-001 | Toko Melati | BRG-004 ×2, BRG-003 ×3, BRG-001 ×1 |
| ORD-002 | Warung Bu Sri | BRG-003 ×2, BRG-001 ×2, BRG-002 ×4 |
| ORD-003 | Toko Berkah | BRG-004 ×1, BRG-005 ×4, BRG-008 ×3 |
| ORD-004 | Kios Anggrek | BRG-006 ×6, BRG-007 ×2, BRG-008 ×4 |
| ORD-005 | Warung Pak Dedi | BRG-011 ×20, BRG-001 ×3, BRG-003 ×1 |
| ORD-006 | Toko Sinar | BRG-009 ×5, BRG-006 ×4, BRG-010 ×6 |
| ORD-007 | Kios Mawar | BRG-005 ×2, BRG-012 ×3, BRG-004 ×2, BRG-011 ×10 |
| ORD-008 | Warung Jaya | BRG-010 ×4, BRG-002 ×2, BRG-009 ×3, BRG-003 ×4 |

## Hasil yang diharapkan: ORD-001 + ORD-002 + ORD-003

6 baris, total qty 22, urut rak:

| Rak | Barang | Total | Untuk pesanan |
|---|---|---|---|
| A-01-01 | Beras 5 kg (BRG-004) | 3 | ORD-001 (2), ORD-003 (1) |
| A-02-01 | Gula Pasir 1 kg (BRG-003) | 5 | ORD-001 (3), ORD-002 (2) |
| A-10-01 | Minyak Goreng 1 L (BRG-005) | 4 | ORD-003 (4) |
| B-03-01 | Deterjen 800 g (BRG-008) | 3 | ORD-003 (3) |
| C-01-03 | Teh Celup isi 25 (BRG-002) | 4 | ORD-002 (4) |
| C-02-01 | Kopi Bubuk 200 g (BRG-001) | 3 | ORD-001 (1), ORD-002 (2) |

# PRD — Generator Picking List

**Versi:** 0.3 (draf) · **Tanggal:** 17 Desember 2026
**Konteks:** Gudang toko online, 1 gudang, tanpa login.

## 1. Latar belakang & tujuan

**Masalah.** Saat banyak pesanan masuk, picker mengambil barang per order. Akibatnya mereka bolak-balik ke rak yang sama berkali-kali dan banyak waktu terbuang di jalan.

**Tujuan.**
- Menggabungkan beberapa pesanan (maks. 20 per batch) menjadi **satu picking list**.
- Mengurutkan daftar berdasarkan **lokasi rak** (Zona → Lorong → Rak → Level) supaya picker cukup sekali jalan.
- Tiap SKU muncul **sekali** dengan total jumlah, plus **rincian per order** supaya barang mudah dipilah kembali.
- Picker memakai daftar di **HP/tablet** dan mencentang item yang sudah diambil.

**Indikator keberhasilan.**
- Waktu picking per batch turun dibanding picking per order (target awal: −30%).
- Tidak ada SKU yang dikunjungi lebih dari sekali dalam satu batch.
- Selisih barang terambil vs pesanan (salah ambil/kurang) tidak bertambah.

## 2. Pengguna & alur kerja

| Peran | Perangkat | Tugas |
|---|---|---|
| **Admin gudang** | PC/laptop | Mengelola master SKU, menginput pesanan, membuat batch picking list |
| **Picker** | HP/tablet | Membuka picking list, berjalan sesuai urutan rak, mencentang item |

Tidak ada login. Semua pengguna memakai aplikasi web yang sama, dan datanya tersimpan di server supaya admin (PC) dan picker (HP) melihat data yang sama.

**Alur utama:**
1. Admin memastikan SKU dan lokasi raknya sudah ada di master produk.
2. Admin menginput pesanan secara manual (no. order, SKU, jumlah).
3. Admin memilih hingga 20 pesanan berstatus *Baru* → klik **Buat Picking List**.
4. Sistem menggabungkan item per SKU, menjumlahkan qty, lalu mengurutkan menurut lokasi rak.
5. Picker membuka picking list di HP, berjalan rak demi rak, dan mencentang setiap baris.
6. Setelah semua baris dicentang, batch ditandai **Selesai** dan pesanan di dalamnya berstatus *Sudah di-pick*.

## 3. User story

**Admin**
- **US-01.** Sebagai admin, saya ingin menambah, mengubah, dan menghapus produk (SKU, nama, lokasi rak) supaya aplikasi tahu letak setiap barang.
- **US-02.** Sebagai admin, saya ingin menginput pesanan secara manual (no. order + daftar SKU dan qty) supaya pesanan bisa diproses.
- **US-03.** Sebagai admin, saya ingin memilih hingga 20 pesanan dan membuat satu picking list supaya picker bisa mengambil semuanya sekali jalan.
- **US-04.** Sebagai admin, saya ingin diberi peringatan jika ada SKU di pesanan yang belum punya lokasi rak supaya picking list tidak ada yang bolong. *(Terjawab oleh desain: lokasi rak wajib diisi saat membuat produk, dan pesanan hanya bisa memakai SKU dari master. Lihat [erd.md](erd.md).)*
- **US-05.** Sebagai admin, saya ingin melihat daftar picking list beserta statusnya (berjalan/selesai) untuk memantau pekerjaan gudang.

**Picker**
- **US-06.** Sebagai picker, saya ingin melihat daftar barang yang diurutkan per lokasi rak supaya saya tidak bolak-balik.
- **US-07.** Sebagai picker, saya ingin melihat total qty per SKU beserta rinciannya per order (mis. `#101 ×2, #105 ×1`) supaya barang mudah dipilah.
- **US-08.** Sebagai picker, saya ingin mencentang item yang sudah diambil dan melihat progresnya supaya saya tahu sisa pekerjaan, meski halaman ter-refresh.
- **US-09.** Sebagai picker, saya ingin menandai item yang stoknya tidak ada/kurang supaya admin bisa menindaklanjuti.
- **US-10.** Sebagai picker, saya ingin memindai barcode produk dengan kamera HP supaya tidak salah ambil barang.

## 4. Fitur MVP

| # | Fitur | Keterangan |
|---|---|---|
| M1 | **Master produk** | CRUD SKU: kode SKU (unik), nama produk, lokasi rak, stok. Format lokasi `Zona-Lorong-Rak` dengan level opsional (`Zona-Lorong-Rak-Level`), mis. `A-01-03` atau `A-01-03-2`, divalidasi saat disimpan. Stok hanya informasi yang diisi manual dan tidak dikurangi otomatis saat picking. |
| M2 | **Input pesanan manual** | Form no. order (unik), nama pelanggan, dan baris item (SKU dipilih dari master produk; SKU baru tidak bisa dibuat dari form ini; qty ≥ 1, minimal 1 item). Status pesanan: *Baru* → *Dalam picking* → *Sudah di-pick*. Item pesanan terkunci selama pesanan ada di picking list. |
| M3 | **Buat picking list (batch)** | Pilih 1–20 pesanan berstatus *Baru*. Pesanan yang sudah masuk batch tidak bisa dipilih lagi. Admin boleh mengeluarkan pesanan dari batch yang masih berjalan selama batch tetap berisi minimal 1 pesanan; centang pesanan itu direset dan pesanan kembali *Baru*. |
| M4 | **Penggabungan & pengurutan** | Item digabung per SKU (qty dijumlahkan), lalu diurutkan berdasarkan Zona → Lorong → Rak → Level (perbandingan angka, bukan teks: `02` < `10`). |
| M5 | **Rincian per order** | Setiap baris menampilkan pembagian qty ke order (`#101 ×2, #105 ×1`). |
| M6 | **Tampilan picker mobile** | Halaman responsif untuk HP: lokasi rak ditulis besar, nama/SKU, total qty, rincian order. Dibuka lewat daftar batch atau tautan batch. |
| M7 | **Centang item terambil** | Centang/batal-centang per baris, tersimpan di server, dengan progres `x / y` item. Batch otomatis *Selesai* ketika semua baris dicentang. |
| M8 | **Daftar picking list** | Daftar batch dengan tanggal, jumlah order, progres, dan status. |
| M9 | **Penyimpanan server** | Web app + database (satu instance untuk satu gudang) supaya data sama di PC admin dan HP picker. Stack: frontend React + shadcn/ui, backend Express, database PostgreSQL. Di-hosting di PC lokal gudang dengan Docker Compose. |

## 5. Fitur tambahan (setelah MVP)

| # | Fitur | Keterangan |
|---|---|---|
| T1 | **Tandai stok kurang** | Picker menandai baris *Tidak ada / Kurang* dan mengisi qty yang benar-benar diambil. Admin melihat ringkasan kekurangan per order. |
| T2 | **Riwayat picking list lengkap** | Arsip batch lama dengan filter tanggal/status, detail siapa/kapan dicentang, dan pembukaan ulang batch. |
| T3 | **Scan barcode** | Konfirmasi item dengan kamera HP; baris tercentang otomatis jika barcode cocok, dan muncul peringatan jika salah barang. Membutuhkan kolom barcode di master produk. |
| T4 | **Cetak picking list** | Versi cetak (A4/thermal) sebagai cadangan jika HP bermasalah. |
| T5 | **Import CSV** | Import master produk dan pesanan dari file CSV/Excel untuk mempercepat input. |
| T6 | **Rute zig-zag (serpentine)** | Urutan rak dibalik di lorong genap supaya picker tidak kembali ke ujung lorong. |
| T7 | **Ringkasan kinerja** | Durasi per batch dan rata-rata item per menit. |

## 6. Di luar cakupan

- Login, akun pengguna, dan hak akses per peran.
- Multi-gudang atau multi-toko.
- Integrasi API marketplace/platform toko (Shopee, Tokopedia, dll.) untuk menarik pesanan otomatis.
- Manajemen stok/inventori (saldo stok, penerimaan barang, stock opname).
- Proses packing, cetak label pengiriman, dan integrasi kurir.
- Pembagian batch otomatis ke beberapa picker sekaligus (wave picking/zone picking).
- Mode offline penuh (aplikasi mengasumsikan HP picker terhubung ke jaringan).
- Aplikasi mobile native (cukup web responsif).

## 7. Asumsi & batasan

- Satu SKU hanya punya **satu lokasi rak**.
- Batch maksimal **20 pesanan**; satu batch dikerjakan satu picker.
- Satu pesanan hanya boleh masuk ke satu batch.
- Server berjalan di PC lokal gudang dan diakses PC admin serta HP/tablet picker lewat LAN/Wi-Fi gudang.
- Karena tanpa login, aplikasi tidak boleh diekspos ke internet.

## 8. Pertanyaan terbuka

Tidak ada pertanyaan terbuka. Keputusan yang sudah diambil:

| Pertanyaan | Keputusan |
|---|---|
| Bolehkah SKU baru dibuat langsung dari form pesanan? | **Tidak.** Produk wajib dibuat lewat master produk (M1) dulu; form pesanan hanya bisa memilih SKU yang sudah ada (M2). |
| Bolehkah pesanan dikeluarkan dari batch yang belum selesai? | **Boleh**, selama batch masih berisi minimal 1 pesanan. Centang pesanan itu direset dan pesanan kembali *Baru* (M3; trigger T-2 dan T-6 di [erd.md](erd.md)). |
| Stack teknologi? | Frontend React + shadcn/ui, backend Express, database PostgreSQL (M9). |
| Tempat hosting server? | **PC lokal di gudang** dengan Docker Compose, diakses lewat LAN/Wi-Fi gudang (M9). |

## 9. Riwayat perubahan

**v0.3:** Level di lokasi rak menjadi opsional (M1), menyesuaikan data contoh gudang ([data-contoh.md](data-contoh.md)) dan [erd.md](erd.md) v0.3.

**v0.2:**
1. Semua pertanyaan terbuka di bagian 8 diputuskan: stack React + shadcn/ui, Express, PostgreSQL; hosting di PC lokal gudang (M9, bagian 7); SKU baru wajib lewat master produk (M2); pesanan boleh dikeluarkan dari batch berjalan (M3).
2. Disesuaikan dengan hasil review [erd.md](erd.md) v0.2: M1 mendapat kolom stok (hanya informasi), M2 mendapat nama pelanggan, minimal 1 item, dan item terkunci selama di picking list; US-04 terjawab oleh desain.

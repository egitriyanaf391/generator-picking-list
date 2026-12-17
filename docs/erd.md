# ERD — Generator Picking List (MVP, PostgreSQL)

**Versi:** 0.3 · Rujukan: [prd.md](prd.md) bagian 4 (Fitur MVP). Hanya tabel MVP; fitur tambahan (stok kurang, riwayat lengkap, barcode, dll.) belum dimodelkan.

## Diagram

```mermaid
erDiagram
    products {
        bigint      id          PK  "identity"
        varchar     sku         UK  "maks 50, NOT NULL"
        varchar     nama            "maks 200, NOT NULL"
        varchar     lokasi_rak      "maks 20, NOT NULL, format Zona-Lorong-Rak[-Level]"
        integer     stok            "NOT NULL, default 0, >= 0, hanya informasi"
        timestamptz created_at      "NOT NULL, default now()"
    }

    orders {
        bigint      id          PK  "identity"
        varchar     nomor       UK  "maks 50, NOT NULL"
        varchar     pelanggan       "maks 150, NOT NULL"
        timestamptz created_at      "NOT NULL, default now()"
    }

    order_items {
        bigint      id          PK  "identity"
        bigint      order_id    FK  "NOT NULL -> orders.id"
        bigint      product_id  FK  "NOT NULL -> products.id"
        integer     qty             "NOT NULL, > 0"
        timestamptz picked_at       "NULL = belum dicentang picker"
    }

    picking_lists {
        bigint      id          PK  "identity"
        timestamptz created_at      "NOT NULL, default now()"
    }

    picking_list_orders {
        bigint      order_id        PK,FK "-> orders.id (PK = satu pesanan satu picking list)"
        bigint      picking_list_id FK    "NOT NULL -> picking_lists.id"
    }

    orders         ||--|{ order_items         : "berisi (min. 1 item)"
    products       ||--o{ order_items         : "dipesan di"
    picking_lists  ||--|{ picking_list_orders : "mencakup (1-20 pesanan)"
    orders         ||--o| picking_list_orders : "masuk ke (maks. 1 picking list)"
```

### Kardinalitas

| Relasi | Kardinalitas | Ditegakkan oleh |
|---|---|---|
| orders → order_items | 1 : 1..N | FK + *constraint trigger* tertunda (min. 1 item, dicek saat COMMIT) |
| products → order_items | 1 : 0..N | FK |
| picking_lists → picking_list_orders | 1 : 1..20 | FK + *constraint trigger* tertunda (min. 1) + trigger batas 20 |
| orders → picking_list_orders | 1 : 0..1 | `PRIMARY KEY (order_id)` |

Secara efektif, **picking_lists 1 : N orders**. Tabel penghubung tetap dipakai supaya `orders` bersih dari kolom batch, dan supaya aturan "satu pesanan satu picking list" bisa dilonggarkan nanti dengan mengganti PK menjadi `(picking_list_id, order_id)`.

## Siklus hidup pesanan

| Status (dihitung) | Kondisi data | Yang boleh dilakukan |
|---|---|---|
| *Baru* | Tidak ada di `picking_list_orders` | Item boleh ditambah, diubah, dan dihapus (minimal tetap 1). `picked_at` harus NULL. |
| *Dalam picking* | Ada di `picking_list_orders`, masih ada item dengan `picked_at` NULL | **Item terkunci**: hanya `picked_at` yang boleh diubah (centang/batal-centang). |
| *Sudah di-pick* | Ada di `picking_list_orders`, semua item punya `picked_at` | Sama dengan *Dalam picking*. |

Untuk mengubah pesanan yang sudah masuk batch, keluarkan dulu pesanan dari batch (DELETE baris `picking_list_orders`) atau hapus batch-nya. Pesanan lalu kembali menjadi *Baru*, dan `picked_at` semua itemnya otomatis direset ke NULL.

## Constraint

### Per tabel

| Tabel | Constraint | Tujuan |
|---|---|---|
| products | `PRIMARY KEY (id)` | — |
| products | `UNIQUE (sku)` | Kode SKU tidak boleh ganda. |
| products | `CHECK (lokasi_rak ~ '^[A-Z]{1,2}-[0-9]{2}-[0-9]{2}(-[0-9]{1,2})?$')` | Format `Zona-Lorong-Rak` atau `Zona-Lorong-Rak-Level`, mis. `A-01-03` atau `A-01-03-2`. Zona 1–2 huruf kapital; lorong & rak tepat 2 digit; level opsional, 1–2 digit (cegah overflow saat `::int`). |
| products | `CHECK (stok >= 0)` | Stok tidak negatif. |
| orders | `PRIMARY KEY (id)` | — |
| orders | `UNIQUE (nomor)` | Nomor pesanan tidak boleh ganda. |
| order_items | `PRIMARY KEY (id)` | — |
| order_items | `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` | Hapus pesanan *Baru* → itemnya ikut terhapus. |
| order_items | `FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT` | Produk yang pernah dipesan tidak bisa dihapus. |
| order_items | `UNIQUE (order_id, product_id)` | Satu SKU hanya satu baris per pesanan (qty dijumlah di baris itu). |
| order_items | `CHECK (qty > 0)` | Qty minimal 1. |
| picking_lists | `PRIMARY KEY (id)` | — |
| picking_list_orders | `PRIMARY KEY (order_id)` | **Satu pesanan hanya masuk satu picking list.** |
| picking_list_orders | `FOREIGN KEY (picking_list_id) REFERENCES picking_lists(id) ON DELETE CASCADE` | Hapus picking list → pesanannya kembali *Baru*. |
| picking_list_orders | `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT` | Pesanan yang sudah masuk picking list tidak bisa dihapus. |

### Aturan lintas baris (trigger)

| # | Aturan | Trigger |
|---|---|---|
| T-1 | Pesanan minimal 1 item | `trg_pesanan_punya_item_*`: *constraint trigger* `DEFERRABLE INITIALLY DEFERRED`, dicek saat COMMIT |
| T-2 | Picking list minimal 1 pesanan | `trg_picking_list_punya_pesanan_*`: *constraint trigger* tertunda |
| T-3 | Maks. **20 pesanan** per picking list | `trg_maks_20_pesanan`: `BEFORE INSERT` pada `picking_list_orders` |
| T-4 | Baris `picking_list_orders` tidak bisa di-UPDATE | `trg_plo_tanpa_update`. Memindah pesanan = DELETE lalu INSERT, sehingga T-3 dan T-6 selalu berjalan. |
| T-5 | Item pesanan dalam batch terkunci; `picked_at` hanya boleh diisi untuk pesanan dalam batch | `trg_jaga_order_items`: `BEFORE INSERT OR UPDATE OR DELETE` pada `order_items` |
| T-6 | Pesanan keluar dari batch → `picked_at` direset | `trg_reset_picked_at`: `AFTER DELETE` pada `picking_list_orders` (termasuk akibat CASCADE dari hapus picking list) |

Aplikasi tetap wajib membuat `orders` + `order_items`, dan `picking_lists` + `picking_list_orders`, **dalam satu transaksi**. Trigger T-1/T-2 akan menolak COMMIT bila tidak.

```sql
-- T-1: pesanan minimal 1 item (dicek saat COMMIT)
CREATE FUNCTION cek_pesanan_punya_item() RETURNS trigger AS $$
DECLARE v_order_id bigint;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    v_order_id := NEW.id;
  ELSE
    v_order_id := OLD.order_id;
  END IF;
  IF EXISTS (SELECT 1 FROM orders WHERE id = v_order_id)
     AND NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = v_order_id) THEN
    RAISE EXCEPTION 'Pesanan % harus punya minimal 1 item', v_order_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_pesanan_punya_item_orders
  AFTER INSERT ON orders
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cek_pesanan_punya_item();

CREATE CONSTRAINT TRIGGER trg_pesanan_punya_item_items
  AFTER DELETE OR UPDATE OF order_id ON order_items
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cek_pesanan_punya_item();

-- T-2: picking list minimal 1 pesanan (dicek saat COMMIT)
CREATE FUNCTION cek_picking_list_punya_pesanan() RETURNS trigger AS $$
DECLARE v_pl_id bigint;
BEGIN
  IF TG_TABLE_NAME = 'picking_lists' THEN
    v_pl_id := NEW.id;
  ELSE
    v_pl_id := OLD.picking_list_id;
  END IF;
  IF EXISTS (SELECT 1 FROM picking_lists WHERE id = v_pl_id)
     AND NOT EXISTS (SELECT 1 FROM picking_list_orders WHERE picking_list_id = v_pl_id) THEN
    RAISE EXCEPTION 'Picking list % harus berisi minimal 1 pesanan', v_pl_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_picking_list_punya_pesanan_pl
  AFTER INSERT ON picking_lists
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cek_picking_list_punya_pesanan();

CREATE CONSTRAINT TRIGGER trg_picking_list_punya_pesanan_plo
  AFTER DELETE ON picking_list_orders
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cek_picking_list_punya_pesanan();

-- T-3: maks. 20 pesanan per picking list
CREATE FUNCTION cek_maks_20_pesanan() RETURNS trigger AS $$
BEGIN
  -- kunci baris picking list agar dua insert bersamaan tidak lolos batas
  PERFORM 1 FROM picking_lists WHERE id = NEW.picking_list_id FOR UPDATE;
  IF (SELECT count(*) FROM picking_list_orders
      WHERE picking_list_id = NEW.picking_list_id) >= 20 THEN
    RAISE EXCEPTION 'Picking list % sudah berisi 20 pesanan', NEW.picking_list_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_maks_20_pesanan
  BEFORE INSERT ON picking_list_orders
  FOR EACH ROW EXECUTE FUNCTION cek_maks_20_pesanan();

-- T-4: keanggotaan batch tidak di-UPDATE
CREATE FUNCTION tolak_update_plo() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'picking_list_orders tidak bisa diubah; hapus lalu tambahkan ulang';
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_plo_tanpa_update
  BEFORE UPDATE ON picking_list_orders
  FOR EACH ROW EXECUTE FUNCTION tolak_update_plo();

-- T-5: kunci item pesanan yang sedang dalam batch
CREATE FUNCTION jaga_order_items() RETURNS trigger AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE')
     AND EXISTS (SELECT 1 FROM picking_list_orders WHERE order_id = OLD.order_id) THEN
    IF TG_OP = 'DELETE'
       OR (NEW.order_id, NEW.product_id, NEW.qty)
          IS DISTINCT FROM (OLD.order_id, OLD.product_id, OLD.qty) THEN
      RAISE EXCEPTION 'Pesanan % ada di picking list; itemnya tidak bisa diubah', OLD.order_id;
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF EXISTS (SELECT 1 FROM picking_list_orders WHERE order_id = NEW.order_id) THEN
      IF TG_OP = 'INSERT' OR NEW.order_id IS DISTINCT FROM OLD.order_id THEN
        RAISE EXCEPTION 'Pesanan % ada di picking list; tidak bisa menambah item', NEW.order_id;
      END IF;
    ELSIF NEW.picked_at IS NOT NULL THEN
      RAISE EXCEPTION 'picked_at hanya boleh diisi untuk pesanan dalam picking list';
    END IF;
    RETURN NEW;
  END IF;

  RETURN OLD;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_jaga_order_items
  BEFORE INSERT OR UPDATE OR DELETE ON order_items
  FOR EACH ROW EXECUTE FUNCTION jaga_order_items();

-- T-6: pesanan keluar dari batch -> centang direset
CREATE FUNCTION reset_picked_at() RETURNS trigger AS $$
BEGIN
  UPDATE order_items
  SET    picked_at = NULL
  WHERE  order_id = OLD.order_id
    AND  picked_at IS NOT NULL;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_reset_picked_at
  AFTER DELETE ON picking_list_orders
  FOR EACH ROW EXECUTE FUNCTION reset_picked_at();
```

### Indeks tambahan

PostgreSQL otomatis membuat indeks untuk PK dan UNIQUE, tetapi tidak untuk FK.

- `CREATE INDEX ON order_items (product_id);`. Kolom `order_items(order_id)` sudah tercakup oleh `UNIQUE (order_id, product_id)`.
- `CREATE INDEX ON picking_list_orders (picking_list_id);`. Kolom `order_id` sudah tercakup oleh PK.

## Nilai turunan (tidak disimpan)

Sesuai keputusan desain, **total qty tidak disimpan**. Nilai berikut dihitung saat dibaca. Hasilnya stabil selama batch berjalan karena item pesanan dalam batch terkunci (T-5).

| Nilai | Cara menghitung |
|---|---|
| Total qty per SKU di picking list | `SUM(order_items.qty)` untuk pesanan di picking list tersebut. |
| Rincian per order (`#99 ×1, #101 ×2`) | `string_agg` dari `orders.nomor` + `order_items.qty`, diurutkan panjang lalu isi nomor. |
| Baris tercentang | Semua `order_items` untuk SKU itu di picking list punya `picked_at`. |
| Progres picking list (`x / y`) | Jumlah baris tercentang / jumlah SKU berbeda. |
| Status picking list | *Selesai* bila semua baris tercentang; selain itu *Berjalan*. Picking list selalu punya ≥ 1 pesanan (T-2), jadi status tidak pernah kosong. |
| Status pesanan | Lihat [Siklus hidup pesanan](#siklus-hidup-pesanan). |

Contoh query tampilan picker, diurutkan Zona → Lorong → Rak → Level (lorong, rak, level sebagai angka; lokasi tanpa level dianggap level 0), lalu SKU sebagai penentu urutan bila lokasinya sama:

```sql
SELECT p.lokasi_rak,
       p.sku,
       p.nama,
       SUM(oi.qty)                                   AS total_qty,
       string_agg('#' || o.nomor || ' ×' || oi.qty, ', '
                  ORDER BY length(o.nomor), o.nomor) AS rincian,
       bool_and(oi.picked_at IS NOT NULL)            AS sudah_diambil
FROM picking_list_orders plo
JOIN orders      o  ON o.id  = plo.order_id
JOIN order_items oi ON oi.order_id = o.id
JOIN products    p  ON p.id  = oi.product_id
WHERE plo.picking_list_id = $1
GROUP BY p.id
ORDER BY length(split_part(p.lokasi_rak, '-', 1)),
         split_part(p.lokasi_rak, '-', 1) COLLATE "C",
         split_part(p.lokasi_rak, '-', 2)::int,
         split_part(p.lokasi_rak, '-', 3)::int,
         COALESCE(NULLIF(split_part(p.lokasi_rak, '-', 4), '')::int, 0),
         p.sku;
```

Zona diurutkan menurut panjang lalu `COLLATE "C"`, supaya urutannya `A … Z, AA, AB …` di semua server, tanpa bergantung pada locale database.

Mencentang satu baris = mengisi `picked_at` untuk semua item SKU tersebut di picking list itu:

```sql
UPDATE order_items oi
SET    picked_at = now()          -- batal centang: SET picked_at = NULL
FROM   picking_list_orders plo
WHERE  plo.order_id = oi.order_id
  AND  plo.picking_list_id = $1
  AND  oi.product_id = $2;
```

## Catatan desain

- **`order_items.picked_at`** adalah tambahan di luar daftar kolom awal. Kolom ini diperlukan karena fitur M7 (centang item) termasuk MVP, sedangkan baris picking list tidak disimpan sebagai tabel. Ini status kejadian, bukan total turunan.
- **`products.stok`** hanya informasi yang diperbarui manual oleh admin. Sesuai PRD, manajemen stok di luar cakupan, jadi stok tidak dikurangi otomatis saat picking.
- **Satu lokasi per SKU** (asumsi PRD), sehingga `lokasi_rak` cukup menjadi kolom di `products`. Aplikasi mengubah input lokasi menjadi huruf kapital sebelum disimpan.
- **`orders.nomor` dan `orders.pelanggan`** tetap bisa diubah saat pesanan ada di batch; yang dikunci hanya item (yang memengaruhi apa yang diambil picker).
- Kunci memakai `bigint GENERATED ALWAYS AS IDENTITY`; `sku` dan `nomor` tetap unik sebagai kunci bisnis, tetapi tidak dijadikan PK agar bisa diubah tanpa merusak FK.

## Riwayat perubahan

**v0.3:**
1. Level di `lokasi_rak` menjadi opsional (`Zona-Lorong-Rak` atau `Zona-Lorong-Rak-Level`), karena data contoh gudang ([data-contoh.md](data-contoh.md)) memakai 3 bagian, mis. `C-02-01`. Lokasi tanpa level diurutkan sebagai level 0.

**v0.2** (hasil review terhadap PRD):
1. Item pesanan dalam batch dikunci (T-5).
2. Pesanan minimal 1 item ditegakkan di database (T-1).
3. Keluar dari batch / hapus batch mereset `picked_at` (T-6).
4. `UPDATE` pada `picking_list_orders` dilarang, sehingga batas 20 tidak bisa dilewati (T-4).
5. Picking list minimal 1 pesanan ditegakkan di database (T-2).
6. Regex lokasi diperketat (zona 1–2 huruf, level 1–2 digit); urutan zona tidak bergantung locale; SKU sebagai penentu urutan.
7. `stok` ditegaskan sebagai informasi manual (PRD M1 disesuaikan).
8. PK `picking_list_orders` disederhanakan menjadi `(order_id)`; rincian order diurutkan secara alami; `pelanggan` ditambahkan ke PRD M2.

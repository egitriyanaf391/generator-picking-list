-- Seed data contoh dari docs/data-contoh.md. Ubah dokumen itu dulu bila data berubah.
-- Juga dipakai test backend untuk mengisi ulang database test (test/helpers/db.ts).
-- Satu transaksi: trigger T-1 (pesanan minimal 1 item) dicek saat COMMIT.
BEGIN;

INSERT INTO products (sku, nama, lokasi_rak, stok) VALUES
  ('BRG-001', 'Kopi Bubuk 200 g',  'C-02-01', 40),
  ('BRG-002', 'Teh Celup isi 25',  'C-01-03', 50),
  ('BRG-003', 'Gula Pasir 1 kg',   'A-02-01', 30),
  ('BRG-004', 'Beras 5 kg',        'A-01-01', 20),
  ('BRG-005', 'Minyak Goreng 1 L', 'A-10-01', 25),
  ('BRG-006', 'Sabun Mandi',       'B-01-02', 60),
  ('BRG-007', 'Sampo 170 ml',      'B-01-01', 35),
  ('BRG-008', 'Deterjen 800 g',    'B-03-01', 5),
  ('BRG-009', 'Tisu Wajah',        'D-01-01', 45),
  ('BRG-010', 'Susu UHT 1 L',      'C-03-02', 24),
  ('BRG-011', 'Mi Instan',         'D-02-02', 100),
  ('BRG-012', 'Kecap Manis',       'A-03-02', 18);

INSERT INTO orders (nomor, pelanggan) VALUES
  ('ORD-001', 'Toko Melati'),
  ('ORD-002', 'Warung Bu Sri'),
  ('ORD-003', 'Toko Berkah'),
  ('ORD-004', 'Kios Anggrek'),
  ('ORD-005', 'Warung Pak Dedi'),
  ('ORD-006', 'Toko Sinar'),
  ('ORD-007', 'Kios Mawar'),
  ('ORD-008', 'Warung Jaya');

INSERT INTO order_items (order_id, product_id, qty)
SELECT o.id, p.id, v.qty
FROM (VALUES
  ('ORD-001', 'BRG-004', 2), ('ORD-001', 'BRG-003', 3), ('ORD-001', 'BRG-001', 1),
  ('ORD-002', 'BRG-003', 2), ('ORD-002', 'BRG-001', 2), ('ORD-002', 'BRG-002', 4),
  ('ORD-003', 'BRG-004', 1), ('ORD-003', 'BRG-005', 4), ('ORD-003', 'BRG-008', 3),
  ('ORD-004', 'BRG-006', 6), ('ORD-004', 'BRG-007', 2), ('ORD-004', 'BRG-008', 4),
  ('ORD-005', 'BRG-011', 20), ('ORD-005', 'BRG-001', 3), ('ORD-005', 'BRG-003', 1),
  ('ORD-006', 'BRG-009', 5), ('ORD-006', 'BRG-006', 4), ('ORD-006', 'BRG-010', 6),
  ('ORD-007', 'BRG-005', 2), ('ORD-007', 'BRG-012', 3), ('ORD-007', 'BRG-004', 2), ('ORD-007', 'BRG-011', 10),
  ('ORD-008', 'BRG-010', 4), ('ORD-008', 'BRG-002', 2), ('ORD-008', 'BRG-009', 3), ('ORD-008', 'BRG-003', 4)
) AS v (nomor, sku, qty)
JOIN orders   o ON o.nomor = v.nomor
JOIN products p ON p.sku   = v.sku;

COMMIT;

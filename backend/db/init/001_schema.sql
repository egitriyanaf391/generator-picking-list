-- Skema MVP sesuai docs/erd.md (tabel, constraint, indeks).
-- Ubah docs/erd.md dulu bila skema berubah.

CREATE TABLE products (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku        varchar(50)  NOT NULL UNIQUE,
  nama       varchar(200) NOT NULL,
  lokasi_rak varchar(20)  NOT NULL CHECK (lokasi_rak ~ '^[A-Z]{1,2}-[0-9]{2}-[0-9]{2}(-[0-9]{1,2})?$'),
  stok       integer      NOT NULL DEFAULT 0 CHECK (stok >= 0),
  created_at timestamptz  NOT NULL DEFAULT now()
);
CREATE TABLE orders (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor      varchar(50)  NOT NULL UNIQUE,
  pelanggan  varchar(150) NOT NULL,
  created_at timestamptz  NOT NULL DEFAULT now()
);
CREATE TABLE order_items (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   bigint  NOT NULL REFERENCES orders(id)   ON DELETE CASCADE,
  product_id bigint  NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  qty        integer NOT NULL CHECK (qty > 0),
  picked_at  timestamptz,
  UNIQUE (order_id, product_id)
);
CREATE TABLE picking_lists (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE picking_list_orders (
  order_id        bigint PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  picking_list_id bigint NOT NULL REFERENCES picking_lists(id) ON DELETE CASCADE
);
CREATE INDEX ON order_items (product_id);
CREATE INDEX ON picking_list_orders (picking_list_id);

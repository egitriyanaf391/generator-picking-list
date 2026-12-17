import type pg from 'pg';
import { getPool } from '../db/pool.js';
import { pgConstraint, pgErrorCode, pgMessage, withTransaction } from '../db/tx.js';
import { ApiError, VALIDATION_MESSAGE, type ApiErrorDetail } from '../http/errors.js';
import type { Pagination } from '../http/validation.js';

type Queryable = pg.Pool | pg.PoolClient;

export interface PickingListLineOrder {
  orderId: number;
  nomor: string;
  qty: number;
}

export interface PickingListLine {
  productId: number;
  sku: string;
  nama: string;
  lokasiRak: string;
  totalQty: number;
  picked: boolean;
  orders: PickingListLineOrder[];
}

export interface PickingList {
  id: number;
  createdAt: Date;
  status: 'berjalan' | 'selesai';
  progress: { picked: number; total: number };
  orders: { id: number; nomor: string; pelanggan: string }[];
  lines: PickingListLine[];
}

export interface PickingListSummary {
  id: number;
  createdAt: Date;
  status: 'berjalan' | 'selesai';
  progress: { picked: number; total: number };
  orderCount: number;
  lineCount: number;
  totalQty: number;
}

/**
 * Urutan lokasi rak (docs/erd.md): zona menurut panjang lalu huruf (COLLATE "C", tidak bergantung locale),
 * lorong/rak/level sebagai angka (level kosong = 0), lalu sku.
 */
const RACK_ORDER = `length(split_part(p.lokasi_rak, '-', 1)),
         split_part(p.lokasi_rak, '-', 1) COLLATE "C",
         split_part(p.lokasi_rak, '-', 2)::int,
         split_part(p.lokasi_rak, '-', 3)::int,
         COALESCE(NULLIF(split_part(p.lokasi_rak, '-', 4), '')::int, 0),
         p.sku COLLATE "C"`;

function statusOf(picked: number, total: number): 'berjalan' | 'selesai' {
  return picked === total ? 'selesai' : 'berjalan';
}

/** Membaca picking list lengkap; semua nilai turunan dihitung saat dibaca. null bila tidak ada. */
export async function readPickingList(db: Queryable, id: number): Promise<PickingList | null> {
  const header = await db.query<{ id: number; created_at: Date }>(
    'SELECT id, created_at FROM picking_lists WHERE id = $1',
    [id],
  );
  const row = header.rows[0];
  if (!row) return null;

  const orders = await db.query<{ id: number; nomor: string; pelanggan: string }>(
    `SELECT o.id, o.nomor, o.pelanggan
     FROM picking_list_orders plo
     JOIN orders o ON o.id = plo.order_id
     WHERE plo.picking_list_id = $1
     ORDER BY length(o.nomor), o.nomor COLLATE "C"`,
    [id],
  );

  // SUM(integer) bertipe bigint; parser INT8 di db/pool.ts membacanya sebagai number.
  const lines = await db.query<{
    product_id: number;
    sku: string;
    nama: string;
    lokasi_rak: string;
    total_qty: number;
    picked: boolean;
    orders: PickingListLineOrder[];
  }>(
    `SELECT p.id AS product_id, p.sku, p.nama, p.lokasi_rak,
            SUM(oi.qty) AS total_qty,
            bool_and(oi.picked_at IS NOT NULL) AS picked,
            json_agg(json_build_object('orderId', o.id, 'nomor', o.nomor, 'qty', oi.qty)
                     ORDER BY length(o.nomor), o.nomor COLLATE "C") AS orders
     FROM picking_list_orders plo
     JOIN orders      o  ON o.id = plo.order_id
     JOIN order_items oi ON oi.order_id = o.id
     JOIN products    p  ON p.id = oi.product_id
     WHERE plo.picking_list_id = $1
     GROUP BY p.id
     ORDER BY ${RACK_ORDER}`,
    [id],
  );

  const picked = lines.rows.filter((l) => l.picked).length;
  const total = lines.rows.length;
  return {
    id: row.id,
    createdAt: row.created_at,
    status: statusOf(picked, total),
    progress: { picked, total },
    orders: orders.rows,
    lines: lines.rows.map((l) => ({
      productId: l.product_id,
      sku: l.sku,
      nama: l.nama,
      lokasiRak: l.lokasi_rak,
      totalQty: l.total_qty,
      picked: l.picked,
      orders: l.orders,
    })),
  };
}

function notFound(): ApiError {
  return new ApiError(404, 'PICKING_LIST_NOT_FOUND', 'Picking list tidak ditemukan');
}

/** GET /api/picking-lists/:id */
export async function getPickingList(id: number): Promise<PickingList> {
  const list = await readPickingList(getPool(), id);
  if (!list) throw notFound();
  return list;
}

/**
 * POST /api/picking-lists. Satu transaksi: kunci pesanan (FOR UPDATE), tolak yang tidak ada (404)
 * atau sudah masuk picking list (409), lalu buat picking list. Gagal di tengah → ROLLBACK.
 */
export async function createPickingList(orderIds: number[]): Promise<PickingList> {
  try {
    return await withTransaction(async (client) => {
      const locked = await client.query<{ id: number; nomor: string }>(
        'SELECT id, nomor FROM orders WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE',
        [orderIds],
      );
      const nomorById = new Map(locked.rows.map((r) => [r.id, r.nomor]));

      const missing = orderIds.filter((id) => !nomorById.has(id));
      if (missing.length > 0) {
        throw new ApiError(
          404,
          'ORDER_NOT_FOUND',
          'Pesanan tidak ditemukan',
          missing.map((id) => ({ field: 'orderIds', message: `ID ${id} tidak ditemukan` })),
        );
      }

      // Dibaca setelah kunci didapat, jadi melihat hasil transaksi lain yang sudah COMMIT.
      const taken = await client.query<{ order_id: number }>(
        'SELECT order_id FROM picking_list_orders WHERE order_id = ANY($1::bigint[])',
        [orderIds],
      );
      const takenIds = new Set(taken.rows.map((r) => r.order_id));
      const processed = orderIds.filter((id) => takenIds.has(id)).map((id) => nomorById.get(id)!);
      if (processed.length > 0) throw alreadyProcessed(processed);

      const created = await client.query<{ id: number }>('INSERT INTO picking_lists DEFAULT VALUES RETURNING id');
      const id = created.rows[0]!.id;
      await client.query(
        `INSERT INTO picking_list_orders (order_id, picking_list_id)
         SELECT unnest($1::bigint[]), $2`,
        [orderIds, id],
      );
      return (await readPickingList(client, id))!;
    });
  } catch (err) {
    // Kalah berebut dengan request lain yang lolos lebih dulu: PK picking_list_orders(order_id).
    if (pgErrorCode(err) === '23505' && pgConstraint(err) === 'picking_list_orders_pkey') {
      throw new ApiError(409, 'ORDER_ALREADY_PROCESSED', 'Pesanan sudah masuk picking list lain');
    }
    // Trigger T-3 (maks. 20 pesanan).
    if (pgErrorCode(err) === 'P0001' && pgMessage(err).includes('sudah berisi 20 pesanan')) {
      throw new ApiError(400, 'VALIDATION_ERROR', VALIDATION_MESSAGE, [
        { field: 'orderIds', message: 'Maksimal 20 pesanan per picking list' },
      ]);
    }
    throw err;
  }
}

function alreadyProcessed(nomors: string[]): ApiError {
  const message = nomors.length === 1
    ? `${nomors[0]} sudah masuk picking list lain`
    : `${nomors.length} pesanan sudah masuk picking list lain`;
  const details: ApiErrorDetail[] = nomors.map((n) => ({ field: 'orderIds', message: `${n} sudah diproses` }));
  return new ApiError(409, 'ORDER_ALREADY_PROCESSED', message, details);
}

/** GET /api/picking-lists, terbaru dulu. */
export async function listPickingLists({ page, limit }: Pagination): Promise<{ data: PickingListSummary[]; total: number }> {
  const db = getPool();
  const count = await db.query<{ total: number }>('SELECT count(*) AS total FROM picking_lists');
  const rows = await db.query<{
    id: number;
    created_at: Date;
    order_count: number;
    line_count: number;
    picked_count: number;
    total_qty: number;
  }>(
    `SELECT pl.id, pl.created_at,
            (SELECT count(*) FROM picking_list_orders WHERE picking_list_id = pl.id) AS order_count,
            l.line_count, l.picked_count, l.total_qty
     FROM picking_lists pl
     CROSS JOIN LATERAL (
       SELECT count(*) AS line_count,
              count(*) FILTER (WHERE line.picked) AS picked_count,
              -- SUM(bigint) bertipe numeric (dibaca pg sebagai string); cast ke bigint agar menjadi number.
              COALESCE(SUM(line.qty), 0)::bigint AS total_qty
       FROM (
         SELECT SUM(oi.qty) AS qty, bool_and(oi.picked_at IS NOT NULL) AS picked
         FROM picking_list_orders plo
         JOIN order_items oi ON oi.order_id = plo.order_id
         WHERE plo.picking_list_id = pl.id
         GROUP BY oi.product_id
       ) line
     ) l
     ORDER BY pl.created_at DESC, pl.id DESC
     LIMIT $1 OFFSET $2`,
    [limit, (page - 1) * limit],
  );
  return {
    total: count.rows[0]!.total,
    data: rows.rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      status: statusOf(r.picked_count, r.line_count),
      progress: { picked: r.picked_count, total: r.line_count },
      orderCount: r.order_count,
      lineCount: r.line_count,
      totalQty: r.total_qty,
    })),
  };
}

/** PATCH /api/picking-lists/:id/lines/:productId — idempoten; centang pertama tetap disimpan. */
export async function setLinePicked(id: number, productId: number, picked: boolean): Promise<PickingList> {
  return withTransaction(async (client) => {
    const exists = await client.query('SELECT 1 FROM picking_lists WHERE id = $1', [id]);
    if (exists.rowCount === 0) throw notFound();

    const updated = await client.query(
      `UPDATE order_items oi
       SET    picked_at = CASE WHEN $3::boolean THEN COALESCE(oi.picked_at, now()) ELSE NULL END
       FROM   picking_list_orders plo
       WHERE  plo.order_id = oi.order_id
         AND  plo.picking_list_id = $1
         AND  oi.product_id = $2`,
      [id, productId, picked],
    );
    if (updated.rowCount === 0) {
      throw new ApiError(404, 'LINE_NOT_FOUND', 'Produk tidak ada di picking list ini', [
        { field: 'productId', message: `Produk ID ${productId} tidak ada di picking list ${id}` },
      ]);
    }
    return (await readPickingList(client, id))!;
  });
}

/** DELETE /api/picking-lists/:id/orders/:orderId — trigger T-6 mereset centang pesanan itu. */
export async function removeOrder(id: number, orderId: number): Promise<PickingList> {
  try {
    return await withTransaction(async (client) => {
      // Kunci picking list agar dua pengeluaran bersamaan tidak sama-sama lolos cek "minimal 1 pesanan".
      const exists = await client.query('SELECT 1 FROM picking_lists WHERE id = $1 FOR UPDATE', [id]);
      if (exists.rowCount === 0) throw notFound();

      const member = await client.query<{ nomor: string }>(
        `SELECT o.nomor FROM picking_list_orders plo JOIN orders o ON o.id = plo.order_id
         WHERE plo.picking_list_id = $1 AND plo.order_id = $2`,
        [id, orderId],
      );
      const nomor = member.rows[0]?.nomor;
      if (nomor === undefined) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Pesanan tidak ada di picking list ini', [
          { field: 'orderId', message: `Pesanan ID ${orderId} tidak ada di picking list ${id}` },
        ]);
      }

      const count = await client.query<{ n: number }>(
        'SELECT count(*) AS n FROM picking_list_orders WHERE picking_list_id = $1',
        [id],
      );
      if (count.rows[0]!.n <= 1) throw lastOrder(nomor);

      await client.query('DELETE FROM picking_list_orders WHERE order_id = $1', [orderId]);
      return (await readPickingList(client, id))!;
    });
  } catch (err) {
    if (pgErrorCode(err) === 'P0001' && pgMessage(err).includes('minimal 1 pesanan')) throw lastOrder(null);
    throw err;
  }
}

function lastOrder(nomor: string | null): ApiError {
  const who = nomor ?? 'Pesanan ini';
  return new ApiError(
    409,
    'LAST_ORDER_IN_PICKING_LIST',
    `${who} adalah satu-satunya pesanan di picking list ini. Hapus picking list jika ingin membatalkannya.`,
  );
}

/** DELETE /api/picking-lists/:id — pesanannya kembali "baru" (CASCADE + trigger T-6). */
export async function deletePickingList(id: number): Promise<void> {
  const res = await getPool().query('DELETE FROM picking_lists WHERE id = $1', [id]);
  if (res.rowCount === 0) throw notFound();
}

import type pg from 'pg';
import { getPool } from '../db/pool.js';
import { pgConstraint, pgErrorCode, pgMessage, withTransaction } from '../db/tx.js';
import { ApiError } from '../http/errors.js';
import type { Pagination } from '../http/validation.js';

type Queryable = pg.Pool | pg.PoolClient;

export type OrderStatus = 'baru' | 'diproses';

export interface Order {
  id: number;
  nomor: string;
  pelanggan: string;
  status: OrderStatus;
  pickingListId: number | null;
  createdAt: Date;
  items: { productId: number; sku: string; nama: string; qty: number }[];
}

export interface OrderInput {
  nomor: string;
  pelanggan: string;
  items: { productId: number; qty: number }[];
}

interface OrderRow {
  id: number;
  nomor: string;
  pelanggan: string;
  picking_list_id: number | null;
  created_at: Date;
  items: Order['items'];
}

const ORDER_SELECT = `
  SELECT o.id, o.nomor, o.pelanggan, plo.picking_list_id, o.created_at,
         (SELECT json_agg(json_build_object('productId', p.id, 'sku', p.sku, 'nama', p.nama, 'qty', oi.qty)
                          ORDER BY p.sku COLLATE "C")
          FROM order_items oi JOIN products p ON p.id = oi.product_id
          WHERE oi.order_id = o.id) AS items
  FROM orders o
  LEFT JOIN picking_list_orders plo ON plo.order_id = o.id`;

function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    nomor: row.nomor,
    pelanggan: row.pelanggan,
    status: row.picking_list_id === null ? 'baru' : 'diproses',
    pickingListId: row.picking_list_id,
    createdAt: row.created_at,
    items: row.items ?? [],
  };
}

/** Filter status ($1): NULL = semua. */
const STATUS_FILTER = `($1::text IS NULL OR ($1 = 'baru') = (plo.order_id IS NULL))`;

/** GET /api/orders. Baru/semua: terlama dulu (FIFO); diproses: terbaru dulu. */
export async function listOrders(
  status: OrderStatus | undefined,
  { page, limit }: Pagination,
): Promise<{ data: Order[]; total: number }> {
  const db = getPool();
  const order = status === 'diproses' ? 'o.created_at DESC, o.id DESC' : 'o.created_at, o.id';
  const count = await db.query<{ total: number }>(
    `SELECT count(*) AS total FROM orders o LEFT JOIN picking_list_orders plo ON plo.order_id = o.id
     WHERE ${STATUS_FILTER}`,
    [status ?? null],
  );
  const rows = await db.query<OrderRow>(
    `${ORDER_SELECT} WHERE ${STATUS_FILTER} ORDER BY ${order} LIMIT $2 OFFSET $3`,
    [status ?? null, limit, (page - 1) * limit],
  );
  return { total: count.rows[0]!.total, data: rows.rows.map(toOrder) };
}

async function readOrder(db: Queryable, id: number): Promise<Order | null> {
  const res = await db.query<OrderRow>(`${ORDER_SELECT} WHERE o.id = $1`, [id]);
  return res.rows[0] ? toOrder(res.rows[0]) : null;
}

function notFound(): ApiError {
  return new ApiError(404, 'ORDER_NOT_FOUND', 'Pesanan tidak ditemukan');
}

/** GET /api/orders/:id */
export async function getOrder(id: number): Promise<Order> {
  const order = await readOrder(getPool(), id);
  if (!order) throw notFound();
  return order;
}

/** 404 PRODUCT_NOT_FOUND dengan satu detail per productId yang tidak ada. */
async function assertProductsExist(db: Queryable, items: OrderInput['items']): Promise<void> {
  const ids = items.map((i) => i.productId);
  const found = await db.query<{ id: number }>('SELECT id FROM products WHERE id = ANY($1::bigint[])', [ids]);
  const existing = new Set(found.rows.map((r) => r.id));
  const details = items.flatMap((item, index) =>
    existing.has(item.productId)
      ? []
      : [{ field: `items[${index}].productId`, message: `ID ${item.productId} tidak ditemukan` }],
  );
  if (details.length > 0) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan', details);
}

async function insertItems(client: pg.PoolClient, orderId: number, items: OrderInput['items']): Promise<void> {
  await client.query(
    `INSERT INTO order_items (order_id, product_id, qty)
     SELECT $1, product_id, qty FROM unnest($2::bigint[], $3::int[]) AS t (product_id, qty)`,
    [orderId, items.map((i) => i.productId), items.map((i) => i.qty)],
  );
}

/** Memetakan pelanggaran constraint yang lolos akibat balapan ke 4xx (docs/api-contract.md, "Konkurensi"). */
function mapOrderDbError(err: unknown, nomor: string): unknown {
  if (pgErrorCode(err) === '23505' && pgConstraint(err) === 'orders_nomor_key') {
    return new ApiError(409, 'ORDER_NUMBER_ALREADY_EXISTS', `Nomor pesanan ${nomor} sudah dipakai`, [
      { field: 'nomor', message: `${nomor} sudah dipakai pesanan lain` },
    ]);
  }
  if (pgErrorCode(err) === '23503' && pgConstraint(err) === 'order_items_product_id_fkey') {
    return new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan');
  }
  if (pgErrorCode(err) === 'P0001' && pgMessage(err).includes('ada di picking list')) {
    return new ApiError(409, 'ORDER_ALREADY_PROCESSED', 'Pesanan sudah masuk picking list');
  }
  if (pgErrorCode(err) === '23503' && pgConstraint(err) === 'picking_list_orders_order_id_fkey') {
    return new ApiError(409, 'ORDER_ALREADY_PROCESSED', 'Pesanan sudah masuk picking list');
  }
  return err;
}

/** POST /api/orders — pesanan dan itemnya dalam satu transaksi (trigger T-1). */
export async function createOrder(input: OrderInput): Promise<Order> {
  try {
    return await withTransaction(async (client) => {
      await assertProductsExist(client, input.items);
      const created = await client.query<{ id: number }>(
        'INSERT INTO orders (nomor, pelanggan) VALUES ($1, $2) RETURNING id',
        [input.nomor, input.pelanggan],
      );
      const id = created.rows[0]!.id;
      await insertItems(client, id, input.items);
      return (await readOrder(client, id))!;
    });
  } catch (err) {
    throw mapOrderDbError(err, input.nomor);
  }
}

/** Mengunci pesanan; 404 bila tidak ada, 409 bila sudah masuk picking list. */
async function lockNewOrder(client: pg.PoolClient, id: number, action: 'diubah' | 'dihapus'): Promise<void> {
  const locked = await client.query<{ nomor: string }>('SELECT nomor FROM orders WHERE id = $1 FOR UPDATE', [id]);
  const nomor = locked.rows[0]?.nomor;
  if (nomor === undefined) throw notFound();
  const inList = await client.query('SELECT 1 FROM picking_list_orders WHERE order_id = $1', [id]);
  if ((inList.rowCount ?? 0) > 0) {
    throw new ApiError(409, 'ORDER_ALREADY_PROCESSED', `${nomor} sudah masuk picking list dan tidak bisa ${action}`);
  }
}

/** PUT /api/orders/:id — ganti seluruh isi pesanan berstatus "baru". */
export async function updateOrder(id: number, input: OrderInput): Promise<Order> {
  try {
    return await withTransaction(async (client) => {
      const exists = await client.query('SELECT 1 FROM orders WHERE id = $1', [id]);
      if (exists.rowCount === 0) throw notFound();
      // Urutan kontrak: 404 path → 404 body → 409.
      await assertProductsExist(client, input.items);
      await lockNewOrder(client, id, 'diubah');
      await client.query('UPDATE orders SET nomor = $2, pelanggan = $3 WHERE id = $1', [id, input.nomor, input.pelanggan]);
      await client.query('DELETE FROM order_items WHERE order_id = $1', [id]);
      await insertItems(client, id, input.items);
      return (await readOrder(client, id))!;
    });
  } catch (err) {
    throw mapOrderDbError(err, input.nomor);
  }
}

/** DELETE /api/orders/:id — item ikut terhapus (ON DELETE CASCADE). */
export async function deleteOrder(id: number): Promise<void> {
  try {
    await withTransaction(async (client) => {
      await lockNewOrder(client, id, 'dihapus');
      await client.query('DELETE FROM orders WHERE id = $1', [id]);
    });
  } catch (err) {
    throw mapOrderDbError(err, '');
  }
}

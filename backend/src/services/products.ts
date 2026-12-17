import { getPool } from '../db/pool.js';
import { pgConstraint, pgErrorCode } from '../db/tx.js';
import { ApiError } from '../http/errors.js';
import type { Pagination } from '../http/validation.js';

export interface Product {
  id: number;
  sku: string;
  nama: string;
  lokasiRak: string;
  stok: number;
  createdAt: Date;
}

export interface ProductInput {
  sku: string;
  nama: string;
  lokasiRak: string;
  stok: number;
}

const PRODUCT_COLUMNS = 'id, sku, nama, lokasi_rak AS "lokasiRak", stok, created_at AS "createdAt"';

function notFound(): ApiError {
  return new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan');
}

function skuTaken(err: unknown, sku: string): unknown {
  if (pgErrorCode(err) === '23505' && pgConstraint(err) === 'products_sku_key') {
    return new ApiError(409, 'SKU_ALREADY_EXISTS', `SKU ${sku} sudah dipakai`, [
      { field: 'sku', message: `${sku} sudah dipakai produk lain` },
    ]);
  }
  return err;
}

/** GET /api/products — q dicari di sku/nama (mengandung, tanpa peka huruf besar/kecil), urut sku. */
export async function listProducts(q: string | undefined, { page, limit }: Pagination): Promise<{ data: Product[]; total: number }> {
  const db = getPool();
  // strpos, bukan LIKE, supaya % dan _ dari pengguna tidak jadi wildcard.
  const where = '($1::text IS NULL OR strpos(lower(sku), lower($1)) > 0 OR strpos(lower(nama), lower($1)) > 0)';
  const keyword = q === undefined || q === '' ? null : q;
  const count = await db.query<{ total: number }>(`SELECT count(*) AS total FROM products WHERE ${where}`, [keyword]);
  const rows = await db.query<Product>(
    `SELECT ${PRODUCT_COLUMNS} FROM products WHERE ${where} ORDER BY sku COLLATE "C" LIMIT $2 OFFSET $3`,
    [keyword, limit, (page - 1) * limit],
  );
  return { total: count.rows[0]!.total, data: rows.rows };
}

/** GET /api/products/:id */
export async function getProduct(id: number): Promise<Product> {
  const res = await getPool().query<Product>(`SELECT ${PRODUCT_COLUMNS} FROM products WHERE id = $1`, [id]);
  if (!res.rows[0]) throw notFound();
  return res.rows[0];
}

/** POST /api/products */
export async function createProduct(input: ProductInput): Promise<Product> {
  try {
    const res = await getPool().query<Product>(
      `INSERT INTO products (sku, nama, lokasi_rak, stok) VALUES ($1, $2, $3, $4) RETURNING ${PRODUCT_COLUMNS}`,
      [input.sku, input.nama, input.lokasiRak, input.stok],
    );
    return res.rows[0]!;
  } catch (err) {
    throw skuTaken(err, input.sku);
  }
}

/** PUT /api/products/:id */
export async function updateProduct(id: number, input: ProductInput): Promise<Product> {
  try {
    const res = await getPool().query<Product>(
      `UPDATE products SET sku = $2, nama = $3, lokasi_rak = $4, stok = $5 WHERE id = $1 RETURNING ${PRODUCT_COLUMNS}`,
      [id, input.sku, input.nama, input.lokasiRak, input.stok],
    );
    if (!res.rows[0]) throw notFound();
    return res.rows[0];
  } catch (err) {
    throw skuTaken(err, input.sku);
  }
}

/** DELETE /api/products/:id — ditolak bila produk pernah dipesan (FK ON DELETE RESTRICT). */
export async function deleteProduct(id: number): Promise<void> {
  const product = await getProduct(id);
  try {
    await getPool().query('DELETE FROM products WHERE id = $1', [id]);
  } catch (err) {
    if (pgErrorCode(err) === '23503') {
      throw new ApiError(409, 'PRODUCT_IN_USE', `Produk ${product.sku} sudah pernah dipesan dan tidak bisa dihapus`);
    }
    throw err;
  }
}

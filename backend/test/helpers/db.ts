import { readFileSync } from 'node:fs';
import { getPool } from '../../src/db/pool.js';

const SEED_SQL = readFileSync(new URL('../../db/init/003_seed.sql', import.meta.url), 'utf-8');

/** URL database test: nama database diberi akhiran _test (dibuat oleh db/init/004_test_db.sh). */
export function toTestDatabaseUrl(url: string): string {
  const parsed = new URL(url);
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (name === '') throw new Error('DATABASE_URL tidak menyebut nama database');
  if (!name.endsWith('_test')) parsed.pathname = `/${encodeURIComponent(`${name}_test`)}`;
  return parsed.toString();
}

/** Mengosongkan database test lalu mengisi ulang data contoh (docs/data-contoh.md), ID mulai dari 1. */
export async function resetTestDatabase(): Promise<void> {
  const pool = getPool();
  const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db');
  // Pengaman: jangan pernah mengosongkan database selain database test.
  if (!rows[0]?.db.endsWith('_test')) throw new Error(`Menolak reset database "${rows[0]?.db}": bukan database test`);
  await pool.query('TRUNCATE picking_list_orders, picking_lists, order_items, orders, products RESTART IDENTITY CASCADE');
  await pool.query(SEED_SQL);
}

import type pg from 'pg';
import { getPool } from './pool.js';

/**
 * Menjalankan fn di dalam satu transaksi BEGIN/COMMIT pada satu koneksi.
 * Error apa pun memicu ROLLBACK lalu dilempar ulang, sehingga tidak ada data setengah jadi.
 */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Kode error PostgreSQL yang dipetakan ke 4xx (docs/api-contract.md, "Konkurensi"). */
export function pgErrorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : undefined;
}

export function pgConstraint(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'constraint' in err
    ? String((err as { constraint: unknown }).constraint)
    : undefined;
}

export function pgMessage(err: unknown): string {
  return err instanceof Error ? err.message : '';
}

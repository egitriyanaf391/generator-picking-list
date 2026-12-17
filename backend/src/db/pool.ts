import pg from 'pg';

// Kolom bigint (id, count(*)) dibaca sebagai number, bukan string, karena kontrak API mewajibkan
// id bertipe number. Aman: semua ID dibatasi <= Number.MAX_SAFE_INTEGER oleh validasi API.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

let pool: pg.Pool | undefined;

/** Pool koneksi PostgreSQL, dibuat saat pertama dipakai. Semua query wajib berparameter ($1, $2, …). */
export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL belum diatur (lihat .env.example)');
    }
    pool = new pg.Pool({ connectionString });
  }
  return pool;
}

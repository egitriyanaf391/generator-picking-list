import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('getPool', () => {
  it('melempar error berbahasa Indonesia bila DATABASE_URL kosong', async () => {
    vi.stubEnv('DATABASE_URL', '');
    const { getPool } = await import('../src/db/pool.js');
    expect(() => getPool()).toThrow('DATABASE_URL belum diatur');
  });

  it('membuat pool sekali lalu memakainya ulang (tanpa langsung terhubung)', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://user:pass@localhost:5432/db');
    const { getPool } = await import('../src/db/pool.js');
    const pool = getPool();
    expect(pool).toBeInstanceOf(pg.Pool);
    expect(getPool()).toBe(pool);
    await pool.end();
  });

  it('membaca kolom bigint sebagai number, sesuai kontrak API', async () => {
    await import('../src/db/pool.js');
    const parse = pg.types.getTypeParser(pg.types.builtins.INT8, 'text');
    expect(parse('9007199254740991')).toBe(9007199254740991);
  });
});

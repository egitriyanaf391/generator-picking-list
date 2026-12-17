import { Router } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { ApiError } from '../src/http/errors.js';
import { jsonBody } from '../src/http/json-body.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** App dengan route uji, karena router asli belum punya endpoint fitur. */
function createTestApp() {
  const router = Router();
  router.get('/boom', () => {
    throw new Error('relation "orders" does not exist');
  });
  router.get('/conflict', () => {
    throw new ApiError(409, 'ORDER_ALREADY_PROCESSED', 'ORD-001 sudah masuk picking list lain');
  });
  router.post('/echo', ...jsonBody, (req, res) => {
    res.status(201).json({ data: req.body });
  });
  return createApp(router);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('X-Request-Id', () => {
  it('membuat UUID baru dan menyamakannya dengan error.requestId', async () => {
    const res = await request(createApp()).get('/api/tidak-ada');
    const id = res.headers['x-request-id'];
    expect(id).toMatch(UUID);
    expect(res.body.error.requestId).toBe(id);
  });

  it('memakai ulang UUID valid dari client', async () => {
    const id = '0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11';
    const res = await request(createApp()).get('/api/tidak-ada').set('X-Request-Id', id);
    expect(res.headers['x-request-id']).toBe(id);
  });

  it('mengabaikan nilai yang bukan UUID', async () => {
    const res = await request(createApp()).get('/api/tidak-ada').set('X-Request-Id', 'teks<script>');
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(res.headers['x-request-id']).not.toBe('teks<script>');
  });

  it('ada juga di response sukses', async () => {
    const res = await request(createTestApp()).post('/api/echo').send({ a: 1 });
    expect(res.status).toBe(201);
    expect(res.headers['x-request-id']).toMatch(UUID);
  });
});

describe('404 ROUTE_NOT_FOUND', () => {
  it('menjawab path yang tidak dikenal sesuai kontrak', async () => {
    const res = await request(createApp()).get('/api/pesanan');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Endpoint tidak ditemukan',
        details: [],
        requestId: res.headers['x-request-id'],
      },
    });
  });

  it('menjawab method yang tidak didukung dengan 404, bukan 405', async () => {
    const res = await request(createTestApp()).delete('/api/echo');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('mendahulukan 404 dibanding JSON rusak (urutan validasi)', async () => {
    const res = await request(createApp())
      .post('/api/tidak-ada')
      .set('Content-Type', 'application/json')
      .send('{ "orderIds": [1, 2,');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});

describe('500 INTERNAL_ERROR', () => {
  it('tidak membocorkan pesan asli, SQL, atau stack trace', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(createTestApp()).get('/api/boom');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Terjadi kesalahan pada server. Coba lagi.',
        details: [],
        requestId: res.headers['x-request-id'],
      },
    });
    expect(res.text).not.toMatch(/relation|orders|stack|at /);
    // Detail tetap tercatat di log bersama requestId
    expect(String(log.mock.calls[0]?.[0])).toContain(res.headers['x-request-id']);
  });

  it('meneruskan ApiError apa adanya', async () => {
    const res = await request(createTestApp()).get('/api/conflict');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ORDER_ALREADY_PROCESSED');
    expect(res.body.error.message).toBe('ORD-001 sudah masuk picking list lain');
  });
});

describe('jsonBody (Aturan request)', () => {
  const bodyError = (message: string) => ({
    code: 'VALIDATION_ERROR',
    message: 'Data yang dikirim tidak valid',
    details: [{ field: 'body', message }],
  });

  it('menerima objek JSON, termasuk dengan charset', async () => {
    const res = await request(createTestApp())
      .post('/api/echo')
      .set('Content-Type', 'application/json; charset=utf-8')
      .send('{ "orderIds": [1, 2, 3] }');
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ data: { orderIds: [1, 2, 3] } });
  });

  it('menolak JSON rusak', async () => {
    const res = await request(createTestApp())
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send('{ "orderIds": [1, 2,');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject(bodyError('Format JSON tidak valid'));
  });

  it('menolak Content-Type selain application/json', async () => {
    const res = await request(createTestApp())
      .post('/api/echo')
      .set('Content-Type', 'text/plain')
      .send('orderIds=1,2,3');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject(bodyError('Content-Type harus application/json'));
  });

  it.each([['[1, 2, 3]'], ['null'], ['"abc"'], ['']])('menolak body yang bukan objek: %s', async (raw) => {
    const res = await request(createTestApp())
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send(raw);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject(bodyError('Body harus berupa objek JSON'));
  });

  it('menolak body yang terlalu besar dengan 400, bukan 500', async () => {
    const big = JSON.stringify({ isi: 'x'.repeat(200 * 1024) });
    const res = await request(createTestApp())
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send(big);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject(bodyError('Body terlalu besar'));
  });
});

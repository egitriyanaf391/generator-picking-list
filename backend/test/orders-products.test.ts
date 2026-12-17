import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getPool } from '../src/db/pool.js';
import { resetTestDatabase } from './helpers/db.js';

const app = createApp();

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await getPool().end();
});

describe('GET /api/orders', () => {
  it('setelah seed ada 8 pesanan baru, terlama dulu, item urut sku', async () => {
    const res = await request(app).get('/api/orders?status=baru');
    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ page: 1, limit: 100, total: 8, totalPages: 1 });
    expect(res.body.data[0]).toMatchObject({
      id: 1,
      nomor: 'ORD-001',
      pelanggan: 'Toko Melati',
      status: 'baru',
      pickingListId: null,
      items: [
        { productId: 1, sku: 'BRG-001', nama: 'Kopi Bubuk 200 g', qty: 1 },
        { productId: 3, sku: 'BRG-003', nama: 'Gula Pasir 1 kg', qty: 3 },
        { productId: 4, sku: 'BRG-004', nama: 'Beras 5 kg', qty: 2 },
      ],
    });
  });

  it('status=diproses menampilkan pesanan dalam picking list beserta pickingListId', async () => {
    const created = await request(app).post('/api/picking-lists').send({ orderIds: [2] });
    const res = await request(app).get('/api/orders?status=diproses');
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ nomor: 'ORD-002', status: 'diproses', pickingListId: created.body.data.id });
  });

  it('400 untuk status, limit, dan parameter ganda sesuai kontrak', async () => {
    const res = await request(app).get('/api/orders?status=selesai&limit=500');
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: 'status', message: 'Status harus baru atau diproses' },
      { field: 'limit', message: 'Limit harus bilangan bulat 1–100' },
    ]);

    const dup = await request(app).get('/api/orders?status=baru&status=diproses');
    expect(dup.body.error.details).toEqual([{ field: 'status', message: 'Parameter status dikirim lebih dari sekali' }]);
  });

  it('halaman di atas totalPages menjawab 200 dengan data kosong', async () => {
    const res = await request(app).get('/api/orders?page=3&limit=5');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [], meta: { page: 3, limit: 5, total: 8, totalPages: 2 } });
  });
});

describe('pesanan: tambah, ubah, hapus', () => {
  const input = { nomor: ' ORD-009 ', pelanggan: 'Toko Sinar Jaya', items: [{ productId: 7, qty: 2 }, { productId: 4, qty: 1 }] };

  it('POST membuat pesanan baru (teks di-trim) dengan Location', async () => {
    const res = await request(app).post('/api/orders').send(input);
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe('/api/orders/9');
    expect(res.body.data).toMatchObject({
      id: 9,
      nomor: 'ORD-009',
      status: 'baru',
      items: [
        { productId: 4, sku: 'BRG-004', qty: 1 },
        { productId: 7, sku: 'BRG-007', qty: 2 },
      ],
    });
  });

  it('POST 400 melaporkan semua kesalahan, termasuk productId ganda', async () => {
    const res = await request(app)
      .post('/api/orders')
      .send({ nomor: '  ', pelanggan: 'Toko Sinar Jaya', items: [{ productId: 7, qty: 0 }, { productId: 7, qty: 3 }] });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: 'nomor', message: 'Nomor pesanan wajib diisi, maksimal 50 karakter' },
      { field: 'items[0].qty', message: 'Qty harus bilangan bulat 1–2147483647' },
      { field: 'items[1].productId', message: 'Produk ID 7 muncul lebih dari sekali; gabungkan qty-nya' },
    ]);

    const empty = await request(app).post('/api/orders').send({ nomor: 'ORD-010', pelanggan: 'X', items: [] });
    expect(empty.body.error.details).toEqual([{ field: 'items', message: 'Isi minimal 1 item' }]);
  });

  it('POST 404 untuk produk tidak dikenal dan 409 untuk nomor yang sudah dipakai', async () => {
    const missing = await request(app).post('/api/orders').send({ nomor: 'ORD-010', pelanggan: 'X', items: [{ productId: 999, qty: 1 }] });
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      details: [{ field: 'items[0].productId', message: 'ID 999 tidak ditemukan' }],
    });

    const taken = await request(app).post('/api/orders').send({ nomor: 'ORD-001', pelanggan: 'X', items: [{ productId: 4, qty: 1 }] });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatchObject({
      code: 'ORDER_NUMBER_ALREADY_EXISTS',
      message: 'Nomor pesanan ORD-001 sudah dipakai',
      details: [{ field: 'nomor', message: 'ORD-001 sudah dipakai pesanan lain' }],
    });
  });

  it('PUT mengganti seluruh item; pesanan diproses ditolak 409', async () => {
    const res = await request(app).put('/api/orders/8').send({ nomor: 'ORD-008', pelanggan: 'Warung Jaya', items: [{ productId: 7, qty: 4 }] });
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([{ productId: 7, sku: 'BRG-007', nama: 'Sampo 170 ml', qty: 4 }]);

    await request(app).post('/api/picking-lists').send({ orderIds: [1] });
    const locked = await request(app).put('/api/orders/1').send({ nomor: 'ORD-001', pelanggan: 'Toko Melati', items: [{ productId: 4, qty: 3 }] });
    expect(locked.status).toBe(409);
    expect(locked.body.error).toMatchObject({
      code: 'ORDER_ALREADY_PROCESSED',
      message: 'ORD-001 sudah masuk picking list dan tidak bisa diubah',
    });

    const notFound = await request(app).put('/api/orders/999').send({ nomor: 'ORD-999', pelanggan: 'X', items: [{ productId: 7, qty: 1 }] });
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('ORDER_NOT_FOUND');
  });

  it('DELETE menghapus pesanan baru (204) dan menolak pesanan diproses (409)', async () => {
    const del = await request(app).delete('/api/orders/8');
    expect(del.status).toBe(204);
    expect((await request(app).get('/api/orders/8')).status).toBe(404);

    await request(app).post('/api/picking-lists').send({ orderIds: [1] });
    const locked = await request(app).delete('/api/orders/1');
    expect(locked.status).toBe(409);
    expect(locked.body.error.message).toBe('ORD-001 sudah masuk picking list dan tidak bisa dihapus');

    const bad = await request(app).delete('/api/orders/abc');
    expect(bad.status).toBe(400);
    expect(bad.body.error.details).toEqual([{ field: 'id', message: 'ID harus bilangan bulat 1 sampai 9007199254740991' }]);
  });
});

describe('produk', () => {
  it('GET mencari sku/nama tanpa peka huruf besar/kecil', async () => {
    const res = await request(app).get('/api/products?q=BERAS');
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ id: 4, sku: 'BRG-004', lokasiRak: 'A-01-01', stok: 20 });

    const none = await request(app).get('/api/products?q=%25');
    expect(none.body).toEqual({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } });
  });

  it('POST mengubah lokasi rak ke huruf kapital; level boleh ada atau tidak', async () => {
    const res = await request(app).post('/api/products').send({ sku: 'BRG-013', nama: 'Tepung Terigu 1 kg', lokasiRak: 'a-02-03-1', stok: 25 });
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe('/api/products/13');
    expect(res.body.data).toMatchObject({ id: 13, lokasiRak: 'A-02-03-1', stok: 25 });

    const noStok = await request(app).post('/api/products').send({ sku: 'BRG-014', nama: 'Garam', lokasiRak: 'b-02-02' });
    expect(noStok.body.data).toMatchObject({ lokasiRak: 'B-02-02', stok: 0 });
  });

  it('POST 400 dan 409 sesuai kontrak', async () => {
    const bad = await request(app).post('/api/products').send({ sku: 'BRG-015', nama: '', lokasiRak: 'A-1-3', stok: -5 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details).toEqual([
      { field: 'nama', message: 'Nama wajib diisi, maksimal 200 karakter' },
      { field: 'lokasiRak', message: 'Format lokasi rak harus Zona-Lorong-Rak atau Zona-Lorong-Rak-Level, mis. A-01-03 atau A-01-03-2' },
      { field: 'stok', message: 'Stok harus bilangan bulat 0–2147483647' },
    ]);

    const taken = await request(app).post('/api/products').send({ sku: 'BRG-004', nama: 'Beras 10 kg', lokasiRak: 'A-01-01-2' });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatchObject({ code: 'SKU_ALREADY_EXISTS', message: 'SKU BRG-004 sudah dipakai' });
  });

  it('PUT mewajibkan stok; DELETE menolak produk yang pernah dipesan', async () => {
    const noStok = await request(app).put('/api/products/4').send({ sku: 'BRG-004', nama: 'Beras 5 kg', lokasiRak: 'A-01-01' });
    expect(noStok.status).toBe(400);
    expect(noStok.body.error.details).toEqual([{ field: 'stok', message: 'Stok wajib diisi' }]);

    const ok = await request(app).put('/api/products/4').send({ sku: 'BRG-004', nama: 'Beras 5 kg', lokasiRak: 'A-01-02', stok: 19 });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ lokasiRak: 'A-01-02', stok: 19 });

    const inUse = await request(app).delete('/api/products/4');
    expect(inUse.status).toBe(409);
    expect(inUse.body.error).toMatchObject({ code: 'PRODUCT_IN_USE', message: 'Produk BRG-004 sudah pernah dipesan dan tidak bisa dihapus' });

    const created = await request(app).post('/api/products').send({ sku: 'BRG-013', nama: 'Garam', lokasiRak: 'B-02-02' });
    expect((await request(app).delete(`/api/products/${created.body.data.id}`)).status).toBe(204);
    expect((await request(app).get('/api/products/999')).status).toBe(404);
  });
});

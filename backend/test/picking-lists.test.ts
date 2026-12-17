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

function createList(orderIds: unknown) {
  return request(app).post('/api/picking-lists').send({ orderIds });
}

async function countPickingLists(): Promise<number> {
  const { rows } = await getPool().query<{ n: number }>('SELECT count(*) AS n FROM picking_lists');
  return rows[0]!.n;
}

describe('POST /api/picking-lists', () => {
  it('ORD-001+002+003 menghasilkan 6 baris dengan total 22, urut rak', async () => {
    const res = await createList([1, 2, 3]);

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/picking-lists/${res.body.data.id}`);
    const list = res.body.data;
    expect(list.status).toBe('berjalan');
    expect(list.progress).toEqual({ picked: 0, total: 6 });
    expect(list.orders.map((o: { nomor: string }) => o.nomor)).toEqual(['ORD-001', 'ORD-002', 'ORD-003']);
    expect(list.lines).toHaveLength(6);
    expect(list.lines.reduce((sum: number, l: { totalQty: number }) => sum + l.totalQty, 0)).toBe(22);
    expect(list.lines.map((l: { lokasiRak: string }) => l.lokasiRak)).toEqual([
      'A-01-01', 'A-02-01', 'A-10-01', 'B-03-01', 'C-01-03', 'C-02-01',
    ]);
  });

  it('menjumlahkan qty sebagai number dan menyertakan qty per pesanan', async () => {
    const res = await createList([3, 1, 2]);
    const gula = res.body.data.lines.find((l: { sku: string }) => l.sku === 'BRG-003');
    expect(gula).toEqual({
      productId: 3,
      sku: 'BRG-003',
      nama: 'Gula Pasir 1 kg',
      lokasiRak: 'A-02-01',
      totalQty: 5,
      picked: false,
      orders: [
        { orderId: 1, nomor: 'ORD-001', qty: 3 },
        { orderId: 2, nomor: 'ORD-002', qty: 2 },
      ],
    });
    expect(typeof gula.totalQty).toBe('number');
    expect(typeof res.body.data.id).toBe('number');
  });

  it('pesanan yang sudah diproses tidak muncul lagi di status=baru', async () => {
    await createList([1, 2, 3]);
    const res = await request(app).get('/api/orders?status=baru');
    expect(res.status).toBe(200);
    expect(res.body.data.map((o: { nomor: string }) => o.nomor)).toEqual(['ORD-004', 'ORD-005', 'ORD-006', 'ORD-007', 'ORD-008']);
    expect(res.body.meta).toEqual({ page: 1, limit: 100, total: 5, totalPages: 1 });
  });

  it('400 untuk orderIds kosong, sesuai kontrak', async () => {
    const res = await createList([]);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Data yang dikirim tidak valid',
        details: [{ field: 'orderIds', message: 'Pilih minimal 1 pesanan' }],
        requestId: res.headers['x-request-id'],
      },
    });
  });

  it('400 dengan satu detail per nilai orderIds yang salah', async () => {
    const res = await request(app)
      .post('/api/picking-lists')
      .set('Content-Type', 'application/json')
      .send('{ "orderIds": [1, "2", -3, 1, 9007199254740993] }');
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: 'orderIds', message: 'Nilai "2" harus bilangan bulat positif' },
      { field: 'orderIds', message: 'Nilai -3 harus bilangan bulat positif' },
      { field: 'orderIds', message: 'ID 1 dikirim lebih dari sekali' },
      { field: 'orderIds', message: 'Nilai ke-5 melebihi batas 9007199254740991' },
    ]);
  });

  it('400 untuk lebih dari 20 pesanan dan untuk orderIds yang hilang', async () => {
    const many = await createList(Array.from({ length: 21 }, (_, i) => i + 1));
    expect(many.status).toBe(400);
    expect(many.body.error.details).toEqual([{ field: 'orderIds', message: 'Maksimal 20 pesanan per picking list' }]);

    const missing = await request(app).post('/api/picking-lists').send({});
    expect(missing.status).toBe(400);
    expect(missing.body.error.details[0].field).toBe('orderIds');
  });

  it('404 untuk ID yang tidak dikenal, tanpa membuat picking list', async () => {
    const res = await createList([1, 999]);
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({
      code: 'ORDER_NOT_FOUND',
      message: 'Pesanan tidak ditemukan',
      details: [{ field: 'orderIds', message: 'ID 999 tidak ditemukan' }],
    });
    expect(await countPickingLists()).toBe(0);
  });

  it('409 untuk pesanan yang sudah diproses; ROLLBACK sehingga tidak ada picking list baru', async () => {
    await createList([1, 2, 3]);
    const res = await createList([1, 4]);

    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: 'ORDER_ALREADY_PROCESSED',
      message: 'ORD-001 sudah masuk picking list lain',
      details: [{ field: 'orderIds', message: 'ORD-001 sudah diproses' }],
    });
    expect(await countPickingLists()).toBe(1);
    const ord4 = await request(app).get('/api/orders/4');
    expect(ord4.body.data).toMatchObject({ status: 'baru', pickingListId: null });
  });

  it('409 dengan pesan jumlah bila beberapa pesanan sudah diproses', async () => {
    await createList([1, 2]);
    const res = await createList([2, 1, 5]);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('2 pesanan sudah masuk picking list lain');
    expect(res.body.error.details).toHaveLength(2);
  });

  it('dua request bersamaan untuk pesanan yang sama: satu 201, satu 409', async () => {
    const results = await Promise.all([createList([1, 2]), createList([2, 3])]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await countPickingLists()).toBe(1);
  });
});

describe('GET /api/picking-lists dan /:id', () => {
  it('picking list bisa dibuka lagi dan muncul di riwayat', async () => {
    const created = await createList([1, 2, 3]);
    const id = created.body.data.id;

    const detail = await request(app).get(`/api/picking-lists/${id}`);
    expect(detail.status).toBe(200);
    expect(detail.headers.location).toBeUndefined();
    expect(detail.body.data).toEqual(created.body.data);

    const history = await request(app).get('/api/picking-lists');
    expect(history.body).toEqual({
      data: [
        {
          id,
          createdAt: created.body.data.createdAt,
          status: 'berjalan',
          progress: { picked: 0, total: 6 },
          orderCount: 3,
          lineCount: 6,
          totalQty: 22,
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(created.body.data.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('400 untuk id tidak valid dan 404 untuk id tidak dikenal', async () => {
    const bad = await request(app).get('/api/picking-lists/abc');
    expect(bad.status).toBe(400);
    expect(bad.body.error.details).toEqual([{ field: 'id', message: 'ID harus bilangan bulat 1 sampai 9007199254740991' }]);

    const missing = await request(app).get('/api/picking-lists/999');
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatchObject({ code: 'PICKING_LIST_NOT_FOUND', message: 'Picking list tidak ditemukan', details: [] });
  });

  it('400 untuk page dan limit tidak valid', async () => {
    const res = await request(app).get('/api/picking-lists?page=0&limit=abc');
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: 'page', message: 'Page harus bilangan bulat minimal 1' },
      { field: 'limit', message: 'Limit harus bilangan bulat 1–100' },
    ]);
  });
});

describe('aksi picking list', () => {
  it('centang line memperbarui progres dan status; batal centang mengembalikan berjalan', async () => {
    const { body } = await createList([1]);
    const id = body.data.id;

    for (const line of body.data.lines) {
      const res = await request(app).patch(`/api/picking-lists/${id}/lines/${line.productId}`).send({ picked: true });
      expect(res.status).toBe(200);
    }
    const done = await request(app).get(`/api/picking-lists/${id}`);
    expect(done.body.data).toMatchObject({ status: 'selesai', progress: { picked: 3, total: 3 } });

    const undo = await request(app).patch(`/api/picking-lists/${id}/lines/4`).send({ picked: false });
    expect(undo.body.data).toMatchObject({ status: 'berjalan', progress: { picked: 2, total: 3 } });
  });

  it('PATCH menolak picked bukan boolean (400) dan produk di luar picking list (404)', async () => {
    const { body } = await createList([1]);
    const id = body.data.id;

    const bad = await request(app).patch(`/api/picking-lists/${id}/lines/3`).send({ picked: 'ya' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details).toEqual([{ field: 'picked', message: 'Picked harus true atau false' }]);

    const missing = await request(app).patch(`/api/picking-lists/${id}/lines/10`).send({ picked: true });
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatchObject({
      code: 'LINE_NOT_FOUND',
      details: [{ field: 'productId', message: `Produk ID 10 tidak ada di picking list ${id}` }],
    });
  });

  it('mengeluarkan pesanan mereset centangnya; pesanan terakhir ditolak 409', async () => {
    const { body } = await createList([1, 3]);
    const id = body.data.id;
    await request(app).patch(`/api/picking-lists/${id}/lines/5`).send({ picked: true });

    const res = await request(app).delete(`/api/picking-lists/${id}/orders/3`);
    expect(res.status).toBe(200);
    expect(res.body.data.orders.map((o: { nomor: string }) => o.nomor)).toEqual(['ORD-001']);
    expect(res.body.data.lines).toHaveLength(3);
    const { rows } = await getPool().query('SELECT count(*)::int AS n FROM order_items WHERE order_id = 3 AND picked_at IS NOT NULL');
    expect(rows[0].n).toBe(0);

    const last = await request(app).delete(`/api/picking-lists/${id}/orders/1`);
    expect(last.status).toBe(409);
    expect(last.body.error).toMatchObject({
      code: 'LAST_ORDER_IN_PICKING_LIST',
      message: 'ORD-001 adalah satu-satunya pesanan di picking list ini. Hapus picking list jika ingin membatalkannya.',
    });

    const notMember = await request(app).delete(`/api/picking-lists/${id}/orders/3`);
    expect(notMember.status).toBe(404);
    expect(notMember.body.error.code).toBe('ORDER_NOT_FOUND');
  });

  it('menghapus picking list mengembalikan pesanannya ke status baru', async () => {
    const { body } = await createList([1, 2]);
    const res = await request(app).delete(`/api/picking-lists/${body.data.id}`);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(res.headers['x-request-id']).toBeDefined();

    const baru = await request(app).get('/api/orders?status=baru');
    expect(baru.body.meta.total).toBe(8);

    const again = await request(app).delete(`/api/picking-lists/${body.data.id}`);
    expect(again.status).toBe(404);
  });
});

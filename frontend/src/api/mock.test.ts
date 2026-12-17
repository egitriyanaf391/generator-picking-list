import { describe, expect, it } from 'vitest';
import { ApiClientError } from '@/api/client';
import { compareRack, createMockApi } from '@/api/mock';

describe('compareRack', () => {
  it('membandingkan lorong sebagai angka dan zona menurut panjang dulu', () => {
    const racks = ['A-10-01', 'AA-01-01', 'B-01-01', 'A-02-01', 'A-02-01-1'];
    expect([...racks].sort(compareRack)).toEqual(['A-02-01', 'A-02-01-1', 'A-10-01', 'B-01-01', 'AA-01-01']);
  });
});

describe('createMockApi', () => {
  it('meniru hasil server untuk ORD-001+002+003: 6 baris, total 22', async () => {
    const mock = createMockApi();
    const { data } = await mock.createPickingList([1, 2, 3]);
    expect(data.lines.map((l) => l.lokasiRak)).toEqual(['A-01-01', 'A-02-01', 'A-10-01', 'B-03-01', 'C-01-03', 'C-02-01']);
    expect(data.lines.reduce((s, l) => s + l.totalQty, 0)).toBe(22);
    expect((await mock.listOrders('baru')).data).toHaveLength(5);
    expect((await mock.listPickingLists()).data[0]).toMatchObject({ orderCount: 3, lineCount: 6, totalQty: 22 });
  });

  it('melempar ApiClientError 409, 404, dan 400 seperti server', async () => {
    const mock = createMockApi();
    await mock.createPickingList([1]);
    await expect(mock.createPickingList([1, 4])).rejects.toMatchObject({ status: 409, message: 'ORD-001 sudah masuk picking list lain' });
    await expect(mock.createPickingList([999])).rejects.toMatchObject({ status: 404, code: 'ORDER_NOT_FOUND' });
    await expect(mock.createPickingList([])).rejects.toBeInstanceOf(ApiClientError);
    await expect(mock.getPickingList(9)).rejects.toMatchObject({ status: 404 });
  });
});

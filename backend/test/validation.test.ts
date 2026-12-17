import { describe, expect, it } from 'vitest';
import { duplicateProductDetails } from '../src/routes/orders.js';
import { validateOrderIds } from '../src/routes/picking-lists.js';
import { LOKASI_RAK_PATTERN } from '../src/routes/products.js';
import { formatPath, listMeta } from '../src/http/validation.js';
import { toTestDatabaseUrl } from './helpers/db.js';

describe('formatPath', () => {
  it('menulis path bersarang seperti items[1].qty', () => {
    expect(formatPath(['items', 1, 'qty'])).toBe('items[1].qty');
    expect(formatPath(['nomor'])).toBe('nomor');
    expect(formatPath([])).toBe('');
  });
});

describe('listMeta', () => {
  it('menghitung totalPages, 0 bila kosong', () => {
    expect(listMeta({ page: 1, limit: 20 }, 41)).toEqual({ page: 1, limit: 20, total: 41, totalPages: 3 });
    expect(listMeta({ page: 1, limit: 20 }, 0).totalPages).toBe(0);
  });
});

describe('validateOrderIds', () => {
  it('menerima 1–20 ID unik', () => {
    expect(validateOrderIds([3, 1, 2])).toEqual({ orderIds: [3, 1, 2], details: [] });
  });

  it('menolak bukan array dan pecahan', () => {
    expect(validateOrderIds('1,2').details).toEqual([{ field: 'orderIds', message: 'orderIds harus berupa array ID pesanan' }]);
    expect(validateOrderIds([1.5]).details).toEqual([{ field: 'orderIds', message: 'Nilai 1.5 harus bilangan bulat positif' }]);
    expect(validateOrderIds([null]).details).toEqual([{ field: 'orderIds', message: 'Nilai null harus bilangan bulat positif' }]);
  });
});

describe('duplicateProductDetails', () => {
  it('melaporkan productId yang muncul kedua kali', () => {
    expect(duplicateProductDetails([{ productId: 1 }, { productId: 2 }, { productId: 1 }])).toEqual([
      { field: 'items[2].productId', message: 'Produk ID 1 muncul lebih dari sekali; gabungkan qty-nya' },
    ]);
    expect(duplicateProductDetails('bukan array')).toEqual([]);
  });
});

describe('LOKASI_RAK_PATTERN', () => {
  it.each(['A-01-01', 'C-02-01', 'A-01-03-2', 'AB-10-02-12'])('menerima %s', (v) => {
    expect(LOKASI_RAK_PATTERN.test(v)).toBe(true);
  });
  it.each(['A-1-3', 'a-01-01', 'ABC-01-01', 'A-01-01-123', 'A-01'])('menolak %s', (v) => {
    expect(LOKASI_RAK_PATTERN.test(v)).toBe(false);
  });
});

describe('toTestDatabaseUrl', () => {
  it('menambah akhiran _test pada nama database, sekali saja', () => {
    expect(toTestDatabaseUrl('postgres://u:p@localhost:5432/picking_list')).toBe('postgres://u:p@localhost:5432/picking_list_test');
    expect(toTestDatabaseUrl('postgres://u:p@localhost:5432/picking_list_test')).toBe('postgres://u:p@localhost:5432/picking_list_test');
  });

  it('menolak URL tanpa nama database', () => {
    expect(() => toTestDatabaseUrl('postgres://u:p@localhost:5432')).toThrow('nama database');
  });
});

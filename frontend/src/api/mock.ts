/**
 * API tiruan HANYA untuk test. Mengimplementasikan PickingApi (signature sama dengan `api` di client.ts)
 * dengan data contoh dari docs/data-contoh.md yang disimpan di memori. Aplikasi selalu memakai client.ts.
 */
import { ApiClientError, type PickingApi } from '@/api/client';
import type { Order, PickingList, PickingListLine, PickingListSummary, Product } from '@/api/types';

const CREATED_AT = '2026-12-17T03:00:00.000Z';

const PRODUCTS: Product[] = [
  ['BRG-001', 'Kopi Bubuk 200 g', 'C-02-01', 40],
  ['BRG-002', 'Teh Celup isi 25', 'C-01-03', 50],
  ['BRG-003', 'Gula Pasir 1 kg', 'A-02-01', 30],
  ['BRG-004', 'Beras 5 kg', 'A-01-01', 20],
  ['BRG-005', 'Minyak Goreng 1 L', 'A-10-01', 25],
  ['BRG-006', 'Sabun Mandi', 'B-01-02', 60],
  ['BRG-007', 'Sampo 170 ml', 'B-01-01', 35],
  ['BRG-008', 'Deterjen 800 g', 'B-03-01', 5],
  ['BRG-009', 'Tisu Wajah', 'D-01-01', 45],
  ['BRG-010', 'Susu UHT 1 L', 'C-03-02', 24],
  ['BRG-011', 'Mi Instan', 'D-02-02', 100],
  ['BRG-012', 'Kecap Manis', 'A-03-02', 18],
].map(([sku, nama, lokasiRak, stok], i) => ({
  id: i + 1,
  sku: sku as string,
  nama: nama as string,
  lokasiRak: lokasiRak as string,
  stok: stok as number,
  createdAt: CREATED_AT,
}));

const ORDERS: [string, string, [string, number][]][] = [
  ['ORD-001', 'Toko Melati', [['BRG-004', 2], ['BRG-003', 3], ['BRG-001', 1]]],
  ['ORD-002', 'Warung Bu Sri', [['BRG-003', 2], ['BRG-001', 2], ['BRG-002', 4]]],
  ['ORD-003', 'Toko Berkah', [['BRG-004', 1], ['BRG-005', 4], ['BRG-008', 3]]],
  ['ORD-004', 'Kios Anggrek', [['BRG-006', 6], ['BRG-007', 2], ['BRG-008', 4]]],
  ['ORD-005', 'Warung Pak Dedi', [['BRG-011', 20], ['BRG-001', 3], ['BRG-003', 1]]],
  ['ORD-006', 'Toko Sinar', [['BRG-009', 5], ['BRG-006', 4], ['BRG-010', 6]]],
  ['ORD-007', 'Kios Mawar', [['BRG-005', 2], ['BRG-012', 3], ['BRG-004', 2], ['BRG-011', 10]]],
  ['ORD-008', 'Warung Jaya', [['BRG-010', 4], ['BRG-002', 2], ['BRG-009', 3], ['BRG-003', 4]]],
];

function seedOrders(): Order[] {
  return ORDERS.map(([nomor, pelanggan, items], i) => ({
    id: i + 1,
    nomor,
    pelanggan,
    status: 'baru',
    pickingListId: null,
    createdAt: CREATED_AT,
    items: items
      .map(([sku, qty]) => {
        const p = PRODUCTS.find((x) => x.sku === sku)!;
        return { productId: p.id, sku, nama: p.nama, qty };
      })
      .sort((a, b) => a.sku.localeCompare(b.sku)),
  }));
}

/** Urutan rak seperti server: zona (panjang, lalu huruf), lalu lorong/rak/level sebagai angka (level kosong = 0). */
export function compareRack(a: string, b: string): number {
  const [za = '', ...ra] = a.split('-');
  const [zb = '', ...rb] = b.split('-');
  if (za.length !== zb.length) return za.length - zb.length;
  if (za !== zb) return za < zb ? -1 : 1;
  for (let i = 0; i < 3; i++) {
    const diff = Number(ra[i] ?? 0) - Number(rb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const byNomor = (a: { nomor: string }, b: { nomor: string }) =>
  a.nomor.length - b.nomor.length || a.nomor.localeCompare(b.nomor);

function buildPickingList(id: number, orders: Order[]): PickingList {
  const lines = new Map<number, PickingListLine>();
  for (const order of [...orders].sort(byNomor)) {
    for (const item of order.items) {
      const p = PRODUCTS.find((x) => x.id === item.productId)!;
      const line = lines.get(p.id) ?? {
        productId: p.id, sku: p.sku, nama: p.nama, lokasiRak: p.lokasiRak, totalQty: 0, picked: false, orders: [],
      };
      line.totalQty += item.qty;
      line.orders.push({ orderId: order.id, nomor: order.nomor, qty: item.qty });
      lines.set(p.id, line);
    }
  }
  const sorted = [...lines.values()].sort((a, b) => compareRack(a.lokasiRak, b.lokasiRak) || a.sku.localeCompare(b.sku));
  return {
    id,
    createdAt: `2026-12-17T0${3 + id}:15:00.000Z`,
    status: 'berjalan',
    progress: { picked: 0, total: sorted.length },
    orders: [...orders].sort(byNomor).map(({ id: oid, nomor, pelanggan }) => ({ id: oid, nomor, pelanggan })),
    lines: sorted,
  };
}

function summarize(list: PickingList): PickingListSummary {
  return {
    id: list.id,
    createdAt: list.createdAt,
    status: list.status,
    progress: list.progress,
    orderCount: list.orders.length,
    lineCount: list.lines.length,
    totalQty: list.lines.reduce((sum, l) => sum + l.totalQty, 0),
  };
}

const meta = (total: number) => ({ page: 1, limit: 100, total, totalPages: total === 0 ? 0 : 1 });

export interface MockApi extends PickingApi {
  /** Isi memori saat ini, untuk pemeriksaan di test. */
  readonly orders: Order[];
  readonly pickingLists: PickingList[];
}

/** Membuat API tiruan baru dengan data contoh segar (8 pesanan baru, tanpa picking list). */
export function createMockApi(): MockApi {
  const orders = seedOrders();
  const pickingLists: PickingList[] = [];

  return {
    orders,
    pickingLists,

    async listOrders(status) {
      const data = orders.filter((o) => !status || o.status === status);
      return { data: structuredClone(data), meta: meta(data.length) };
    },

    async createPickingList(orderIds) {
      if (orderIds.length === 0) {
        throw new ApiClientError(400, 'VALIDATION_ERROR', 'Data yang dikirim tidak valid', [
          { field: 'orderIds', message: 'Pilih minimal 1 pesanan' },
        ]);
      }
      const missing = orderIds.filter((id) => !orders.some((o) => o.id === id));
      if (missing.length > 0) {
        throw new ApiClientError(404, 'ORDER_NOT_FOUND', 'Pesanan tidak ditemukan',
          missing.map((id) => ({ field: 'orderIds', message: `ID ${id} tidak ditemukan` })));
      }
      const chosen = orderIds.map((id) => orders.find((o) => o.id === id)!);
      const processed = chosen.filter((o) => o.status === 'diproses');
      if (processed.length > 0) {
        const message = processed.length === 1
          ? `${processed[0]!.nomor} sudah masuk picking list lain`
          : `${processed.length} pesanan sudah masuk picking list lain`;
        throw new ApiClientError(409, 'ORDER_ALREADY_PROCESSED', message,
          processed.map((o) => ({ field: 'orderIds', message: `${o.nomor} sudah diproses` })));
      }
      const list = buildPickingList(pickingLists.length + 1, chosen);
      for (const o of chosen) {
        o.status = 'diproses';
        o.pickingListId = list.id;
      }
      pickingLists.push(list);
      return { data: structuredClone(list) };
    },

    async listPickingLists() {
      const data = [...pickingLists].reverse().map(summarize);
      return { data, meta: { ...meta(data.length), limit: 20 } };
    },

    async getPickingList(id) {
      const list = pickingLists.find((l) => l.id === id);
      if (!list) throw new ApiClientError(404, 'PICKING_LIST_NOT_FOUND', 'Picking list tidak ditemukan');
      return { data: structuredClone(list) };
    },
  };
}

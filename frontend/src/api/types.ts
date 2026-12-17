// Disalin dari docs/api-contract.md bagian "Tipe TypeScript" (v0.4).
// Ubah kontrak dulu bila tipe ini perlu berubah.

/** Waktu ISO 8601 UTC, mis. "2026-12-17T03:15:00.000Z". */
export type IsoDateTime = string;

// ---------- Produk ----------

export interface Product {
  id: number;
  sku: string;
  nama: string;
  /** Format Zona-Lorong-Rak[-Level], huruf kapital, mis. "A-01-03" atau "A-01-03-2". */
  lokasiRak: string;
  /** 0 – 2147483647. Hanya informasi; tidak dikurangi saat picking. */
  stok: number;
  createdAt: IsoDateTime;
}

// ---------- Pesanan ----------

export type OrderStatus = "baru" | "diproses";

export interface OrderItem {
  productId: number;
  sku: string;
  nama: string;
  qty: number;
}

export interface Order {
  id: number;
  nomor: string;
  pelanggan: string;
  status: OrderStatus;
  /** null jika status "baru"; ID picking list jika status "diproses". */
  pickingListId: number | null;
  createdAt: IsoDateTime;
  /** Urut menurut sku. Minimal 1 item. */
  items: OrderItem[];
}

// ---------- Picking list ----------

/** "selesai" jika progress.picked === progress.total. */
export type PickingListStatus = "berjalan" | "selesai";

export interface PickingListProgress {
  /** Jumlah line dengan picked: true. */
  picked: number;
  /** Jumlah line. */
  total: number;
}

export interface PickingListOrder {
  id: number;
  nomor: string;
  pelanggan: string;
}

export interface PickingListLineOrder {
  orderId: number;
  nomor: string;
  qty: number;
}

export interface PickingListLine {
  productId: number;
  sku: string;
  nama: string;
  /** Format Zona-Lorong-Rak[-Level], mis. "A-01-03" atau "A-01-03-2". */
  lokasiRak: string;
  /** Jumlah orders[].qty. */
  totalQty: number;
  /** true bila semua item SKU ini di picking list sudah dicentang. */
  picked: boolean;
  orders: PickingListLineOrder[];
}

export interface PickingList {
  id: number;
  createdAt: IsoDateTime;
  status: PickingListStatus;
  progress: PickingListProgress;
  /** 1–20 pesanan. */
  orders: PickingListOrder[];
  /** Urut lokasiRak: zona (panjang, lalu huruf), lorong/rak/level sebagai angka, lalu sku. */
  lines: PickingListLine[];
}

export interface PickingListSummary {
  id: number;
  createdAt: IsoDateTime;
  status: PickingListStatus;
  /** progress.total selalu sama dengan lineCount. */
  progress: PickingListProgress;
  orderCount: number;
  lineCount: number;
  totalQty: number;
}

// ---------- Request ----------

export interface CreatePickingListRequest {
  /** 1–20 bilangan bulat 1 – Number.MAX_SAFE_INTEGER, tanpa duplikat. */
  orderIds: number[];
}

export interface OrderItemInput {
  /** Produk yang sudah ada di master. Tidak boleh ganda dalam satu pesanan. */
  productId: number;
  /** 1 – 2147483647. */
  qty: number;
}

/** Body POST /api/orders dan PUT /api/orders/:id. */
export interface OrderInput {
  /** 1–50 karakter, unik. */
  nomor: string;
  /** 1–150 karakter. */
  pelanggan: string;
  /** Minimal 1 item. */
  items: OrderItemInput[];
}

/** Body POST /api/products (stok opsional) dan PUT /api/products/:id (stok wajib). */
export interface ProductInput {
  /** 1–50 karakter, unik. */
  sku: string;
  /** 1–200 karakter. */
  nama: string;
  /** Diubah ke huruf kapital oleh server sebelum divalidasi. */
  lokasiRak: string;
  /** 0 – 2147483647. */
  stok?: number;
}

export interface UpdatePickingListLineRequest {
  picked: boolean;
}

// ---------- Amplop response ----------

export interface ApiSuccess<T> {
  data: T;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiList<T> {
  data: T[];
  meta: PaginationMeta;
}

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "ORDER_NOT_FOUND"
  | "PRODUCT_NOT_FOUND"
  | "PICKING_LIST_NOT_FOUND"
  | "LINE_NOT_FOUND"
  | "ROUTE_NOT_FOUND"
  | "ORDER_ALREADY_PROCESSED"
  | "ORDER_NUMBER_ALREADY_EXISTS"
  | "SKU_ALREADY_EXISTS"
  | "PRODUCT_IN_USE"
  | "LAST_ORDER_IN_PICKING_LIST"
  | "INTERNAL_ERROR";

export interface ApiErrorDetail {
  /** Nama field atau path bersarang, mis. "items[1].qty". */
  field: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    /** Bahasa Indonesia, aman ditampilkan ke pengguna. */
    message: string;
    /** [] jika tidak ada rincian. */
    details: ApiErrorDetail[];
    /** Sama dengan header X-Request-Id. */
    requestId: string;
  };
}

// ---------- Ringkasan per endpoint ----------
// GET    /api/orders                                 -> ApiList<Order>
// POST   /api/picking-lists                          -> ApiSuccess<PickingList>          (201)
// GET    /api/picking-lists                          -> ApiList<PickingListSummary>
// GET    /api/picking-lists/:id                      -> ApiSuccess<PickingList>
// GET    /api/orders/:id                             -> ApiSuccess<Order>
// POST   /api/orders                                 -> ApiSuccess<Order>                (201)
// PUT    /api/orders/:id                             -> ApiSuccess<Order>
// DELETE /api/orders/:id                             -> 204
// GET    /api/products                               -> ApiList<Product>
// GET    /api/products/:id                           -> ApiSuccess<Product>
// POST   /api/products                               -> ApiSuccess<Product>              (201)
// PUT    /api/products/:id                           -> ApiSuccess<Product>
// DELETE /api/products/:id                           -> 204
// PATCH  /api/picking-lists/:id/lines/:productId     -> ApiSuccess<PickingList>
// DELETE /api/picking-lists/:id/orders/:orderId      -> ApiSuccess<PickingList>
// DELETE /api/picking-lists/:id                      -> 204
// Semua error                                        -> ApiErrorBody

import type { Request } from 'express';
import { z } from 'zod';
import { ApiError, VALIDATION_MESSAGE, type ApiErrorDetail } from './errors.js';

/** Batas ID dan page (docs/api-contract.md, "Standar umum" → Angka). */
export const MAX_ID = Number.MAX_SAFE_INTEGER;
/** Batas kolom integer PostgreSQL untuk qty dan stok. */
export const MAX_INT4 = 2147483647;

export const ID_MESSAGE = `ID harus bilangan bulat 1 sampai ${MAX_ID}`;

/** Mengubah path Zod ['items', 1, 'qty'] menjadi 'items[1].qty'. */
export function formatPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((acc, key) => {
    if (typeof key === 'number') return `${acc}[${key}]`;
    return acc === '' ? String(key) : `${acc}.${String(key)}`;
  }, '');
}

/** Menjalankan schema; issue Zod dikembalikan sebagai detail error kontrak (prefix untuk field di luar body). */
export function check<T>(schema: z.ZodType<T>, value: unknown, prefix = ''): { data?: T; details: ApiErrorDetail[] } {
  const result = schema.safeParse(value);
  if (result.success) return { data: result.data, details: [] };
  return {
    data: undefined,
    details: result.error.issues.map((issue) => ({
      field: formatPath(prefix ? [prefix, ...issue.path] : issue.path) || 'body',
      message: issue.message,
    })),
  };
}

/** Melempar 400 VALIDATION_ERROR bila ada detail. */
export function throwIfInvalid(details: ApiErrorDetail[]): void {
  if (details.length > 0) throw new ApiError(400, 'VALIDATION_ERROR', VALIDATION_MESSAGE, details);
}

/** Bilangan bulat dari teks path/query: hanya digit, lalu dicek rentangnya sebagai number. */
function digitsToInt(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value)) return undefined;
  return Number(value);
}

/** Parameter path ID (id, productId, orderId). */
export function parseIdParam(value: unknown, field: string, details: ApiErrorDetail[]): number {
  const n = digitsToInt(value);
  if (n === undefined || n < 1 || !Number.isSafeInteger(n)) {
    details.push({ field, message: ID_MESSAGE });
    return 0;
  }
  return n;
}

/**
 * Membaca satu query parameter. Parameter yang dikirim lebih dari sekali ditolak
 * (docs/api-contract.md, "Aturan request"); express memberi array untuk kasus itu.
 */
export function singleQuery(req: Request, name: string, details: ApiErrorDetail[]): string | undefined {
  const value: unknown = req.query[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    details.push({ field: name, message: `Parameter ${name} dikirim lebih dari sekali` });
    return undefined;
  }
  return value;
}

export interface Pagination {
  page: number;
  limit: number;
}

/** Query page (default 1) dan limit (1–100, default per endpoint). */
export function parsePagination(req: Request, defaultLimit: number, details: ApiErrorDetail[]): Pagination {
  let page = 1;
  let limit = defaultLimit;

  const rawPage = singleQuery(req, 'page', details);
  if (rawPage !== undefined) {
    const n = digitsToInt(rawPage);
    if (n === undefined || n < 1 || !Number.isSafeInteger(n)) {
      details.push({ field: 'page', message: 'Page harus bilangan bulat minimal 1' });
    } else {
      page = n;
    }
  }

  const rawLimit = singleQuery(req, 'limit', details);
  if (rawLimit !== undefined) {
    const n = digitsToInt(rawLimit);
    if (n === undefined || n < 1 || n > 100) {
      details.push({ field: 'limit', message: 'Limit harus bilangan bulat 1–100' });
    } else {
      limit = n;
    }
  }

  return { page, limit };
}

/** Bagian `meta` daftar sesuai kontrak. */
export function listMeta({ page, limit }: Pagination, total: number) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

/** Teks wajib yang di-trim lebih dulu, dengan satu pesan untuk kosong/terlalu panjang/bukan teks. */
export function requiredText(max: number, message: string) {
  return z.string({ error: message }).trim().min(1, { error: message }).max(max, { error: message });
}

/** Bilangan bulat dalam rentang, dengan satu pesan untuk semua kesalahan. */
export function intInRange(min: number, max: number, message: string) {
  return z.number({ error: message }).int({ error: message }).min(min, { error: message }).max(max, { error: message });
}

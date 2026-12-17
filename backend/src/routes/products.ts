import { Router } from 'express';
import { z } from 'zod';
import type { ApiErrorDetail } from '../http/errors.js';
import { jsonBody } from '../http/json-body.js';
import {
  check,
  intInRange,
  listMeta,
  MAX_INT4,
  parseIdParam,
  parsePagination,
  requiredText,
  singleQuery,
  throwIfInvalid,
} from '../http/validation.js';
import * as service from '../services/products.js';

/** Sama dengan CHECK di docs/erd.md: Zona-Lorong-Rak dengan level opsional. */
export const LOKASI_RAK_PATTERN = /^[A-Z]{1,2}-[0-9]{2}-[0-9]{2}(-[0-9]{1,2})?$/;
const LOKASI_MESSAGE = 'Format lokasi rak harus Zona-Lorong-Rak atau Zona-Lorong-Rak-Level, mis. A-01-03 atau A-01-03-2';
const STOK_MESSAGE = `Stok harus bilangan bulat 0–${MAX_INT4}`;

const productFields = {
  sku: requiredText(50, 'SKU wajib diisi, maksimal 50 karakter'),
  nama: requiredText(200, 'Nama wajib diisi, maksimal 200 karakter'),
  lokasiRak: z.string({ error: LOKASI_MESSAGE }).trim().toUpperCase().regex(LOKASI_RAK_PATTERN, { error: LOKASI_MESSAGE }),
};

/** POST: stok opsional (default 0). PUT: stok wajib. */
const createBody = z.object({ ...productFields, stok: intInRange(0, MAX_INT4, STOK_MESSAGE).default(0) });
const updateBody = z.object({
  ...productFields,
  stok: z.custom<unknown>((v) => v !== undefined, { error: 'Stok wajib diisi' }).pipe(intInRange(0, MAX_INT4, STOK_MESSAGE)),
});

export function productRoutes(): Router {
  const router = Router();

  router.get('/products', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const q = singleQuery(req, 'q', details)?.trim();
    if (q !== undefined && q.length > 100) details.push({ field: 'q', message: 'Kata kunci maksimal 100 karakter' });
    const pagination = parsePagination(req, 100, details);
    throwIfInvalid(details);
    const { data, total } = await service.listProducts(q, pagination);
    res.json({ data, meta: listMeta(pagination, total) });
  });

  router.get('/products/:id', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    throwIfInvalid(details);
    res.json({ data: await service.getProduct(id) });
  });

  router.post('/products', ...jsonBody, async (req, res) => {
    const body = check(createBody, req.body);
    throwIfInvalid(body.details);
    const product = await service.createProduct(body.data!);
    res.status(201).location(`/api/products/${product.id}`).json({ data: product });
  });

  router.put('/products/:id', ...jsonBody, async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    const body = check(updateBody, req.body);
    details.push(...body.details);
    throwIfInvalid(details);
    res.json({ data: await service.updateProduct(id, body.data! as service.ProductInput) });
  });

  router.delete('/products/:id', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    throwIfInvalid(details);
    await service.deleteProduct(id);
    res.status(204).end();
  });

  return router;
}

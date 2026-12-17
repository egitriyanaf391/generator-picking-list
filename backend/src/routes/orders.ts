import { Router, type Request } from 'express';
import { z } from 'zod';
import type { ApiErrorDetail } from '../http/errors.js';
import { jsonBody } from '../http/json-body.js';
import {
  check,
  intInRange,
  listMeta,
  MAX_ID,
  MAX_INT4,
  parseIdParam,
  parsePagination,
  requiredText,
  singleQuery,
  throwIfInvalid,
} from '../http/validation.js';
import * as service from '../services/orders.js';

const orderBody = z.object({
  nomor: requiredText(50, 'Nomor pesanan wajib diisi, maksimal 50 karakter'),
  pelanggan: requiredText(150, 'Pelanggan wajib diisi, maksimal 150 karakter'),
  items: z
    .array(
      z.object({
        productId: intInRange(1, MAX_ID, `Produk ID harus bilangan bulat 1 sampai ${MAX_ID}`),
        qty: intInRange(1, MAX_INT4, `Qty harus bilangan bulat 1–${MAX_INT4}`),
      }),
      { error: 'Isi minimal 1 item' },
    )
    .min(1, { error: 'Isi minimal 1 item' }),
});

/** productId ganda dicek di luar Zod supaya tetap dilaporkan bersama kesalahan item lain. */
export function duplicateProductDetails(items: unknown): ApiErrorDetail[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<number>();
  const details: ApiErrorDetail[] = [];
  items.forEach((item: unknown, index) => {
    const id = typeof item === 'object' && item !== null ? (item as { productId?: unknown }).productId : undefined;
    if (typeof id !== 'number' || !Number.isSafeInteger(id)) return;
    if (seen.has(id)) {
      details.push({ field: `items[${index}].productId`, message: `Produk ID ${id} muncul lebih dari sekali; gabungkan qty-nya` });
    }
    seen.add(id);
  });
  return details;
}

function parseOrderBody(req: Request, details: ApiErrorDetail[]): service.OrderInput {
  const parsed = check(orderBody, req.body);
  details.push(...parsed.details, ...duplicateProductDetails((req.body as Record<string, unknown>).items));
  return parsed.data!;
}

export function orderRoutes(): Router {
  const router = Router();

  router.get('/orders', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const status = singleQuery(req, 'status', details);
    if (status !== undefined && status !== 'baru' && status !== 'diproses') {
      details.push({ field: 'status', message: 'Status harus baru atau diproses' });
    }
    const pagination = parsePagination(req, 100, details);
    throwIfInvalid(details);
    const { data, total } = await service.listOrders(status as service.OrderStatus | undefined, pagination);
    res.json({ data, meta: listMeta(pagination, total) });
  });

  router.get('/orders/:id', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    throwIfInvalid(details);
    res.json({ data: await service.getOrder(id) });
  });

  router.post('/orders', ...jsonBody, async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const input = parseOrderBody(req, details);
    throwIfInvalid(details);
    const order = await service.createOrder(input);
    res.status(201).location(`/api/orders/${order.id}`).json({ data: order });
  });

  router.put('/orders/:id', ...jsonBody, async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    const input = parseOrderBody(req, details);
    throwIfInvalid(details);
    res.json({ data: await service.updateOrder(id, input) });
  });

  router.delete('/orders/:id', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    throwIfInvalid(details);
    await service.deleteOrder(id);
    res.status(204).end();
  });

  return router;
}

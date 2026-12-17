import { Router } from 'express';
import { z } from 'zod';
import type { ApiErrorDetail } from '../http/errors.js';
import { jsonBody } from '../http/json-body.js';
import { check, listMeta, MAX_ID, parseIdParam, parsePagination, throwIfInvalid } from '../http/validation.js';
import * as service from '../services/picking-lists.js';

export const MAX_ORDERS_PER_LIST = 20;

/**
 * Validasi orderIds sesuai docs/api-contract.md nomor 2: array 1–20 bilangan bulat 1 – MAX_SAFE_INTEGER
 * tanpa duplikat, dengan satu detail per nilai yang salah.
 */
export function validateOrderIds(value: unknown): { orderIds: number[]; details: ApiErrorDetail[] } {
  const field = 'orderIds';
  if (!Array.isArray(value)) {
    return { orderIds: [], details: [{ field, message: 'orderIds harus berupa array ID pesanan' }] };
  }
  if (value.length === 0) return { orderIds: [], details: [{ field, message: 'Pilih minimal 1 pesanan' }] };
  if (value.length > MAX_ORDERS_PER_LIST) {
    return { orderIds: [], details: [{ field, message: `Maksimal ${MAX_ORDERS_PER_LIST} pesanan per picking list` }] };
  }

  const details: ApiErrorDetail[] = [];
  const seen = new Set<number>();
  value.forEach((item: unknown, index) => {
    if (typeof item === 'number' && Number.isInteger(item) && item > MAX_ID) {
      details.push({ field, message: `Nilai ke-${index + 1} melebihi batas ${MAX_ID}` });
    } else if (typeof item !== 'number' || !Number.isInteger(item) || item < 1) {
      details.push({ field, message: `Nilai ${JSON.stringify(item) ?? String(item)} harus bilangan bulat positif` });
    } else if (seen.has(item)) {
      details.push({ field, message: `ID ${item} dikirim lebih dari sekali` });
    } else {
      seen.add(item);
    }
  });
  return { orderIds: [...seen], details };
}

const pickedBody = z.object({ picked: z.boolean({ error: 'Picked harus true atau false' }) });

export function pickingListRoutes(): Router {
  const router = Router();

  router.get('/picking-lists', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const pagination = parsePagination(req, 20, details);
    throwIfInvalid(details);
    const { data, total } = await service.listPickingLists(pagination);
    res.json({ data, meta: listMeta(pagination, total) });
  });

  router.post('/picking-lists', ...jsonBody, async (req, res) => {
    const { orderIds, details } = validateOrderIds((req.body as Record<string, unknown>).orderIds);
    throwIfInvalid(details);
    const list = await service.createPickingList(orderIds);
    res.status(201).location(`/api/picking-lists/${list.id}`).json({ data: list });
  });

  router.get('/picking-lists/:id', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    throwIfInvalid(details);
    res.json({ data: await service.getPickingList(id) });
  });

  router.delete('/picking-lists/:id', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    throwIfInvalid(details);
    await service.deletePickingList(id);
    res.status(204).end();
  });

  router.patch('/picking-lists/:id/lines/:productId', ...jsonBody, async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    const productId = parseIdParam(req.params.productId, 'productId', details);
    const body = check(pickedBody, req.body);
    details.push(...body.details);
    throwIfInvalid(details);
    res.json({ data: await service.setLinePicked(id, productId, body.data!.picked) });
  });

  router.delete('/picking-lists/:id/orders/:orderId', async (req, res) => {
    const details: ApiErrorDetail[] = [];
    const id = parseIdParam(req.params.id, 'id', details);
    const orderId = parseIdParam(req.params.orderId, 'orderId', details);
    throwIfInvalid(details);
    res.json({ data: await service.removeOrder(id, orderId) });
  });

  return router;
}

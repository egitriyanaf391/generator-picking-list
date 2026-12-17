import express, { type RequestHandler } from 'express';
import { sendValidationError } from './errors.js';

/** Batas ukuran body JSON; body lebih besar ditolak sebagai 400 oleh error handler. */
export const JSON_BODY_LIMIT = '100kb';

const requireJsonContentType: RequestHandler = (req, res, next) => {
  if (!req.is('application/json')) {
    sendValidationError(res, [{ field: 'body', message: 'Content-Type harus application/json' }]);
    return;
  }
  next();
};

const readRawBody = express.text({ type: () => true, limit: JSON_BODY_LIMIT });

const parseJsonObject: RequestHandler = (req, res, next) => {
  const raw: unknown = req.body;
  const text = typeof raw === 'string' ? raw : '';
  if (text.trim() === '') {
    sendValidationError(res, [{ field: 'body', message: 'Body harus berupa objek JSON' }]);
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    sendValidationError(res, [{ field: 'body', message: 'Format JSON tidak valid' }]);
    return;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    sendValidationError(res, [{ field: 'body', message: 'Body harus berupa objek JSON' }]);
    return;
  }
  req.body = parsed;
  next();
};

/**
 * Pembaca body untuk POST/PUT/PATCH sesuai "Aturan request" di docs/api-contract.md.
 * Dipasang per route (bukan global) agar route yang tidak ada tetap dijawab 404 lebih dulu.
 *
 * Pemakaian: router.post('/orders', ...jsonBody, handler)
 */
export const jsonBody: RequestHandler[] = [requireJsonContentType, readRawBody, parseJsonObject];

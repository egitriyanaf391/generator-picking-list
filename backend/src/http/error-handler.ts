import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ApiError, sendError, sendValidationError } from './errors.js';

/** Fallback untuk method + path yang tidak dikenal (termasuk method yang tidak didukung). */
export const routeNotFound: RequestHandler = (_req, res) => {
  sendError(res, 404, 'ROUTE_NOT_FOUND', 'Endpoint tidak ditemukan');
};

interface BodyParserError extends Error {
  type?: string;
}

function isBodyParserError(err: unknown): err is BodyParserError {
  return err instanceof Error && typeof (err as BodyParserError).type === 'string'
    && ((err as BodyParserError).type!.startsWith('entity.') || (err as BodyParserError).type!.startsWith('charset.')
      || (err as BodyParserError).type === 'encoding.unsupported' || (err as BodyParserError).type === 'request.aborted');
}

/**
 * Error handler terakhir. ApiError dikirim apa adanya; error lain menjadi 500 INTERNAL_ERROR
 * tanpa membocorkan SQL, stack trace, atau nama tabel. Detail hanya ditulis ke log bersama requestId.
 */
export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof ApiError) {
    sendError(res, err.status, err.code, err.message, err.details);
    return;
  }
  if (isBodyParserError(err)) {
    const message = err.type === 'entity.too.large' ? 'Body terlalu besar' : 'Body tidak bisa dibaca';
    sendValidationError(res, [{ field: 'body', message }]);
    return;
  }
  console.error(`[requestId=${String(res.locals.requestId)}]`, err);
  sendError(res, 500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server. Coba lagi.');
};

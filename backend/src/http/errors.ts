import type { Response } from 'express';

/** Kode error stabil sesuai docs/api-contract.md bagian "Kode error". */
export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'ORDER_NOT_FOUND'
  | 'PRODUCT_NOT_FOUND'
  | 'PICKING_LIST_NOT_FOUND'
  | 'LINE_NOT_FOUND'
  | 'ROUTE_NOT_FOUND'
  | 'ORDER_ALREADY_PROCESSED'
  | 'ORDER_NUMBER_ALREADY_EXISTS'
  | 'SKU_ALREADY_EXISTS'
  | 'PRODUCT_IN_USE'
  | 'LAST_ORDER_IN_PICKING_LIST'
  | 'INTERNAL_ERROR';

export interface ApiErrorDetail {
  /** Nama field atau path bersarang, mis. "items[1].qty". */
  field: string;
  message: string;
}

export const VALIDATION_MESSAGE = 'Data yang dikirim tidak valid';

/** Error yang aman dikirim ke client; dilempar dari route atau service. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: ApiErrorDetail[];

  constructor(status: number, code: ApiErrorCode, message: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Menulis body error standar: { error: { code, message, details, requestId } }. */
export function sendError(
  res: Response,
  status: number,
  code: ApiErrorCode,
  message: string,
  details: ApiErrorDetail[] = [],
): void {
  res.status(status).json({
    error: { code, message, details, requestId: res.locals.requestId as string },
  });
}

/** Singkatan untuk 400 VALIDATION_ERROR. */
export function sendValidationError(res: Response, details: ApiErrorDetail[]): void {
  sendError(res, 400, 'VALIDATION_ERROR', VALIDATION_MESSAGE, details);
}

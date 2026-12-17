import type { ApiErrorBody, ApiErrorCode, ApiErrorDetail } from '@/api/types';

/** Semua endpoint diawali /api; di mode dev diteruskan ke backend oleh proxy Vite. */
export const API_BASE = '/api';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const FALLBACK_MESSAGE = 'Tidak bisa menghubungi server. Periksa koneksi lalu coba lagi.';

/** Error dari API, membawa isi `error` sesuai docs/api-contract.md. */
export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: ApiErrorDetail[];
  readonly requestId: string | null;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details: ApiErrorDetail[] = [],
    requestId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const error = (value as { error: unknown }).error;
  return typeof error === 'object' && error !== null
    && typeof (error as { code?: unknown }).code === 'string'
    && typeof (error as { message?: unknown }).message === 'string';
}

/**
 * Satu-satunya pintu ke backend. Mengembalikan body JSON apa adanya (mis. ApiSuccess<T> atau ApiList<T>),
 * `undefined` untuk 204, dan melempar ApiClientError untuk response error.
 */
export async function apiRequest<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiClientError(0, 'INTERNAL_ERROR', FALLBACK_MESSAGE);
  }

  if (res.status === 204) return undefined as T;

  const requestId = res.headers.get('X-Request-Id');
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    json = undefined;
  }

  if (!res.ok) {
    if (isApiErrorBody(json)) {
      const { code, message, details, requestId: bodyRequestId } = json.error;
      throw new ApiClientError(res.status, code, message, details ?? [], bodyRequestId ?? requestId);
    }
    throw new ApiClientError(res.status, 'INTERNAL_ERROR', FALLBACK_MESSAGE, [], requestId);
  }

  return json as T;
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiRequest } from '@/api/client';

const REQUEST_ID = '0d5c8f0e-6f0b-4c0e-9a53-2f6f1b7f3a11';

function mockFetch(response: Response | Error) {
  const fn = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Request-Id': REQUEST_ID },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('mengirim JSON ke /api dan mengembalikan body', async () => {
    const fetchMock = mockFetch(jsonResponse(201, { data: { id: 1 } }));
    const result = await apiRequest<{ data: { id: number } }>('POST', '/picking-lists', { orderIds: [1] });

    expect(result).toEqual({ data: { id: 1 } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/picking-lists');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"orderIds":[1]}');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('tidak mengirim Content-Type bila tanpa body', async () => {
    const fetchMock = mockFetch(jsonResponse(200, { data: [] }));
    await apiRequest('GET', '/orders');
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
    expect(init.body).toBeUndefined();
  });

  it('mengembalikan undefined untuk 204', async () => {
    mockFetch(new Response(null, { status: 204, headers: { 'X-Request-Id': REQUEST_ID } }));
    await expect(apiRequest('DELETE', '/orders/9')).resolves.toBeUndefined();
  });

  it('mengubah body error menjadi ApiClientError', async () => {
    mockFetch(
      jsonResponse(409, {
        error: {
          code: 'ORDER_ALREADY_PROCESSED',
          message: 'ORD-001 sudah masuk picking list lain',
          details: [{ field: 'orderIds', message: 'ORD-001 sudah diproses' }],
          requestId: REQUEST_ID,
        },
      }),
    );

    const error = await apiRequest('POST', '/picking-lists', { orderIds: [1] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({
      status: 409,
      code: 'ORDER_ALREADY_PROCESSED',
      message: 'ORD-001 sudah masuk picking list lain',
      details: [{ field: 'orderIds', message: 'ORD-001 sudah diproses' }],
      requestId: REQUEST_ID,
    });
  });

  it('memberi pesan umum bila response error bukan format kontrak', async () => {
    mockFetch(new Response('<html>Bad Gateway</html>', { status: 502 }));
    const error = await apiRequest('GET', '/orders').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, code: 'INTERNAL_ERROR' });
    expect((error as Error).message).toMatch(/Tidak bisa menghubungi server/);
  });

  it('memberi pesan umum bila jaringan gagal', async () => {
    mockFetch(new TypeError('Failed to fetch'));
    const error = await apiRequest('GET', '/orders').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, code: 'INTERNAL_ERROR', requestId: null });
  });
});

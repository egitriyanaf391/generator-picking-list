import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('memakai client.ts: memuat pesanan baru dari /api/orders?status=baru', async () => {
    const fetchMock = vi.fn(
      async (_url: string) =>
        new Response(JSON.stringify({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'Generator Picking List' })).toBeInTheDocument();
    expect(await screen.findByText('Tidak ada pesanan baru.')).toBeInTheDocument();
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    expect(urls).toContain('/api/orders?status=baru');
    expect(urls).toContain('/api/picking-lists');
  });
});

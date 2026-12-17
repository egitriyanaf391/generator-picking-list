import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '@/api/client';
import { createMockApi } from '@/api/mock';
import { filterOrders, PickingPage } from '@/features/picking/PickingPage';

function setup(api = createMockApi()) {
  const user = userEvent.setup();
  render(<PickingPage api={api} />);
  return { api, user };
}

async function waitForOrders() {
  await screen.findByRole('checkbox', { name: 'Pilih ORD-001' });
}

const createButton = () => screen.getByRole('button', { name: /Buat Picking List/ });

describe('filterOrders', () => {
  it('mencari di nomor dan pelanggan tanpa peka huruf besar/kecil', async () => {
    const { data } = await createMockApi().listOrders('baru');
    expect(filterOrders(data, 'melati').map((o) => o.nomor)).toEqual(['ORD-001']);
    expect(filterOrders(data, ' ord-00 ')).toHaveLength(8);
    expect(filterOrders(data, '')).toHaveLength(8);
  });
});

describe('PickingPage', () => {
  it('AC-ORD-01: menampilkan 8 pesanan baru setelah dimuat', async () => {
    setup();
    expect(screen.getByText('Memuat pesanan…')).toBeInTheDocument();
    await waitForOrders();
    expect(screen.getAllByRole('checkbox', { name: /^Pilih ORD-/ })).toHaveLength(8);
  });

  it('AC-ORD-04: tombol Buat Picking List nonaktif tanpa pilihan', async () => {
    const { user } = setup();
    await waitForOrders();
    expect(createButton()).toBeDisabled();

    await user.click(screen.getByRole('checkbox', { name: 'Pilih ORD-001' }));
    expect(createButton()).toBeEnabled();

    await user.click(screen.getByRole('checkbox', { name: 'Pilih ORD-001' }));
    expect(createButton()).toBeDisabled();
  });

  it('AC-ORD-03: mencari "melati" hanya menampilkan ORD-001', async () => {
    const { user } = setup();
    await waitForOrders();
    await user.type(screen.getByLabelText('Cari pesanan'), 'melati');
    expect(screen.getAllByRole('checkbox', { name: /^Pilih ORD-/ }).map((c) => c.getAttribute('aria-label'))).toEqual([
      'Pilih ORD-001',
    ]);

    await user.clear(screen.getByLabelText('Cari pesanan'));
    await user.type(screen.getByLabelText('Cari pesanan'), 'tidak-ada');
    expect(screen.getByText('Tidak ada pesanan yang cocok dengan pencarian.')).toBeInTheDocument();
  });

  it('Pilih semua memilih dan membatalkan semua pesanan yang terlihat', async () => {
    const { user } = setup();
    await waitForOrders();
    await user.click(screen.getByRole('checkbox', { name: 'Pilih semua' }));
    expect(createButton()).toHaveTextContent('Buat Picking List (8)');
    await user.click(screen.getByRole('checkbox', { name: 'Pilih semua' }));
    expect(createButton()).toBeDisabled();
  });

  it('AC-PICK-01/02/03/04: alur membuat picking list dari ORD-001+002+003', async () => {
    const { user, api } = setup();
    await waitForOrders();
    for (const nomor of ['ORD-001', 'ORD-002', 'ORD-003']) {
      await user.click(screen.getByRole('checkbox', { name: `Pilih ${nomor}` }));
    }
    await user.click(createButton());

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1, -1);
    expect(rows).toHaveLength(6);
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual([
      'A-01-01', 'A-02-01', 'A-10-01', 'B-03-01', 'C-01-03', 'C-02-01',
    ]);
    expect(within(table).getByTestId('total-qty')).toHaveTextContent('22');
    expect(within(rows[1]!).getByText('ORD-001 (3)')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('ORD-002 (2)')).toBeInTheDocument();
    for (const row of rows) expect(within(row).getAllByText(/^ORD-\d+ \(\d+\)$/).length).toBeGreaterThan(0);

    // AC-ORD-02: pesanan yang diproses hilang dari daftar pesanan baru; pilihan direset.
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Pilih ORD-001' })).not.toBeInTheDocument());
    expect(screen.getAllByRole('checkbox', { name: /^Pilih ORD-/ })).toHaveLength(5);
    expect(createButton()).toBeDisabled();
    expect(api.pickingLists).toHaveLength(1);
  });

  it('AC-PICK-05: menampilkan pesan 409 dari server dan memuat ulang daftar', async () => {
    const api = createMockApi();
    const { user } = setup(api);
    await waitForOrders();
    await user.click(screen.getByRole('checkbox', { name: 'Pilih ORD-001' }));
    await user.click(screen.getByRole('checkbox', { name: 'Pilih ORD-004' }));

    // Pengguna lain lebih dulu memproses ORD-001.
    await api.createPickingList([1]);
    await user.click(createButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('ORD-001 sudah masuk picking list lain');
    expect(api.pickingLists).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Pilih ORD-001' })).not.toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Pilih ORD-004' })).toBeChecked();
  });

  it('AC-PICK-07: picking list dari riwayat bisa dibuka lagi setelah halaman dimuat ulang', async () => {
    const api = createMockApi();
    const user = userEvent.setup();
    const first = render(<PickingPage api={api} />);
    await waitForOrders();
    for (const nomor of ['ORD-001', 'ORD-002', 'ORD-003']) {
      await user.click(screen.getByRole('checkbox', { name: `Pilih ${nomor}` }));
    }
    await user.click(createButton());
    await screen.findByRole('table');

    // "Muat ulang": halaman dibuang, state React hilang; data tetap ada di server (api).
    first.unmount();
    render(<PickingPage api={api} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const open = await screen.findByRole('button', { name: 'Buka picking list #1' });
    expect(screen.getByText(/3 pesanan · 6 baris · total 22/)).toBeInTheDocument();
    await user.click(open);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row').slice(1, -1)).toHaveLength(6);
  });

  it('menampilkan state kosong dan pesan error dari server', async () => {
    const api = createMockApi();
    vi.spyOn(api, 'listOrders').mockResolvedValue({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } });
    vi.spyOn(api, 'listPickingLists').mockRejectedValue(
      new ApiClientError(500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server. Coba lagi.'),
    );
    setup(api);
    expect(await screen.findByText('Tidak ada pesanan baru.')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Terjadi kesalahan pada server. Coba lagi.');
    expect(screen.getByText(/Belum ada picking list yang dibuka/)).toBeInTheDocument();
  });
});

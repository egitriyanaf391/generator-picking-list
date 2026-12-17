import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createMockApi } from '@/api/mock';
import { PickingListTable, totalQtyOf } from '@/features/picking/PickingListTable';

async function sampleList() {
  return (await createMockApi().createPickingList([1, 2, 3])).data;
}

describe('PickingListTable', () => {
  it('menampilkan kolom Rak, Barang, Total, Untuk pesanan', async () => {
    render(<PickingListTable list={await sampleList()} />);
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Rak', 'Barang', 'Total', 'Untuk pesanan']);
  });

  it('satu baris per barang dengan badge "nomor (qty)" per pesanan', async () => {
    render(<PickingListTable list={await sampleList()} />);
    const rows = screen.getAllByRole('row').slice(1, -1); // tanpa header dan footer
    expect(rows).toHaveLength(6);
    const gula = rows[1]!;
    expect(within(gula).getByText('A-02-01')).toBeInTheDocument();
    expect(within(gula).getByText('Gula Pasir 1 kg')).toBeInTheDocument();
    expect(within(gula).getByText('BRG-003')).toBeInTheDocument();
    expect(within(gula).getByText('5')).toBeInTheDocument();
    expect(within(gula).getByText('ORD-001 (3)')).toBeInTheDocument();
    expect(within(gula).getByText('ORD-002 (2)')).toBeInTheDocument();
    expect(screen.getByTestId('total-qty')).toHaveTextContent('22');
  });

  it('totalQtyOf menjumlahkan totalQty semua baris', async () => {
    expect(totalQtyOf(await sampleList())).toBe(22);
  });
});

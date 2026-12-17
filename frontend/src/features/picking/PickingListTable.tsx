import type { PickingList } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';

/** Total qty seluruh baris picking list. */
export function totalQtyOf(list: PickingList): number {
  return list.lines.reduce((sum, line) => sum + line.totalQty, 0);
}

/** Tabel picking list: satu baris per barang, urut rak dari server, dengan rincian qty per pesanan. */
export function PickingListTable({ list }: { list: PickingList }) {
  return (
    <Table>
      <TableCaption className="sr-only">
        Picking list #{list.id}: {list.orders.length} pesanan, {list.lines.length} baris, total {totalQtyOf(list)}
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead className="w-28">Rak</TableHead>
          <TableHead>Barang</TableHead>
          <TableHead className="w-20 text-right">Total</TableHead>
          <TableHead>Untuk pesanan</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.lines.map((line) => (
          <TableRow key={line.productId}>
            <TableCell className="font-mono text-lg font-semibold">{line.lokasiRak}</TableCell>
            <TableCell className="whitespace-normal">
              <div className="font-medium">{line.nama}</div>
              <div className="text-sm text-muted-foreground">{line.sku}</div>
            </TableCell>
            <TableCell className="text-right text-lg font-semibold tabular-nums">{line.totalQty}</TableCell>
            <TableCell className="whitespace-normal">
              <div className="flex flex-wrap gap-1.5">
                {line.orders.map((o) => (
                  <Badge key={o.orderId} variant="secondary" className="text-sm">
                    {o.nomor} ({o.qty})
                  </Badge>
                ))}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell colSpan={2}>Total {list.lines.length} baris</TableCell>
          <TableCell className="text-right tabular-nums" data-testid="total-qty">{totalQtyOf(list)}</TableCell>
          <TableCell />
        </TableRow>
      </TableFooter>
    </Table>
  );
}

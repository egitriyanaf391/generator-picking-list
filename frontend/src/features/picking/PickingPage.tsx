import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { api as defaultApi, type PickingApi } from '@/api/client';
import type { Order, PickingList, PickingListSummary } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { PickingListTable } from '@/features/picking/PickingListTable';

/** Menyaring pesanan menurut nomor atau nama pelanggan (mengandung, tanpa peka huruf besar/kecil). */
export function filterOrders(orders: Order[], query: string): Order[] {
  const q = query.trim().toLowerCase();
  if (q === '') return orders;
  return orders.filter((o) => o.nomor.toLowerCase().includes(q) || o.pelanggan.toLowerCase().includes(q));
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Terjadi kesalahan. Coba lagi.';
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

function ErrorText({ children }: { children: string }) {
  return (
    <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  );
}

/** Halaman admin: pilih pesanan baru, buat picking list, lihat hasil, dan buka lagi dari riwayat. */
export function PickingPage({ api = defaultApi }: { api?: PickingApi }) {
  const searchId = useId();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [current, setCurrent] = useState<PickingList | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [history, setHistory] = useState<PickingListSummary[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setOrdersError(null);
    try {
      const res = await api.listOrders('baru');
      setOrders(res.data);
      // Pilihan yang sudah tidak ada di daftar (mis. diproses orang lain) ikut dibuang.
      setSelected((prev) => new Set(res.data.filter((o) => prev.has(o.id)).map((o) => o.id)));
    } catch (err) {
      setOrdersError(messageOf(err));
    }
  }, [api]);

  const loadHistory = useCallback(async () => {
    setHistoryError(null);
    try {
      setHistory((await api.listPickingLists()).data);
    } catch (err) {
      setHistoryError(messageOf(err));
    }
  }, [api]);

  useEffect(() => {
    void loadOrders();
    void loadHistory();
  }, [loadOrders, loadHistory]);

  const visible = useMemo(() => filterOrders(orders ?? [], query), [orders, query]);
  const allVisibleSelected = visible.length > 0 && visible.every((o) => selected.has(o.id));
  const someVisibleSelected = visible.some((o) => selected.has(o.id));

  function toggle(id: number, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const o of visible) {
        if (checked) next.add(o.id);
        else next.delete(o.id);
      }
      return next;
    });
  }

  async function create() {
    setCreating(true);
    setCreateError(null);
    try {
      const ids = (orders ?? []).filter((o) => selected.has(o.id)).map((o) => o.id);
      const res = await api.createPickingList(ids);
      setCurrent(res.data);
      setListError(null);
      setSelected(new Set());
    } catch (err) {
      setCreateError(messageOf(err));
    } finally {
      setCreating(false);
      // Daftar dimuat ulang juga saat gagal, karena penyebab 409 adalah daftar yang sudah basi.
      void loadOrders();
      void loadHistory();
    }
  }

  async function open(id: number) {
    setListLoading(true);
    setListError(null);
    try {
      setCurrent((await api.getPickingList(id)).data);
    } catch (err) {
      setListError(messageOf(err));
    } finally {
      setListLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 p-4 lg:p-6">
      <h1 className="text-2xl font-semibold">Generator Picking List</h1>

      <div className="grid items-start gap-6 lg:grid-cols-[22rem_1fr]">
        <Card className="gap-4">
          <CardHeader>
            <CardTitle>Pesanan baru</CardTitle>
            <CardDescription>Pilih pesanan yang akan diambil sekali jalan.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <label htmlFor={searchId} className="sr-only">Cari pesanan</label>
            <Input
              id={searchId}
              type="search"
              className="h-11"
              placeholder="Cari nomor atau pelanggan"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />

            {ordersError && <ErrorText>{ordersError}</ErrorText>}
            {orders === null && !ordersError && <p className="text-sm text-muted-foreground">Memuat pesanan…</p>}
            {orders !== null && orders.length === 0 && (
              <p className="text-sm text-muted-foreground">Tidak ada pesanan baru.</p>
            )}
            {orders !== null && orders.length > 0 && visible.length === 0 && (
              <p className="text-sm text-muted-foreground">Tidak ada pesanan yang cocok dengan pencarian.</p>
            )}

            {visible.length > 0 && (
              <div className="flex flex-col">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b px-1 text-sm font-medium">
                  <Checkbox
                    aria-label="Pilih semua"
                    className="size-5"
                    checked={allVisibleSelected ? true : someVisibleSelected ? 'indeterminate' : false}
                    onCheckedChange={(v) => toggleAll(v === true)}
                  />
                  Pilih semua ({visible.length})
                </label>
                <ul className="flex flex-col">
                  {visible.map((o) => (
                    <li key={o.id}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 py-2 hover:bg-accent">
                        <Checkbox
                          aria-label={`Pilih ${o.nomor}`}
                          className="size-5"
                          checked={selected.has(o.id)}
                          onCheckedChange={(v) => toggle(o.id, v === true)}
                        />
                        <span className="flex flex-col">
                          <span className="font-medium">{o.nomor}</span>
                          <span className="text-sm text-muted-foreground">
                            {o.pelanggan} · {o.items.length} barang
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {createError && <ErrorText>{createError}</ErrorText>}
          </CardContent>
          <CardFooter>
            <Button className="w-full" disabled={selected.size === 0 || creating} onClick={() => void create()}>
              {creating ? 'Membuat…' : 'Buat Picking List'}
              {selected.size > 0 && !creating && ` (${selected.size})`}
            </Button>
          </CardFooter>
        </Card>

        <div className="flex min-w-0 flex-col gap-6">
          <Card className="gap-4">
            <CardHeader>
              <CardTitle>{current ? `Picking list #${current.id}` : 'Picking list'}</CardTitle>
              <CardDescription>
                {current
                  ? `${current.orders.map((o) => o.nomor).join(', ')} · ${formatTime(current.createdAt)}`
                  : 'Barang digabung per SKU dan diurutkan menurut lokasi rak.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {listError && <ErrorText>{listError}</ErrorText>}
              {listLoading && <p className="text-sm text-muted-foreground">Memuat picking list…</p>}
              {!listLoading && current && <PickingListTable list={current} />}
              {!listLoading && !current && !listError && (
                <p className="text-sm text-muted-foreground">
                  Belum ada picking list yang dibuka. Pilih pesanan lalu tekan Buat Picking List, atau buka dari riwayat.
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="gap-4">
            <CardHeader>
              <CardTitle>Riwayat picking list</CardTitle>
            </CardHeader>
            <CardContent>
              {historyError && <ErrorText>{historyError}</ErrorText>}
              {history === null && !historyError && <p className="text-sm text-muted-foreground">Memuat riwayat…</p>}
              {history !== null && history.length === 0 && (
                <p className="text-sm text-muted-foreground">Belum ada picking list.</p>
              )}
              {history !== null && history.length > 0 && (
                <ul className="flex flex-col divide-y">
                  {history.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="flex flex-col">
                        <span className="font-medium">
                          #{h.id} · {h.status === 'selesai' ? 'Selesai' : 'Berjalan'} ({h.progress.picked}/{h.progress.total})
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {formatTime(h.createdAt)} · {h.orderCount} pesanan · {h.lineCount} baris · total {h.totalQty}
                        </span>
                      </span>
                      <Button variant="outline" onClick={() => void open(h.id)} aria-label={`Buka picking list #${h.id}`}>
                        Buka
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}

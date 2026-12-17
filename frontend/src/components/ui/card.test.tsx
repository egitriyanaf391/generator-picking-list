import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

describe('Card', () => {
  it('merender semua bagian dengan data-slot masing-masing', () => {
    render(
      <Card data-testid="card">
        <CardHeader>
          <CardTitle>Pesanan #1001</CardTitle>
          <CardDescription>3 barang</CardDescription>
          <CardAction>Aksi</CardAction>
        </CardHeader>
        <CardContent>Isi</CardContent>
        <CardFooter>Kaki</CardFooter>
      </Card>,
    );

    const card = screen.getByTestId('card');
    expect(card).toHaveAttribute('data-slot', 'card');
    for (const [text, slot] of [
      ['Pesanan #1001', 'card-title'],
      ['3 barang', 'card-description'],
      ['Aksi', 'card-action'],
      ['Isi', 'card-content'],
      ['Kaki', 'card-footer'],
    ]) {
      expect(screen.getByText(text)).toHaveAttribute('data-slot', slot);
    }
  });

  it('memakai warna dari variabel tema', () => {
    render(<Card data-testid="card" />);
    expect(screen.getByTestId('card').className).toMatch(/bg-card/);
    expect(screen.getByTestId('card').className).toMatch(/text-card-foreground/);
  });

  it('className tambahan bisa menimpa class bawaan', () => {
    render(<Card data-testid="card" className="gap-2" />);
    const className = screen.getByTestId('card').className;
    expect(className).toContain('gap-2');
    expect(className).not.toMatch(/(?:^|\s)gap-6(?:\s|$)/);
  });
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';

const SIZES = ['default', 'xs', 'sm', 'lg', 'icon', 'icon-xs', 'icon-sm', 'icon-lg'] as const;

/** Tinggi Tailwind dalam px: h-11 / size-11 = 2.75rem = 44px (1 unit = 4px). */
function heightPx(className: string): number {
  const match = className.match(/(?:^|\s)(?:h|size)-(\d+)(?:\s|$)/);
  return match ? Number(match[1]) * 4 : 0;
}

describe('Button', () => {
  it.each(SIZES)('ukuran %s minimal 44×44 px untuk layar sentuh', (size) => {
    render(<Button size={size}>OK</Button>);
    const button = screen.getByRole('button', { name: 'OK' });
    expect(heightPx(button.className)).toBeGreaterThanOrEqual(44);
    // Lebar minimal ikut dijaga: min-w-11 untuk tombol teks, size-* untuk tombol ikon.
    expect(button.className).toMatch(/min-w-1[1-2]|size-1[1-2]/);
  });

  it('menjalankan onClick saat ditekan', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Centang</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'Centang' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('className tambahan bisa menimpa class bawaan', () => {
    render(<Button className="h-14">Besar</Button>);
    const button = screen.getByRole('button', { name: 'Besar' });
    expect(button.className).toContain('h-14');
    expect(button.className).not.toMatch(/(?:^|\s)h-11(?:\s|$)/);
  });
});

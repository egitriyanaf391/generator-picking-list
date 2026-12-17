import { describe, expect, it } from 'vitest';
import { cn } from '@/lib/utils';

describe('cn', () => {
  it('menggabungkan class dan mengabaikan nilai kosong', () => {
    expect(cn('p-2', false, undefined, 'font-semibold')).toBe('p-2 font-semibold');
  });

  it('class Tailwind yang bentrok dimenangkan yang terakhir', () => {
    expect(cn('h-9 px-4', 'h-11')).toBe('px-4 h-11');
  });
});

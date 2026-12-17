# frontend/CLAUDE.md

Aturan khusus frontend (React + shadcn/ui). Aturan umum ada di `CLAUDE.md` root.

- Komponen UI memakai shadcn/ui dari `@/components/ui`. Tambah komponen baru dengan `npx shadcn@latest add <nama>`.
- Komponen fitur ditaruh di `src/features`.
- Gabungkan class dengan `cn()`. Warna diambil dari variabel tema, bukan nilai warna langsung.
- Semua panggilan API lewat `src/api/client.ts`.
- Tombol minimal 44×44 px, karena aplikasi dipakai picker di tablet.

-- =====================================================================
--  MIGRASI 02 — jalankan SEKALI di Supabase: SQL Editor → New query →
--  tempel seluruh isi file ini → Run. Aman dijalankan ulang.
--
--  Menambah:
--   • kuis.tampil_nilai   : kapan mahasiswa boleh melihat nilai
--                           ('segera' | 'tutup' | 'tidak')
--   • log_jawaban.koreksi : koreksi manual dosen per soal (benar/salah)
--
--  Hanya untuk database yang dibuat dengan skema.sql versi lama.
--  Instalasi baru cukup menjalankan skema.sql (sudah termasuk ini).
-- =====================================================================
alter table public.kuis
  add column if not exists tampil_nilai text not null default 'segera';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'kuis_tampil_nilai_check') then
    alter table public.kuis add constraint kuis_tampil_nilai_check
      check (tampil_nilai in ('segera', 'tutup', 'tidak'));
  end if;
end $$;

alter table public.log_jawaban
  add column if not exists koreksi jsonb not null default '{}'::jsonb;

-- Bersihkan catatan kunci PIN versi lama (kini dicatat per jaringan/IP).
delete from public.config where kunci in ('pin_gagal', 'pin_kunci');

-- Muat ulang cache skema API agar kolom baru langsung dikenali.
notify pgrst, 'reload schema';

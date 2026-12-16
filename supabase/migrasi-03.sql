-- =====================================================================
--  Kuis Online STAIN — Pembaruan versi 3
--  Jalankan SEKALI di Supabase → SQL Editor → New query → tempel → Run.
--  Aman dijalankan ulang (tidak menghapus data). Jalankan migrasi-02.sql
--  lebih dulu jika belum pernah.
--
--  Isi pembaruan:
--   • Soal esai (jenis ES) yang dinilai manual oleh dosen
--   • Gambar soal (disimpan di Supabase Storage, bucket "gambar-soal")
--   • Pembahasan soal (tampil ke mahasiswa setelah kuis ditutup)
--   • Catatan pindah tab / keluar halaman ujian
--   • Waktu tambahan per mahasiswa
--   • Satu nama hanya dapat mengerjakan satu kuis satu kali (selain NIM)
-- =====================================================================

-- ---------- soal: jenis esai, gambar, pembahasan ----------
alter table public.soal drop constraint if exists soal_jenis_check;
alter table public.soal add constraint soal_jenis_check
  check (jenis in ('PG', 'PGK', 'BS', 'IS', 'ES'));
alter table public.soal add column if not exists gambar text;
alter table public.soal add column if not exists pembahasan text not null default '';

-- ---------- sesi: pindah tab, waktu tambahan, aktivitas terakhir ----------
alter table public.sesi add column if not exists pindah_tab integer not null default 0;
alter table public.sesi add column if not exists tambahan_menit integer not null default 0;
alter table public.sesi add column if not exists terakhir timestamptz;

-- ---------- log_jawaban: pindah tab ikut tercatat di nilai ----------
alter table public.log_jawaban add column if not exists pindah_tab integer not null default 0;

-- ---------- Storage untuk gambar soal ----------
-- Bucket publik: gambar bisa dibaca lewat tautannya (nama file acak),
-- tetapi daftar isi bucket dan unggahan TIDAK bisa dilakukan dengan kunci
-- anon karena tidak ada kebijakan (policy) apa pun. Unggahan hanya lewat
-- Edge Function "api" (setelah dosen login).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gambar-soal', 'gambar-soal', true, 2097152,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------- Satu nama hanya sekali per kuis ----------
-- Selain NIM, nama yang sama (tanpa membedakan huruf besar/kecil) tidak boleh
-- mengerjakan kuis yang sama dua kali. Server sudah memeriksa ini; indeks unik
-- di bawah menjaga bila dua permintaan datang bersamaan. Bila data lama sudah
-- berisi nama kembar dalam satu kuis, indeks dilewati (pemeriksaan server tetap
-- berlaku) dan muncul pemberitahuan.
do $$
begin
  create unique index if not exists sesi_kuis_nama_unik on public.sesi (kuis_id, lower(nama));
exception when unique_violation then
  raise notice 'Ada nama kembar pada kuis yang sama di data lama; indeks sesi_kuis_nama_unik dilewati.';
end $$;

notify pgrst, 'reload schema';

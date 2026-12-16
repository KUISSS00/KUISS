-- =====================================================================
--  Kuis Online STAIN Teungku Dirundeng Meulaboh
--  Skema database Supabase (Postgres)
--
--  CARA PAKAI: buka Supabase → SQL Editor → New query → tempel SELURUH
--  isi file ini → Run. Aman dijalankan ulang (tidak menghapus data).
--  Setelah itu jalankan perintah GANTI PIN di bagian paling bawah.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Kuis ----------
create table if not exists public.kuis (
  id            text primary key,
  judul         text not null,
  deskripsi     text not null default '',
  durasi_menit  integer not null default 30 check (durasi_menit between 1 and 600),
  buka          timestamptz,
  tutup         timestamptz,
  aktif         boolean not null default false,
  acak_soal     boolean not null default false,
  tampil_nilai  text not null default 'segera' check (tampil_nilai in ('segera', 'tutup', 'tidak')),
  dibuat        timestamptz not null default now(),
  diubah        timestamptz not null default now()
);

-- ---------- Soal ----------
-- jenis: PG (pilihan ganda), PGK (kunci ganda), BS (benar/salah), IS (isian singkat),
--        ES (esai, dinilai manual oleh dosen)
-- opsi : array teks pilihan (PG/PGK), kosong untuk BS/IS/ES
-- kunci: PG = indeks (0,1,..), PGK = array indeks, BS = true/false, IS = "jawaban1;jawaban2",
--        ES = pedoman penilaian untuk dosen (teks, boleh kosong)
create table if not exists public.soal (
  id       bigint generated always as identity primary key,
  kuis_id  text not null references public.kuis(id) on delete cascade,
  no       integer not null,
  jenis    text not null constraint soal_jenis_check check (jenis in ('PG','PGK','BS','IS','ES')),
  teks     text not null,
  opsi     jsonb not null default '[]'::jsonb,
  kunci    jsonb not null,
  bobot    numeric not null default 1 check (bobot > 0),
  gambar   text,                                -- tautan gambar soal (Storage)
  pembahasan text not null default '',          -- tampil setelah kuis ditutup
  unique (kuis_id, no)
);

-- ---------- Sesi pengerjaan (timer di server) ----------
create table if not exists public.sesi (
  id       uuid primary key default gen_random_uuid(),
  kuis_id  text not null references public.kuis(id) on delete cascade,
  nim      text not null,
  nama     text not null,
  token    text not null,
  urutan   jsonb not null default '{}'::jsonb,
  mulai    timestamptz not null default now(),
  batas    timestamptz not null,
  selesai  timestamptz,
  pindah_tab     integer not null default 0,   -- berapa kali keluar halaman ujian
  tambahan_menit integer not null default 0,   -- waktu tambahan dari dosen
  terakhir       timestamptz,                  -- sinyal terakhir dari perangkat
  unique (kuis_id, nim)          -- satu NIM hanya sekali per kuis
);
-- satu nama (tanpa membedakan huruf besar/kecil) hanya sekali per kuis
create unique index if not exists sesi_kuis_nama_unik on public.sesi (kuis_id, lower(nama));

-- ---------- Jawaban & nilai ----------
create table if not exists public.log_jawaban (
  id            bigint generated always as identity primary key,
  kuis_id       text not null references public.kuis(id) on delete cascade,
  sesi_id       uuid references public.sesi(id) on delete set null,
  nim           text not null,
  nama          text not null,
  jawaban       jsonb not null default '{}'::jsonb,
  poin          numeric not null default 0,
  poin_maks     numeric not null default 0,
  skor          numeric not null default 0,
  benar         integer not null default 0,
  jumlah        integer not null default 0,
  detail        jsonb not null default '{}'::jsonb,
  koreksi       jsonb not null default '{}'::jsonb,  -- koreksi manual dosen per soal
  mulai         timestamptz,
  waktu_kirim   timestamptz not null default now(),
  durasi_detik  integer not null default 0,
  otomatis      boolean not null default false,
  pindah_tab    integer not null default 0,
  unique (kuis_id, nim)          -- satu NIM hanya sekali per kuis
);

-- ---------- Pengaturan ----------
create table if not exists public.config (
  kunci  text primary key,
  nilai  text not null default ''
);

insert into public.config (kunci, nilai)
values ('nama_dosen', 'Dr. Fadhlurrahman Armi, Lc., M.A.')
on conflict (kunci) do nothing;

-- ---------- Keamanan ----------
-- RLS aktif TANPA kebijakan: kunci anon / authenticated tidak bisa membaca
-- atau menulis apa pun. Semua akses hanya lewat Edge Function "api"
-- yang memakai service role (otomatis tersedia di server Supabase).
alter table public.kuis        enable row level security;
alter table public.soal        enable row level security;
alter table public.sesi        enable row level security;
alter table public.log_jawaban enable row level security;
alter table public.config      enable row level security;

revoke all on public.kuis, public.soal, public.sesi, public.log_jawaban, public.config
  from anon, authenticated;

-- Hak akses untuk Edge Function (service_role). Diperlukan pada project
-- baru yang tidak otomatis memberi hak akses pada tabel baru.
grant usage on schema public to service_role;
grant all on public.kuis, public.soal, public.sesi, public.log_jawaban, public.config to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------- Storage gambar soal ----------
-- Bucket publik tanpa kebijakan: gambar dibaca lewat tautannya, unggahan
-- hanya lewat Edge Function (service role).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gambar-soal', 'gambar-soal', true, 2097152,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;


-- =====================================================================
--  GANTI / BUAT PIN DOSEN
--  Ganti tulisan PIN-BARU-ANDA (di antara tanda kutip, baris bertanda <==)
--  dengan PIN Anda (minimal 4 karakter, huruf/angka), lalu Run.
--  PIN tidak peka huruf besar/kecil. Jika PIN masih PIN-BARU-ANDA, perintah
--  ini tidak mengubah apa pun. Perintah ini juga membuka kunci login
--  yang terkunci karena terlalu banyak salah PIN.
-- =====================================================================
with p(pin) as (
  values ('PIN-BARU-ANDA')                 -- <== ganti di sini saja
), sah as (
  select trim(pin) as pin from p
  where upper(trim(pin)) <> 'PIN-BARU-ANDA' and length(trim(pin)) >= 4
), buka_kunci as (
  delete from public.config
  where (kunci in ('pin_gagal', 'pin_kunci') or kunci like 'pin_gagal:%') and exists (select 1 from sah)
)
insert into public.config (kunci, nilai)
select 'pin_hash', encode(extensions.digest('stain:' || upper(pin), 'sha256'), 'hex') from sah
on conflict (kunci) do update set nilai = excluded.nilai;

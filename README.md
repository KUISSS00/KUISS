# Kuis Online — STAIN Teungku Dirundeng Meulaboh

Sistem kuis online untuk **Dr. Fadhlurrahman Armi, Lc., M.A.**
Tampilan di **GitHub Pages**, database dan server di **Supabase** (gratis).

```
index.html                      ← pintu masuk (?kuis=ID → mahasiswa, selain itu → dosen)
mahasiswa.html                  ← halaman mahasiswa
dosen.html                      ← panel dosen (tidak diindeks mesin pencari)
config.js                       ← ISI: SUPABASE_URL dan SUPABASE_ANON_KEY
gambar/                         ← logo.png, gedung-stain.jpg, tempat-belajar.jpg, kampus-hijau.jpg
supabase/skema.sql              ← pembuatan tabel + perintah ganti PIN
supabase/functions/api/index.ts ← kode server (Edge Function "api")
alat/ekstrak-gambar.html        ← alat bantu mengambil logo/foto asli dari Gambar.txt
pengujian/                      ← uji otomatis (tidak wajib diunggah)
```

> **Keamanan:** jangan pernah menaruh *service_role key* atau PIN di repo atau di `config.js`.
> Kunci *anon* aman ditaruh di `config.js` karena semua tabel dikunci (RLS tanpa kebijakan)
> dan hanya Edge Function yang boleh membaca/menulis database. Kunci jawaban tidak pernah
> dikirim ke mahasiswa; penilaian dilakukan di server.

---

## Pemasangan lewat tablet (cukup browser, tanpa laptop)

Siapkan: akun email, browser (Chrome/Safari). Gunakan mode **Situs desktop** di browser tablet
bila tombol di dashboard Supabase/GitHub terlihat terpotong.

### 1. Buat project Supabase
1. Buka **supabase.com** → **Start your project** → masuk (bisa dengan akun GitHub).
2. **New project** → isi nama (mis. `kuis-stain`), buat *Database Password* (simpan baik-baik),
   pilih Region **Southeast Asia (Singapore)** → **Create new project**. Tunggu ±2 menit.

### 2. Jalankan `skema.sql` dan buat PIN
1. Di menu kiri pilih **SQL Editor** → **New query**.
2. Buka file `supabase/skema.sql` dari repo/arsip ini, salin **seluruh** isinya, tempel ke editor.
3. Di bagian paling bawah, cari baris bertanda `<== ganti di sini saja` lalu ganti
   `PIN-BARU-ANDA` dengan PIN Anda (minimal 4 huruf/angka), misalnya `values ('Armi2026')`.
4. Tekan **Run**. Harus muncul *Success*.

> Jika PIN masih `PIN-BARU-ANDA`, perintah PIN tidak mengubah apa pun dan panel dosen akan
> menampilkan pesan "PIN dosen belum diatur".

### 3. Buat Edge Function `api`
1. Menu kiri **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nama fungsi: **`api`** (huruf kecil, persis).
3. Hapus contoh kode, lalu tempel **seluruh** isi `supabase/functions/api/index.ts`.
4. Tekan **Deploy function**. Tunggu sampai selesai.
5. **Verify JWT** boleh tetap aktif, karena halaman mengirim anon key (lihat catatan di langkah 4).

Tidak perlu mengisi secret apa pun: `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` sudah
tersedia otomatis di server Supabase.

### 4. Isi `config.js`
1. Di Supabase buka **Project Settings → API Keys** (atau **Data API**).
2. Salin **Project URL** (mis. `https://abcdefgh.supabase.co`).
3. Salin kunci **anon public** (diawali `eyJ…`; di project baru ada di tab **Legacy API Keys**).
4. Edit `config.js`:
   ```js
   var SUPABASE_URL = "https://abcdefgh.supabase.co";
   var SUPABASE_ANON_KEY = "eyJhbGciOi...";
   ```

> Jika Anda memakai **publishable key** baru (diawali `sb_publishable_…`), kunci itu bukan JWT.
> Dalam hal ini matikan **Verify JWT** pada fungsi `api` (Edge Functions → api → Details/Settings),
> karena keamanan tetap dijaga oleh RLS dan PIN di server.

### 5. Buat repo GitHub dan aktifkan Pages
1. Masuk **github.com** → tombol **+** → **New repository** → nama mis. `kuis-stain`,
   pilih **Public** → **Create repository**.
2. Klik **uploading an existing file** → pilih sekaligus `index.html`, `mahasiswa.html`,
   `dosen.html`, `config.js` (yang sudah diisi), dan `README.md` → **Commit changes**.
3. Buat folder `gambar`: **Add file → Create new file** → ketik nama `gambar/.keep` → **Commit changes**.
   Buka folder `gambar` itu → **Add file → Upload files** → pilih `logo.png`, `gedung-stain.jpg`,
   `tempat-belajar.jpg`, `kampus-hijau.jpg` → **Commit changes**.
   (Folder `supabase`, `alat`, `pengujian` boleh diunggah dengan cara yang sama; tidak wajib.)
4. **Settings → Pages** → *Source*: **Deploy from a branch** → Branch **main**, folder **/(root)** → **Save**.
5. Tunggu 1–2 menit. Alamat situs: `https://NAMA-AKUN.github.io/kuis-stain/`.

Alamat penting:
- Panel dosen: `https://NAMA-AKUN.github.io/kuis-stain/` (atau `…/dosen.html`)
- Halaman mahasiswa umum: `https://NAMA-AKUN.github.io/kuis-stain/?hal=mhs`
- Tautan per kuis didapat dari tombol **Bagikan** di panel dosen (dibentuk otomatis dari alamat
  halaman, jadi tetap benar di GitHub Pages).

### 6. Menguji, mengganti PIN, dan memperbarui tampilan

**Menguji (5 menit):**
1. Buka panel dosen → masukkan PIN → menu **Kuis → ＋ Kuis Baru** → isi 1–2 soal →
   centang **Kuis dibuka** → **Simpan Kuis**.
2. Di jendela **Bagikan**, tekan **Buka tautan** → isi nama dan NIM percobaan → kerjakan → kirim.
3. Kembali ke panel dosen → **Hasil**: nilai percobaan muncul. Tekan **Reset** untuk menghapusnya.

**Mengganti PIN:**
- Dari panel dosen: **Pengaturan → Ganti PIN**.
- Lupa PIN / login terkunci 15 menit: buka **SQL Editor** Supabase, jalankan lagi bagian
  **GANTI / BUAT PIN DOSEN** (paling bawah `skema.sql`) dengan PIN baru. Perintah ini juga
  membuka kunci login.

**Memperbarui tampilan:** buka file di GitHub (mis. `mahasiswa.html`) → ikon pensil (**Edit**) →
ubah → **Commit changes**. GitHub Pages memperbarui situs dalam 1–2 menit (muat ulang halaman;
bila belum berubah, tunggu sebentar karena cache browser).

**Memperbarui server:** Supabase → **Edge Functions → api → Code** → tempel kode baru → **Deploy**.

**Mengganti logo/foto:** file di folder `gambar/` saat ini adalah **gambar pengganti**. Buka
`alat/ekstrak-gambar.html` (di situs Anda: `…/alat/ekstrak-gambar.html`), pilih file lama
`Gambar.txt`, beri nama tiap gambar, unduh, lalu unggah ke folder `gambar/` di GitHub dengan
nama yang sama (`logo.png`, `gedung-stain.jpg`, `tempat-belajar.jpg`, `kampus-hijau.jpg`).

---

## Fitur

**Mahasiswa:** nama + NIM (tanpa kode pribadi), pilih kuis atau buka lewat tautan `?kuis=ID`,
timer di server (toleransi kirim 90 detik), jawaban tersimpan otomatis di perangkat dan terkirim
otomatis saat waktu habis, sesi dapat dilanjutkan setelah halaman tertutup (nama/NIM sama),
pilihan PG/PGK diacak, skor dengan cincin animasi, latar foto kampus samar saat mengerjakan.
Satu NIM hanya sekali per kuis (dijaga constraint unik di database).

**Jenis soal:** PG (pilihan ganda), PGK (kunci ganda, nilai penuh bila semua tepat), BS
(benar/salah), IS (isian singkat; jawaban diterima dipisah `;`, tidak peka huruf besar/kecil
dan titik akhir). Bobot per soal.

**Dosen:** login PIN (tampil/sembunyi; jeda 1,5 detik bila salah, terkunci 15 menit setelah 10 kali
salah), Beranda, Pantau (auto-refresh 15 detik), Kuis (editor visual, tempel format Aiken, pratinjau,
draf otomatis, salin, buka/tutup, jadwal buka/tutup, hapus, Bagikan: tautan + WhatsApp + unduh file
HTML undangan), Hasil (per kuis, cari/urutkan, reset mahasiswa, CSV), analisis butir soal (tingkat
kesukaran, daya beda, sebaran jawaban), Rekap (pilih kuis, bobot per kuis, opsi "tidak ikut dihitung
nol", poin per kuis, nilai akhir, CSV aman dari formula injection, lembar nilai siap cetak),
Pengaturan (nama dosen, ganti PIN). Jika kuis sudah ada pesertanya, teks/kunci/bobot boleh
diperbaiki dan nilai dihitung ulang otomatis; jumlah, urutan, dan jenis soal dikunci.

### Format Aiken (tempel banyak soal)
```
Siapa penyusun kitab Al-Muwaththa'?
A. Imam Syafi'i
B. Imam Malik
C. Imam Ahmad
ANSWER: B

Yang termasuk Kutubus Sittah:
A. Shahih Bukhari
B. Sunan Abu Dawud
C. Al-Umm
ANSWER: A, B
BOBOT: 2

Hadis mutawatir bersifat qath'i al-wurud.
ANSWER: BENAR

Ilmu tentang sanad dan matan disebut ilmu …
ANSWER: Mustalah Hadis; Musthalah al-Hadits
```

---

## Catatan teknis

- API: `POST {SUPABASE_URL}/functions/v1/api` dengan body `{fn, args}`; respons `{ok: …}` atau
  `{err: "pesan"}` (HTTP 200). Fungsi: `info`, `mulai`, `kirim`, `dosen(pin, aksi, data)`.
  Aksi dosen: `data, simpanKuis, soal, status, hapusKuis, hasil, analisis, pantau, reset, rekap, pengaturan`.
- PIN disimpan sebagai `sha256('stain:' + PIN huruf besar)` di tabel `config`.
- Semua query daftar memakai paginasi 1000 baris (batas bawaan Supabase).
- Waktu buka/tutup disimpan `timestamptz`; browser mengirim ISO lengkap dengan zona waktu.
- Penguncian PIN berlaku untuk satu akun dosen: orang lain yang menebak PIN 10 kali juga dapat
  mengunci login 15 menit. Buka kunci kapan saja dengan perintah PIN di SQL Editor.

### Pengujian otomatis (opsional, butuh komputer dengan Node.js 20+)
```bash
cd pengujian && npm install && npx playwright install chromium
node server.mjs &          # server uji + database tiruan di http://localhost:8787
node uji-api.mjs           # 36 uji API (paginasi, race condition, kunci PIN, kebocoran kunci)
node uji-e2e.mjs           # 65 uji Playwright: dosen + mahasiswa laptop & HP
```
Uji terhadap Supabase asli: `BASE_SUPABASE=https://xxx.supabase.co ANON=eyJ... PIN=... node uji-supabase.mjs`
(membuat kuis uji lalu menghapusnya kembali).

# Kuis Online — STAIN Teungku Dirundeng Meulaboh

Sistem kuis online untuk **Dr. Fadhlurrahman Armi, Lc., M.A.**
Tampilan di **GitHub Pages**, database dan server di **Supabase** (gratis).

```
index.html                      ← pintu masuk (?kuis=ID → mahasiswa, selain itu → dosen)
mahasiswa.html                  ← halaman mahasiswa
dosen.html                      ← panel dosen (tidak diindeks mesin pencari)
config.js                       ← ISI: SUPABASE_URL dan SUPABASE_ANON_KEY
gambar/                         ← logo.png, gedung-stain.jpg, tempat-belajar.jpg, kampus-hijau.jpg
supabase/skema.sql              ← pembuatan tabel + perintah ganti PIN (instalasi baru)
supabase/migrasi-02.sql         ← pembaruan database lama (tampil nilai + koreksi manual)
font/                           ← huruf Plus Jakarta Sans (disimpan sendiri, tanpa Google Fonts)
.github/workflows/              ← pengingat otomatis agar project Supabase tidak tertidur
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

### Pembaruan versi 2 (WAJIB bila database dibuat sebelum versi ini)
Lakukan **berurutan**:
1. Supabase → **SQL Editor** → **New query** → tempel seluruh isi `supabase/migrasi-02.sql` → **Run**.
   Aman dijalankan berkali-kali. (Instalasi baru tidak perlu: sudah termasuk di `skema.sql`.)
2. Supabase → **Edge Functions → api → Code** → hapus semua → tempel isi terbaru
   `supabase/functions/api/index.ts` → **Deploy**.
3. Buka panel dosen dan login ulang dengan PIN (login lama otomatis berakhir).

Bila langkah 1 terlewat, panel dosen menampilkan pesan *"Database perlu diperbarui…"* saat
menyimpan kuis atau mengoreksi jawaban; halaman mahasiswa tetap berjalan.

### Pembaruan versi 3 (WAJIB, setelah versi 2)
Versi 3 menambah soal esai, gambar di soal, catatan pindah tab, waktu tambahan, dan pembahasan.
Lakukan **berurutan**:
1. Bila `migrasi-02.sql` belum pernah dijalankan, jalankan dulu (lihat di atas).
2. Supabase → **SQL Editor** → **New query** → tempel seluruh isi `supabase/migrasi-03.sql` →
   **Run**. Aman dijalankan berkali-kali. Skrip ini juga membuat tempat penyimpanan gambar
   (*Storage bucket* `gambar-soal`, publik untuk dibaca, tanpa izin unggah dari luar; unggah hanya
   lewat server).
3. Supabase → **Edge Functions → api → Code** → hapus semua → tempel isi terbaru
   `supabase/functions/api/index.ts` → **Deploy**.
4. Login ulang di panel dosen.

**Sulit membuka/menyalin `index.ts` dari tablet?** Buka `…/alat/salin-kode.html` di situs Anda
(misalnya `https://NAMA-AKUN.github.io/NAMA-REPO/alat/salin-kode.html`). Halaman itu punya tombol
**Salin SQL** dan **Salin kode server** sehingga tidak perlu memilih teks panjang secara manual.

Bila langkah 2 terlewat, kuis lama tetap jalan, tetapi menyimpan soal esai/gambar menampilkan
pesan *"Database perlu diperbarui…"*.

### Supabase gratis bisa "tertidur"
Project Supabase gratis **dijeda otomatis bila sekitar 7 hari tidak dipakai** (misalnya libur
semester). Tanda-tandanya: halaman tidak bisa terhubung ke server.
- **Menyalakan kembali:** buka dashboard Supabase → pilih project → tekan **Restore / Resume
  project** → tunggu beberapa menit. Data tidak hilang.
- **Pencegahan otomatis:** repo ini berisi `.github/workflows/jaga-supabase.yml` yang memanggil
  server setiap 3 hari. Pastikan tab **Actions** di repo GitHub aktif (bila diminta, tekan
  **I understand my workflows, go ahead and enable them**). Catatan: GitHub menghentikan jadwal
  ini bila repo tidak ada perubahan selama 60 hari; tekan **Enable workflow** di tab Actions
  untuk menyalakannya lagi.

### Cadangan data
Panel dosen → **Pengaturan → Unduh cadangan (JSON)** menyimpan semua kuis, soal, dan nilai dalam
satu file. Simpan berkala di laptop / Google Drive. **Impor kuis dari cadangan** menambahkan kuis
(dan soalnya) sebagai kuis baru yang masih tertutup — cocok untuk memakai ulang soal di semester
berikutnya. Nilai di file cadangan disimpan sebagai arsip dan tidak diimpor.

**Mengganti logo/foto:** cukup unggah file baru ke folder `gambar/` dengan nama yang sama. Bila
gambar asli hanya ada di file lama `Gambar.txt`, buka
`alat/ekstrak-gambar.html` (di situs Anda: `…/alat/ekstrak-gambar.html`), pilih file lama
`Gambar.txt`, beri nama tiap gambar, unduh, lalu unggah ke folder `gambar/` di GitHub dengan
nama yang sama (`logo.png`, `gedung-stain.jpg`, `tempat-belajar.jpg`, `kampus-hijau.jpg`).

---

## Fitur

**Mahasiswa:** nama + NIM (tanpa kode pribadi), pilih kuis atau buka lewat tautan `?kuis=ID`,
timer di server (toleransi kirim 90 detik), jawaban tersimpan otomatis di perangkat dan terkirim
otomatis saat waktu habis, sesi dapat dilanjutkan setelah halaman tertutup (nama/NIM sama),
pilihan PG/PGK diacak, latar foto kampus samar saat mengerjakan.
Sebelum mengirim, nomor soal yang belum dijawab ditampilkan dan bisa diketuk. Teks Arab otomatis
ditampilkan kanan-ke-kiri dengan huruf Arab yang jelas. **Mahasiswa tidak pernah melihat
nilainya**: setelah mengirim hanya muncul "Jawaban Anda telah terkirim" (server tidak mengirim skor,
jumlah benar, maupun poin). Nilai hanya terlihat di panel dosen. Setelah kuis ditutup, mahasiswa
dapat membuka tautan lagi (nama + NIM sama) untuk membaca pembahasan.
Satu NIM hanya sekali per kuis, dan **satu nama juga hanya sekali per kuis** (tanpa membedakan huruf
besar/kecil dan spasi ganda; NIM pemakai nama itu tidak disebutkan). Keduanya dijaga di server dan
oleh indeks unik di database (`migrasi-03.sql`).

**Jenis soal:** PG (pilihan ganda), PGK (kunci ganda, nilai penuh bila semua tepat), BS
(benar/salah), IS (isian singkat; jawaban diterima dipisah `;`, tidak peka huruf besar/kecil
dan titik akhir), ES (esai; dinilai manual oleh dosen di layar rincian jawaban, 0 sampai bobot
soal; selama belum dinilai, nilainya di panel dosen ditandai "sementara"). Bobot per soal. Setiap soal
boleh diberi **gambar** (diagram, kaligrafi, tabel; PNG/JPG/WebP/GIF, otomatis diperkecil) dan
**pembahasan** yang tampil untuk mahasiswa setelah kuis ditutup (tanpa kunci jawaban).

**Versi 3:** mode HP satu soal per layar (Sebelumnya/Berikutnya, peta nomor, geser kiri/kanan);
catatan berapa kali mahasiswa meninggalkan halaman ujian (tampil di Pantau, Hasil, dan rincian
jawaban; catatan ini dari browser sehingga bisa diakali, gunakan sebagai petunjuk, bukan bukti);
status koneksi mahasiswa; tombol **Waktu** di Pantau/Hasil untuk menambah waktu per mahasiswa;
Beranda dosen padat (sedang mengerjakan, sebaran nilai A–E, "perlu perhatian"); menu dosen di
sidebar (di HP menjadi laci lewat tombol ☰).

**Panduan interaktif (tur):** tanpa menu tambahan. Saat sebuah halaman dibuka pertama kali di
suatu perangkat, bagian-bagian layar disorot satu per satu dengan kotak penjelasan (Lewati /
Kembali / Lanjut; tombol panah dan Esc juga bisa). Dosen punya tur untuk Beranda + sidebar, Kuis,
editor soal, Pantau, Hasil, rincian jawaban, analisis butir, Rekap, dan Pengaturan. Tur bisa
diulang lewat tombol **Panduan** (ikon buku) di bilah atas. Mahasiswa mendapat tur halaman awal
dan tur singkat saat mulai ujian (tombol buku di samping timer untuk mengulang). Kode tur ada di
`tur.js`.

**Dosen:** login PIN (tampil/sembunyi; jeda 1,5 detik bila salah; 10 kali salah dari satu jaringan
mengunci jaringan itu 15 menit, sedangkan perangkat yang pernah login tidak ikut terkunci; setelah
login dipakai token sesi 12 jam sehingga PIN tidak disimpan di browser), Beranda, Pantau (auto-refresh 15 detik), Kuis (editor visual, tempel format Aiken, pratinjau,
draf otomatis, salin, buka/tutup, jadwal buka/tutup, hapus, Bagikan: tautan + WhatsApp + unduh file
HTML undangan), Hasil (per kuis, cari/urutkan, reset mahasiswa, CSV), analisis butir soal (tingkat
kesukaran, daya beda, sebaran jawaban), Rekap (pilih kuis, bobot per kuis, opsi "tidak ikut dihitung
nol", poin per kuis, nilai akhir, CSV aman dari formula injection, lembar nilai siap cetak),
rincian
jawaban tiap mahasiswa beserta kunci, koreksi manual per soal ("anggap benar/salah") dan "terima
jawaban isian ini untuk semua" (kunci ditambah, semua dinilai ulang), Pengaturan (nama dosen,
ganti PIN, cadangan & impor). Jika kuis sudah ada pesertanya, teks/kunci/bobot boleh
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
  `{err: "pesan"}` (HTTP 200). Fungsi: `info`, `mulai`, `kirim`, `nilaiSaya`, `masuk(pin, perangkat)`,
  `dosen(token | pin, aksi, data)`. Aksi dosen: `data, simpanKuis, soal, status, hapusKuis, hasil,
  analisis, pantau, reset, rekap, pengaturan, jawaban, koreksi, tambahKunci, cadangan,
  unggahGambar, tambahWaktu`. Fungsi mahasiswa `lapor` (setiap 30 detik) mencatat sinyal koneksi
  dan jumlah pindah tab serta mengambil batas waktu terbaru.
- PIN disimpan sebagai `sha256('stain:' + PIN huruf besar)` di tabel `config`. Token sesi dan
  tanda perangkat ditandatangani HMAC dengan kunci turunan hash PIN (tanpa tabel tambahan), jadi
  **mengganti PIN otomatis mengakhiri semua login** di perangkat lain.
- Semua query daftar memakai paginasi 1000 baris (batas bawaan Supabase).
- Waktu buka/tutup disimpan `timestamptz`; browser mengirim ISO lengkap dengan zona waktu.
- Penguncian PIN dicatat per alamat IP (`config` kunci `pin_gagal:…`). Buka semua kunci kapan saja
  dengan perintah PIN di SQL Editor. Gunakan PIN minimal 6 karakter campuran huruf dan angka.

### Pengujian otomatis (opsional, butuh komputer dengan Node.js 20+)
```bash
cd pengujian && npm install && npx playwright install chromium
node server.mjs &          # server uji + database tiruan di http://localhost:8787
node uji-api.mjs           # 55 uji API (paginasi, race condition, token & kunci PIN, koreksi, esai, gambar, waktu tambahan)
node uji-e2e.mjs           # uji Playwright: dosen + mahasiswa laptop & HP, termasuk tur panduan
```
Uji terhadap Supabase asli: `BASE_SUPABASE=https://xxx.supabase.co ANON=eyJ... PIN=... node uji-supabase.mjs`
(membuat kuis uji lalu menghapusnya kembali).

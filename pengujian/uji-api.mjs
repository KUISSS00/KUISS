// Uji tingkat API: semua fungsi Edge Function terhadap database tiruan.
import assert from "node:assert/strict";
const BASE = process.env.BASE || "http://localhost:8787";
const ANON = "uji-anon-key";
const PIN = "Rahasia123";

async function api(fn, args, ip) {
  const r = await fetch(BASE + "/functions/v1/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON, Authorization: "Bearer " + ANON, ...(ip ? { "x-forwarded-for": ip } : {}) },
    body: JSON.stringify({ fn, args }),
  });
  assert.equal(r.status, 200);
  return r.json();
}
const ok = async (fn, args) => { const j = await api(fn, args); if (j.err) throw new Error(`${fn}/${args?.aksi ?? ""}: ${j.err}`); return j.ok; };
const dosen = (aksi, data) => ok("dosen", { pin: PIN, aksi, data });
const uji = (b) => fetch(BASE + "/__uji/" + b).then((r) => r.json());
/** Nilai tersimpan di server (mahasiswa tidak pernah menerimanya). */
const logDari = async (kuis, nim) => (await uji("data")).log_jawaban.find((l) => l.kuis_id === kuis && l.nim === nim);
const tanpaNilai = (h) => h.tampil === false && !("skor" in h) && !("benar" in h) && !("poin" in h) && !("esai_menunggu" in h);
let n = 0;
const lulus = (m) => console.log(`  ✓ ${++n}. ${m}`);

await uji("awal");

// tanpa anon key → 401 (Verify JWT)
{ const r = await fetch(BASE + "/functions/v1/api", { method: "POST", body: "{}" }); assert.equal(r.status, 401); lulus("Verify JWT: tanpa anon key ditolak"); }

// PIN
{ const j = await api("dosen", { pin: "salah", aksi: "data" }); assert.match(j.err, /PIN salah/); lulus("PIN salah ditolak dengan pesan"); }
{ const d = await dosen("data"); assert.equal(d.nama_dosen, "Dr. Fadhlurrahman Armi, Lc., M.A."); lulus("PIN benar (huruf kecil pun) → data"); }
{ const d = await ok("dosen", { pin: " rahasia123 ", aksi: "data" }); assert.ok(d); lulus("PIN tidak peka huruf besar/kecil"); }

// Buat kuis 4 jenis
const soal = [
  { jenis: "PG", teks: "Ibukota Aceh?", opsi: ["Medan", "Banda Aceh", "Padang", "Meulaboh"], kunci: 1, bobot: 2 },
  { jenis: "PGK", teks: "Yang termasuk rukun Islam?", opsi: ["Syahadat", "Shalat", "Tidur", "Zakat"], kunci: [0, 1, 3], bobot: 3 },
  { jenis: "BS", teks: "Meulaboh di Aceh Barat.", opsi: [], kunci: true, bobot: 1 },
  { jenis: "IS", teks: "Kitab suci umat Islam?", opsi: [], kunci: "Al-Quran; Alquran; Al Qur'an", bobot: 4 },
];
const { id: K } = await dosen("simpanKuis", { judul: "Kuis Uji", deskripsi: "d", durasi_menit: 10, aktif: true, soal });
assert.match(K, /^[A-Z0-9]{6}$/);
lulus("simpanKuis membuat kuis baru " + K);

{ const e = await api("dosen", { pin: PIN, aksi: "simpanKuis", data: { judul: "x", durasi_menit: 10, soal: [{ jenis: "PG", teks: "a", opsi: ["a", ""], kunci: 0 }] } }); assert.match(e.err, /pilihan B masih kosong/); lulus("validasi soal memberi pesan jelas"); }

// info
{ const i = await ok("info", {}); assert.equal(i.kuis.length, 1); assert.equal(i.kuis[0].jumlah_soal, 4); lulus("info daftar kuis terbuka"); }
{ const i = await ok("info", { kuis: K.toLowerCase() }); assert.equal(i.kuis[0].id, K); lulus("info ?kuis= (tidak peka huruf)"); }

// mulai
const m = await ok("mulai", { kuis: K, nama: "Ali Akbar", nim: "2301001" });
assert.equal(m.soal.length, 4); assert.ok(m.token); assert.ok(m.sisa_detik > 590);
lulus("mulai → 4 soal, token, sisa ~600 dtk");
// race condition: 5 mulai paralel NIM sama
{ const rs = await Promise.all([1, 2, 3, 4, 5].map(() => api("mulai", { kuis: K, nama: "Budi", nim: "2301002" })));
  const d = await uji("data"); assert.equal(d.sesi.filter((s) => s.nim === "2301002").length, 1);
  assert.ok(rs.every((r) => r.ok && r.ok.sesi === rs[0].ok.sesi)); lulus("5 mulai paralel NIM sama → 1 sesi (constraint)"); }
// orang lain dengan NIM sama
{ const e = await api("mulai", { kuis: K, nama: "Orang Lain", nim: "2301001" }); assert.match(e.err, /sedang dipakai/); lulus("NIM sama nama beda ditolak"); }
{ const e = await api("mulai", { kuis: K, nama: "  ALI   akbar ", nim: "2309999" });
  assert.match(e.err, /Nama "ALI akbar" sudah dipakai/); assert.ok(!e.err.includes("2301001"), "NIM orang lain tidak boleh disebut");
  assert.equal((await uji("data")).sesi.filter((s) => s.kuis_id === K && s.nim === "2309999").length, 0);
  lulus("nama sama (beda huruf besar/spasi) dengan NIM lain ditolak, NIM pemilik tidak dibocorkan"); }
{ const r = await ok("mulai", { kuis: K, nama: "ali  akbar", nim: "2301001" }); assert.equal(r.sesi, m.sesi); assert.ok(r.lanjut); lulus("lanjut sesi dengan nama sama"); }

// kirim jawaban benar semua
const id = Object.fromEntries(m.soal.map((s) => [s.jenis, s.id]));
const h = await ok("kirim", { sesi: m.sesi, token: m.token, jawaban: { [id.PG]: 1, [id.PGK]: [3, 0, 1], [id.BS]: true, [id.IS]: "  alquran. " } });
assert.ok(tanpaNilai(h), "nilai tidak boleh dikirim ke mahasiswa");
{ const l = await logDari(K, "2301001"); assert.equal(Number(l.skor), 100); assert.equal(l.benar, 4); assert.equal(Number(l.poin), 10); }
lulus("kirim: penilaian 4 jenis + bobot benar (100), respons mahasiswa tanpa nilai");
{ const h2 = await ok("kirim", { sesi: m.sesi, token: m.token, jawaban: {} }); assert.ok(tanpaNilai(h2)); assert.ok(h2.sudah_ada); lulus("kirim ganda idempoten"); }
{ const e = await api("mulai", { kuis: K, nama: "Ali Akbar", nim: "2301001" }); assert.match(e.err, /sudah mengerjakan/); lulus("NIM yang sudah mengerjakan ditolak"); }
{ const e = await api("kirim", { sesi: m.sesi, token: "salah", jawaban: {} }); assert.match(e.err, /tidak valid/); lulus("token salah ditolak"); }

// Budi: jawaban sebagian salah, kirim paralel (race)
const b = await ok("mulai", { kuis: K, nama: "Budi", nim: "2301002" });
const idb = Object.fromEntries(b.soal.map((s) => [s.jenis, s.id]));
{ const rs = await Promise.all([1, 2, 3].map(() => ok("kirim", { sesi: b.sesi, token: b.token, jawaban: { [idb.PG]: 0, [idb.PGK]: [0, 1], [idb.BS]: true, [idb.IS]: "Injil" } })));
  assert.ok(rs.every(tanpaNilai)); assert.equal(Number((await logDari(K, "2301002")).skor), 10); const d = await uji("data"); assert.equal(d.log_jawaban.filter((l) => l.nim === "2301002").length, 1);
  lulus("3 kirim paralel → 1 log, skor 10 (BS saja)"); }

// Citra: waktu habis → lewat toleransi ditolak; dalam toleransi diterima
const c = await ok("mulai", { kuis: K, nama: "Citra", nim: "2301003" });
await fetch(BASE + "/__uji/geser?nim=2301003&detik=-60");
{ const r = await ok("kirim", { sesi: c.sesi, token: c.token, jawaban: {}, otomatis: true }); assert.ok(tanpaNilai(r)); assert.equal(Number((await logDari(K, "2301003")).skor), 0); lulus("kirim 60 dtk setelah batas (toleransi 90) diterima"); }
const dd = await ok("mulai", { kuis: K, nama: "Dedi", nim: "2301004" });
await fetch(BASE + "/__uji/geser?nim=2301004&detik=-120");
{ const e = await api("kirim", { sesi: dd.sesi, token: dd.token, jawaban: {} }); assert.match(e.err, /sudah lewat/); lulus("kirim 120 dtk setelah batas ditolak"); }
{ const e = await api("mulai", { kuis: K, nama: "Dedi", nim: "2301004" }); assert.match(e.err, /sudah habis/); lulus("mulai ulang setelah waktu habis ditolak"); }

// pantau
{ const p = await dosen("pantau"); assert.equal(p.mengerjakan.length, 1); assert.equal(p.mengerjakan[0].status, "habis"); assert.equal(p.selesai.length, 3); lulus("pantau: sesi aktif + baru selesai"); }
// hasil & analisis
{ const r = await dosen("hasil", { id: K }); assert.equal(r.peserta.length, 3); assert.equal(r.statistik.maks, 100); assert.equal(r.belum_kirim.length, 1); lulus("hasil per kuis"); }
{ const a = await dosen("analisis", { id: K }); assert.equal(a.n, 3); const pg = a.soal[0]; assert.equal(pg.benar, 1); assert.equal(pg.sebaran[1].jumlah, 1); assert.ok(pg.sebaran[1].kunci); lulus("analisis butir (p, D, sebaran)"); }

// ubah kunci setelah ada peserta → nilai ulang; struktur terkunci
const ds = await dosen("soal", { id: K });
assert.ok(ds.terkunci);
{ const s2 = ds.soal.map((s) => ({ ...s })); s2.push({ jenis: "BS", teks: "x", kunci: true });
  const e = await api("dosen", { pin: PIN, aksi: "simpanKuis", data: { ...ds.kuis, soal: s2 } }); assert.match(e.err, /tidak boleh diubah/); lulus("tambah soal saat ada peserta ditolak"); }
{ const s2 = ds.soal.map((s) => ({ ...s })); s2[0].jenis = "PGK"; s2[0].kunci = [1];
  const e = await api("dosen", { pin: PIN, aksi: "simpanKuis", data: { ...ds.kuis, soal: s2 } }); assert.match(e.err, /tidak boleh diubah/); lulus("ubah jenis saat ada peserta ditolak"); }
{ const s2 = ds.soal.map((s) => ({ ...s })); s2[0].kunci = 0; s2[3].kunci = "Injil; Alquran"; s2[3].bobot = 1;
  const r = await dosen("simpanKuis", { ...ds.kuis, soal: s2 }); assert.equal(r.dinilai_ulang, 3);
  const hs = await dosen("hasil", { id: K }); const budi = hs.peserta.find((p) => p.nim === "2301002"); const ali = hs.peserta.find((p) => p.nim === "2301001");
  // bobot: PG2 PGK3 BS1 IS1 = 7. Budi: PG benar(0) + BS + IS(Injil) = 4/7. Ali: PGK+BS+IS = 5/7
  assert.equal(budi.skor, 57.14); assert.equal(ali.skor, 71.43); lulus("ubah kunci/bobot → nilai dihitung ulang (Budi 57.14, Ali 71.43)"); }

// status, reset
{ await dosen("status", { id: K, aktif: false }); const e = await api("mulai", { kuis: K, nama: "Eka", nim: "2301005" }); assert.match(e.err, /ditutup/); lulus("kuis ditutup → tidak bisa mulai"); await dosen("status", { id: K, aktif: true }); }
{ await dosen("reset", { id: K, nim: "2301004" }); const r = await ok("mulai", { kuis: K, nama: "Dedi", nim: "2301004" }); assert.ok(!r.lanjut); lulus("reset mahasiswa → bisa mulai lagi"); }
// satu nama hanya sekali per kuis: setelah mengirim, permintaan bersamaan, kuis lain, dan setelah reset
{ const { id: KR } = await dosen("simpanKuis", { judul: "Nama kembar", durasi_menit: 5, aktif: true, soal: [soal[2]] });
  const a = await ok("mulai", { kuis: KR, nama: "Zahra Aulia", nim: "2308001" });
  await ok("kirim", { sesi: a.sesi, token: a.token, jawaban: {} });
  const e1 = await api("mulai", { kuis: KR, nama: "zahra aulia", nim: "2308002" }); assert.match(e1.err, /sudah dipakai/);
  const rs = await Promise.all(["2308011", "2308012", "2308013", "2308014"].map((nim) => api("mulai", { kuis: KR, nama: "Rina Kembar", nim })));
  assert.equal(rs.filter((r) => r.ok).length, 1, "tepat satu yang boleh mulai"); assert.ok(rs.filter((r) => r.err).every((r) => /nama|sedang dipakai/i.test(r.err)));
  const pemenang = ["2308011", "2308012", "2308013", "2308014"][rs.findIndex((r) => r.ok)];
  const lain = await ok("mulai", { kuis: K, nama: "Zahra Aulia", nim: "2308002" }); assert.ok(lain.sesi);
  await dosen("reset", { id: KR, nim: "2308001" });
  const b2 = await ok("mulai", { kuis: KR, nama: "Zahra Aulia", nim: "2308002" }); assert.ok(b2.sesi);
  const ulang = await ok("mulai", { kuis: KR, nama: "RINA KEMBAR", nim: pemenang }); assert.ok(ulang.lanjut);
  await dosen("reset", { id: K, nim: "2308002" }); await dosen("hapusKuis", { id: KR });
  lulus("satu nama hanya sekali per kuis (juga setelah mengirim & 4 permintaan bersamaan); kuis lain & setelah reset boleh; lanjut sesi sendiri tetap bisa"); }

// jadwal buka/tutup
{ const besok = new Date(Date.now() + 86400e3).toISOString();
  const { id: K2 } = await dosen("simpanKuis", { judul: "Terjadwal", durasi_menit: 5, aktif: true, buka: besok, soal: [soal[2]] });
  const e = await api("mulai", { kuis: K2, nama: "Eka", nim: "2301005" }); assert.match(e.err, /belum dibuka/);
  const i = await ok("info", {}); assert.equal(i.kuis.find((k) => k.id === K2).status, "belum"); lulus("kuis terjadwal belum dibuka"); }
{ const tutup = new Date(Date.now() + 120e3).toISOString();
  const { id: K3 } = await dosen("simpanKuis", { judul: "Tutup cepat", durasi_menit: 60, aktif: true, tutup, soal: [soal[2]] });
  const r = await ok("mulai", { kuis: K3, nama: "Eka", nim: "2301005" }); assert.ok(r.sisa_detik <= 120); lulus("batas sesi tidak melewati waktu tutup"); }

// paginasi > 1000 baris
const { id: KP } = await dosen("simpanKuis", { judul: "Paginasi", durasi_menit: 5, aktif: true, soal: [soal[2]] });
await fetch(`${BASE}/__uji/isi?n=2500&kuis=${KP}`);
{ const r = await dosen("hasil", { id: KP }); assert.equal(r.peserta.length, 2500); const rk = await dosen("rekap"); assert.equal(rk.nilai.filter((x) => x.kuis_id === KP).length, 2500);
  const d = await dosen("data"); assert.equal(d.kuis.find((k) => k.id === KP).peserta, 2500);
  const st = await uji("statistik"); assert.ok(st.maksBaris <= 1000); lulus("paginasi: 2500 baris terbaca lengkap (maks 1000/query)"); }
{ const r = await dosen("analisis", { id: KP }); assert.equal(r.n, 2500); lulus("analisis dengan 2500 peserta"); }
await dosen("hapusKuis", { id: KP });
{ const d = await uji("data"); assert.equal(d.log_jawaban.filter((l) => l.kuis_id === KP).length, 0); assert.equal(d.sesi.filter((l) => l.kuis_id === KP).length, 0); lulus("hapus kuis → cascade"); }

// pengaturan
{ const r = await dosen("pengaturan", { nama_dosen: "Dr. Fadhlurrahman Armi, Lc., M.A." }); assert.ok(r.nama_dosen); }
{ await dosen("pengaturan", { pin_baru: "baru99" }); const e = await api("dosen", { pin: PIN, aksi: "data" }); assert.match(e.err, /PIN salah/);
  await ok("dosen", { pin: "BARU99", aksi: "pengaturan", data: { pin_baru: PIN } }); lulus("ganti PIN lewat pengaturan"); }

// login token & perangkat tepercaya
let SESI, PERANGKAT;
{ const r = await ok("masuk", { pin: PIN }); assert.match(r.token, /^sesi\./); assert.match(r.perangkat, /^prkt\./); assert.ok(r.data.kuis);
  SESI = r.token; PERANGKAT = r.perangkat;
  const d = await ok("dosen", { token: SESI, aksi: "data" }); assert.ok(d.kuis);
  const e = await api("dosen", { token: SESI.slice(0, -2) + "00", aksi: "data" }); assert.match(e.err, /Sesi login sudah berakhir/);
  const e2 = await api("dosen", { token: "sesi.1.abc.def", aksi: "data" }); assert.match(e2.err, /Sesi login/);
  const r2 = await ok("masuk", { pin: PIN, perangkat: PERANGKAT }); assert.equal(r2.perangkat, PERANGKAT);
  lulus("masuk → token sesi + perangkat; token palsu ditolak"); }

// rincian jawaban & koreksi manual
{ const j = await dosen("jawaban", { id: K, nim: "2301002" }); assert.equal(j.mahasiswa.skor, 57.14); assert.equal(j.soal.length, 4); assert.ok(j.bisa_koreksi);
  const pgk = j.soal.find((s) => s.jenis === "PGK"); assert.deepEqual(pgk.jawaban, [0, 1]); assert.equal(pgk.benar, false); assert.deepEqual(pgk.kunci, [0, 1, 3]);
  const k1 = await dosen("koreksi", { id: K, nim: "2301002", soal_id: pgk.id, nilai: true }); assert.equal(k1.mahasiswa.skor, 100); assert.equal(k1.soal.find((s) => s.id === pgk.id).koreksi, true);
  const hs = await dosen("hasil", { id: K }); assert.equal(hs.peserta.find((p) => p.nim === "2301002").skor, 100);
  const a = await dosen("analisis", { id: K }); assert.equal(a.soal[1].benar, 2);
  const k2 = await dosen("koreksi", { id: K, nim: "2301002", soal_id: pgk.id, nilai: null }); assert.equal(k2.mahasiswa.skor, 57.14);
  lulus("rincian jawaban + koreksi manual (57,14 → 100 → kembali 57,14)"); }
{ await dosen("koreksi", { id: K, nim: "2301002", soal_id: (await dosen("jawaban", { id: K, nim: "2301002" })).soal[1].id, nilai: true });
  const ds2 = await dosen("soal", { id: K }); const r = await dosen("simpanKuis", { ...ds2.kuis, soal: ds2.soal });
  assert.equal(r.dinilai_ulang, 3); const j = await dosen("jawaban", { id: K, nim: "2301002" }); assert.equal(j.mahasiswa.skor, 100);
  await dosen("koreksi", { id: K, nim: "2301002", soal_id: j.soal[1].id, nilai: null }); lulus("koreksi tetap berlaku saat kuis dinilai ulang"); }
{ const { id: KT } = await dosen("simpanKuis", { judul: "Isian", durasi_menit: 5, aktif: true, soal: [{ jenis: "IS", teks: "Penyusun Shahih?", kunci: "Bukhari" }] });
  const s = await ok("mulai", { kuis: KT, nama: "Fajar", nim: "2301010" }); const h = await ok("kirim", { sesi: s.sesi, token: s.token, jawaban: { [s.soal[0].id]: "Bukhori" } }); assert.ok(tanpaNilai(h)); assert.equal(Number((await logDari(KT, "2301010")).skor), 0);
  const r = await dosen("tambahKunci", { soal_id: Number(s.soal[0].id), teks: "Bukhori" }); assert.equal(r.dinilai_ulang, 1); assert.equal(r.kunci, "Bukhari;Bukhori");
  const j = await dosen("jawaban", { id: KT, nim: "2301010" }); assert.equal(j.mahasiswa.skor, 100);
  await dosen("hapusKuis", { id: KT }); lulus("tambah jawaban ke kunci isian → semua dinilai ulang"); }

// mahasiswa tidak pernah menerima nilai, apa pun pengaturan kuis dan meski kuis sudah ditutup
{ const { id: KN } = await dosen("simpanKuis", { judul: "Tanpa nilai", durasi_menit: 5, aktif: true, tampil_nilai: "segera", soal: [soal[2]] });
  const s = await ok("mulai", { kuis: KN, nama: "Gina", nim: "2301011" });
  const h = await ok("kirim", { sesi: s.sesi, token: s.token, jawaban: { [s.soal[0].id]: true } });
  assert.ok(tanpaNilai(h)); assert.ok(!("pesan" in h) || !/nilai/i.test(h.pesan));
  const e = await api("mulai", { kuis: KN, nama: "Gina", nim: "2301011" }); assert.match(e.err, /sudah mengerjakan/);
  const n1 = await ok("nilaiSaya", { kuis: KN, nama: "gina", nim: "2301011" }); assert.ok(tanpaNilai(n1));
  await dosen("status", { id: KN, aktif: false });
  const n2 = await ok("nilaiSaya", { kuis: KN, nama: "Gina", nim: "2301011" }); assert.ok(tanpaNilai(n2));
  const e2 = await api("nilaiSaya", { kuis: KN, nama: "Orang Lain", nim: "2301011" }); assert.match(e2.err, /nama persis sama/);
  assert.equal(Number((await logDari(KN, "2301011")).skor), 100);
  const hs = await dosen("hasil", { id: KN }); assert.equal(hs.peserta[0].skor, 100);
  await dosen("hapusKuis", { id: KN }); lulus("mahasiswa hanya menerima 'jawaban terkirim' (tanpa nilai), dosen tetap melihat nilai 100"); }
{ const h = await ok("nilaiSaya", { kuis: K, nama: "Ali Akbar", nim: "2301001" }); assert.ok(tanpaNilai(h)); lulus("nilaiSaya tidak mengembalikan nilai"); }

// ===== versi 3: gambar, esai, pindah tab, waktu tambahan, pembahasan =====
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
let GAMBAR;
{ const r = await dosen("unggahGambar", { data: PNG }); assert.match(r.url, /\/storage\/v1\/object\/public\/gambar-soal\/\d{4}-\d\d\/[0-9a-f-]{36}\.png$/);
  const f = await fetch(r.url); assert.equal(f.status, 200); assert.equal(f.headers.get("content-type"), "image/png"); GAMBAR = r.url;
  const e1 = await api("dosen", { pin: PIN, aksi: "unggahGambar", data: { data: "data:image/png;base64," + btoa("<html>bukan gambar</html>") } }); assert.match(e1.err, /tidak sesuai/);
  const e2 = await api("dosen", { pin: PIN, aksi: "unggahGambar", data: { data: "data:image/svg+xml;base64,PHN2Zz4=" } }); assert.match(e2.err, /tidak didukung/);
  const e3 = await api("unggahGambar", { data: PNG }); assert.match(e3.err, /tidak dikenal/);
  lulus("unggah gambar soal: PNG diterima & tersaji; file palsu/SVG ditolak; mahasiswa tidak bisa unggah"); }
const soalV3 = [
  { jenis: "PG", teks: "Lihat gambar. Huruf apakah ini?", opsi: ["Alif", "Ba", "Ta"], kunci: 1, bobot: 1, gambar: GAMBAR, pembahasan: "Huruf ba bertitik satu di bawah." },
  { jenis: "ES", teks: "Jelaskan pengertian hadis sahih.", opsi: [], kunci: "Sanad bersambung, perawi adil & dhabith, tanpa syadz dan illat.", bobot: 4 },
];
const { id: K3 } = await dosen("simpanKuis", { judul: "Kuis V3", durasi_menit: 10, aktif: true, soal: soalV3 });
{ const e = await api("dosen", { pin: PIN, aksi: "simpanKuis", data: { judul: "x", durasi_menit: 5, soal: [{ ...soalV3[0], gambar: "javascript:alert(1)" }] } }); assert.match(e.err, /tautan gambar tidak valid/);
  const s = await dosen("soal", { id: K3 }); assert.equal(s.soal[0].gambar, GAMBAR); assert.equal(s.soal[0].pembahasan, soalV3[0].pembahasan); assert.equal(s.soal[1].jenis, "ES"); assert.equal(s.soal[1].kunci, soalV3[1].kunci);
  lulus("simpan kuis berisi gambar, pembahasan, dan soal esai (tautan berbahaya ditolak)"); }
const m3 = await ok("mulai", { kuis: K3, nama: "Hana", nim: "2302001" });
{ const pg = m3.soal.find((s) => s.jenis === "PG"), es = m3.soal.find((s) => s.jenis === "ES");
  assert.equal(pg.gambar, GAMBAR); assert.deepEqual(es.opsi, []); assert.ok(!("kunci" in es) && !("pembahasan" in pg)); assert.equal(m3.pindah_tab, 0);
  lulus("paket mahasiswa: gambar ikut, esai tanpa pilihan, tanpa kunci/pedoman/pembahasan"); }
{ const r1 = await ok("lapor", { sesi: m3.sesi, token: m3.token, pindah: 2 }); assert.equal(r1.selesai, false); assert.ok(r1.sisa_detik > 590);
  await ok("lapor", { sesi: m3.sesi, token: m3.token, pindah: 1 });
  const e = await api("lapor", { sesi: m3.sesi, token: "salah", pindah: 50 }); assert.match(e.err, /tidak valid/);
  const p = await dosen("pantau"); const x = p.mengerjakan.find((y) => y.nim === "2302001"); assert.equal(x.pindah_tab, 2); assert.equal(x.terhubung, true);
  const pp = await ok("mulai", { kuis: K3, nama: "Hana", nim: "2302001" }); assert.equal(pp.pindah_tab, 2);
  lulus("lapor: pindah tab tercatat (tidak bisa berkurang), Pantau menampilkan pindah tab & status terhubung"); }
{ const r = await dosen("tambahWaktu", { id: K3, nim: "2302001", menit: 10 }); assert.equal(r.tambahan_menit, 10);
  const l = await ok("lapor", { sesi: m3.sesi, token: m3.token, pindah: 2 }); assert.ok(l.sisa_detik > 1180 && l.sisa_detik <= 1200, "sisa " + l.sisa_detik); assert.equal(l.tambahan_menit, 10);
  const e = await api("dosen", { pin: PIN, aksi: "tambahWaktu", data: { id: K3, nim: "2302001", menit: 0 } }); assert.match(e.err, /1–180/);
  lulus("waktu tambahan 10 menit → batas mahasiswa bertambah (terbaca lewat lapor)"); }
{ const pg = m3.soal.find((s) => s.jenis === "PG"), es = m3.soal.find((s) => s.jenis === "ES");
  const h = await ok("kirim", { sesi: m3.sesi, token: m3.token, pindah: 3, jawaban: { [pg.id]: 1, [es.id]: "  Hadis yang sanadnya bersambung.  " } });
  assert.ok(tanpaNilai(h)); assert.equal(Number((await logDari(K3, "2302001")).skor), 20); assert.equal(h.pembahasan, null);
  const hs = await dosen("hasil", { id: K3 }); const ps = hs.peserta[0]; assert.equal(ps.pindah_tab, 3); assert.equal(ps.esai_menunggu, 1); assert.ok(!("detail" in ps));
  const d = await dosen("data"); const kd = d.kuis.find((k) => k.id === K3); assert.equal(kd.esai_menunggu, 1); assert.equal(kd.sebaran.reduce((a, b) => a + b, 0), 1); assert.equal(kd.sebaran[4], 1); assert.equal(kd.rendah, 1);
  const e = await api("dosen", { pin: PIN, aksi: "tambahWaktu", data: { id: K3, nim: "2302001", menit: 5 } }); assert.match(e.err, /sudah mengirim/);
  lulus("kirim dengan esai: nilai 20 tersimpan (tidak dikirim ke mahasiswa), esai menunggu, pindah tab ikut tercatat; data beranda (sebaran, perlu perhatian)"); }
{ const j = await dosen("jawaban", { id: K3, nim: "2302001" }); const es = j.soal.find((s) => s.jenis === "ES");
  assert.equal(es.jawaban, "Hadis yang sanadnya bersambung."); assert.equal(es.skor, null); assert.equal(j.mahasiswa.esai_menunggu, 1); assert.equal(j.mahasiswa.pindah_tab, 3);
  const k1 = await dosen("koreksi", { id: K3, nim: "2302001", soal_id: es.id, poin: "3" }); assert.equal(k1.mahasiswa.skor, 80); assert.equal(k1.soal[1].skor, 0.75); assert.equal(k1.mahasiswa.esai_menunggu, 0);
  const e = await api("dosen", { pin: PIN, aksi: "koreksi", data: { id: K3, nim: "2302001", soal_id: es.id, poin: 5 } }); assert.match(e.err, /antara 0 dan 4/);
  const a = await dosen("analisis", { id: K3 }); assert.equal(a.soal[1].p, 0.75);
  const k2 = await dosen("koreksi", { id: K3, nim: "2302001", soal_id: es.id, poin: 4 }); assert.equal(k2.mahasiswa.skor, 100); assert.equal(k2.mahasiswa.benar, 2);
  lulus("nilai esai manual: 3/4 → skor 80, 4/4 → 100; di luar rentang ditolak; analisis memakai nilai esai"); }
{ const m = await ok("mulai", { kuis: K3, nama: "Irfan", nim: "2302002" });
  await uji("geser?nim=2302002&detik=-200");
  const e = await api("mulai", { kuis: K3, nama: "Irfan", nim: "2302002" }); assert.match(e.err, /sudah habis/);
  const p = await dosen("pantau"); assert.equal(p.mengerjakan.find((y) => y.nim === "2302002").status, "habis");
  await dosen("tambahWaktu", { id: K3, nim: "2302002", menit: 5 });
  const r = await ok("mulai", { kuis: K3, nama: "Irfan", nim: "2302002" }); assert.equal(r.sesi, m.sesi); assert.ok(r.lanjut); assert.ok(r.sisa_detik > 290 && r.sisa_detik <= 300);
  const h = await ok("kirim", { sesi: r.sesi, token: r.token, jawaban: {} }); assert.ok(tanpaNilai(h));
  lulus("waktu habis karena koneksi putus → dosen beri 5 menit → mahasiswa bisa melanjutkan & mengirim"); }
{ await dosen("status", { id: K3, aktif: false });
  const h = await ok("nilaiSaya", { kuis: K3, nama: "Hana", nim: "2302001" }); assert.equal(h.pembahasan.length, 2);
  assert.equal(h.pembahasan[0].jawaban_anda, "B. Ba"); assert.equal(h.pembahasan[0].pembahasan, soalV3[0].pembahasan); assert.equal(h.pembahasan[0].gambar, GAMBAR);
  assert.equal(h.pembahasan[1].jawaban_anda, "Hadis yang sanadnya bersambung."); assert.equal(h.pembahasan[1].pembahasan, "");
  const teks = JSON.stringify(h); assert.ok(!/kunci|Sanad bersambung, perawi/.test(teks), "kunci/pedoman bocor");
  lulus("pembahasan tampil setelah kuis ditutup (jawaban sendiri + pembahasan, tanpa kunci/pedoman)"); }
{ const salin = await dosen("simpanKuis", { judul: "Salinan V3", durasi_menit: 5, soal: soalV3 });
  await dosen("hapusKuis", { id: K3 }); assert.equal((await uji("berkas")).length, 1, "gambar masih dipakai salinan");
  await dosen("hapusKuis", { id: salin.id }); assert.equal((await uji("berkas")).length, 0, "gambar ikut terhapus");
  lulus("hapus kuis membersihkan gambar yang tidak dipakai kuis lain"); }

// cadangan
{ const c = await dosen("cadangan"); assert.equal(c.aplikasi, "kuis-online-stain"); assert.ok(c.kuis.some((k) => k.id === K)); assert.ok(c.soal.length >= 4); assert.ok(c.nilai.length >= 3);
  assert.ok(!JSON.stringify(c).includes('"token"')); lulus("cadangan berisi kuis, soal, nilai (tanpa token sesi)"); }

// kunci jawaban tidak bocor ke mahasiswa
{ const cat = await uji("catatan"); assert.ok(cat.length > 10);
  for (const c of cat) { assert.ok(!/"kunci"/.test(c.respons), "kunci bocor: " + c.respons.slice(0, 200)); assert.ok(!/Al Qur'an|Alquran/i.test(c.respons), "kunci IS bocor"); assert.ok(!/"detail"|"jawaban"/.test(c.respons)); }
  lulus(`kunci jawaban tidak ada di ${cat.length} respons mahasiswa`); }

// penguncian PIN: 10 kali salah
{ const t0 = Date.now(); let e;
  for (let i = 0; i < 10; i++) e = await api("dosen", { pin: "x" + i, aksi: "data" });
  assert.match(e.err, /dikunci selama 15 menit/); assert.ok(Date.now() - t0 >= 14000, "jeda 1,5 dtk");
  const e2 = await api("dosen", { pin: PIN, aksi: "data" }); assert.match(e2.err, /Coba lagi dalam 15 menit/);
  lulus("10 PIN salah → jeda 1,5 dtk tiap salah, kunci 15 menit (PIN benar pun ditolak)");
  const lain = await api("dosen", { pin: PIN, aksi: "data" }, "10.9.9.9"); assert.ok(lain.ok, "jaringan lain tidak ikut terkunci");
  const p = await api("masuk", { pin: PIN, perangkat: PERANGKAT }); assert.ok(p.ok, "perangkat tepercaya tetap bisa masuk");
  const t = await api("dosen", { token: SESI, aksi: "data" }); assert.ok(t.ok, "token sesi tetap berlaku");
  lulus("kunci hanya untuk jaringan itu; perangkat tepercaya & token sesi tetap bisa"); }
{ await ok("dosen", { token: SESI, aksi: "pengaturan", data: { pin_baru: "LainLagi1" } }).then((r) => assert.ok(r.token));
  const e = await api("dosen", { token: SESI, aksi: "data" }); assert.match(e.err, /Sesi login/);
  lulus("ganti PIN → semua token lama batal"); }

console.log(`\nSemua ${n} uji API lulus.`);

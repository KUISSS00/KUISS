// Uji tingkat API: semua fungsi Edge Function terhadap database tiruan.
import assert from "node:assert/strict";
const BASE = process.env.BASE || "http://localhost:8787";
const ANON = "uji-anon-key";
const PIN = "Rahasia123";

async function api(fn, args) {
  const r = await fetch(BASE + "/functions/v1/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON, Authorization: "Bearer " + ANON },
    body: JSON.stringify({ fn, args }),
  });
  assert.equal(r.status, 200);
  return r.json();
}
const ok = async (fn, args) => { const j = await api(fn, args); if (j.err) throw new Error(`${fn}/${args?.aksi ?? ""}: ${j.err}`); return j.ok; };
const dosen = (aksi, data) => ok("dosen", { pin: PIN, aksi, data });
const uji = (b) => fetch(BASE + "/__uji/" + b).then((r) => r.json());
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
{ const r = await ok("mulai", { kuis: K, nama: "ali  akbar", nim: "2301001" }); assert.equal(r.sesi, m.sesi); assert.ok(r.lanjut); lulus("lanjut sesi dengan nama sama"); }

// kirim jawaban benar semua
const id = Object.fromEntries(m.soal.map((s) => [s.jenis, s.id]));
const h = await ok("kirim", { sesi: m.sesi, token: m.token, jawaban: { [id.PG]: 1, [id.PGK]: [3, 0, 1], [id.BS]: true, [id.IS]: "  alquran. " } });
assert.equal(h.skor, 100); assert.equal(h.benar, 4); assert.equal(h.poin, 10);
lulus("kirim: penilaian 4 jenis + bobot benar (100)");
{ const h2 = await ok("kirim", { sesi: m.sesi, token: m.token, jawaban: {} }); assert.equal(h2.skor, 100); assert.ok(h2.sudah_ada); lulus("kirim ganda idempoten"); }
{ const e = await api("mulai", { kuis: K, nama: "Ali Akbar", nim: "2301001" }); assert.match(e.err, /sudah mengerjakan/); lulus("NIM yang sudah mengerjakan ditolak"); }
{ const e = await api("kirim", { sesi: m.sesi, token: "salah", jawaban: {} }); assert.match(e.err, /tidak valid/); lulus("token salah ditolak"); }

// Budi: jawaban sebagian salah, kirim paralel (race)
const b = await ok("mulai", { kuis: K, nama: "Budi", nim: "2301002" });
const idb = Object.fromEntries(b.soal.map((s) => [s.jenis, s.id]));
{ const rs = await Promise.all([1, 2, 3].map(() => ok("kirim", { sesi: b.sesi, token: b.token, jawaban: { [idb.PG]: 0, [idb.PGK]: [0, 1], [idb.BS]: true, [idb.IS]: "Injil" } })));
  assert.ok(rs.every((r) => r.skor === 10)); const d = await uji("data"); assert.equal(d.log_jawaban.filter((l) => l.nim === "2301002").length, 1);
  lulus("3 kirim paralel → 1 log, skor 10 (BS saja)"); }

// Citra: waktu habis → lewat toleransi ditolak; dalam toleransi diterima
const c = await ok("mulai", { kuis: K, nama: "Citra", nim: "2301003" });
await fetch(BASE + "/__uji/geser?nim=2301003&detik=-60");
{ const r = await ok("kirim", { sesi: c.sesi, token: c.token, jawaban: {}, otomatis: true }); assert.equal(r.skor, 0); lulus("kirim 60 dtk setelah batas (toleransi 90) diterima"); }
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

// kunci jawaban tidak bocor ke mahasiswa
{ const cat = await uji("catatan"); assert.ok(cat.length > 10);
  for (const c of cat) { assert.ok(!/"kunci"/.test(c.respons), "kunci bocor: " + c.respons.slice(0, 200)); assert.ok(!/Al Qur'an|Alquran/i.test(c.respons), "kunci IS bocor"); assert.ok(!/"detail"|"jawaban"/.test(c.respons)); }
  lulus(`kunci jawaban tidak ada di ${cat.length} respons mahasiswa`); }

// penguncian PIN: 10 kali salah
{ const t0 = Date.now(); let e;
  for (let i = 0; i < 10; i++) e = await api("dosen", { pin: "x" + i, aksi: "data" });
  assert.match(e.err, /dikunci selama 15 menit/); assert.ok(Date.now() - t0 >= 14000, "jeda 1,5 dtk");
  const e2 = await api("dosen", { pin: PIN, aksi: "data" }); assert.match(e2.err, /Coba lagi dalam 15 menit/);
  lulus("10 PIN salah → jeda 1,5 dtk tiap salah, kunci 15 menit (PIN benar pun ditolak)"); }

console.log(`\nSemua ${n} uji API lulus.`);

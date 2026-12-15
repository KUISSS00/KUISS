// Uji terhadap Supabase ASLI. Membuat kuis uji, mengerjakannya, lalu menghapusnya kembali.
// Pakai: BASE_SUPABASE=https://xxx.supabase.co ANON=eyJ... PIN=PINANDA node uji-supabase.mjs
import assert from "node:assert/strict";
const URL_SB = (process.env.BASE_SUPABASE || "").replace(/\/+$/, "");
const ANON = process.env.ANON || "";
const PIN = process.env.PIN || "";
if (!URL_SB || !ANON || !PIN) { console.error("Isi BASE_SUPABASE, ANON, dan PIN."); process.exit(1); }
const H = { "Content-Type": "application/json", apikey: ANON, Authorization: "Bearer " + ANON };
async function api(fn, args) {
  const r = await fetch(URL_SB + "/functions/v1/api", { method: "POST", headers: H, body: JSON.stringify({ fn, args }) });
  const t = await r.text();
  if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${t.slice(0, 300)}`);
  return { j: JSON.parse(t), t };
}
const ok = async (fn, args) => { const { j, t } = await api(fn, args); if (j.err) throw new Error(`${fn}/${args?.aksi ?? ""}: ${j.err}`); return { ok: j.ok, t }; };
const dosen = async (aksi, data) => (await ok("dosen", { pin: PIN, aksi, data })).ok;
let n = 0; const lulus = (m) => console.log(`  ✓ ${++n}. ${m}`);
let K = null;
try {
  // RLS: anon key tidak boleh membaca tabel langsung
  for (const t of ["kuis", "soal", "log_jawaban", "config"]) {
    const r = await fetch(`${URL_SB}/rest/v1/${t}?select=*&limit=1`, { headers: H });
    const b = await r.text();
    assert.ok(r.status >= 400 || b.trim() === "[]", `tabel ${t} terbaca dengan anon key! (${r.status} ${b.slice(0, 100)})`);
  }
  lulus("RLS: anon key tidak dapat membaca tabel langsung");
  const d = await dosen("data"); lulus(`login PIN & data (nama dosen: ${d.nama_dosen})`);
  K = (await dosen("simpanKuis", { judul: "UJI OTOMATIS (boleh dihapus)", durasi_menit: 5, aktif: true, tutup: new Date(Date.now() + 3600e3).toISOString(), soal: [
    { jenis: "PG", teks: "1+1?", opsi: ["1", "2", "3"], kunci: 1, bobot: 1 },
    { jenis: "PGK", teks: "Bilangan genap?", opsi: ["2", "3", "4"], kunci: [0, 2], bobot: 2 },
    { jenis: "BS", teks: "Langit biru.", opsi: [], kunci: true, bobot: 1 },
    { jenis: "IS", teks: "Ibukota Aceh?", opsi: [], kunci: "Banda Aceh; BNA", bobot: 1 },
  ] })).id;
  lulus("simpanKuis → " + K);
  const info = (await ok("info", { kuis: K })).ok; assert.equal(info.kuis[0].jumlah_soal, 4); lulus("info ?kuis=");
  const nim = "UJI" + Date.now().toString().slice(-7);
  const { ok: m, t: tMulai } = await ok("mulai", { kuis: K, nama: "Mahasiswa Uji", nim });
  assert.ok(!/"kunci"/.test(tMulai) && !/Banda Aceh/.test(tMulai)); lulus("mulai: soal diterima tanpa kunci jawaban");
  const par = await Promise.all([1, 2, 3].map(() => api("mulai", { kuis: K, nama: "Mahasiswa Uji", nim })));
  assert.ok(par.every((p) => p.j.ok?.sesi === m.sesi)); lulus("mulai paralel NIM sama → satu sesi (constraint)");
  const id = Object.fromEntries(m.soal.map((s) => [s.jenis, s.id]));
  const kir = await Promise.all([1, 2].map(() => ok("kirim", { sesi: m.sesi, token: m.token, jawaban: { [id.PG]: 1, [id.PGK]: [2, 0], [id.BS]: true, [id.IS]: "banda aceh." } })));
  assert.ok(kir.every((k) => k.ok && k.ok.tampil === false && !("skor" in k.ok)) && !/"kunci"|"detail"|"skor"/.test(kir[0].t)); lulus("kirim paralel → terkirim, tanpa nilai & kunci di respons");
  const e = await api("mulai", { kuis: K, nama: "Mahasiswa Uji", nim }); assert.match(e.j.err, /sudah mengerjakan/); lulus("NIM tidak bisa mengulang");
  const h = await dosen("hasil", { id: K }); assert.equal(h.peserta.length, 1); lulus("hasil");
  const a = await dosen("analisis", { id: K }); assert.equal(a.soal.length, 4); lulus("analisis");
  const p = await dosen("pantau"); assert.ok(p.selesai.some((x) => x.nim === nim)); lulus("pantau");
  const rk = await dosen("rekap"); assert.ok(rk.nilai.some((x) => x.kuis_id === K)); lulus("rekap");
  const s = await dosen("soal", { id: K }); assert.ok(s.terkunci);
  s.soal[0].kunci = 0; await dosen("simpanKuis", { ...s.kuis, soal: s.soal });
  const h2 = await dosen("hasil", { id: K }); assert.equal(h2.peserta[0].skor, 80); lulus("ubah kunci → nilai dihitung ulang (80)");
  await dosen("reset", { id: K, nim }); const h3 = await dosen("hasil", { id: K }); assert.equal(h3.peserta.length, 0); lulus("reset");
} finally {
  if (K) { await dosen("hapusKuis", { id: K }).catch(() => {}); console.log("  (kuis uji dihapus)"); }
}
console.log(`\nSemua ${n} uji Supabase asli lulus.`);

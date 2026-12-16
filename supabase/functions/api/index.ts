// deno-lint-ignore-file no-explicit-any
// =====================================================================
//  Kuis Online STAIN Teungku Dirundeng Meulaboh — Edge Function "api"
//
//  Klien memanggil POST { fn, args } dan menerima { ok: ... } atau
//  { err: "pesan" } (selalu HTTP 200 untuk kesalahan aplikasi).
//  fn: info, mulai, lapor, kirim, nilaiSaya, masuk(pin, perangkat),
//      dosen(token | pin, aksi, data)
//
//  SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY sudah tersedia otomatis
//  di server Supabase. JANGAN menaruh service role key di kode klien.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const TOLERANSI_KIRIM_DETIK = 90;
const BATAS_GAGAL_PIN = 10;
const LAMA_KUNCI_MENIT = 15;
const JEDA_PIN_SALAH_MS = 1500;
const UKURAN_HALAMAN = 1000; // batas baris per query Supabase
const LAMA_SESI_DOSEN_MS = 12 * 3600_000; // token login dosen
const LAMA_PERANGKAT_MS = 180 * 24 * 3600_000; // tanda "perangkat tepercaya"
const TAMPIL_NILAI = ["segera", "tutup", "tidak"];
const JENIS_SOAL = ["PG", "PGK", "BS", "IS", "ES"];
const BUCKET_GAMBAR = "gambar-soal";
const MAKS_GAMBAR = 1_500_000; // byte
const TERHUBUNG_DETIK = 75; // perangkat dianggap terputus bila tidak ada sinyal selama ini
const PESAN_MIGRASI =
  "Database perlu diperbarui: jalankan file supabase/migrasi-03.sql (dan migrasi-02.sql bila belum pernah) di SQL Editor Supabase, lalu coba lagi. Lihat README.";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class Galat extends Error {}
function gagal(pesan: string): never {
  throw new Galat(pesan);
}

/** Kunci server: utamakan secret key baru (sb_secret_…), jika tidak ada pakai service_role lama. */
function kunciServer(): string {
  try {
    const o = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const k = o?.default ?? Object.values(o ?? {})[0];
    if (typeof k === "string" && k) return k;
  } catch { /* abaikan */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

let _db: any = null;
function db(): any {
  if (!_db) {
    _db = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      kunciServer(),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }
  return _db;
}

// ---------- utilitas ----------
async function q(p: any): Promise<any> {
  const { data, error } = await p;
  if (error) throw error;
  return data;
}

/** Ambil semua baris dengan paginasi (Supabase membatasi 1000 baris/query). */
async function ambilSemua(buat: () => any): Promise<any[]> {
  const semua: any[] = [];
  for (let dari = 0; ; dari += UKURAN_HALAMAN) {
    const data = await q(buat().range(dari, dari + UKURAN_HALAMAN - 1));
    semua.push(...(data ?? []));
    if (!data || data.length < UKURAN_HALAMAN) break;
  }
  return semua;
}

function adalahDuplikat(e: any): boolean {
  return !!e && (e.code === "23505" || /duplicate key/i.test(String(e.message ?? "")));
}

const sekarang = () => new Date();
const iso = (d: Date) => d.toISOString();
const ms = (v: any) => (v ? new Date(v).getTime() : NaN);
const jeda = (n: number) => new Promise((r) => setTimeout(r, n));

function acakAngka(n: number): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}
function kocok<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = acakAngka(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function teksAcak(n: number, abjad = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"): string {
  let s = "";
  for (let i = 0; i < n; i++) s += abjad[acakAngka(abjad.length)];
  return s;
}
function tokenAcak(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
async function sha256hex(s: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, "0")).join("");
}
function samaAman(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function hmacHex(kunci: string, pesan: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(kunci), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(pesan));
  return Array.from(new Uint8Array(sig), (x) => x.toString(16).padStart(2, "0")).join("");
}
/** Token bertanda tangan (stateless). Kuncinya diturunkan dari hash PIN, jadi
 *  semua token otomatis batal ketika PIN diganti. Format: jenis.kedaluwarsa.acak.tanda */
async function buatToken(jenis: string, pinHash: string, lamaMs: number): Promise<string> {
  const isi = `${jenis}.${Date.now() + lamaMs}.${tokenAcak().slice(0, 16)}`;
  return `${isi}.${await hmacHex("stain-token:" + pinHash, isi)}`;
}
async function tokenSah(t: any, jenis: string, pinHash: string): Promise<boolean> {
  const b = String(t ?? "").split(".");
  if (b.length !== 4 || b[0] !== jenis || !(Number(b[1]) > Date.now()) || !pinHash) return false;
  return samaAman(await hmacHex("stain-token:" + pinHash, b.slice(0, 3).join(".")), b[3]);
}
function bulat(n: number, d = 2): number {
  const f = 10 ** d;
  return Math.round((n + Number.EPSILON) * f) / f;
}
function teks(v: any, maks: number): string {
  return String(v ?? "").replace(/\s+/g, " ").trim().slice(0, maks);
}
function teksPanjang(v: any, maks: number): string {
  return String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, maks);
}
function normNim(v: any): string {
  return String(v ?? "").replace(/\s+/g, "").toUpperCase();
}
function normKuisId(v: any): string {
  return String(v ?? "").trim().toUpperCase().slice(0, 40);
}
function normNama(v: any): string {
  return teks(v, 100).toLowerCase();
}
/** Normalisasi jawaban isian: tidak peka huruf besar/kecil, spasi, dan titik akhir. */
function normIsian(v: any): string {
  return String(v ?? "").replace(/\s+/g, " ").trim().replace(/[.。]+$/u, "").trim().toLowerCase();
}

// ---------- config ----------
async function ambilConfig(kunci: string[]): Promise<Record<string, string>> {
  const rows = await q(db().from("config").select("kunci,nilai").in("kunci", kunci));
  const o: Record<string, string> = {};
  for (const r of rows ?? []) o[r.kunci] = r.nilai;
  return o;
}
async function aturConfig(kunci: string, nilai: string) {
  await q(db().from("config").upsert({ kunci, nilai }, { onConflict: "kunci" }));
}
async function hapusConfig(kunci: string[]) {
  await q(db().from("config").delete().in("kunci", kunci));
}
async function namaDosen(): Promise<string> {
  const c = await ambilConfig(["nama_dosen"]);
  return c.nama_dosen || "Dr. Fadhlurrahman Armi, Lc., M.A.";
}

// ---------- status kuis ----------
function statusKuis(k: any, t = Date.now()): "nonaktif" | "belum" | "berakhir" | "terbuka" {
  if (!k.aktif) return "nonaktif";
  if (k.buka && ms(k.buka) > t) return "belum";
  if (k.tutup && ms(k.tutup) <= t) return "berakhir";
  return "terbuka";
}
function ringkasKuis(k: any, jumlahSoal: number) {
  return {
    id: k.id,
    judul: k.judul,
    deskripsi: k.deskripsi,
    durasi_menit: k.durasi_menit,
    buka: k.buka,
    tutup: k.tutup,
    jumlah_soal: jumlahSoal,
    status: statusKuis(k),
  };
}
async function hitungSoal(ids: string[]): Promise<Record<string, number>> {
  const n: Record<string, number> = {};
  if (!ids.length) return n;
  const rows = await ambilSemua(() =>
    db().from("soal").select("id,kuis_id").in("kuis_id", ids).order("id")
  );
  for (const r of rows) n[r.kuis_id] = (n[r.kuis_id] ?? 0) + 1;
  return n;
}
async function ambilKuis(id: string): Promise<any> {
  return await q(db().from("kuis").select("*").eq("id", id).maybeSingle());
}
async function ambilSoal(kuisId: string): Promise<any[]> {
  return await ambilSemua(() =>
    db().from("soal").select("*").eq("kuis_id", kuisId).order("no").order("id")
  );
}

// ---------- penilaian (HANYA di server) ----------
function rapikanJawaban(s: any, v: any): any {
  const nOpsi = Array.isArray(s.opsi) ? s.opsi.length : 0;
  const indeksSah = (x: any) => Number.isInteger(x) && x >= 0 && x < nOpsi;
  switch (s.jenis) {
    case "PG":
      return indeksSah(v) ? v : null;
    case "PGK": {
      if (!Array.isArray(v)) return null;
      const a = [...new Set(v.filter(indeksSah))].sort((x: any, y: any) => x - y);
      return a.length ? a : null;
    }
    case "BS":
      return typeof v === "boolean" ? v : null;
    case "IS": {
      const t = String(v ?? "").trim().slice(0, 500);
      return t ? t : null;
    }
    case "ES": {
      const t = String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 5000);
      return t ? t : null;
    }
  }
  return null;
}
function jawabanBenar(s: any, v: any): boolean {
  if (v === null || v === undefined) return false;
  switch (s.jenis) {
    case "PG":
      return v === Number(s.kunci);
    case "PGK": {
      const k = [...new Set((s.kunci ?? []).map(Number))].sort((a: any, b: any) => a - b);
      return Array.isArray(v) && v.length === k.length && v.every((x: any, i: number) => x === k[i]);
    }
    case "BS":
      return v === (s.kunci === true || s.kunci === "true");
    case "IS": {
      const diterima = String(s.kunci ?? "").split(";").map(normIsian).filter(Boolean);
      return diterima.includes(normIsian(v));
    }
  }
  return false;
}
/**
 * Nilai satu butir (0–1) untuk satu log, memperhitungkan koreksi manual dosen.
 * Esai: nilai dari dosen (pecahan bobot); null bila dijawab tetapi belum dinilai.
 * Esai yang tidak dijawab otomatis 0.
 */
function skorButir(s: any, jawaban: Record<string, any>, koreksi: Record<string, any> | null): number | null {
  const sid = String(s.id);
  const kx = koreksi?.[sid];
  if (s.jenis === "ES") {
    if (typeof kx === "number" && Number.isFinite(kx)) return Math.min(1, Math.max(0, kx));
    const v = jawaban?.[sid];
    return v === undefined || v === null || String(v).trim() === "" ? 0 : null;
  }
  if (typeof kx === "boolean") return kx ? 1 : 0;
  return jawabanBenar(s, jawaban?.[sid] ?? null) ? 1 : 0;
}
function benarDenganKoreksi(s: any, jawaban: Record<string, any>, koreksi: Record<string, any> | null): boolean {
  return skorButir(s, jawaban, koreksi) === 1;
}
/** Jumlah esai yang masih menunggu dinilai (detail bernilai null). */
function hitungMenunggu(detail: any): number {
  return Object.values(detail ?? {}).filter((v) => v === null).length;
}
function nilai(soal: any[], jawaban: Record<string, any>, koreksi: Record<string, any> | null = null) {
  let poin = 0, maks = 0, benar = 0;
  const detail: Record<string, boolean | number | null> = {};
  for (const s of soal) {
    const b = Number(s.bobot) || 1;
    maks += b;
    const sk = skorButir(s, jawaban, koreksi);
    detail[String(s.id)] = s.jenis === "ES" ? sk : sk === 1;
    if (sk !== null) poin += b * sk;
    if (sk === 1) benar++;
  }
  return {
    poin: bulat(poin),
    poin_maks: bulat(maks),
    skor: maks > 0 ? bulat((poin / maks) * 100) : 0,
    benar,
    jumlah: soal.length,
    detail,
  };
}

// =====================================================================
//  MAHASISWA
// =====================================================================
async function info(args: any) {
  const nama_dosen = await namaDosen();
  const id = normKuisId(args?.kuis);
  if (id) {
    const k = await ambilKuis(id);
    if (!k) gagal("Kuis tidak ditemukan. Periksa kembali tautan dari dosen Anda.");
    const n = await hitungSoal([k.id]);
    return { nama_dosen, sekarang: iso(sekarang()), kuis: [ringkasKuis(k, n[k.id] ?? 0)] };
  }
  const daftar = await ambilSemua(() =>
    db().from("kuis").select("*").eq("aktif", true).order("dibuat", { ascending: false }).order("id")
  );
  const tampil = daftar.filter((k) => ["terbuka", "belum"].includes(statusKuis(k)));
  const n = await hitungSoal(tampil.map((k) => k.id));
  return {
    nama_dosen,
    sekarang: iso(sekarang()),
    kuis: tampil.map((k) => ringkasKuis(k, n[k.id] ?? 0)),
  };
}

function paketSesi(k: any, sesi: any, soal: any[], lanjut: boolean) {
  const t = sekarang();
  const peta = new Map(soal.map((s) => [String(s.id), s]));
  const urutan = sesi.urutan ?? {};
  const ids: string[] = (urutan.soal ?? soal.map((s) => String(s.id))).filter((id: string) => peta.has(id));
  const daftar = ids.map((id) => {
    const s = peta.get(id);
    const nOpsi = Array.isArray(s.opsi) ? s.opsi.length : 0;
    let perm: number[] = urutan.opsi?.[id] ?? [...Array(nOpsi).keys()];
    if (perm.length !== nOpsi) perm = [...Array(nOpsi).keys()];
    // CATATAN: kunci jawaban sengaja TIDAK disertakan.
    return {
      id: String(s.id),
      jenis: s.jenis,
      teks: s.teks,
      bobot: Number(s.bobot),
      gambar: s.gambar || null,
      opsi: s.jenis === "PG" || s.jenis === "PGK" ? perm.map((i) => ({ i, t: s.opsi[i] })) : [],
    };
  });
  return {
    sesi: sesi.id,
    token: sesi.token,
    lanjut,
    nama: sesi.nama,
    nim: sesi.nim,
    kuis: { id: k.id, judul: k.judul, deskripsi: k.deskripsi, durasi_menit: k.durasi_menit },
    mulai: sesi.mulai,
    batas: sesi.batas,
    sekarang: iso(t),
    sisa_detik: Math.max(0, Math.floor((ms(sesi.batas) - t.getTime()) / 1000)),
    pindah_tab: Number(sesi.pindah_tab ?? 0),
    soal: daftar,
  };
}

async function pesanSudahMengerjakan(kuisId: string, nim: string): Promise<string | null> {
  const log = await q(
    db().from("log_jawaban").select("waktu_kirim").eq("kuis_id", kuisId).eq("nim", nim).maybeSingle(),
  );
  if (!log) return null;
  return `NIM ${nim} sudah mengerjakan kuis ini. Setiap NIM hanya dapat mengerjakan satu kali.`;
}

/**
 * Satu NAMA hanya boleh mengerjakan satu kuis satu kali (selain satu NIM).
 * Nama dibandingkan tanpa membedakan huruf besar/kecil dan spasi ganda.
 * NIM pemakai lain tidak disebutkan dalam pesan.
 */
async function pesanNamaDipakai(kuisId: string, nama: string, nim: string): Promise<string | null> {
  const kunci = normNama(nama);
  const [sesi, log] = await Promise.all([
    ambilSemua(() => db().from("sesi").select("id,nim,nama").eq("kuis_id", kuisId).order("id")),
    ambilSemua(() => db().from("log_jawaban").select("id,nim,nama").eq("kuis_id", kuisId).order("id")),
  ]);
  const bentrok = [...sesi, ...log].some((r: any) => r.nim !== nim && normNama(r.nama) === kunci);
  if (!bentrok) return null;
  return `Nama "${nama}" sudah dipakai untuk mengerjakan kuis ini. Setiap nama dan setiap NIM hanya dapat mengerjakan satu kali. Jika ada mahasiswa lain dengan nama yang sama persis, hubungi dosen.`;
}

async function mulai(args: any, ulang = false): Promise<any> {
  const nama = teks(args?.nama, 100);
  const nim = normNim(args?.nim);
  const kuisId = normKuisId(args?.kuis);
  if (nama.length < 3) gagal("Nama lengkap wajib diisi (minimal 3 huruf).");
  if (!/^[A-Z0-9.\-/]{3,30}$/.test(nim)) gagal("NIM tidak valid. Gunakan angka/huruf tanpa spasi (3–30 karakter).");
  if (!kuisId) gagal("Pilih kuis terlebih dahulu.");

  const k = await ambilKuis(kuisId);
  if (!k) gagal("Kuis tidak ditemukan.");
  const sudah = await pesanSudahMengerjakan(k.id, nim);
  if (sudah) gagal(sudah);

  const lama = await q(db().from("sesi").select("*").eq("kuis_id", k.id).eq("nim", nim).maybeSingle());
  if (lama) {
    const cocok = (args?.token && samaAman(String(args.token), lama.token)) || normNama(lama.nama) === normNama(nama);
    if (!cocok) {
      gagal("NIM ini sedang dipakai mengerjakan kuis ini. Jika ini NIM Anda, tulis nama persis sama seperti saat pertama memulai.");
    }
    if (lama.selesai) gagal(`NIM ${nim} sudah mengerjakan kuis ini.`);
    if (Date.now() > ms(lama.batas) + TOLERANSI_KIRIM_DETIK * 1000) {
      gagal("Waktu pengerjaan Anda sudah habis dan jawaban tidak terkirim. Silakan hubungi dosen untuk di-reset.");
    }
    return paketSesi(k, lama, await ambilSoal(k.id), true);
  }
  const namaDipakai = await pesanNamaDipakai(k.id, nama, nim);
  if (namaDipakai) gagal(namaDipakai);

  const st = statusKuis(k);
  if (st === "nonaktif") gagal("Kuis ini sedang ditutup oleh dosen.");
  if (st === "belum") gagal(`Kuis ini belum dibuka. Dibuka pada ${new Date(k.buka).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB.`);
  if (st === "berakhir") gagal("Waktu kuis ini sudah berakhir.");

  const soal = await ambilSoal(k.id);
  if (!soal.length) gagal("Kuis ini belum memiliki soal.");

  const t = sekarang();
  let batas = t.getTime() + k.durasi_menit * 60_000;
  if (k.tutup) batas = Math.min(batas, ms(k.tutup));
  const ids = soal.map((s) => String(s.id));
  const opsi: Record<string, number[]> = {};
  for (const s of soal) {
    if ((s.jenis === "PG" || s.jenis === "PGK") && Array.isArray(s.opsi)) {
      opsi[String(s.id)] = kocok([...Array(s.opsi.length).keys()]);
    }
  }
  const baris = {
    id: crypto.randomUUID(),
    kuis_id: k.id,
    nim,
    nama,
    token: tokenAcak(),
    urutan: { soal: k.acak_soal ? kocok(ids) : ids, opsi },
    mulai: iso(t),
    batas: iso(new Date(batas)),
  };
  const { data, error } = await db().from("sesi").insert(baris).select().single();
  if (error) {
    // Dua permintaan bersamaan untuk NIM atau nama yang sama: constraint unik memutuskan.
    if (adalahDuplikat(error) && !ulang) return await mulai(args, true);
    if (adalahDuplikat(error)) gagal("NIM atau nama ini sedang dipakai mengerjakan kuis ini.");
    throw error;
  }
  return paketSesi(k, data, soal, false);
}

/** Teks jawaban mahasiswa sendiri untuk ditampilkan kembali (tanpa kunci). */
function teksJawabanSendiri(s: any, v: any): string {
  if (v === undefined || v === null || v === "") return "";
  if (s.jenis === "PG") return `${String.fromCharCode(65 + Number(v))}. ${s.opsi?.[v] ?? ""}`;
  if (s.jenis === "PGK" && Array.isArray(v)) return v.map((i: number) => `${String.fromCharCode(65 + i)}. ${s.opsi?.[i] ?? ""}`).join("\n");
  if (s.jenis === "BS") return v ? "Benar" : "Salah";
  return String(v);
}
/**
 * Pembahasan untuk mahasiswa: hanya setelah kuis ditutup / berakhir dan hanya
 * bila dosen menulis pembahasan. Kunci jawaban TIDAK disertakan; yang dikirim
 * hanya teks soal, jawaban mahasiswa itu sendiri, dan teks pembahasan dosen.
 */
async function pembahasanUntuk(log: any, k: any): Promise<any[] | null> {
  if (!k || !["nonaktif", "berakhir"].includes(statusKuis(k))) return null;
  const soal = await ambilSoal(k.id);
  if (!soal.some((s) => String(s.pembahasan ?? "").trim())) return null;
  const jw = log.jawaban ?? {};
  return soal.map((s, i) => ({
    no: i + 1,
    jenis: s.jenis,
    teks: s.teks,
    gambar: s.gambar || null,
    jawaban_anda: teksJawabanSendiri(s, jw[String(s.id)]),
    pembahasan: String(s.pembahasan ?? ""),
  }));
}

/**
 * Yang diterima mahasiswa setelah mengirim: hanya konfirmasi "jawaban terkirim"
 * (dan pembahasan bila kuis sudah ditutup). Nilai, jumlah benar, dan poin TIDAK
 * PERNAH dikirim ke mahasiswa; nilai hanya terlihat oleh dosen.
 */
async function hasilUntukMahasiswa(log: any, k: any, sudahAda: boolean) {
  return {
    tampil: false,
    pembahasan: await pembahasanUntuk(log, k),
    judul: k?.judul ?? "",
    nama: log.nama,
    nim: log.nim,
    waktu_kirim: log.waktu_kirim,
    sudah_ada: sudahAda,
  };
}

async function sesiDariArgs(args: any): Promise<any> {
  const sesiId = String(args?.sesi ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(sesiId)) gagal("Sesi tidak valid. Silakan mulai ulang kuis.");
  const sesi = await q(db().from("sesi").select("*").eq("id", sesiId).maybeSingle());
  if (!sesi) gagal("Sesi tidak ditemukan (mungkin sudah di-reset dosen). Silakan mulai ulang kuis.");
  if (!samaAman(String(args?.token ?? ""), sesi.token)) gagal("Sesi tidak valid.");
  return sesi;
}
const angkaPindah = (v: any) => Math.min(999, Math.max(0, Math.floor(Number(v) || 0)));

/**
 * Sinyal berkala dari perangkat mahasiswa (tiap ±30 detik dan saat kembali ke
 * halaman ujian): mencatat jumlah pindah tab dan mengembalikan batas waktu
 * terbaru (berubah bila dosen memberi waktu tambahan).
 */
async function lapor(args: any) {
  const sesi = await sesiDariArgs(args);
  const t = sekarang();
  if (sesi.selesai) return { selesai: true, batas: sesi.batas, sekarang: iso(t) };
  const ubah: Record<string, any> = {};
  if ("terakhir" in sesi) ubah.terakhir = iso(t);
  if ("pindah_tab" in sesi) {
    const n = Math.max(Number(sesi.pindah_tab ?? 0), angkaPindah(args?.pindah));
    if (n !== Number(sesi.pindah_tab ?? 0)) ubah.pindah_tab = n;
  }
  if (Object.keys(ubah).length) await q(db().from("sesi").update(ubah).eq("id", sesi.id));
  return {
    selesai: false,
    batas: sesi.batas,
    sekarang: iso(t),
    sisa_detik: Math.max(0, Math.floor((ms(sesi.batas) - t.getTime()) / 1000)),
    tambahan_menit: Number(sesi.tambahan_menit ?? 0),
  };
}

async function kirim(args: any) {
  const sesi = await sesiDariArgs(args);
  const k = await ambilKuis(sesi.kuis_id);

  const ada = await q(
    db().from("log_jawaban").select("*").eq("kuis_id", sesi.kuis_id).eq("nim", sesi.nim).maybeSingle(),
  );
  if (ada) return hasilUntukMahasiswa(ada, k, true);

  const t = sekarang();
  if (t.getTime() > ms(sesi.batas) + TOLERANSI_KIRIM_DETIK * 1000) {
    gagal("Batas waktu pengiriman sudah lewat. Silakan hubungi dosen.");
  }

  const soal = await ambilSoal(sesi.kuis_id);
  const masuk = args?.jawaban && typeof args.jawaban === "object" ? args.jawaban : {};
  const jawaban: Record<string, any> = {};
  for (const s of soal) {
    const v = rapikanJawaban(s, masuk[String(s.id)]);
    if (v !== null) jawaban[String(s.id)] = v;
  }
  const n = nilai(soal, jawaban);
  const baris = {
    kuis_id: sesi.kuis_id,
    sesi_id: sesi.id,
    nim: sesi.nim,
    nama: sesi.nama,
    jawaban,
    ...n,
    mulai: sesi.mulai,
    waktu_kirim: iso(t),
    durasi_detik: Math.max(0, Math.round((t.getTime() - ms(sesi.mulai)) / 1000)),
    otomatis: args?.otomatis === true,
    // kolom versi 3 hanya diisi bila sudah ada (migrasi-03), agar pengiriman tetap jalan
    ...("pindah_tab" in sesi ? { pindah_tab: Math.max(Number(sesi.pindah_tab ?? 0), angkaPindah(args?.pindah)) } : {}),
  };
  const { data, error } = await db().from("log_jawaban").insert(baris).select().single();
  if (error) {
    if (adalahDuplikat(error)) {
      const log = await q(
        db().from("log_jawaban").select("*").eq("kuis_id", sesi.kuis_id).eq("nim", sesi.nim).single(),
      );
      return hasilUntukMahasiswa(log, k, true);
    }
    throw error;
  }
  await q(db().from("sesi").update({ selesai: iso(t), ...("pindah_tab" in baris ? { pindah_tab: baris.pindah_tab } : {}) }).eq("id", sesi.id));
  return hasilUntukMahasiswa(data, k, false);
}

/** Mahasiswa yang sudah mengirim dapat membuka lagi konfirmasi kirim (dan pembahasan setelah kuis ditutup). Tanpa nilai. */
async function nilaiSaya(args: any) {
  const nim = normNim(args?.nim);
  const kuisId = normKuisId(args?.kuis);
  const k = kuisId ? await ambilKuis(kuisId) : null;
  if (!k) gagal("Kuis tidak ditemukan.");
  const log = await q(db().from("log_jawaban").select("*").eq("kuis_id", k.id).eq("nim", nim).maybeSingle());
  if (!log) gagal("Belum ada jawaban terkirim untuk NIM ini.");
  if (normNama(log.nama) !== normNama(args?.nama)) {
    gagal(`NIM ${nim} sudah mengerjakan kuis ini. Untuk membuka hasil kiriman, tulis nama persis sama seperti saat mengerjakan.`);
  }
  return hasilUntukMahasiswa(log, k, true);
}

// =====================================================================
//  DOSEN
// =====================================================================
function ipKlien(req: Request): string {
  const h = req.headers;
  return (h.get("x-forwarded-for")?.split(",")[0] || h.get("cf-connecting-ip") || h.get("x-real-ip") || "tanpa-ip").trim();
}

/**
 * Periksa PIN. Hitungan salah dicatat PER ALAMAT IP (bukan untuk semua orang),
 * sehingga mahasiswa yang iseng menebak PIN hanya mengunci jaringannya sendiri.
 * Perangkat yang pernah login dengan benar membawa tanda "perangkat tepercaya"
 * dan tidak terkena kunci (tetap terkena jeda bila PIN salah).
 * Mengembalikan hash PIN (dipakai untuk menandatangani token).
 */
async function cekPin(pin: any, ip: string, perangkat: any): Promise<string> {
  const kunciIp = "pin_gagal:" + (await sha256hex("ip:" + ip)).slice(0, 20);
  const c = await ambilConfig(["pin_hash", kunciIp]);
  if (!c.pin_hash) {
    gagal("PIN dosen belum diatur. Jalankan perintah GANTI PIN di SQL Editor Supabase (lihat README).");
  }
  const pinHash = c.pin_hash.trim().toLowerCase();
  let catatan: { n: number; sampai: string | null } = { n: 0, sampai: null };
  try { catatan = { ...catatan, ...JSON.parse(c[kunciIp] ?? "{}") }; } catch { /* abaikan */ }
  const tepercaya = await tokenSah(perangkat, "prkt", pinHash);
  const kunciSampai = ms(catatan.sampai);
  if (!tepercaya && kunciSampai > Date.now()) {
    const menit = Math.max(1, Math.ceil((kunciSampai - Date.now()) / 60_000));
    gagal(`Login dari jaringan ini dikunci karena terlalu banyak PIN salah. Coba lagi dalam ${menit} menit, atau gunakan perangkat yang biasa Anda pakai login.`);
  }
  const h = await sha256hex("stain:" + String(pin ?? "").trim().toUpperCase());
  if (!samaAman(h, pinHash)) {
    await jeda(JEDA_PIN_SALAH_MS);
    const n = (kunciSampai && kunciSampai <= Date.now() ? 0 : catatan.n || 0) + 1;
    if (n >= BATAS_GAGAL_PIN && !tepercaya) {
      await aturConfig(kunciIp, JSON.stringify({ n: 0, sampai: iso(new Date(Date.now() + LAMA_KUNCI_MENIT * 60_000)) }));
      gagal(`PIN salah ${BATAS_GAGAL_PIN} kali. Login dari jaringan ini dikunci selama ${LAMA_KUNCI_MENIT} menit.`);
    }
    await aturConfig(kunciIp, JSON.stringify({ n: Math.min(n, BATAS_GAGAL_PIN - 1), sampai: null }));
    gagal(`PIN salah. Sisa percobaan: ${Math.max(1, BATAS_GAGAL_PIN - n)}.`);
  }
  if (c[kunciIp] !== undefined) await hapusConfig([kunciIp]);
  return pinHash;
}

/** Login dosen: tukar PIN dengan token sesi (12 jam) + tanda perangkat tepercaya. */
async function masuk(args: any, ip: string) {
  const pinHash = await cekPin(args?.pin, ip, args?.perangkat);
  return {
    token: await buatToken("sesi", pinHash, LAMA_SESI_DOSEN_MS),
    perangkat: (await tokenSah(args?.perangkat, "prkt", pinHash))
      ? String(args.perangkat)
      : await buatToken("prkt", pinHash, LAMA_PERANGKAT_MS),
    data: await aksiData(),
  };
}

function waktuOpsional(v: any, label: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  const t = Date.parse(String(v));
  if (Number.isNaN(t)) gagal(`${label} tidak valid.`);
  return iso(new Date(t));
}

function validasiSoal(daftar: any): any[] {
  if (!Array.isArray(daftar) || daftar.length === 0) gagal("Kuis harus memiliki minimal 1 soal.");
  if (daftar.length > 300) gagal("Maksimal 300 soal per kuis.");
  return daftar.map((s: any, i: number) => {
    const no = i + 1;
    const jenis = String(s?.jenis ?? "");
    if (!JENIS_SOAL.includes(jenis)) gagal(`Soal nomor ${no}: jenis soal tidak dikenal.`);
    const tk = teksPanjang(s?.teks, 5000);
    if (!tk) gagal(`Soal nomor ${no}: teks soal masih kosong.`);
    const bobot = Number(s?.bobot ?? 1);
    if (!Number.isFinite(bobot) || bobot <= 0 || bobot > 1000) gagal(`Soal nomor ${no}: bobot harus angka lebih dari 0.`);
    let opsi: string[] = [];
    let kunci: any;
    if (jenis === "PG" || jenis === "PGK") {
      if (!Array.isArray(s.opsi) || s.opsi.length < 2) gagal(`Soal nomor ${no}: minimal 2 pilihan jawaban.`);
      if (s.opsi.length > 10) gagal(`Soal nomor ${no}: maksimal 10 pilihan jawaban.`);
      opsi = s.opsi.map((o: any) => teksPanjang(o, 1000));
      opsi.forEach((o, j) => {
        if (!o) gagal(`Soal nomor ${no}: pilihan ${String.fromCharCode(65 + j)} masih kosong.`);
      });
      const sah = (x: any) => Number.isInteger(x) && x >= 0 && x < opsi.length;
      if (jenis === "PG") {
        kunci = Number(s.kunci);
        if (!sah(kunci)) gagal(`Soal nomor ${no}: pilih satu kunci jawaban.`);
      } else {
        kunci = Array.isArray(s.kunci) ? [...new Set(s.kunci.map(Number))].filter(sah).sort((a: any, b: any) => a - b) : [];
        if (!kunci.length) gagal(`Soal nomor ${no}: centang minimal satu kunci jawaban.`);
      }
    } else if (jenis === "BS") {
      if (s.kunci !== true && s.kunci !== false) gagal(`Soal nomor ${no}: pilih kunci Benar atau Salah.`);
      kunci = s.kunci;
    } else if (jenis === "ES") {
      kunci = teksPanjang(typeof s.kunci === "string" ? s.kunci : "", 5000); // pedoman penilaian (boleh kosong)
    } else {
      kunci = String(s.kunci ?? "").split(";").map((x) => x.trim()).filter(Boolean).join(";").slice(0, 2000);
      if (!kunci) gagal(`Soal nomor ${no}: isi minimal satu jawaban yang diterima.`);
    }
    const gambar = String(s?.gambar ?? "").trim();
    if (gambar && (!/^https?:\/\/[^\s"'<>]+$/i.test(gambar) || gambar.length > 600)) gagal(`Soal nomor ${no}: tautan gambar tidak valid.`);
    return {
      no, jenis, teks: tk, opsi, kunci, bobot: bulat(bobot, 4), id: s?.id ?? null,
      gambar: gambar || null, pembahasan: teksPanjang(s?.pembahasan, 5000),
    };
  });
}

async function adaPeserta(kuisId: string): Promise<number> {
  const { count, error } = await db().from("sesi").select("id", { count: "exact", head: true }).eq("kuis_id", kuisId);
  if (error) throw error;
  return count ?? 0;
}

async function nilaiUlang(kuisId: string): Promise<number> {
  const soal = await ambilSoal(kuisId);
  const logs = await ambilSemua(() =>
    db().from("log_jawaban").select("*").eq("kuis_id", kuisId).order("id")
  );
  for (const l of logs) {
    const n = nilai(soal, l.jawaban ?? {}, l.koreksi ?? null);
    await q(db().from("log_jawaban").update(n).eq("id", l.id));
  }
  return logs.length;
}

/** Kolom versi 3 (gambar, pembahasan) hanya ditulis bila dipakai atau kolomnya sudah ada,
 *  sehingga kuis biasa tetap bisa disimpan sebelum migrasi-03 dijalankan. */
function kolomV3(s: any, lama: any = null): Record<string, any> {
  const o: Record<string, any> = {};
  if (s.gambar || (lama && "gambar" in lama)) o.gambar = s.gambar;
  if (s.pembahasan || (lama && "pembahasan" in lama)) o.pembahasan = s.pembahasan;
  return o;
}
function barisSoal(s: any, kuisId: string) {
  return { kuis_id: kuisId, no: s.no, jenis: s.jenis, teks: s.teks, opsi: s.opsi, kunci: s.kunci, bobot: s.bobot, ...kolomV3(s) };
}

async function simpanKuis(d: any) {
  const judul = teks(d?.judul, 200);
  if (!judul) gagal("Judul kuis wajib diisi.");
  const durasi = Math.round(Number(d?.durasi_menit));
  if (!Number.isFinite(durasi) || durasi < 1 || durasi > 600) gagal("Durasi harus 1–600 menit.");
  const buka = waktuOpsional(d?.buka, "Waktu buka");
  const tutup = waktuOpsional(d?.tutup, "Waktu tutup");
  if (buka && tutup && ms(tutup) <= ms(buka)) gagal("Waktu tutup harus setelah waktu buka.");
  const meta = {
    judul,
    deskripsi: teksPanjang(d?.deskripsi, 2000),
    durasi_menit: durasi,
    buka,
    tutup,
    aktif: d?.aktif === true,
    acak_soal: d?.acak_soal === true,
    tampil_nilai: TAMPIL_NILAI.includes(d?.tampil_nilai) ? d.tampil_nilai : "segera",
    diubah: iso(sekarang()),
  };
  const soal = validasiSoal(d?.soal);
  const id = normKuisId(d?.id);

  if (id) {
    const k = await ambilKuis(id);
    if (!k) gagal("Kuis tidak ditemukan (mungkin sudah dihapus).");
    const peserta = await adaPeserta(id);
    if (peserta > 0) {
      // Sudah ada peserta: hanya teks/kunci/bobot yang boleh berubah.
      const lama = await ambilSoal(id);
      const pesan = "Kuis sudah memiliki peserta: jumlah, urutan, jenis soal, dan jumlah pilihan tidak boleh diubah.";
      if (lama.length !== soal.length) gagal(pesan);
      soal.forEach((s, i) => {
        const l = lama[i];
        if (l.jenis !== s.jenis || (l.opsi?.length ?? 0) !== s.opsi.length) gagal(pesan);
        if (s.id !== null && String(s.id) !== String(l.id)) gagal(pesan);
      });
      await q(db().from("kuis").update(meta).eq("id", id));
      for (let i = 0; i < soal.length; i++) {
        const s = soal[i];
        await q(
          db().from("soal").update({ teks: s.teks, opsi: s.opsi, kunci: s.kunci, bobot: s.bobot, ...kolomV3(s, lama[i]) }).eq("id", lama[i].id),
        );
      }
      const dinilaiUlang = await nilaiUlang(id);
      return { id, terkunci: true, dinilai_ulang: dinilaiUlang };
    }
    await q(db().from("kuis").update(meta).eq("id", id));
    await q(db().from("soal").delete().eq("kuis_id", id));
    await q(db().from("soal").insert(soal.map((s) => barisSoal(s, id))));
    return { id, terkunci: false, dinilai_ulang: 0 };
  }

  for (let coba = 0; coba < 5; coba++) {
    const baru = teksAcak(6);
    const { error } = await db().from("kuis").insert({ id: baru, ...meta, dibuat: iso(sekarang()) });
    if (error) {
      if (adalahDuplikat(error)) continue;
      throw error;
    }
    await q(db().from("soal").insert(soal.map((s) => barisSoal(s, baru))));
    return { id: baru, terkunci: false, dinilai_ulang: 0 };
  }
  gagal("Gagal membuat ID kuis. Silakan coba lagi.");
}

async function aksiData() {
  const kuis = await ambilSemua(() =>
    db().from("kuis").select("*").order("dibuat", { ascending: false }).order("id")
  );
  const nSoal = await hitungSoal(kuis.map((k) => k.id));
  const logs = await ambilSemua(() => db().from("log_jawaban").select("id,kuis_id,skor,detail,waktu_kirim").order("id"));
  const sesi = await ambilSemua(() =>
    db().from("sesi").select("id,kuis_id,batas").is("selesai", null).order("id")
  );
  const t = Date.now();
  const hariIni = new Date(t + 7 * 3600_000).toISOString().slice(0, 10); // tanggal WIB
  type Agg = { n: number; total: number; aktif: number; macet: number; menunggu: number; rendah: number; sebaran: number[] };
  const agg: Record<string, Agg> = {};
  const a = (id: string) => (agg[id] ??= { n: 0, total: 0, aktif: 0, macet: 0, menunggu: 0, rendah: 0, sebaran: [0, 0, 0, 0, 0] });
  let kirimHariIni = 0;
  for (const l of logs) {
    const g = a(l.kuis_id), skor = Number(l.skor);
    g.n++;
    g.total += skor;
    if (hitungMenunggu(l.detail)) g.menunggu++;
    if (skor < 55) g.rendah++;
    // sebaran huruf mutu: A ≥85, B 70–84, C 55–69, D 40–54, E <40
    g.sebaran[skor >= 85 ? 0 : skor >= 70 ? 1 : skor >= 55 ? 2 : skor >= 40 ? 3 : 4]++;
    if (new Date(ms(l.waktu_kirim) + 7 * 3600_000).toISOString().slice(0, 10) === hariIni) kirimHariIni++;
  }
  for (const s of sesi) {
    if (ms(s.batas) + TOLERANSI_KIRIM_DETIK * 1000 > t) a(s.kuis_id).aktif++;
    else a(s.kuis_id).macet++;
  }
  const kosong: Agg = { n: 0, total: 0, aktif: 0, macet: 0, menunggu: 0, rendah: 0, sebaran: [0, 0, 0, 0, 0] };
  return {
    nama_dosen: await namaDosen(),
    sekarang: iso(sekarang()),
    kirim_hari_ini: kirimHariIni,
    kuis: kuis.map((k) => {
      const g = agg[k.id] ?? kosong;
      return {
        ...k,
        jumlah_soal: nSoal[k.id] ?? 0,
        peserta: g.n,
        rata: g.n ? bulat(g.total / g.n) : null,
        mengerjakan: g.aktif,
        macet: g.macet,
        esai_menunggu: g.menunggu,
        rendah: g.rendah,
        sebaran: g.sebaran,
        status: statusKuis(k),
      };
    }),
  };
}

async function aksiSoal(d: any) {
  const id = normKuisId(d?.id);
  const k = await ambilKuis(id);
  if (!k) gagal("Kuis tidak ditemukan.");
  const soal = await ambilSoal(id);
  const peserta = await adaPeserta(id);
  return {
    kuis: k,
    peserta,
    terkunci: peserta > 0,
    soal: soal.map((s) => ({
      id: s.id,
      jenis: s.jenis,
      teks: s.teks,
      opsi: s.opsi ?? [],
      kunci: s.kunci,
      bobot: Number(s.bobot),
      gambar: s.gambar ?? null,
      pembahasan: s.pembahasan ?? "",
    })),
  };
}

async function aksiStatus(d: any) {
  const id = normKuisId(d?.id);
  if (!(await ambilKuis(id))) gagal("Kuis tidak ditemukan.");
  const aktif = d?.aktif === true;
  await q(db().from("kuis").update({ aktif, diubah: iso(sekarang()) }).eq("id", id));
  return { id, aktif };
}

/** Path file di bucket gambar dari tautan publiknya (null bila bukan gambar bucket ini). */
function pathGambar(url: any): string | null {
  const m = String(url ?? "").match(new RegExp(`/storage/v1/object/public/${BUCKET_GAMBAR}/([\\w./-]+)$`));
  return m && !m[1].includes("..") ? m[1] : null;
}
async function aksiHapus(d: any) {
  const id = normKuisId(d?.id);
  if (!(await ambilKuis(id))) gagal("Kuis tidak ditemukan.");
  const gambar = [...new Set((await ambilSoal(id)).map((s) => s.gambar).filter(Boolean))];
  await q(db().from("kuis").delete().eq("id", id));
  // Hapus gambar yang tidak dipakai kuis lain (salinan kuis memakai tautan yang sama).
  if (gambar.length) {
    try {
      const dipakai = new Set((await q(db().from("soal").select("gambar").in("gambar", gambar))).map((r: any) => r.gambar));
      const hapus = gambar.filter((g) => !dipakai.has(g)).map(pathGambar).filter(Boolean);
      if (hapus.length) await db().storage.from(BUCKET_GAMBAR).remove(hapus);
    } catch (e) {
      console.error("Gagal membersihkan gambar:", e);
    }
  }
  return { id };
}

/** Unggah gambar soal (data URL base64) ke Storage, kembalikan tautan publiknya. */
async function aksiUnggahGambar(d: any) {
  const m = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(String(d?.data ?? ""));
  if (!m) gagal("Format gambar tidak didukung. Gunakan PNG, JPG, WEBP, atau GIF.");
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  } catch {
    gagal("Data gambar rusak.");
  }
  if (bytes.length > MAKS_GAMBAR) gagal("Ukuran gambar maksimal 1,5 MB.");
  // Pastikan isi file benar-benar gambar sesuai jenisnya (bukan file lain yang diganti nama).
  const awal = (n: number) => Array.from(bytes.slice(0, n));
  const cocok = {
    png: () => awal(4).join() === "137,80,78,71",
    jpeg: () => awal(3).join() === "255,216,255",
    gif: () => String.fromCharCode(...awal(4)) === "GIF8",
    webp: () => String.fromCharCode(...awal(4)) === "RIFF" && String.fromCharCode(...Array.from(bytes.slice(8, 12))) === "WEBP",
  }[m[1] as "png" | "jpeg" | "gif" | "webp"];
  if (!cocok()) gagal("Isi file tidak sesuai dengan format gambarnya.");
  const ext = m[1] === "jpeg" ? "jpg" : m[1];
  const path = `${iso(sekarang()).slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db().storage.from(BUCKET_GAMBAR).upload(path, bytes, { contentType: `image/${m[1]}`, upsert: false });
  if (error) {
    if (/bucket not found|not found/i.test(String(error.message ?? ""))) gagal(PESAN_MIGRASI);
    throw error;
  }
  const { data } = db().storage.from(BUCKET_GAMBAR).getPublicUrl(path);
  return { url: data.publicUrl };
}

/** Waktu tambahan untuk satu mahasiswa yang belum mengirim (mis. koneksi terputus). */
async function aksiTambahWaktu(d: any) {
  const id = normKuisId(d?.id);
  const nim = normNim(d?.nim);
  const menit = Math.round(Number(d?.menit));
  if (!Number.isFinite(menit) || menit < 1 || menit > 180) gagal("Waktu tambahan harus 1–180 menit.");
  const sesi = await q(db().from("sesi").select("*").eq("kuis_id", id).eq("nim", nim).maybeSingle());
  if (!sesi) gagal("Mahasiswa ini belum memulai kuis (atau sudah di-reset).");
  if (sesi.selesai) gagal("Mahasiswa ini sudah mengirim jawaban.");
  if (!("tambahan_menit" in sesi)) gagal(PESAN_MIGRASI);
  // Jika waktunya sudah habis, tambahan dihitung dari sekarang.
  const batas = new Date(Math.max(ms(sesi.batas), Date.now()) + menit * 60_000);
  const tambahan = Number(sesi.tambahan_menit ?? 0) + menit;
  await q(db().from("sesi").update({ batas: iso(batas), tambahan_menit: tambahan }).eq("id", sesi.id));
  return { nim, nama: sesi.nama, batas: iso(batas), tambahan_menit: tambahan };
}

async function aksiHasil(d: any) {
  const id = normKuisId(d?.id);
  const k = await ambilKuis(id);
  if (!k) gagal("Kuis tidak ditemukan.");
  const logs = await ambilSemua(() =>
    db().from("log_jawaban")
      .select("id,nim,nama,skor,benar,jumlah,poin,poin_maks,mulai,waktu_kirim,durasi_detik,otomatis,pindah_tab,detail")
      .eq("kuis_id", id).order("waktu_kirim").order("id")
  );
  const sesi = await ambilSemua(() =>
    db().from("sesi").select("id,nim,nama,mulai,batas,pindah_tab,tambahan_menit,terakhir").eq("kuis_id", id).is("selesai", null).order("mulai").order("id")
  );
  const nSoal = await hitungSoal([id]);
  const skor = logs.map((l) => Number(l.skor));
  const t = Date.now();
  return {
    kuis: { ...k, jumlah_soal: nSoal[id] ?? 0, status: statusKuis(k) },
    peserta: logs.map(({ detail, ...l }) => ({
      ...l, skor: Number(l.skor), poin: Number(l.poin), poin_maks: Number(l.poin_maks), esai_menunggu: hitungMenunggu(detail),
    })),
    belum_kirim: sesi.map((s) => ({
      ...s,
      habis: ms(s.batas) + TOLERANSI_KIRIM_DETIK * 1000 < t,
    })),
    statistik: {
      n: logs.length,
      rata: skor.length ? bulat(skor.reduce((a, b) => a + b, 0) / skor.length) : null,
      maks: skor.length ? Math.max(...skor) : null,
      min: skor.length ? Math.min(...skor) : null,
    },
  };
}

function kategoriP(p: number): string {
  if (p > 0.7) return "Mudah";
  if (p >= 0.3) return "Sedang";
  return "Sukar";
}
function kategoriD(dv: number): string {
  if (dv >= 0.4) return "Sangat baik";
  if (dv >= 0.3) return "Baik";
  if (dv >= 0.2) return "Cukup";
  if (dv >= 0) return "Kurang";
  return "Perlu revisi";
}

async function aksiAnalisis(d: any) {
  const id = normKuisId(d?.id);
  const k = await ambilKuis(id);
  if (!k) gagal("Kuis tidak ditemukan.");
  const soal = await ambilSoal(id);
  const logs = await ambilSemua(() =>
    db().from("log_jawaban").select("*").eq("kuis_id", id).order("id")
  );
  const n = logs.length;
  const urut = logs.slice().sort((a, b) => Number(b.skor) - Number(a.skor));
  const g = n >= 2 ? Math.max(1, Math.round(n * 0.27)) : 0;
  const atas = urut.slice(0, g), bawah = urut.slice(n - g);
  const skorLog = (s: any, l: any) => skorButir(s, l.jawaban ?? {}, l.koreksi ?? null) ?? 0;
  const benarDi = (kel: any[], s: any) => kel.reduce((n, l) => n + skorLog(s, l), 0);

  const hasil = soal.map((s, i) => {
    const sid = String(s.id);
    let benar = 0, kosong = 0;
    const sebaran: { label: string; jumlah: number; kunci: boolean }[] = [];
    if (s.jenis === "PG" || s.jenis === "PGK") {
      const kunci = s.jenis === "PG" ? [Number(s.kunci)] : (s.kunci ?? []).map(Number);
      (s.opsi ?? []).forEach((o: string, j: number) =>
        sebaran.push({ label: `${String.fromCharCode(65 + j)}. ${o}`, jumlah: 0, kunci: kunci.includes(j) })
      );
    } else if (s.jenis === "BS") {
      sebaran.push({ label: "Benar", jumlah: 0, kunci: s.kunci === true }, { label: "Salah", jumlah: 0, kunci: s.kunci === false });
    }
    const isian: Record<string, { label: string; jumlah: number; kunci: boolean }> = {};
    for (const l of logs) {
      const v = (l.jawaban ?? {})[sid];
      if (v === undefined || v === null) {
        kosong++;
        continue;
      }
      benar += skorLog(s, l);
      if (s.jenis === "PG" && sebaran[v]) sebaran[v].jumlah++;
      else if (s.jenis === "PGK" && Array.isArray(v)) v.forEach((j: number) => sebaran[j] && sebaran[j].jumlah++);
      else if (s.jenis === "BS") sebaran[v ? 0 : 1].jumlah++;
      else if (s.jenis === "IS") {
        const kunciN = normIsian(v);
        isian[kunciN] ??= { label: String(v).trim(), jumlah: 0, kunci: jawabanBenar(s, v) };
        isian[kunciN].jumlah++;
      }
    }
    if (s.jenis === "IS") {
      sebaran.push(...Object.values(isian).sort((a, b) => b.jumlah - a.jumlah).slice(0, 12));
    }
    const p = n ? benar / n : 0;
    const dv = g ? (benarDi(atas, s) - benarDi(bawah, s)) / g : 0;
    return {
      no: i + 1,
      id: s.id,
      jenis: s.jenis,
      teks: s.teks,
      gambar: s.gambar ?? null,
      bobot: Number(s.bobot),
      kunci: s.kunci,
      benar: bulat(benar),
      kosong,
      p: bulat(p, 3),
      d: bulat(dv, 3),
      kategori_p: n ? kategoriP(p) : "-",
      kategori_d: g ? kategoriD(dv) : "-",
      sebaran,
    };
  });
  return { kuis: { id: k.id, judul: k.judul }, n, kelompok: g, soal: hasil };
}

async function aksiPantau() {
  const sesi = await ambilSemua(() =>
    db().from("sesi").select("id,kuis_id,nim,nama,mulai,batas,pindah_tab,tambahan_menit,terakhir").is("selesai", null).order("mulai").order("id")
  );
  const sejak = iso(new Date(Date.now() - 60 * 60_000));
  const baru = await ambilSemua(() =>
    db().from("log_jawaban").select("id,kuis_id,nim,nama,skor,waktu_kirim,otomatis,pindah_tab")
      .gte("waktu_kirim", sejak).order("waktu_kirim", { ascending: false }).order("id")
  );
  const ids = [...new Set([...sesi, ...baru].map((x) => x.kuis_id))];
  const kuis = ids.length ? await ambilSemua(() => db().from("kuis").select("id,judul").in("id", ids).order("id")) : [];
  const judul: Record<string, string> = {};
  for (const k of kuis) judul[k.id] = k.judul;
  const t = sekarang();
  return {
    sekarang: iso(t),
    mengerjakan: sesi.map((s) => {
      const sisa = Math.floor((ms(s.batas) - t.getTime()) / 1000);
      return {
        ...s,
        judul: judul[s.kuis_id] ?? s.kuis_id,
        sisa_detik: sisa,
        status: sisa > 0 ? "mengerjakan" : sisa > -TOLERANSI_KIRIM_DETIK ? "mengirim" : "habis",
        terhubung: !!s.terakhir && t.getTime() - ms(s.terakhir) < TERHUBUNG_DETIK * 1000,
      };
    }),
    selesai: baru.map((l) => ({ ...l, skor: Number(l.skor), judul: judul[l.kuis_id] ?? l.kuis_id })),
  };
}

async function aksiReset(d: any) {
  const id = normKuisId(d?.id);
  const nim = normNim(d?.nim);
  if (!id || !nim) gagal("Kuis dan NIM wajib diisi.");
  await q(db().from("log_jawaban").delete().eq("kuis_id", id).eq("nim", nim));
  await q(db().from("sesi").delete().eq("kuis_id", id).eq("nim", nim));
  return { id, nim };
}

async function aksiRekap() {
  const kuis = await ambilSemua(() =>
    db().from("kuis").select("id,judul,dibuat,aktif").order("dibuat").order("id")
  );
  const nilai = await ambilSemua(() =>
    db().from("log_jawaban").select("id,kuis_id,nim,nama,skor,waktu_kirim").order("id")
  );
  return {
    nama_dosen: await namaDosen(),
    kuis,
    nilai: nilai.map((l) => ({ kuis_id: l.kuis_id, nim: l.nim, nama: l.nama, skor: Number(l.skor), waktu_kirim: l.waktu_kirim })),
  };
}

/** Rincian jawaban satu mahasiswa (untuk dosen, termasuk kunci). */
async function aksiJawaban(d: any) {
  const id = normKuisId(d?.id);
  const nim = normNim(d?.nim);
  const k = await ambilKuis(id);
  if (!k) gagal("Kuis tidak ditemukan.");
  const log = await q(db().from("log_jawaban").select("*").eq("kuis_id", id).eq("nim", nim).maybeSingle());
  if (!log) gagal("Jawaban mahasiswa ini tidak ditemukan (mungkin sudah di-reset).");
  const soal = await ambilSoal(id);
  const jw = log.jawaban ?? {}, kx = log.koreksi ?? {};
  return {
    kuis: { id: k.id, judul: k.judul },
    mahasiswa: {
      nama: log.nama, nim: log.nim, skor: Number(log.skor), poin: Number(log.poin), poin_maks: Number(log.poin_maks),
      benar: log.benar, jumlah: log.jumlah, waktu_kirim: log.waktu_kirim, durasi_detik: log.durasi_detik, otomatis: log.otomatis,
      pindah_tab: Number(log.pindah_tab ?? 0), esai_menunggu: hitungMenunggu(log.detail),
    },
    bisa_koreksi: "koreksi" in log,
    soal: soal.map((s, i) => {
      const sid = String(s.id);
      const v = jw[sid] ?? null;
      return {
        id: s.id, no: i + 1, jenis: s.jenis, teks: s.teks, opsi: s.opsi ?? [], kunci: s.kunci, bobot: Number(s.bobot),
        gambar: s.gambar ?? null, pembahasan: s.pembahasan ?? "",
        jawaban: v,
        otomatis_benar: jawabanBenar(s, v),
        koreksi: typeof kx[sid] === "boolean" || typeof kx[sid] === "number" ? kx[sid] : null,
        skor: skorButir(s, jw, kx),
        benar: benarDenganKoreksi(s, jw, kx),
      };
    }),
  };
}

/** Koreksi manual satu soal untuk satu mahasiswa: true / false / null (kembali otomatis). */
async function aksiKoreksi(d: any) {
  const id = normKuisId(d?.id);
  const nim = normNim(d?.nim);
  const sid = String(d?.soal_id ?? "");
  const log = await q(db().from("log_jawaban").select("*").eq("kuis_id", id).eq("nim", nim).maybeSingle());
  if (!log) gagal("Jawaban mahasiswa ini tidak ditemukan (mungkin sudah di-reset).");
  if (!("koreksi" in log)) gagal(PESAN_MIGRASI);
  const soal = await ambilSoal(id);
  const s = soal.find((x) => String(x.id) === sid);
  if (!s) gagal("Soal tidak ditemukan.");
  const koreksi = { ...(log.koreksi ?? {}) };
  if (s.jenis === "ES") {
    // Esai: dosen memberi poin 0..bobot; disimpan sebagai pecahan agar tetap benar bila bobot diubah.
    if (d?.poin === null || d?.poin === undefined || d?.poin === "") delete koreksi[sid];
    else {
      const b = Number(s.bobot) || 1, p = Number(String(d.poin).replace(",", "."));
      if (!Number.isFinite(p) || p < 0 || p > b) gagal(`Nilai esai harus antara 0 dan ${bulat(b)}.`);
      koreksi[sid] = bulat(p / b, 6);
    }
  } else if (d?.nilai === true || d?.nilai === false) koreksi[sid] = d.nilai;
  else delete koreksi[sid];
  const n = nilai(soal, log.jawaban ?? {}, koreksi);
  await q(db().from("log_jawaban").update({ ...n, koreksi }).eq("id", log.id));
  return await aksiJawaban({ id, nim });
}

/** Tambahkan satu jawaban ke kunci soal isian, lalu nilai ulang semua mahasiswa. */
async function aksiTambahKunci(d: any) {
  const sid = Number(d?.soal_id);
  const tambah = teks(d?.teks, 300).replace(/;/g, ",");
  if (!tambah) gagal("Jawaban yang ditambahkan masih kosong.");
  const s = await q(db().from("soal").select("*").eq("id", sid).maybeSingle());
  if (!s) gagal("Soal tidak ditemukan.");
  if (s.jenis !== "IS") gagal("Hanya soal isian singkat yang dapat ditambah kuncinya.");
  const lama = String(s.kunci ?? "").split(";").map((x) => x.trim()).filter(Boolean);
  if (!lama.map(normIsian).includes(normIsian(tambah))) lama.push(tambah);
  await q(db().from("soal").update({ kunci: lama.join(";").slice(0, 2000) }).eq("id", s.id));
  return { kunci: lama.join(";"), dinilai_ulang: await nilaiUlang(s.kuis_id) };
}

/** Cadangan lengkap (kuis, soal, nilai) untuk diunduh dosen. Sesi/token tidak ikut. */
async function aksiCadangan() {
  return {
    aplikasi: "kuis-online-stain",
    versi: 1,
    dibuat: iso(sekarang()),
    nama_dosen: await namaDosen(),
    kuis: await ambilSemua(() => db().from("kuis").select("*").order("dibuat").order("id")),
    soal: await ambilSemua(() => db().from("soal").select("*").order("kuis_id").order("no").order("id")),
    nilai: await ambilSemua(() =>
      db().from("log_jawaban")
        .select("kuis_id,nim,nama,jawaban,poin,poin_maks,skor,benar,jumlah,mulai,waktu_kirim,durasi_detik,otomatis")
        .order("id")
    ),
  };
}

async function aksiPengaturan(d: any) {
  if (d && d.nama_dosen !== undefined) {
    const nm = teks(d.nama_dosen, 150);
    if (nm.length < 3) gagal("Nama dosen minimal 3 karakter.");
    await aturConfig("nama_dosen", nm);
  }
  if (d && d.pin_baru !== undefined) {
    const p = String(d.pin_baru ?? "").trim();
    if (!/^[A-Za-z0-9]{4,32}$/.test(p)) gagal("PIN baru harus 4–32 karakter berupa huruf atau angka.");
    const pinHash = await sha256hex("stain:" + p.toUpperCase());
    await aturConfig("pin_hash", pinHash);
    // Token lama otomatis batal; perangkat ini langsung mendapat token baru.
    return {
      nama_dosen: await namaDosen(),
      token: await buatToken("sesi", pinHash, LAMA_SESI_DOSEN_MS),
      perangkat: await buatToken("prkt", pinHash, LAMA_PERANGKAT_MS),
    };
  }
  return { nama_dosen: await namaDosen() };
}

async function dosen(args: any, ip: string) {
  if (args?.token) {
    const c = await ambilConfig(["pin_hash"]);
    if (!(await tokenSah(args.token, "sesi", (c.pin_hash ?? "").trim().toLowerCase()))) {
      gagal("Sesi login sudah berakhir. Silakan masuk lagi dengan PIN.");
    }
  } else {
    await cekPin(args?.pin, ip, args?.perangkat);
  }
  const d = args?.data ?? {};
  switch (args?.aksi) {
    case "data": return await aksiData();
    case "simpanKuis": return await simpanKuis(d);
    case "soal": return await aksiSoal(d);
    case "status": return await aksiStatus(d);
    case "hapusKuis": return await aksiHapus(d);
    case "hasil": return await aksiHasil(d);
    case "analisis": return await aksiAnalisis(d);
    case "pantau": return await aksiPantau();
    case "reset": return await aksiReset(d);
    case "rekap": return await aksiRekap();
    case "pengaturan": return await aksiPengaturan(d);
    case "jawaban": return await aksiJawaban(d);
    case "koreksi": return await aksiKoreksi(d);
    case "tambahKunci": return await aksiTambahKunci(d);
    case "cadangan": return await aksiCadangan();
    case "tambahWaktu": return await aksiTambahWaktu(d);
    case "unggahGambar": return await aksiUnggahGambar(d);
  }
  gagal("Aksi tidak dikenal.");
}

// =====================================================================
//  HTTP
// =====================================================================
function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function tangani(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ err: "Gunakan metode POST." });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ err: "Permintaan tidak valid." });
  }
  const args = body?.args ?? {};
  try {
    let hasil: unknown;
    switch (body?.fn) {
      case "info": hasil = await info(args); break;
      case "mulai": hasil = await mulai(args); break;
      case "lapor": hasil = await lapor(args); break;
      case "kirim": hasil = await kirim(args); break;
      case "nilaiSaya": hasil = await nilaiSaya(args); break;
      case "masuk": hasil = await masuk(args, ipKlien(req)); break;
      case "dosen": hasil = await dosen(args, ipKlien(req)); break;
      default: gagal("Fungsi tidak dikenal.");
    }
    return json({ ok: hasil });
  } catch (e) {
    if (e instanceof Galat) return json({ err: e.message });
    console.error("Kesalahan server:", e);
    const pesanE = String((e as any)?.message ?? "");
    const kodeE = (e as any)?.code;
    if (
      ["PGRST204", "42703"].includes(kodeE) || /column .* does not exist|Could not find the '.*' column/i.test(pesanE) ||
      (kodeE === "23514" && /soal_jenis_check/.test(pesanE)) || /bucket not found/i.test(pesanE)
    ) {
      return json({ err: PESAN_MIGRASI });
    }
    const kode = String((e as any)?.code ?? (e as any)?.name ?? "").replace(/[^\w-]/g, "").slice(0, 20);
    return json({ err: `Terjadi kesalahan pada server${kode ? ` (kode ${kode})` : ""}. Silakan coba lagi.` });
  }
}

Deno.serve(tangani);

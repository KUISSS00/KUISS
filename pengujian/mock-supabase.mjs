// Database tiruan in-memory yang meniru API supabase-js yang dipakai Edge Function.
// Meniru: constraint unik (kode 23505), ON DELETE CASCADE / SET NULL, default kolom,
// serta batas 1000 baris per respons (max_rows PostgREST) agar paginasi teruji.
export const MAX_ROWS = 1000;

const skema = {
  kuis: { pk: "id", unik: [["id"]], def: () => ({ deskripsi: "", durasi_menit: 30, buka: null, tutup: null, aktif: false, acak_soal: false, tampil_nilai: "segera", dibuat: new Date().toISOString(), diubah: new Date().toISOString() }) },
  soal: { pk: "id", identity: true, unik: [["id"], ["kuis_id", "no"]], fk: { kuis_id: ["kuis", "cascade"] }, def: () => ({ opsi: [], bobot: 1, gambar: null, pembahasan: "" }) },
  sesi: { pk: "id", unik: [["id"], ["kuis_id", "nim"], ["kuis_id", (r) => String(r.nama ?? "").toLowerCase()]], fk: { kuis_id: ["kuis", "cascade"] }, def: () => ({ id: crypto.randomUUID(), urutan: {}, mulai: new Date().toISOString(), selesai: null, pindah_tab: 0, tambahan_menit: 0, terakhir: null }) },
  log_jawaban: { pk: "id", identity: true, unik: [["id"], ["kuis_id", "nim"]], fk: { kuis_id: ["kuis", "cascade"], sesi_id: ["sesi", "setnull"] }, def: () => ({ jawaban: {}, poin: 0, poin_maks: 0, skor: 0, benar: 0, jumlah: 0, detail: {}, koreksi: {}, mulai: null, waktu_kirim: new Date().toISOString(), durasi_detik: 0, otomatis: false, sesi_id: null, pindah_tab: 0 }) },
  config: { pk: "kunci", unik: [["kunci"]], def: () => ({ nilai: "" }) },
};

export const data = { kuis: [], soal: [], sesi: [], log_jawaban: [], config: [] };
const seq = { soal: 0, log_jawaban: 0 };
export const statistik = { query: 0, maksBaris: 0 };

const salin = (x) => JSON.parse(JSON.stringify(x));
const tsKolom = new Set(["buka", "tutup", "dibuat", "diubah", "mulai", "batas", "selesai", "waktu_kirim", "terakhir"]);
function normTs(row) {
  for (const k of Object.keys(row)) {
    if (tsKolom.has(k) && row[k] != null) row[k] = new Date(row[k]).toISOString().replace("Z", "+00:00");
  }
  return row;
}
const err = (code, message) => ({ code, message, details: null, hint: null });

function cekUnik(tabel, row, kecuali) {
  for (const cols of skema[tabel].unik) {
    const nilai = (r, c) => (typeof c === "function" ? c(r) : r[c]); // kolom atau ekspresi (indeks lower(nama))
    const bentrok = data[tabel].find((r) => r !== kecuali && cols.every((c) => nilai(r, c) === nilai(row, c)));
    if (bentrok) return err("23505", `duplicate key value violates unique constraint "${tabel}_${cols.map((c) => (typeof c === "function" ? "ekspr" : c)).join("_")}_key"`);
  }
  return null;
}
function cekFk(tabel, row) {
  for (const [kol, [ref]] of Object.entries(skema[tabel].fk ?? {})) {
    if (row[kol] == null) continue;
    if (!data[ref].some((r) => r[skema[ref].pk] === row[kol])) return err("23503", `insert or update on table "${tabel}" violates foreign key constraint`);
  }
  return null;
}
function hapusBerantai(tabel, rows) {
  for (const [anak, s] of Object.entries(skema)) {
    for (const [kol, [ref, aksi]] of Object.entries(s.fk ?? {})) {
      if (ref !== tabel) continue;
      const ids = new Set(rows.map((r) => r[skema[tabel].pk]));
      const kena = data[anak].filter((r) => ids.has(r[kol]));
      if (aksi === "cascade") {
        data[anak] = data[anak].filter((r) => !ids.has(r[kol]));
        hapusBerantai(anak, kena);
      } else for (const r of kena) r[kol] = null;
    }
  }
}

class Builder {
  constructor(tabel) {
    this.tabel = tabel;
    this.op = "select";
    this.filter = [];
    this.urut = [];
    this.rentang = null;
    this.kolom = "*";
    this.satu = null;
    this.kembalikan = false;
    this.opsiHitung = null;
  }
  select(kolom = "*", opsi) {
    if (this.op === "select") this.opsiHitung = opsi ?? null;
    else this.kembalikan = true;
    this.kolom = kolom;
    return this;
  }
  insert(v) { this.op = "insert"; this.nilai = Array.isArray(v) ? v : [v]; return this; }
  upsert(v, o) { this.op = "upsert"; this.nilai = Array.isArray(v) ? v : [v]; this.onConflict = (o?.onConflict ?? skema[this.tabel].pk).split(","); return this; }
  update(v) { this.op = "update"; this.nilai = v; return this; }
  delete() { this.op = "delete"; return this; }
  eq(k, v) { this.filter.push((r) => r[k] === v); return this; }
  neq(k, v) { this.filter.push((r) => r[k] !== v); return this; }
  in(k, arr) { this.filter.push((r) => arr.includes(r[k])); return this; }
  is(k, v) { this.filter.push((r) => (r[k] ?? null) === v); return this; }
  gte(k, v) { this.filter.push((r) => r[k] != null && cmp(r[k], v) >= 0); return this; }
  lte(k, v) { this.filter.push((r) => r[k] != null && cmp(r[k], v) <= 0); return this; }
  lt(k, v) { this.filter.push((r) => r[k] != null && cmp(r[k], v) < 0); return this; }
  order(k, o) { this.urut.push([k, o?.ascending !== false]); return this; }
  range(a, b) { this.rentang = [a, b]; return this; }
  limit(n) { this.rentang = [0, n - 1]; return this; }
  single() { this.satu = "single"; return this; }
  maybeSingle() { this.satu = "maybe"; return this; }
  then(res, rej) { return Promise.resolve().then(() => this.jalankan()).then(res, rej); }

  cocok(r) { return this.filter.every((f) => f(r)); }
  proyeksi(rows) {
    if (this.kolom === "*" || !this.kolom) return rows.map(salin);
    const cols = this.kolom.split(",").map((s) => s.trim());
    for (const c of cols) if (rows.length && !(c in rows[0]) && !(c in skema[this.tabel].def())) throw new Error(`kolom ${c} tidak ada di ${this.tabel}`);
    return rows.map((r) => Object.fromEntries(cols.map((c) => [c, salin(r[c] ?? null)])));
  }
  jalankan() {
    statistik.query++;
    const t = this.tabel;
    if (!data[t]) return { data: null, error: err("42P01", `relation "${t}" does not exist`) };
    let hasil = [];
    if (this.op === "select") {
      hasil = data[t].filter((r) => this.cocok(r));
      if (this.opsiHitung?.head) return { data: null, count: hasil.length, error: null };
    } else if (this.op === "insert" || this.op === "upsert") {
      const baru = [];
      for (const v of this.nilai) {
        const row = normTs({ ...skema[t].def(), ...salin(v) });
        if (skema[t].identity && row.id == null) row.id = ++seq[t];
        if (this.op === "upsert") {
          const ada = data[t].find((r) => this.onConflict.every((c) => r[c] === row[c]));
          if (ada) { Object.assign(ada, salin(v)); normTs(ada); baru.push(ada); continue; }
        }
        const e = cekUnik(t, row) || cekFk(t, row);
        if (e) return { data: null, error: e };
        data[t].push(row);
        baru.push(row);
      }
      hasil = baru;
    } else if (this.op === "update") {
      hasil = data[t].filter((r) => this.cocok(r));
      for (const r of hasil) {
        const calon = normTs({ ...r, ...salin(this.nilai) });
        const e = cekUnik(t, calon, r);
        if (e) return { data: null, error: e };
        Object.assign(r, calon);
      }
    } else if (this.op === "delete") {
      hasil = data[t].filter((r) => this.cocok(r));
      data[t] = data[t].filter((r) => !this.cocok(r));
      hapusBerantai(t, hasil);
    }
    if (this.op !== "select" && !this.kembalikan) return { data: null, error: null };
    for (const [k, asc] of [...this.urut].reverse()) {
      hasil = [...hasil].sort((a, b) => (asc ? 1 : -1) * cmp(a[k], b[k]));
    }
    if (this.rentang) hasil = hasil.slice(this.rentang[0], this.rentang[1] + 1);
    hasil = hasil.slice(0, MAX_ROWS); // max_rows PostgREST
    statistik.maksBaris = Math.max(statistik.maksBaris, hasil.length);
    const rows = this.proyeksi(hasil);
    if (this.satu) {
      if (rows.length === 1) return { data: rows[0], error: null };
      if (rows.length === 0 && this.satu === "maybe") return { data: null, error: null };
      return { data: null, error: err("PGRST116", "JSON object requested, multiple (or no) rows returned") };
    }
    return { data: rows, error: null };
  }
}
function cmp(a, b) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  const ta = Date.parse(a), tb = Date.parse(b);
  if (typeof a === "string" && /^\d{4}-\d\d-\d\dT/.test(a) && !isNaN(ta) && !isNaN(tb)) return ta - tb;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

// Storage tiruan: bucket "gambar-soal" (publik). Isi berkas disimpan di memori.
export const berkas = new Map(); // "bucket/path" -> { bytes, tipe }
export const bucketAda = new Set(["gambar-soal"]);
function storage(url) {
  return {
    from: (bucket) => ({
      async upload(p, bytes, o) {
        if (!bucketAda.has(bucket)) return { data: null, error: { message: "Bucket not found", statusCode: "404" } };
        const k = bucket + "/" + p;
        if (berkas.has(k) && !o?.upsert) return { data: null, error: { message: "The resource already exists" } };
        berkas.set(k, { bytes: Buffer.from(bytes), tipe: o?.contentType || "application/octet-stream" });
        return { data: { path: p }, error: null };
      },
      getPublicUrl(p) { return { data: { publicUrl: `${url}/storage/v1/object/public/${bucket}/${p}` } }; },
      async remove(paths) { for (const p of paths) berkas.delete(bucket + "/" + p); return { data: paths.map((name) => ({ name })), error: null }; },
    }),
  };
}

export function createClient(url) {
  return { from: (t) => new Builder(t), storage: storage(url) };
}
export function reset() {
  berkas.clear();
  for (const k of Object.keys(data)) data[k] = [];
  seq.soal = 0; seq.log_jawaban = 0;
}

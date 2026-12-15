// Server uji: menyajikan file statis repo + menjalankan Edge Function (dibundel
// dengan esbuild, supabase-js diganti database tiruan) di Node.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dir, "..");
const PORT = Number(process.env.PORT || 8787);
export const ANON = "uji-anon-key";
export const PIN = "Rahasia123";

// --- shim Deno ---
let handler = null;
globalThis.Deno = {
  serve: (h) => { handler = h; },
  env: { get: (k) => ({ SUPABASE_URL: `http://localhost:${PORT}`, SUPABASE_SERVICE_ROLE_KEY: "mock-service" })[k] },
};

const out = path.join(__dir, ".build/api.mjs");
await build({
  entryPoints: [path.join(ROOT, "supabase/functions/api/index.ts")],
  bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "warning",
  plugins: [{
    name: "mock-supabase",
    setup(b) {
      b.onResolve({ filter: /^npm:@supabase\/supabase-js/ }, () => ({ path: path.join(__dir, "mock-supabase.mjs"), external: true }));
    },
  }],
});
const mock = await import(path.join(__dir, "mock-supabase.mjs"));
await import(out + "?t=" + Date.now());
if (!handler) throw new Error("Deno.serve tidak dipanggil");

function aturPin(pin) {
  const h = crypto.createHash("sha256").update("stain:" + pin.toUpperCase()).digest("hex");
  mock.data.config = mock.data.config.filter((r) => !["pin_hash", "pin_gagal", "pin_kunci"].includes(r.kunci) && !r.kunci.startsWith("pin_gagal:"));
  mock.data.config.push({ kunci: "pin_hash", nilai: h });
}
function awal() {
  mock.reset();
  mock.data.config.push({ kunci: "nama_dosen", nilai: "Dr. Fadhlurrahman Armi, Lc., M.A." });
  aturPin(PIN);
}
awal();

// Catatan semua respons ke mahasiswa untuk diperiksa (kunci tidak boleh bocor).
export const catatanMhs = [];

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json" };

function bacaBody(req) {
  return new Promise((res) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => res(Buffer.concat(c))); });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname === "/functions/v1/api") {
      const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
      if (req.method !== "OPTIONS") {
        // Meniru "Verify JWT": wajib membawa anon key.
        if (req.headers.authorization !== `Bearer ${ANON}` || req.headers.apikey !== ANON) {
          res.writeHead(401, { ...cors, "Content-Type": "application/json" });
          return res.end(JSON.stringify({ code: 401, message: "Invalid JWT" }));
        }
      }
      const body = await bacaBody(req);
      const r = await handler(new Request(url, { method: req.method, headers: req.headers, body: req.method === "POST" ? body : undefined }));
      const teks = await r.text();
      if (req.method === "POST") {
        try {
          const j = JSON.parse(body.toString());
          if (j.fn !== "dosen") catatanMhs.push({ fn: j.fn, respons: teks });
        } catch { /* abaikan */ }
      }
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(teks);
    }
    if (url.pathname.startsWith("/storage/v1/object/public/")) {
      const b = mock.berkas.get(decodeURIComponent(url.pathname.slice(26)));
      if (!b) { res.writeHead(404); return res.end("not found"); }
      res.writeHead(200, { "Content-Type": b.tipe });
      return res.end(b.bytes);
    }
    if (url.pathname.startsWith("/__uji/")) {
      const aksi = url.pathname.slice(7);
      let hasil = null;
      if (aksi === "awal") { awal(); catatanMhs.length = 0; hasil = "ok"; }
      else if (aksi === "data") hasil = mock.data;
      else if (aksi === "catatan") hasil = catatanMhs;
      else if (aksi === "statistik") hasil = mock.statistik;
      else if (aksi === "berkas") hasil = [...mock.berkas.keys()];
      else if (aksi === "geser") {
        // mundurkan batas sesi (simulasi waktu habis)
        const detik = Number(url.searchParams.get("detik") || 0);
        for (const s of mock.data.sesi) if (s.nim === url.searchParams.get("nim")) s.batas = new Date(Date.now() + detik * 1000).toISOString();
        hasil = "ok";
      } else if (aksi === "isi") {
        // isi banyak baris untuk menguji paginasi
        const n = Number(url.searchParams.get("n") || 0);
        const kid = url.searchParams.get("kuis");
        for (let i = 0; i < n; i++) {
          const nim = "P" + String(i).padStart(6, "0");
          const id = crypto.randomUUID();
          mock.data.sesi.push({ id, kuis_id: kid, nim, nama: "Peserta " + i, token: "x", urutan: {}, mulai: new Date().toISOString(), batas: new Date().toISOString(), selesai: new Date().toISOString() });
          mock.data.log_jawaban.push({ id: 100000 + i, kuis_id: kid, sesi_id: id, nim, nama: "Peserta " + i, jawaban: {}, poin: 0, poin_maks: 1, skor: i % 101, benar: 0, jumlah: 1, detail: {}, mulai: null, waktu_kirim: new Date(Date.now() - 7200e3).toISOString(), durasi_detik: 60, otomatis: false });
        }
        hasil = mock.data.log_jawaban.length;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(hasil));
    }
    if (url.pathname === "/config.js" && !process.env.CONFIG_ASLI) {
      res.writeHead(200, { "Content-Type": MIME[".js"] });
      return res.end(`var SUPABASE_URL = "http://localhost:${PORT}";\nvar SUPABASE_ANON_KEY = "${ANON}";\n`);
    }
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      res.writeHead(404); return res.end("404");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    console.error(e);
    res.writeHead(500); res.end(String(e));
  }
});
server.listen(PORT, () => console.log(`Server uji di http://localhost:${PORT}`));

// Uji ujung-ke-ujung dengan Playwright: panel dosen + mahasiswa (laptop & HP).
import { createRequire } from "node:module";
const { chromium, devices } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE || "http://localhost:8787";
const PIN = "Rahasia123";
const SS = process.env.SS || path.join(path.dirname(new URL(import.meta.url).pathname), "tangkapan");
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
fs.mkdirSync(SS, { recursive: true });
let n = 0, gagal = 0;
const lulus = (m) => console.log(`  ✓ ${++n}. ${m}`);
function cek(kondisi, m) { if (!kondisi) { gagal++; console.log(`  ✗ ${m}`); throw new Error(m); } lulus(m); }
const uji = (b) => fetch(BASE + "/__uji/" + b).then((r) => r.json());
const jeda = (ms) => new Promise((r) => setTimeout(r, ms));
/** Nilai tersimpan di server (hanya dosen yang melihatnya). */
const skorLog = async (kuis, nim) => Number((await uji("data")).log_jawaban.find((l) => l.kuis_id === kuis && l.nim === nim)?.skor);
/** Layar mahasiswa setelah mengirim: hanya "Jawaban Anda telah terkirim", tanpa angka nilai. */
const hanyaTerkirim = async (pg) => {
  const t = await pg.textContent("#vHasil .hasil");
  return t.includes("Jawaban Anda telah terkirim") && !/dari 100|Soal benar|Poin|Nilai sementara/i.test(t) && await pg.locator("#hSkor, #hCincin").count() === 0;
};

await uji("awal");
const browser = await chromium.launch();
// tur panduan dimatikan untuk uji biasa; konteks dengan { __tur: true } menguji tur
const bukaKonteks = browser.newContext.bind(browser);
browser.newContext = async (o = {}) => {
  const { __tur, ...opsi } = o; const c = await bukaKonteks(opsi);
  if (!__tur) await c.addInitScript(() => { try { localStorage.setItem("stain-tur-semua", "1"); } catch (e) { /* abaikan */ } });
  return c;
};
const galatKonsol = [];
function pantauKonsol(page, nama) {
  page.on("console", (m) => { if (m.type() === "error") galatKonsol.push(`[${nama}] ${m.text()}`); });
  page.on("pageerror", (e) => galatKonsol.push(`[${nama}] pageerror: ${e.message}`));
  page.on("requestfailed", (r) => { if (!/favicon|fonts\.(googleapis|gstatic)\.com/.test(r.url())) galatKonsol.push(`[${nama}] requestfailed ${r.url()}`); });
}
async function tanpaGeserHorizontal(page, label) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  cek(r.sw <= r.w, `${label}: tanpa scroll horizontal (${r.sw} ≤ ${r.w})`);
}
const ss = (page, nama) => page.screenshot({ path: path.join(SS, nama + ".png"), fullPage: true });

// ====================== DOSEN (laptop) ======================
const ctxD = await browser.newContext({ viewport: { width: 1366, height: 820 }, acceptDownloads: true });
await ctxD.addInitScript(() => { window.print = () => { window.__dicetak = (window.__dicetak || 0) + 1; }; });
const d = await ctxD.newPage(); pantauKonsol(d, "dosen");
await d.goto(BASE + "/");
await d.waitForURL(/dosen\.html/);
cek(true, "index.html tanpa parameter → dosen.html");
const robots = await d.locator('meta[name="robots"]').getAttribute("content");
cek(/noindex/.test(robots), "panel dosen memakai meta noindex");
await d.fill("#inPin", "salah1");
await d.click("#btnLihatPin");
cek(await d.getAttribute("#inPin", "type") === "text", "tombol tampilkan PIN");
await d.click("#btnLihatPin");
cek(await d.getAttribute("#inPin", "type") === "password", "tombol sembunyikan PIN");
await d.click("#btnMasuk");
await d.waitForFunction(() => document.querySelector("#pesanLogin").textContent.includes("PIN salah"));
cek(true, "PIN salah → pesan (dengan jeda server)");
await d.fill("#inPin", PIN.toLowerCase());
await d.click("#btnMasuk");
await d.waitForSelector("#vApp:not([hidden]) .stat");
cek(true, "login PIN benar → Beranda");
await ss(d, "01-dosen-beranda");

// --- draf otomatis ---
await d.click('[data-hal="kuis"]');
await d.click('[data-a="baru"]');
await d.fill("#edJudul", "Draf Percobaan");
await d.fill("#se-0 textarea[data-f=teks]", "Soal draf");
await jeda(900);
await d.click('[data-hal="beranda"]');
await d.click('.modal [data-v="1"]'); // Tinggalkan
await d.click('[data-hal="kuis"]');
await d.click('[data-a="baru"]');
await d.waitForSelector("#pulihkanDraf");
await d.click("#pulihkanDraf");
cek(await d.inputValue("#edJudul") === "Draf Percobaan", "draf otomatis tersimpan & dapat dipulihkan");

// --- buat kuis 4 jenis soal ---
await d.fill("#edJudul", "Kuis 1 — Ulumul Hadis");
await d.fill("#edDesk", "Kerjakan dengan jujur.");
await d.fill("#edDurasi", "15");
await d.fill("#se-0 textarea[data-f=teks]", "Siapa penyusun kitab Al-Muwaththa'?");
for (const [j, t] of ["Imam Syafi'i", "Imam Malik", "Imam Ahmad", "Imam Abu Hanifah"].entries()) await d.fill(`#se-0 input[data-f=opsi][data-j="${j}"]`, t);
await d.check('#se-0 input[data-f=kunci][data-j="1"]');
await d.click('[data-tambah="PGK"]');
await d.fill("#se-1 textarea[data-f=teks]", "Manakah yang termasuk Kutubus Sittah?");
for (const [j, t] of ["Shahih Bukhari", "Sunan Abu Dawud", "Al-Umm", "Sunan Ibnu Majah"].entries()) await d.fill(`#se-1 input[data-f=opsi][data-j="${j}"]`, t);
for (const j of [0, 1, 3]) await d.check(`#se-1 input[data-f=kunci][data-j="${j}"]`);
await d.fill("#se-1 input[data-f=bobot]", "2");
await d.click('[data-tambah="BS"]');
await d.fill("#se-2 textarea[data-f=teks]", "Hadis ahad selalu berstatus dhaif.");
await d.check('#se-2 input[data-f=kunciBS][value="false"]');
await d.click('[data-tambah="IS"]');
await d.fill("#se-3 textarea[data-f=teks]", "Ilmu tentang sanad dan matan disebut ilmu …");
await d.fill("#se-3 input[data-f=kunciIS]", "Mustalah Hadis; Musthalah al-Hadits");
cek(await d.locator(".soal-ed").count() === 4, "editor visual: 4 jenis soal (PG, PGK, BS, IS)");
// tempel Aiken
await d.click('[data-a="aiken"]');
await d.fill("#aikenTeks", "Rawi hadis terbanyak adalah\nA. Abu Hurairah\nB. Aisyah\nC. Anas bin Malik\nANSWER: A\n\nHadis mutawatir bersifat qath'i.\nANSWER: BENAR\nBOBOT: 1.5\n\nSoal rusak\nA. satu\nB. dua\nANSWER: Z");
await d.waitForFunction(() => document.querySelector("#aikenInfo").textContent.includes("2 soal terbaca"));
await d.click('.modal [data-v="1"]');
cek(await d.locator(".soal-ed").count() === 6, "tempel format Aiken menambah 2 soal (soal rusak dilewati)");
cek(await d.locator("#se-5 select[data-f=jenis]").inputValue() === "BS", "Aiken ANSWER: BENAR → soal Benar/Salah");
// hapus soal Aiken ke-2 agar 5 soal
await d.click("#se-5 [data-a=hapus]");
await d.click('.modal [data-v="1"]');
await d.click('[data-a="pratinjau"] >> nth=0');
await d.waitForSelector(".prev-soal");
cek(await d.locator(".prev-soal").count() === 5, "pratinjau menampilkan 5 soal");
await ss(d, "02-dosen-pratinjau");
await d.click('.modal [data-v="1"]');
await d.check('[data-m="aktif"]');
await ss(d, "03-dosen-editor");
await d.click('[data-a="simpan"]');
await d.waitForSelector("#bgUrl");
const tautan = await d.inputValue("#bgUrl");
const KID = new URL(tautan).searchParams.get("kuis");
cek(tautan === `${BASE}/mahasiswa.html?kuis=${KID}`, "Bagikan: tautan dibentuk dari folder halaman (" + tautan + ")");
const [unduhan] = await Promise.all([d.waitForEvent("download"), d.click("#bgUnduh")]);
const isiUndangan = fs.readFileSync(await unduhan.path(), "utf8");
cek(isiUndangan.includes(tautan) && isiUndangan.includes("Kuis 1") && isiUndangan.includes("data:image/png;base64"), "unduh file HTML undangan (berisi tautan & logo)");
await ss(d, "04-dosen-bagikan");
await d.click('.modal [data-v="0"]');
cek(!(await d.evaluate(() => localStorage.getItem("stain-draf:baru"))), "draf dihapus setelah kuis tersimpan");

// ====================== MAHASISWA (laptop) ======================
const ctxM = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const m = await ctxM.newPage(); pantauKonsol(m, "mhs-laptop");
await m.goto(tautan);
await m.waitForSelector(`[data-mulai="${KID}"]`);
await ss(m, "05-mhs-beranda-laptop");
cek(await m.locator(".cara-k").count() === 4 && await m.locator(".jenis-j li").count() === 5, "halaman mahasiswa: kartu cara mengerjakan (4) dan jenis soal (5)");
const tinggiKepala = await m.evaluate(() => document.querySelector(".kepala").getBoundingClientRect().height);
cek(Math.abs(tinggiKepala - 83) <= 4, `kepala halaman mahasiswa ringkas (~80px; ${tinggiKepala}px)`);
await m.click(`[data-mulai="${KID}"]`);
cek(await m.locator(".toast.on").count() === 1, "mulai tanpa identitas → peringatan");
await m.fill("#inNama", "Ahmad Fauzan");
await m.fill("#inNim", "2301010001");
await m.click(`[data-mulai="${KID}"]`);
await m.click('.modal [data-v="1"]');
await m.waitForSelector("#vKerja:not([hidden]) .soal");
cek(await m.locator(".soal").count() === 5, "mahasiswa menerima 5 soal");
cek(await m.isVisible("#latarFoto"), "latar foto kampus samar saat mengerjakan");
const opa = await m.evaluate(() => getComputedStyle(document.querySelector("#latarFoto")).opacity);
cek(Number(opa) === 0.2, "opasitas latar foto 20%");
async function jawabSemua(page, benar = true) {
  const kartu = page.locator(".soal");
  const hp = await page.isVisible("#hpBerikut");
  for (let i = 0; i < await kartu.count(); i++) {
    if (hp) { await page.evaluate((x) => keSoal(x), i); await jeda(250); } // HP: satu soal per layar
    const k = kartu.nth(i); const t = await k.locator(".tks").textContent();
    const pilih = (teks) => k.locator(".opsi", { hasText: teks }).first().click();
    if (t.includes("Muwaththa")) await pilih(benar ? "Imam Malik" : "Imam Ahmad");
    else if (t.includes("Kutubus")) { for (const x of benar ? ["Shahih Bukhari", "Sunan Abu Dawud", "Ibnu Majah"] : ["Shahih Bukhari"]) await pilih(x); }
    else if (t.includes("ahad")) await pilih(benar ? "Salah" : "Benar");
    else if (t.includes("sanad")) await k.locator("input").fill(benar ? "musthalah AL-HADITS." : "Rijal");
    else if (t.includes("Rawi")) await pilih(benar ? "Abu Hurairah" : "Aisyah");
  }
}
await m.click("#btnKirim");
await m.waitForSelector(".modal .loncat button");
cek(await m.locator(".modal [data-loncat]").count() === 5, "konfirmasi kirim menampilkan nomor soal yang belum dijawab");
await m.click('[data-loncat="3"]');
await jeda(300);
cek(await m.locator(".modal").count() === 0 && await m.evaluate(() => document.querySelector("#soal-3").classList.contains("sorot")), "ketuk nomor → langsung ke soal itu");
await jawabSemua(m, true);
await jeda(400);
cek((await m.textContent("#kTerjawab")).startsWith("5/5"), "progres 5/5 terjawab");
const ls = await m.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("stain-kuis:")));
cek(ls.length === 1, "jawaban tersimpan otomatis di localStorage");
await ss(m, "06-mhs-mengerjakan-laptop");
await m.click("#btnKirim");
await m.click('.modal [data-v="1"]');
await m.waitForSelector("#vHasil:not([hidden])");
await jeda(600);
cek(await hanyaTerkirim(m), "setelah kirim: mahasiswa hanya melihat \"Jawaban Anda telah terkirim\" (tanpa nilai)");
cek(await skorLog(KID, "2301010001") === 100, "nilai 100 tetap tersimpan di server untuk dosen");
await ss(m, "07-mhs-hasil-laptop");
// tidak bisa mengulang
await m.click("#btnKembali");
await m.click(`[data-mulai="${KID}"]`);
await m.click('.modal [data-v="1"]');
await m.waitForFunction(() => document.querySelector("#toast").textContent.includes("sudah mengerjakan"));
await m.waitForSelector("#vHasil:not([hidden])"); await jeda(600);
cek(await hanyaTerkirim(m) && await m.isHidden("#vKerja"), "NIM yang sama tidak bisa mengulang, konfirmasi terkirim ditampilkan");
// nama sama, NIM lain → ditolak
await m.click("#btnKembali"); await m.waitForSelector(`[data-mulai="${KID}"]`);
await m.fill("#inNama", "ahmad  FAUZAN"); await m.fill("#inNim", "2301019999");
await m.click(`[data-mulai="${KID}"]`); await m.click('.modal [data-v="1"]');
await m.waitForFunction(() => document.querySelector("#toast").textContent.includes("sudah dipakai"));
cek(await m.isHidden("#vKerja") && !(await m.textContent("#toast")).includes("2301010001"), "nama yang sama dengan NIM lain tidak bisa mengerjakan kuis yang sama (NIM pemilik tidak disebut)");
await m.fill("#inNama", "Ahmad Fauzan"); await m.fill("#inNim", "2301010001");

// ====================== MAHASISWA (HP 390px) ======================
const ctxH = await browser.newContext({ ...devices["iPhone 13"] });
const h = await ctxH.newPage(); pantauKonsol(h, "mhs-hp");
await h.goto(`${BASE}/index.html?kuis=${KID}`);
await h.waitForURL(/mahasiswa\.html\?kuis=/);
cek(true, "index.html?kuis=ID → mahasiswa.html");
await h.waitForSelector(`[data-mulai="${KID}"]`);
await tanpaGeserHorizontal(h, "HP beranda mahasiswa");
await ss(h, "08-mhs-beranda-hp");
await h.fill("#inNama", "=HYPERLINK(\"http://x\") Budi");
await h.fill("#inNim", "2301010002");
await h.tap(`[data-mulai="${KID}"]`);
await h.tap('.modal [data-v="1"]');
await h.waitForSelector("#vKerja:not([hidden]) .soal.tampil");
cek(await h.locator(".soal:visible").count() === 1 && await h.isVisible("#soal-0"), "HP: satu soal per layar");
await h.tap("#hpBerikut"); await jeda(300);
cek(await h.isVisible("#soal-1") && !(await h.isVisible("#soal-0")) && (await h.textContent("#hpNo")).trim() === "2 / 5", "HP: tombol Berikutnya → soal 2 (penunjuk 2 / 5)");
await h.tap("#hpPeta"); await h.waitForSelector("#kSamping.buka"); await jeda(300);
await ss(h, "09a-mhs-hp-peta-soal");
await h.tap('#kNav [data-ke="4"]'); await jeda(350);
cek(await h.isVisible("#soal-4") && await h.locator("#kSamping.buka").count() === 0 && (await h.textContent("#hpBerikut")).includes("Kirim"), "HP: peta nomor → langsung ke soal 5; soal terakhir menampilkan tombol Kirim");
await h.tap("#hpSebelum"); await jeda(300);
cek(await h.isVisible("#soal-3"), "HP: tombol Sebelumnya");
await jawabSemua(h, false);
await jeda(500);
await tanpaGeserHorizontal(h, "HP saat mengerjakan");
await ss(h, "09-mhs-mengerjakan-hp");
// muat ulang → jawaban dipulihkan
await h.reload();
await h.waitForSelector("#btnLanjut");
await h.tap("#btnLanjut");
await h.waitForSelector("#vKerja:not([hidden]) .soal.tampil");
await jeda(300);
cek((await h.textContent("#kTerjawab")).startsWith("5/5"), "setelah muat ulang: sesi dilanjutkan, jawaban dipulihkan dari localStorage");
// waktu habis → terkirim otomatis
await fetch(`${BASE}/__uji/geser?nim=2301010002&detik=3`);
await h.reload();
await h.waitForSelector("#btnLanjut"); await h.tap("#btnLanjut");
await h.waitForSelector("#vHasil:not([hidden])", { timeout: 15000 });
await jeda(600);
const skorHp = await skorLog(KID, "2301010002");
cek(await hanyaTerkirim(h) && skorHp === 0, "waktu habis → jawaban terkirim otomatis, mahasiswa tidak melihat nilai (tersimpan " + skorHp + ")");
await tanpaGeserHorizontal(h, "HP hasil");
await ss(h, "10-mhs-hasil-hp");

// mahasiswa ketiga mulai & masih mengerjakan (untuk Pantau)
const m3 = await ctxM.newPage(); pantauKonsol(m3, "mhs3");
await m3.goto(tautan);
await m3.fill("#inNama", "Citra Lestari"); await m3.fill("#inNim", "2301010003");
await m3.click(`[data-mulai="${KID}"]`); await m3.click('.modal [data-v="1"]');
await m3.waitForSelector("#vKerja:not([hidden]) .soal");

// ====================== DOSEN: pantau, hasil, analisis ======================
await d.click('[data-hal="pantau"]');
await d.waitForSelector("#pAktif table");
cek((await d.textContent("#pAktif")).includes("Citra Lestari"), "Pantau: mahasiswa yang sedang mengerjakan tampil");
cek((await d.textContent("#pSelesai")).includes("Ahmad Fauzan"), "Pantau: yang baru selesai tampil");
const info1 = await d.textContent("#pInfo");
await jeda(2200);
const info2 = await d.textContent("#pInfo");
cek(/berikutnya \d+ dtk/.test(info2) && info1 !== info2, "Pantau: hitung mundur segarkan otomatis 15 dtk");
await ss(d, "11-dosen-pantau");
await d.click('[data-hal="hasil"]');
await d.waitForSelector("#hIsi table");
const teksHasil = await d.textContent("#hIsi");
cek(teksHasil.includes("Ahmad Fauzan") && teksHasil.includes("2301010002"), "Hasil per kuis menampilkan peserta");
cek(teksHasil.includes("Otomatis"), "Hasil menandai pengiriman otomatis");
const [csvH] = await Promise.all([d.waitForEvent("download"), d.click('[data-a="csv"]')]);
const isiCsv = fs.readFileSync(await csvH.path(), "utf8");
cek(isiCsv.includes(`"'=HYPERLINK(""http://x"") Budi"`), "CSV aman dari formula injection");
await ss(d, "12-dosen-hasil");
await d.click('[data-a="analisis"]');
await d.waitForSelector(".butir");
cek(await d.locator(".butir").count() === 5, "analisis butir soal untuk 5 soal");
cek((await d.textContent("#hIsi")).includes("Daya beda"), "analisis menampilkan p dan D");
await ss(d, "13-dosen-analisis");

// ====================== DOSEN: ubah kunci setelah ada peserta ======================
await d.click('[data-hal="kuis"]');
await d.click(`[data-ubah="${KID}"]`);
await d.waitForSelector(".soal-ed");
cek((await d.textContent("#utama")).includes("dikunci"), "editor: peringatan kuis terkunci");
cek(await d.isDisabled("#se-0 select[data-f=jenis]") && await d.isDisabled('[data-tambah="PG"]') && await d.isDisabled("#se-0 [data-a=hapus]"), "jumlah & jenis soal dikunci");
// ubah kunci soal Muwaththa' ke "Imam Ahmad" (jawaban Budi) → Budi naik, Ahmad turun
await d.check('#se-0 input[data-f=kunci][data-j="2"]');
await d.fill("#se-0 textarea[data-f=teks]", "Siapa penyusun kitab Al-Muwaththa'? (diperbaiki)");
await d.click('[data-a="simpan"]');
await d.click('.modal [data-v="1"]');
await d.waitForSelector(".toast.on.sukses");
cek((await d.textContent("#toast")).includes("dihitung ulang"), "simpan → nilai dihitung ulang");
const hs = await (await fetch(BASE + "/__uji/data")).json();
const sk = Object.fromEntries(hs.log_jawaban.map((l) => [l.nim, l.skor]));
// bobot total: 1+2+1+1+1=6. Ahmad: semua benar kecuali soal 1 → 5/6. Budi: soal 1 benar → 1/6
cek(sk["2301010001"] === 83.33 && sk["2301010002"] === 16.67, `nilai ulang benar (Ahmad ${sk["2301010001"]}, Budi ${sk["2301010002"]})`);

// ====================== DOSEN: salin kuis, reset, rekap ======================
await d.click(`[data-salin="${KID}"]`);
await d.waitForSelector("#edJudul");
cek((await d.inputValue("#edJudul")).startsWith("Salinan"), "salin kuis membuka editor salinan");
cek(!(await d.isDisabled('[data-tambah="PG"]')), "salinan tidak terkunci");
await d.fill("#edJudul", "Kuis 2 — Salinan");
await d.check('[data-m="aktif"]');
await d.click('[data-a="simpan"]');
await d.waitForSelector("#bgUrl");
const K2 = new URL(await d.inputValue("#bgUrl")).searchParams.get("kuis");
await d.click('.modal [data-v="0"]');
cek(K2 && K2 !== KID, "kuis salinan tersimpan dengan ID baru");
// Ahmad mengerjakan kuis 2 lewat API (semua salah)
const api = (fn, args) => fetch(BASE + "/functions/v1/api", { method: "POST", headers: { "Content-Type": "application/json", apikey: "uji-anon-key", Authorization: "Bearer uji-anon-key" }, body: JSON.stringify({ fn, args }) }).then((r) => r.json());
const s2 = (await api("mulai", { kuis: K2, nama: "Ahmad Fauzan", nim: "2301010001" })).ok;
await api("kirim", { sesi: s2.sesi, token: s2.token, jawaban: {} });
// reset Citra (belum kirim) dari halaman hasil
await d.click('[data-hal="hasil"]');
await d.waitForSelector("#hPilih");
await d.selectOption("#hPilih", KID);
await d.waitForSelector("#hIsi table");
await d.click('[data-reset="2301010003"]');
await d.click('.modal [data-v="1"]');
await d.waitForSelector(".toast.on.sukses");
await jeda(500);
cek(!(await d.textContent("#hIsi")).includes("Citra Lestari"), "reset mahasiswa menghapus sesi");
// rincian jawaban + koreksi manual
await d.click('[data-detail="2301010001"]');
await d.waitForSelector("#hIsi .butir");
const skorAwal = await d.textContent(".skor-besar");
cek(await d.locator("#hIsi .butir").count() === 5 && skorAwal === "83,33", "rincian jawaban mahasiswa (5 soal, kunci terlihat dosen)");
await ss(d, "13b-dosen-rincian-jawaban");
await d.locator('[data-koreksi="0"]').first().click();
await d.waitForSelector(".toast.on.sukses");
await d.waitForFunction((x) => document.querySelector(".skor-besar").textContent !== x, skorAwal);
cek((await d.textContent("#hIsi")).includes("Dikoreksi dosen"), "koreksi manual: anggap salah → nilai turun");
await d.click('[data-koreksi=""]');
await d.waitForFunction((x) => document.querySelector(".skor-besar")?.textContent === x, skorAwal);
cek(true, "kembalikan penilaian otomatis → nilai kembali seperti semula");
await d.click('#hIsi [data-a="segar"]');
await d.waitForSelector("#hIsi table");
// rekap
await d.click('[data-hal="rekap"]');
await d.waitForSelector("#rTabel table");
await d.fill(`[data-bobot="${K2}"]`, "3");
await d.fill("#rMatkul", "Ulumul Hadis");
await jeda(200);
const akhir = async () => d.$$eval("#rTabel tbody tr", (tr) => Object.fromEntries(tr.map((r) => [r.children[1].textContent, r.lastElementChild.textContent])));
let a1 = await akhir();
// nol: Ahmad (83.33*1 + 0*3)/4 = 20.83 ; Budi (16.67*1 + 0*3)/4 = 4.17
cek(a1["2301010001"] === "20,83" && a1["2301010002"] === "4,17", `rekap berbobot, tidak ikut = 0 (${JSON.stringify(a1)})`);
await d.uncheck("#rNol");
a1 = await akhir();
// hanya diikuti: Ahmad (83.33 + 0*3)/4 = 20.83 ; Budi 16.67
cek(a1["2301010001"] === "20,83" && a1["2301010002"] === "16,67", `rekap: hanya kuis yang diikuti (${JSON.stringify(a1)})`);
await d.uncheck(`[data-pilih="${K2}"]`);
a1 = await akhir();
cek(a1["2301010001"] === "83,33", "rekap: centang kuis yang dirata-rata");
await d.check(`[data-pilih="${K2}"]`); await d.check("#rNol");
await ss(d, "14-dosen-rekap");
const [csvR] = await Promise.all([d.waitForEvent("download"), d.click('[data-a="csv"]')]);
const isiR = fs.readFileSync(await csvR.path(), "utf8");
cek(isiR.includes("Nilai Akhir") && isiR.includes("20,83") && isiR.includes(`"'=HYPERLINK`), "CSV rekap (bobot, poin, nilai akhir, aman)");
await d.click('[data-a="cetak"]');
await d.waitForFunction(() => window.__dicetak === 1);
cek((await d.textContent("#cetak")).includes("LEMBAR NILAI") && (await d.textContent("#cetak")).includes("Ulumul Hadis"), "lembar nilai siap cetak");
await d.emulateMedia({ media: "print" });
await d.screenshot({ path: path.join(SS, "15-lembar-cetak.png"), fullPage: true });
await d.emulateMedia({ media: "screen" });

// ====================== VERSI 3: gambar, esai, pembahasan, pindah tab, waktu tambahan ======================
await d.click('[data-hal="kuis"]');
await d.click('[data-a="baru"]');
await d.waitForSelector("#edJudul");
await d.fill("#edJudul", "Kuis 3 — Esai & Gambar");
await d.fill("#edDurasi", "20");
await d.fill("#se-0 textarea[data-f=teks]", "Perhatikan kaligrafi berikut. Huruf pertamanya adalah …");
for (const [j, t] of ["Alif", "Ba", "Ta", "Tsa"].entries()) await d.fill(`#se-0 input[data-f=opsi][data-j="${j}"]`, t);
await d.check('#se-0 input[data-f=kunci][data-j="0"]');
const [pemilih] = await Promise.all([d.waitForEvent("filechooser"), d.click('#se-0 [data-a="gambar"]')]);
await pemilih.setFiles(path.join(ROOT, "gambar/logo.png"));
await d.waitForSelector("#se-0 .gambar-ed img");
cek((await uji("berkas")).length === 1 && await d.locator("#se-0 .gambar-ed img").evaluate((i) => i.complete && i.naturalWidth > 0), "editor: unggah gambar soal ke Storage (pratinjau tampil)");
await d.click("#se-0 .bahas-ed summary");
await d.fill("#se-0 textarea[data-f=pembahasan]", "Huruf pertama pada kaligrafi tersebut adalah alif.");
await d.click('[data-tambah="ES"]');
await d.fill("#se-1 textarea[data-f=teks]", "Jelaskan syarat-syarat hadis sahih!");
await d.fill("#se-1 textarea[data-f=kunciES]", "PEDOMAN-RAHASIA: sanad bersambung, adil, dhabith");
await d.fill("#se-1 input[data-f=bobot]", "4");
cek(await d.locator("#se-1 select[data-f=jenis]").inputValue() === "ES", "editor: soal esai dengan pedoman penilaian");
await ss(d, "18-dosen-editor-esai-gambar");
await d.check('[data-m="aktif"]');
await d.click('[data-a="simpan"]');
await d.waitForSelector("#bgUrl");
const tautan3 = await d.inputValue("#bgUrl"); const K3 = new URL(tautan3).searchParams.get("kuis");
await d.click('.modal [data-v="0"]');
cek(!!K3, "kuis berisi gambar, esai, dan pembahasan tersimpan");

const m4 = await ctxM.newPage(); pantauKonsol(m4, "mhs-v3");
await m4.goto(tautan3);
await m4.fill("#inNama", "Dewi Lestari"); await m4.fill("#inNim", "2301010004");
await m4.click(`[data-mulai="${K3}"]`); await m4.click('.modal [data-v="1"]');
await m4.waitForSelector("#vKerja:not([hidden]) .soal");
cek(await m4.locator("#soal-0 .gambar-soal img").evaluate((i) => i.complete && i.naturalWidth > 0), "mahasiswa: gambar soal tampil");
await m4.click("#soal-0 .gambar-soal"); await m4.waitForSelector(".lihat-gambar img");
await m4.click(".lihat-gambar"); cek(await m4.locator(".lihat-gambar").count() === 0, "mahasiswa: gambar dapat diperbesar lalu ditutup");
await m4.locator("#soal-0 .opsi", { hasText: "Alif" }).click();
await m4.fill("#soal-1 textarea", "Sanadnya bersambung, perawinya adil dan dhabith.");
cek((await m4.textContent("#soal-1 [data-hitung]")).startsWith("48 / 5000") && (await m4.textContent("#kTerjawab")).startsWith("2/2"), "mahasiswa: kotak esai dengan penghitung karakter");
const ubahTampak = (st) => m4.evaluate((s) => { Object.defineProperty(document, "visibilityState", { value: s, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, st);
await ubahTampak("hidden"); await jeda(200); await ubahTampak("visible");
await m4.waitForSelector("#kTab:not([hidden])");
cek((await m4.textContent("#kTab")).includes("1 kali"), "pindah tab tercatat & mahasiswa diberi peringatan");
await jeda(800);
await d.click('[data-hal="pantau"]'); await d.waitForSelector("#pAktif table");
const barisDewi = d.locator("#pAktif tr", { hasText: "Dewi Lestari" });
const teksDewi = await barisDewi.textContent();
cek(teksDewi.includes("1×") && teksDewi.includes("Terhubung"), "Pantau: kolom pindah tab (1×) dan koneksi (Terhubung)");
await barisDewi.locator("[data-waktu]").click();
await d.click('.modal [data-m="15"]'); await d.click('.modal [data-v="1"]');
await d.waitForFunction(() => document.querySelector("#toast").textContent.includes("tambahan 15 menit"));
await d.waitForFunction(() => document.querySelector("#pAktif")?.textContent.includes("+15 mnt"));
cek(true, "Pantau: dosen memberi waktu tambahan 15 menit");
await ss(d, "19-dosen-pantau-pindah-tab");
const sisaSebelum = await m4.evaluate(() => sisaDetik());
await m4.evaluate(() => laporKeServer());
await m4.waitForFunction(() => document.querySelector("#toast").textContent.includes("menambahkan waktu 15 menit"));
const sisaSesudah = await m4.evaluate(() => sisaDetik());
cek(sisaSesudah - sisaSebelum > 850, `mahasiswa menerima waktu tambahan tanpa muat ulang (+${sisaSesudah - sisaSebelum} dtk)`);
await ss(m4, "20-mhs-esai-gambar");
await m4.click("#btnKirim"); await m4.click('.modal [data-v="1"]');
await m4.waitForSelector("#vHasil:not([hidden])"); await jeda(600);
cek(await hanyaTerkirim(m4) && await skorLog(K3, "2301010004") === 20, "kirim dengan esai: mahasiswa hanya melihat konfirmasi; nilai sementara 20 hanya di server");

await d.click('[data-hal="beranda"]'); await d.waitForSelector(".perhatian");
cek((await d.textContent(".perhatian")).includes("1 jawaban esai"), "Beranda: kartu Perlu perhatian menampilkan esai yang menunggu");
cek(await d.isVisible("#bHasil") && (await d.textContent("#bHasil")) === "1", "Sidebar: lencana esai belum dinilai pada menu Hasil");
cek(await d.locator(".mutu i").count() === 5 && await d.locator(".orang, .beranda-grid .kosong").count() >= 1, "Beranda: sebaran huruf mutu & daftar sedang mengerjakan");
cek((await d.textContent("#sRingkas")).includes("Pengumpulan hari ini") && await d.locator("#sKuis .kq").count() >= 1, "Sidebar terisi: ringkasan hari ini & kuis terbuka");
await ss(d, "21-dosen-beranda-padat");
await d.click('.perhatian button:has-text("Nilai esai")');
await d.waitForSelector("#hIsi table");
cek((await d.textContent("#hIsi")).includes("1 esai belum dinilai") && (await d.textContent("#hIsi")).includes("1×"), "Hasil: tanda esai belum dinilai & pindah tab");
await d.click('[data-detail="2301010004"]'); await d.waitForSelector("[data-poin]");
cek((await d.textContent("#hIsi")).includes("PEDOMAN-RAHASIA") && await d.locator("#hIsi .gambar-mini").count() === 1, "rincian: jawaban esai, pedoman, dan gambar terlihat dosen");
await d.fill("[data-poin]", "3"); await d.press("[data-poin]", "Enter");
await d.waitForFunction(() => document.querySelector(".skor-besar")?.textContent === "80");
cek((await d.textContent("#hIsi")).includes("Nilai 3 / 4"), "nilai esai 3 dari 4 → skor 80");
await ss(d, "22-dosen-nilai-esai");
await d.click('[data-hal="kuis"]'); await d.click(`[data-status="${K3}"]`); await d.waitForSelector(".toast.on.sukses");
await m4.click("#btnKembali");
await m4.waitForSelector(`[data-nilai="${K3}"]`); await m4.click(`[data-nilai="${K3}"]`);
await m4.waitForSelector("#hBahas:not([hidden]) .bhs"); await jeda(1900);
const teksBahas = await m4.textContent("#hBahas");
cek(teksBahas.includes("adalah alif") && teksBahas.includes("Sanadnya bersambung") && !teksBahas.includes("PEDOMAN"), "kuis ditutup → mahasiswa melihat pembahasan (tanpa kunci/pedoman)");
cek(await hanyaTerkirim(m4) && await skorLog(K3, "2301010004") === 80, "setelah kuis ditutup: pembahasan tampil, nilai (80) tetap tidak ditampilkan ke mahasiswa");
await ss(m4, "23-mhs-pembahasan");
await m4.close();

// ====================== DOSEN: pengaturan ======================
await d.click('[data-hal="pengaturan"]');
await d.waitForSelector("#pNama");
await d.fill("#pNama", "Dr. Fadhlurrahman Armi, Lc., M.A.");
await d.click("#pSimpanNama");
await d.waitForSelector(".toast.on.sukses");
await d.fill("#pPin1", "Baru2026"); await d.fill("#pPin2", "baru2026");
await d.click("#pSimpanPin");
await d.waitForFunction(() => document.querySelector("#toast").textContent.includes("PIN berhasil"));
cek(true, "ganti PIN dari Pengaturan");
await d.reload();
await d.waitForSelector("#vApp:not([hidden]) #pNama");
const simpanan = await d.evaluate(() => JSON.stringify(sessionStorage) + JSON.stringify(localStorage));
cek(!/baru2026|rahasia123/i.test(simpanan) && simpanan.includes("sesi."), "sesi tetap masuk setelah muat ulang (token, PIN tidak disimpan di browser)");
// cadangan & impor
const [unduhC] = await Promise.all([d.waitForEvent("download"), d.click("#pCadangan")]);
const cad = JSON.parse(fs.readFileSync(await unduhC.path(), "utf8"));
cek(cad.aplikasi === "kuis-online-stain" && cad.kuis.length >= 2 && cad.nilai.length >= 2, "unduh cadangan JSON (kuis, soal, nilai)");
const fileCad = path.join(SS, "cadangan-uji.json"); fs.writeFileSync(fileCad, JSON.stringify(cad));
const nKuis = cad.kuis.length;
await d.setInputFiles("#pImpor", fileCad);
await d.waitForSelector(".modal [data-imp]");
const nPilihan = await d.locator(".modal [data-imp]").count();
await d.locator(".modal [data-imp]").nth(1).uncheck();
await d.click('.modal [data-v="1"]');
await d.waitForFunction(() => document.querySelector("#toast").textContent.includes("berhasil diimpor"));
const dataImp = await uji("data");
cek(dataImp.kuis.length === nKuis + nPilihan - 1 && dataImp.kuis.filter((k) => !k.aktif).length >= 1, "impor kuis terpilih dari cadangan (sebagai kuis tertutup)");
const impV3 = dataImp.soal.filter((s) => s.jenis === "ES"); cek(impV3.length === 2 && dataImp.soal.filter((s) => s.gambar).length === 2, "impor ikut membawa soal esai & gambar");
fs.unlinkSync(fileCad);
await d.click('[data-keluar]');
await d.fill("#inPin", "Baru2026"); await d.click("#btnMasuk");
await d.waitForSelector("#vApp:not([hidden]) #pNama");
cek(true, "login dengan PIN baru");

// ====================== TUR PANDUAN INTERAKTIF ======================
/** Jalankan tur sampai selesai; periksa setiap langkah punya judul dan sorotan yang terlihat. */
async function jalankanTur(pg, label, ssDi = {}) {
  await pg.waitForSelector(".tur-kotak");
  const judul = [];
  for (let i = 0; i < 40; i++) {
    await jeda(380);
    const st = await pg.evaluate(() => {
      const k = document.querySelector(".tur-kotak"); if (!k) return null;
      const s = document.querySelector(".tur-sorot"), r = s.getBoundingClientRect(), kr = k.getBoundingClientRect();
      return { judul: k.querySelector("h3").textContent, no: k.querySelector(".tur-titik span").textContent, tengah: s.classList.contains("tengah"), w: r.width, h: r.height,
        dalam: kr.left >= 0 && kr.top >= 0 && kr.right <= innerWidth + 1 && kr.bottom <= innerHeight + 1 };
    });
    if (!st) break;
    if (!st.tengah && (st.w < 8 || st.h < 8)) throw new Error(`${label}: sorotan kosong pada "${st.judul}"`);
    if (!st.dalam) throw new Error(`${label}: kotak panduan keluar layar pada "${st.judul}"`);
    judul.push(st.judul);
    for (const [kata, nama] of Object.entries(ssDi)) if (st.judul.includes(kata)) await pg.screenshot({ path: path.join(SS, nama + ".png") });
    await pg.click(".tur-kotak [data-tur-lanjut]");
  }
  await pg.waitForSelector(".tur", { state: "detached" });
  return judul;
}
const ctxT = await browser.newContext({ viewport: { width: 1366, height: 820 }, __tur: true });
const dt = await ctxT.newPage(); pantauKonsol(dt, "dosen-tur");
await dt.goto(BASE + "/dosen.html");
await dt.fill("#inPin", "Baru2026"); await dt.click("#btnMasuk");
await dt.waitForSelector("#vApp:not([hidden])");
cek(await dt.locator('#nav [data-hal="panduan"]').count() === 0, "tidak ada menu baru: panduan berupa tur interaktif");
const tBeranda = await jalankanTur(dt, "beranda", { "Perlu perhatian": "24-tur-dosen-beranda", "Menu utama": "24-tur-dosen-menu" });
cek(tBeranda.length >= 12 && tBeranda[0].includes("Selamat datang") && tBeranda.includes("Perlu perhatian") && tBeranda.includes("Sebaran nilai"), `tur Beranda tampil otomatis saat login pertama (${tBeranda.length} langkah)`);
cek(await dt.evaluate(() => localStorage.getItem("stain-tur-beranda")) === "1", "tur yang sudah dilihat ditandai di perangkat ini");
await dt.reload(); await dt.waitForSelector("#vApp:not([hidden]) .ringkas"); await jeda(900);
cek(await dt.locator(".tur").count() === 0, "muat ulang → tur tidak muncul lagi");
await dt.click("#tBantu"); await dt.waitForSelector(".tur-kotak");
await dt.keyboard.press("ArrowRight"); await jeda(300);
cek((await dt.textContent(".tur-titik span")).startsWith("2/"), "tombol Panduan mengulang tur; panah kanan = lanjut");
await dt.keyboard.press("Escape"); await dt.waitForSelector(".tur", { state: "detached" });
cek(true, "Esc menutup tur");
const turHal = async (hal, nama, minimal, siapkan) => {
  if (siapkan) await siapkan(); else await dt.click(`[data-hal="${hal}"]`);
  const j = await jalankanTur(dt, nama);
  cek(j.length >= minimal, `tur ${nama} otomatis & lengkap (${j.length} langkah: ${j.slice(0, 3).join(", ")}…)`);
};
await turHal("pantau", "pantau", 4);
await turHal("kuis", "kuis", 4);
await turHal("kuis", "editor", 12, async () => { await dt.click(`[data-ubah="${KID}"]`); });
await dt.click('#utama .kepala-hal [data-a="kembali"]'); await dt.waitForSelector(`[data-ubah="${KID}"]`);
await turHal("hasil", "hasil", 7, async () => { await dt.click('[data-hal="hasil"]'); await dt.selectOption("#hPilih", KID); });
await turHal("hasil", "jawaban", 4, async () => { await dt.click("#hIsi [data-detail]"); });
await dt.click('[data-tur="j-nav"] [data-a="segar"]'); await dt.waitForSelector("#hIsi [data-detail]");
await turHal("hasil", "analisis", 3, async () => { await dt.click('#utama [data-a="analisis"]'); });
await turHal("rekap", "rekap", 5);
await turHal("pengaturan", "pengaturan", 5);
await dt.click('[data-hal="kuis"]'); await dt.waitForSelector(`[data-ubah="${KID}"]`); await jeda(700);
cek(await dt.locator(".tur").count() === 0, "tur setiap halaman hanya otomatis sekali");
await ctxT.close();
// HP dosen: langkah tur untuk menu sidebar membuka laci menu, lalu menutupnya lagi
{
  const ctxHT = await browser.newContext({ ...devices["iPhone 13"], __tur: true });
  const ht = await ctxHT.newPage(); pantauKonsol(ht, "dosen-hp-tur");
  await ht.goto(BASE + "/dosen.html");
  await ht.fill("#inPin", "Baru2026"); await ht.tap("#btnMasuk");
  await ht.waitForSelector(".tur-kotak"); await ht.tap(".tur-kotak [data-tur-lanjut]"); await jeda(800);
  cek((await ht.textContent(".tur-kotak h3")) === "Buat Kuis Baru" && await ht.locator("#sisi.buka").count() === 1, "HP dosen: tur membuka laci menu untuk menjelaskan sidebar");
  await ht.tap(".tur-kotak [data-tur-lanjut]"); await jeda(700);
  await ht.screenshot({ path: path.join(SS, "24-tur-dosen-hp-menu.png") });
  for (let i = 0; i < 4; i++) { await ht.tap(".tur-kotak [data-tur-lanjut]"); await jeda(700); }
  cek(await ht.locator("#sisi.buka").count() === 0 && (await ht.textContent(".tur-kotak h3")).includes("Salam"), "HP dosen: kembali ke halaman → laci menu tertutup otomatis");
  await ht.screenshot({ path: path.join(SS, "24-tur-dosen-hp-salam.png") });
  await ht.tap(".tur-kotak [data-tur-lewati]"); await ht.waitForSelector(".tur", { state: "detached" });
  await ctxHT.close();
}
// mahasiswa: tur awal & tur ujian
const kirimApi = (fn, args) => fetch(BASE + "/functions/v1/api", { method: "POST", headers: { "Content-Type": "application/json", apikey: "uji-anon-key", Authorization: "Bearer uji-anon-key" }, body: JSON.stringify({ fn, args }) }).then((r) => r.json());
const kt = await kirimApi("dosen", { pin: "Baru2026", aksi: "simpanKuis", data: { judul: "Kuis Tur", durasi_menit: 20, aktif: true, soal: [
  { jenis: "PG", teks: "Satu tambah satu?", opsi: ["1", "2", "3"], kunci: 1, bobot: 1 }, { jenis: "BS", teks: "Bumi bulat.", opsi: [], kunci: true, bobot: 1 }] } });
const KT = kt.ok.id;
for (const [nama, opsiCtx] of [["laptop", { viewport: { width: 1280, height: 800 } }], ["hp", { ...devices["iPhone 13"] }]]) {
  const ctxMT = await browser.newContext({ ...opsiCtx, __tur: true });
  const mt = await ctxMT.newPage(); pantauKonsol(mt, "mhs-tur-" + nama);
  await mt.goto(BASE + "/mahasiswa.html?kuis=" + KT);
  const ta = await jalankanTur(mt, "mhs awal " + nama, nama === "hp" ? { "Pilih kuis": "25-tur-mhs-hp-awal" } : {});
  cek(ta.length >= 5 && ta.some((t) => t.includes("Isi identitas")) && ta.some((t) => t.includes("Cara mengerjakan")), `mahasiswa ${nama}: tur awal otomatis (${ta.length} langkah)`);
  await mt.fill("#inNama", "Peserta Tur " + nama); await mt.fill("#inNim", nama === "hp" ? "TUR002" : "TUR001");
  await mt.click(`[data-mulai="${KT}"]`); await mt.click('.modal [data-v="1"]');
  const tk = await jalankanTur(mt, "mhs ujian " + nama, nama === "hp" ? { "Berpindah soal": "25-tur-mhs-hp-ujian" } : { "Navigasi soal": "25-tur-mhs-ujian" });
  cek(tk.includes("Sisa waktu") && (nama === "hp" ? tk.includes("Berpindah soal") && !tk.includes("Navigasi soal") : tk.includes("Navigasi soal") && !tk.includes("Berpindah soal")), `mahasiswa ${nama}: tur ujian menyesuaikan layar (${tk.length} langkah)`);
  await mt.click("#kBantu"); await mt.waitForSelector(".tur-kotak"); await mt.click(".tur-kotak [data-tur-lewati]");
  await mt.waitForSelector(".tur", { state: "detached" });
  cek(await mt.evaluate(() => Number(JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith("stain-kuis:"))?.[1] || "{}").pindah || 0)) === 0, `mahasiswa ${nama}: tur tidak dihitung sebagai pindah tab`);
  await ctxMT.close();
}

// ====================== DOSEN (HP 390px) ======================
const ctxDH = await browser.newContext({ ...devices["iPhone 13"] });
const dh = await ctxDH.newPage(); pantauKonsol(dh, "dosen-hp");
await dh.goto(BASE + "/dosen.html");
await dh.fill("#inPin", "Baru2026"); await dh.tap("#btnMasuk");
await dh.waitForSelector("#vApp:not([hidden])");
cek(await dh.isVisible("#menuHp") && !(await dh.isVisible("#nav")), "HP dosen: menu ada di sidebar (tersembunyi), dibuka dengan tombol ☰");
await dh.tap("#menuHp"); await dh.waitForSelector("#sisi.buka"); await jeda(350);
cek(await dh.isVisible('#sisi [data-hal="pantau"]') && await dh.isVisible("#sisi [data-keluar]") && await dh.isVisible("#sRingkas"), "HP dosen: sidebar berisi menu, ringkasan, dan tombol keluar");
await ss(dh, "16-dosen-hp-menu-sidebar");
await dh.touchscreen.tap(375, 420); await jeda(350);
cek(await dh.locator("#sisi.buka").count() === 0, "HP dosen: ketuk di luar sidebar → menu tertutup");
for (const hal of ["beranda", "pantau", "kuis", "hasil", "rekap", "pengaturan"]) {
  await dh.tap("#menuHp"); await dh.waitForSelector("#sisi.buka"); await jeda(300);
  await dh.tap(`[data-hal="${hal}"]`);
  await dh.waitForFunction(() => !document.querySelector("#utama .kerangka"), null, { timeout: 8000 }).catch(() => {});
  await jeda(300);
  await tanpaGeserHorizontal(dh, "HP dosen " + hal);
  if (hal === "kuis" || hal === "beranda") await ss(dh, "16-dosen-hp-" + hal);
}
cek(await dh.isVisible("#tBantu"), "HP dosen: tombol Panduan tetap ada di bilah atas");
cek(await dh.locator("#sisi.buka").count() === 0 && (await dh.textContent("#tJudul")) === "Pengaturan", "HP dosen: pilih menu → sidebar menutup, judul halaman berganti");
await dh.tap("#menuHp"); await dh.waitForSelector("#sisi.buka"); await jeda(300);
await dh.tap('[data-hal="kuis"]'); await dh.waitForSelector(`[data-ubah="${KID}"]`);
await dh.tap(`[data-ubah="${KID}"]`); await dh.waitForSelector(".soal-ed"); await jeda(300);
await tanpaGeserHorizontal(dh, "HP editor soal");
await ss(dh, "17-dosen-hp-editor");

// ====================== config placeholder ======================
const ctxP = await browser.newContext();
const p = await ctxP.newPage();
await p.route("**/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: 'var SUPABASE_URL = "https://GANTI-ID-PROJECT.supabase.co";\nvar SUPABASE_ANON_KEY = "GANTI-DENGAN-ANON-KEY";\n' }));
await p.goto(BASE + "/mahasiswa.html");
cek((await p.textContent("#daftarKuis")).includes("belum dikonfigurasi"), "config.js placeholder → pesan jelas (mahasiswa)");
await p.goto(BASE + "/dosen.html");
cek((await p.textContent("#pesanKonfig")).includes("config.js") && await p.isDisabled("#btnMasuk"), "config.js placeholder → pesan jelas (dosen)");

// ====================== kebocoran kunci & konsol ======================
const cat = await uji("catatan");
const bocor = cat.filter((c) => /"kunci"|Musthalah|"detail"|"jawaban"|PEDOMAN-RAHASIA/i.test(c.respons));
cek(cat.length > 5 && bocor.length === 0, `kunci jawaban tidak pernah dikirim ke mahasiswa (${cat.length} respons diperiksa)`);
const bocorNilai = cat.filter((c) => c.fn !== "masuk" /* login dosen */ && /"skor"|"poin"|"benar"|"poin_maks"|"esai_menunggu"/.test(c.respons));
cek(bocorNilai.length === 0, `nilai tidak pernah dikirim ke mahasiswa (${cat.length} respons diperiksa)`);
const galatNyata = galatKonsol.filter((g) => !/net::ERR_ABORTED.*download|blob:/.test(g));
if (galatNyata.length) console.log(galatNyata.join("\n"));
cek(galatNyata.length === 0, "tidak ada error konsol di semua halaman");

await browser.close();
console.log(`\nSelesai: ${n} lulus, ${gagal} gagal.`);

/* =====================================================================
   Tur panduan interaktif: menyorot bagian halaman satu per satu dengan
   kotak penjelasan (judul, isi, Lewati / Kembali / Lanjut).
   Dipakai oleh dosen.html dan mahasiswa.html.

   Tur.mulai(langkah, opsi)
     langkah: [{ el, judul, isi, sebelum }]
       el      : selektor CSS, elemen, atau fungsi yang mengembalikan elemen.
                 Kosong = kotak di tengah layar (tanpa sorotan).
                 Elemen yang tidak ada / tersembunyi dilewati otomatis.
       isi     : HTML penjelasan.
       sebelum : fungsi (boleh async) yang dijalankan sebelum langkah tampil.
     opsi: { siapkan(langkah), selesai(tuntas) }
   ===================================================================== */
(function () {
  "use strict";
  const CSS = `
.tur-tirai{position:fixed;inset:0;z-index:9000;background:transparent;touch-action:none}
.tur-sorot{position:fixed;z-index:9001;border-radius:14px;pointer-events:none;box-shadow:0 0 0 3px #fff,0 0 0 6px #fbbf24,0 0 0 200vmax rgba(3,43,33,.62);transition:top .28s cubic-bezier(.2,.8,.2,1),left .28s cubic-bezier(.2,.8,.2,1),width .28s cubic-bezier(.2,.8,.2,1),height .28s cubic-bezier(.2,.8,.2,1),opacity .2s}
.tur-sorot.tengah{box-shadow:0 0 0 200vmax rgba(3,43,33,.62);width:0!important;height:0!important}
.tur-kotak{position:fixed;z-index:9002;width:min(380px,calc(100vw - 24px));background:#fff;border-radius:16px;box-shadow:0 24px 60px -18px rgba(3,43,33,.55);border-top:4px solid #fbbf24;padding:18px 18px 14px;font-family:inherit;color:#1f2d27;animation:tur-muncul .22s both}
@keyframes tur-muncul{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.tur-kotak .tur-atas{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.tur-kotak .tur-label{font-size:10.5px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#b45309}
.tur-kotak .tur-x{margin-left:auto;border:0;background:#f1f5f3;color:#5f6f68;width:28px;height:28px;border-radius:8px;cursor:pointer;font-size:16px;line-height:1;display:grid;place-items:center}
.tur-kotak .tur-x:hover{background:#e3ebe7;color:#0b1f17}
.tur-kotak h3{margin:0 0 6px;font-size:16.5px;font-weight:800;color:#0b1f17;line-height:1.3}
.tur-kotak .tur-isi{font-size:14px;line-height:1.6;color:#33433c;max-height:min(46vh,340px);overflow-y:auto;overscroll-behavior:contain}
.tur-kotak .tur-isi p{margin:0}.tur-kotak .tur-isi p+p{margin-top:7px}
.tur-kotak .tur-isi ul,.tur-kotak .tur-isi ol{margin:6px 0 0;padding-left:19px}.tur-kotak .tur-isi li+li{margin-top:4px}
.tur-kotak .tur-isi b{color:#0b1f17}
.tur-kotak .tur-isi code,.tur-kotak .tur-isi pre{font-family:ui-monospace,Consolas,monospace;font-size:12px;background:#f1f5f3;border-radius:6px;padding:1px 5px}
.tur-kotak .tur-isi pre{display:block;padding:8px 10px;margin:7px 0 0;white-space:pre-wrap;line-height:1.5}
.tur-kotak .tur-isi .tur-cat{margin-top:8px;font-size:12.5px;background:#fffbeb;border:1px solid #fde68a;border-radius:9px;padding:7px 10px;color:#5b4210}
.tur-kotak .tur-kaki{display:flex;align-items:center;gap:8px;margin-top:14px}
.tur-kotak .tur-titik{display:flex;gap:4px;flex-wrap:wrap;flex:1;min-width:0;align-items:center}
.tur-kotak .tur-titik i{width:6px;height:6px;border-radius:99px;background:#d6e2dc;transition:width .2s,background .2s}
.tur-kotak .tur-titik i.on{width:16px;background:#047857}
.tur-kotak .tur-titik span{font-size:12px;color:#5f6f68;font-weight:700;margin-left:4px;font-variant-numeric:tabular-nums}
.tur-kotak button.tur-b{border:1.5px solid #e3ebe7;background:#fff;color:#1f2d27;border-radius:10px;padding:8px 13px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;white-space:nowrap}
.tur-kotak button.tur-b:hover{border-color:#bfe9d6;color:#047857}
.tur-kotak button.tur-b.tur-utama{background:#047857;border-color:#047857;color:#fff}
.tur-kotak button.tur-b.tur-utama:hover{background:#065f46;color:#fff}
.tur-kotak .tur-panah{position:absolute;width:14px;height:14px;background:#fff;transform:rotate(45deg);border-radius:3px}
@media(max-width:480px){.tur-kotak{padding:16px 15px 12px}.tur-kotak .tur-titik i{display:none}.tur-kotak .tur-titik i.on{display:none}}
@media(prefers-reduced-motion:reduce){.tur-sorot{transition:none}.tur-kotak{animation:none}}
`;
  let gaya = null, aktif = null;
  const jeda = (ms) => new Promise((r) => setTimeout(r, ms));
  const bingkai = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  function ambilEl(x) {
    if (!x) return null;
    const el = typeof x === "function" ? x() : typeof x === "string" ? document.querySelector(x) : x;
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") return null;
    // elemen di dalam wadah tetap (fixed) yang sedang digeser keluar layar, misalnya lembar bawah yang tertutup
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).position === "fixed") {
        const w = p.getBoundingClientRect();
        if (w.bottom <= 0 || w.top >= innerHeight || w.right <= 0 || w.left >= innerWidth) return null;
        break;
      }
    }
    return el;
  }

  function tutup(tuntas) {
    if (!aktif) return;
    const a = aktif; aktif = null;
    window.removeEventListener("resize", a.tata);
    window.removeEventListener("scroll", a.tata, true);
    document.removeEventListener("keydown", a.tombol, true);
    a.wadah.remove();
    document.documentElement.classList.remove("tur-jalan");
    try { a.opsi.selesai && a.opsi.selesai(!!tuntas); } catch (_) { /* abaikan */ }
  }

  function tata() {
    if (!aktif) return;
    const { sorot, kotak, panah } = aktif;
    let el = aktif.el;
    if (el && !el.isConnected) el = aktif.el = ambilEl(aktif.sel); // halaman digambar ulang → cari lagi
    const vw = window.innerWidth, vh = window.innerHeight, m = 12;
    const kw = kotak.offsetWidth, kh = kotak.offsetHeight;
    if (!el) {
      sorot.classList.add("tengah");
      sorot.style.left = vw / 2 + "px"; sorot.style.top = vh / 2 + "px";
      kotak.style.left = Math.max(m, (vw - kw) / 2) + "px";
      kotak.style.top = Math.max(m, (vh - kh) / 2) + "px";
      panah.style.display = "none";
      return;
    }
    sorot.classList.remove("tengah");
    const r = el.getBoundingClientRect(), pad = 6;
    // sorotan dibatasi ke layar (elemen yang lebih tinggi dari layar dipotong)
    const top = Math.max(r.top - pad, 4), bawah = Math.min(r.bottom + pad, vh - 4);
    const kiri = Math.max(r.left - pad, 4), kanan = Math.min(r.right + pad, vw - 4);
    Object.assign(sorot.style, { left: kiri + "px", top: top + "px", width: Math.max(0, kanan - kiri) + "px", height: Math.max(0, bawah - top) + "px" });
    // posisi kotak: di bawah, di atas, di samping, atau di dasar layar
    const ruangBawah = vh - bawah - m, ruangAtas = top - m;
    let x, y, sisi;
    if (ruangBawah >= kh + 14) { y = bawah + 14; sisi = "bawah"; }
    else if (ruangAtas >= kh + 14) { y = top - 14 - kh; sisi = "atas"; }
    else if (vw - kanan - m >= kw + 14) { x = kanan + 14; y = Math.min(Math.max(m, top), vh - kh - m); sisi = "kanan"; }
    else if (kiri - m >= kw + 14) { x = kiri - 14 - kw; y = Math.min(Math.max(m, top), vh - kh - m); sisi = "kiri"; }
    else { y = vh - kh - m; sisi = "dasar"; }
    if (x === undefined) x = Math.min(Math.max(m, (kiri + kanan) / 2 - kw / 2), vw - kw - m);
    kotak.style.left = x + "px"; kotak.style.top = y + "px";
    // panah penunjuk
    panah.style.display = sisi === "dasar" ? "none" : "block";
    if (sisi === "bawah" || sisi === "atas") {
      const px = Math.min(Math.max(18, (kiri + kanan) / 2 - x - 7), kw - 32);
      Object.assign(panah.style, { left: px + "px", right: "", top: sisi === "bawah" ? "-7px" : "", bottom: sisi === "atas" ? "-7px" : "" });
      panah.style.background = sisi === "bawah" ? "#fbbf24" : "#fff";
    } else if (sisi === "kanan" || sisi === "kiri") {
      const py = Math.min(Math.max(18, (top + bawah) / 2 - y - 7), kh - 32);
      Object.assign(panah.style, { top: py + "px", bottom: "", left: sisi === "kanan" ? "-7px" : "", right: sisi === "kiri" ? "-7px" : "", background: "#fff" });
    }
  }

  async function ke(i, arah) {
    if (!aktif) return;
    const a = aktif, L = a.langkah;
    if (i < 0) i = 0;
    if (i >= L.length) return tutup(true);
    const s = L[i];
    a.i = i;
    try { if (a.opsi.siapkan) await a.opsi.siapkan(s); if (s.sebelum) await s.sebelum(); } catch (_) { /* lanjut */ }
    if (!aktif) return;
    await bingkai();
    let el = s.el ? ambilEl(s.el) : null;
    if (s.el && !el) return ke(i + (arah || 1), arah || 1); // elemen tidak ada → lewati
    if (el) {
      const r = el.getBoundingClientRect();
      const tetap = getComputedStyle(el).position === "fixed" || el.closest(".sisi, .topbar, .batang, .nav-hp, .kepala");
      if (tetap && (r.top < 0 || r.bottom > window.innerHeight)) {
        el.scrollIntoView({ block: "nearest", behavior: "instant" }); // mis. di dalam laci menu yang bisa digulir
        await bingkai();
      } else if (!tetap && (r.top < 70 || r.bottom > window.innerHeight - 40)) {
        el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? "start" : "center", behavior: "instant" });
        if (r.height > window.innerHeight * 0.6) window.scrollBy({ top: -84, behavior: "instant" });
        await bingkai();
      }
    }
    a.el = el; a.sel = s.el;
    const jumlah = L.length, no = i + 1;
    a.kotak.querySelector(".tur-label").textContent = a.opsi.label || "Panduan";
    a.kotak.querySelector("h3").innerHTML = s.judul || "";
    a.kotak.querySelector(".tur-isi").innerHTML = s.isi || "";
    a.kotak.querySelector(".tur-isi").scrollTop = 0;
    a.kotak.querySelector(".tur-titik").innerHTML = (jumlah <= 9 ? L.map((_, j) => `<i class="${j === i ? "on" : ""}"></i>`).join("") : "") + `<span>${no}/${jumlah}</span>`;
    const kembali = a.kotak.querySelector("[data-tur-kembali]"), lanjut = a.kotak.querySelector("[data-tur-lanjut]");
    kembali.hidden = i === 0;
    lanjut.textContent = no === jumlah ? (a.opsi.teksSelesai || "Selesai") : "Lanjut";
    a.kotak.style.animation = "none"; void a.kotak.offsetWidth; a.kotak.style.animation = "";
    tata();
    lanjut.focus({ preventScroll: true });
  }

  function mulai(langkah, opsi = {}) {
    if (aktif) tutup(false);
    if (!gaya) { gaya = document.createElement("style"); gaya.textContent = CSS; document.head.appendChild(gaya); }
    const wadah = document.createElement("div");
    wadah.className = "tur";
    wadah.innerHTML = `<div class="tur-tirai"></div><div class="tur-sorot tengah"></div>
      <div class="tur-kotak" role="dialog" aria-modal="true" aria-live="polite">
        <span class="tur-panah"></span>
        <div class="tur-atas"><span class="tur-label"></span><button type="button" class="tur-x" data-tur-tutup aria-label="Tutup panduan">×</button></div>
        <h3></h3><div class="tur-isi"></div>
        <div class="tur-kaki"><div class="tur-titik"></div>
          <button type="button" class="tur-b" data-tur-lewati>Lewati</button>
          <button type="button" class="tur-b" data-tur-kembali>Kembali</button>
          <button type="button" class="tur-b tur-utama" data-tur-lanjut>Lanjut</button></div>
      </div>`;
    document.body.appendChild(wadah);
    document.documentElement.classList.add("tur-jalan");
    const kotak = wadah.querySelector(".tur-kotak");
    // buang langkah yang elemennya tidak ada di tampilan ini (kecuali yang disiapkan lebih dulu, mis. laci menu)
    langkah = langkah.filter((s) => s && (!s.el || s.laci || s.sebelum || ambilEl(s.el)));
    aktif = { langkah, opsi, i: 0, el: null, wadah, kotak, sorot: wadah.querySelector(".tur-sorot"), panah: wadah.querySelector(".tur-panah") };
    aktif.tata = () => requestAnimationFrame(tata);
    aktif.tombol = (e) => {
      if (!aktif) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); tutup(false); }
      else if (e.key === "ArrowRight") { e.preventDefault(); ke(aktif.i + 1, 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); ke(aktif.i - 1, -1); }
    };
    kotak.addEventListener("click", (e) => {
      if (e.target.closest("[data-tur-lanjut]")) ke(aktif.i + 1, 1);
      else if (e.target.closest("[data-tur-kembali]")) ke(aktif.i - 1, -1);
      else if (e.target.closest("[data-tur-lewati], [data-tur-tutup]")) tutup(false);
    });
    window.addEventListener("resize", aktif.tata);
    window.addEventListener("scroll", aktif.tata, true);
    document.addEventListener("keydown", aktif.tombol, true);
    ke(0, 1);
  }

  /** Tandai tur sudah dilihat di perangkat ini. */
  const kunci = (nama) => "stain-tur-" + nama;
  function sudah(nama) { try { return localStorage.getItem(kunci(nama)) === "1" || localStorage.getItem(kunci("semua")) === "1"; } catch (_) { return true; } }
  function tandai(nama) { try { localStorage.setItem(kunci(nama), "1"); } catch (_) { /* abaikan */ } }

  window.Tur = { mulai, tutup: () => tutup(false), sedangJalan: () => !!aktif, sudah, tandai, jeda };
})();

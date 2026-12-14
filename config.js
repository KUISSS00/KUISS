// =====================================================================
//  KONFIGURASI — isi dua nilai di bawah ini, lalu simpan (Commit).
//  Ambil dari dashboard Supabase: Project Settings → API / Data API.
//   - SUPABASE_URL      : "Project URL", contoh https://abcdefgh.supabase.co
//   - SUPABASE_ANON_KEY : kunci "anon public" (eyJ...) atau publishable key (sb_publishable_...).
//     Jika memakai sb_publishable_..., matikan "Verify JWT" pada Edge Function "api".
//  Kunci anon AMAN ditaruh di sini: database dikunci RLS dan semua akses
//  lewat Edge Function. JANGAN PERNAH menaruh service_role key atau PIN.
// =====================================================================
var SUPABASE_URL = "https://wetqvmkjgigspiimacck.supabase.co";
var SUPABASE_ANON_KEY = "sb_publishable_x3u1rUVNSTbQSzVJuw894g_GlnM6MNg";

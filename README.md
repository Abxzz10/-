# Agent 永

Aplikasi Chat AI untuk 9router. Endpoint, API key, Combo, dan Instruksi diisi di halaman **Pengaturan**.

## Cara kerja
- Urutan model dan fallback diatur di **Combo** pada dashboard 9router.
- Jawaban yang terputus disambung otomatis (maks. 3 kali), lalu tersedia tombol **Lanjutkan**.
- Lampiran: file teks/kode (200 KB per file, total 500 KB) dan gambar PNG/JPG/WebP. PDF, Office, dan ZIP belum didukung.
- Gambar tidak disimpan di riwayat setelah aplikasi ditutup.

## Build APK di GitHub Actions
1. Buat repository baru, lalu unggah seluruh isi folder ini (termasuk folder `.github`).
2. Buka tab **Actions** → **Build APK** (berjalan otomatis saat push ke `main`).
3. Setelah selesai, unduh **AgentEi-apk** pada bagian *Artifacts*, ekstrak, lalu pasang `AgentEi.apk`.

## Keystore tetap (disarankan)
Tanpa ini, update APK harus uninstall dulu dan data aplikasi terhapus.

    keytool -genkeypair -keystore debug.keystore -storepass android -keypass android \
      -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug"
    base64 -w0 debug.keystore

Simpan hasil base64 sebagai secret `DEBUG_KEYSTORE_BASE64`
(Settings → Secrets and variables → Actions). Jangan commit file keystore.

## Endpoint
Di HP, `localhost` berarti HP itu sendiri. Isi IP komputer/VPS yang menjalankan 9router,
misalnya `http://IP-KOMPUTER:20128/v1`. HTTP tidak terenkripsi; di luar jaringan pribadi gunakan HTTPS.

"use strict";

const $ = (id) => document.getElementById(id);

/* ===== Konstanta dan state aplikasi ===== */
const KEYS = { config: "agentei.config", chats: "agentei.chats" };
const EXAMPLE_INSTRUCTIONS = `Kamu adalah Agent 永, asisten pemrograman.
- Jawab dalam Bahasa Indonesia.
- Tulis kode lengkap, bersih, modular, dan beri komentar singkat.
- Sebutkan nama file sebelum setiap blok kode.
- Kerjakan per file dan jangan meringkas kode dengan "...".
- Pertahankan struktur, penamaan, dan gaya yang sudah ada.`;
const DEFAULTS = { endpoint: "", apiKey: "", rememberKey: true, combo: "", combos: [], instructions: EXAMPLE_INSTRUCTIONS, temperature: "", stream: true, autoContinue: true };
const MAX_CHATS = 50;        // batas riwayat agar memori tetap ringan
const MAX_CONTEXT = 30;      // jumlah pesan terakhir yang dikirim
const MAX_CONTINUE = 3;      // batas lanjut otomatis per jawaban
const IDLE_TIMEOUT = 120000; // batalkan bila server diam selama 2 menit

/** Memuat konfigurasi dan memindahkan "system prompt" versi lama. */
function loadConfig() {
  const saved = Store.load(KEYS.config, {});
  if (saved.systemPrompt && saved.instructions === undefined) saved.instructions = saved.systemPrompt;
  return { ...DEFAULTS, ...saved };
}

const state = {
  config: loadConfig(),
  chats: Store.load(KEYS.chats, []),
  activeId: null,
  pendingFiles: [], // lampiran yang belum dikirim
  controller: null  // AbortController milik jawaban yang sedang berjalan
};
if (!Array.isArray(state.chats)) state.chats = [];

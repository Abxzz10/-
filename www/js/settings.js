"use strict";

/* ===== Pengaturan ===== */
const TEXT_FIELDS = ["endpoint", "apiKey", "instructions", "temperature"];
const CHECK_FIELDS = ["rememberKey", "stream", "autoContinue"];

let loadedCombos = []; // daftar Combo terakhir yang dimuat di halaman ini

/** Mengisi pilihan Combo. */
function fillCombos(combos, selected) {
  const names = selected && !combos.includes(selected) ? [selected, ...combos] : combos;
  $("combo").replaceChildren(new Option(names.length ? "Pilih Combo" : "Tekan Muat Combo", ""),
    ...names.map((name) => new Option(name, name)));
  $("combo").value = selected || "";
}

function setStatus(message, isError) {
  $("status").textContent = message;
  $("status").style.color = isError ? "var(--accent)" : "inherit";
}

const SETTINGS_HASH = "#pengaturan";

/** Mengisi form dengan konfigurasi tersimpan. */
function fillSettings(message = "") {
  TEXT_FIELDS.forEach((f) => { $(f).value = state.config[f]; });
  CHECK_FIELDS.forEach((f) => { $(f).checked = state.config[f]; });
  $("apiKey").type = "password";
  $("toggleKey").textContent = "Lihat";
  fillCombos(state.config.combos, state.config.combo);
  loadedCombos = state.config.combos;
  setStatus(message, Boolean(message));
}

/** Menampilkan halaman sesuai hash URL. */
function route() {
  const isSettings = location.hash === SETTINGS_HASH;
  $("settingsPage").hidden = !isSettings;
  $("sidebar").hidden = isSettings;
  $("chatPage").hidden = isSettings;
  $("sidebar").classList.remove("show");
  if (!isSettings) renderAll();
}

function openSettings(message = "") {
  fillSettings(message);
  if (location.hash !== SETTINGS_HASH) history.pushState({ settings: true }, "", SETTINGS_HASH);
  route();
}

/** Kembali ke chat tanpa menumpuk riwayat navigasi. */
function closeSettings() {
  if (history.state?.settings) { history.back(); return; }
  history.replaceState(null, "", location.pathname);
  route();
}

function saveSettings() {
  const next = {};
  TEXT_FIELDS.forEach((f) => { next[f] = $(f).value.trim(); });
  CHECK_FIELDS.forEach((f) => { next[f] = $(f).checked; });
  next.combo = $("combo").value;
  next.combos = loadedCombos;
  try {
    next.endpoint = Api.normalize(next.endpoint);
  } catch { setStatus("Endpoint tidak valid. Contoh format: http://host:port/v1", true); return; }
  const temp = Number(next.temperature);
  if (next.temperature !== "" && !(temp >= 0 && temp <= 2)) { setStatus("Temperature harus 0–2.", true); return; }

  state.config = next;
  // API key hanya ditulis ke penyimpanan bila pengguna mengizinkan
  const saved = Store.save(KEYS.config, { ...next, apiKey: next.rememberKey ? next.apiKey : "" });
  if (!saved) { setStatus("Penyimpanan diblokir browser; pengaturan hanya berlaku sementara.", true); renderAll(); return; }
  closeSettings();
}

/** Tombol "Muat Combo": sekaligus menguji koneksi dan API key. */
async function loadCombos() {
  const button = $("loadCombos");
  button.disabled = true;
  setStatus("Menghubungi server…");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const combos = await Api.combos($("endpoint").value, $("apiKey").value.trim(), controller.signal);
    loadedCombos = combos;
    const keep = combos.includes($("combo").value) ? $("combo").value : "";
    fillCombos(combos, keep || (combos.length === 1 ? combos[0] : ""));
    if (!combos.length) throw new Error("Terhubung, tetapi belum ada Combo. Buat di dashboard 9router.");
    setStatus(`${combos.length} Combo ditemukan. Pilih lalu tekan Simpan.`);
  } catch (err) {
    setStatus(err.name === "AbortError" ? "Waktu habis saat menghubungi server."
      : err instanceof TypeError ? "Endpoint belum diisi atau tidak valid." : err.message, true);
  } finally {
    clearTimeout(timer);
    button.disabled = false;
  }
}

function wipeData() {
  if (!confirm("Hapus semua pengaturan dan riwayat chat?")) return;
  stopGeneration();
  Object.values(KEYS).forEach((k) => Store.remove(k));
  state.config = { ...DEFAULTS };
  state.chats = [];
  state.pendingFiles = [];
  state.activeId = createChat().id;
  closeSettings();
}

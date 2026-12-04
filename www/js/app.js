"use strict";

const $ = (id) => document.getElementById(id);

/* ===== State aplikasi ===== */
const KEYS = { config: "agentei.config", chats: "agentei.chats" };
const DEFAULTS = { endpoint: "", apiKey: "", rememberKey: true, model: "", systemPrompt: "", temperature: "", stream: true };
const MAX_CHATS = 50;       // batas riwayat agar memori tetap ringan
const MAX_CONTEXT = 30;     // jumlah pesan terakhir yang dikirim ke model
const IDLE_TIMEOUT = 120000; // batalkan bila server diam selama 2 menit

const state = {
  config: { ...DEFAULTS, ...Store.load(KEYS.config, {}) },
  chats: Store.load(KEYS.chats, []),
  activeId: null,
  controller: null // AbortController milik permintaan yang sedang berjalan
};
if (!Array.isArray(state.chats)) state.chats = [];

/* ===== Pengelolaan percakapan ===== */
const activeChat = () => state.chats.find((c) => c.id === state.activeId);

function persistChats() {
  if (state.chats.length > MAX_CHATS) state.chats.length = MAX_CHATS;
  if (!Store.save(KEYS.chats, state.chats)) console.warn("Riwayat tidak tersimpan. Hapus chat lama.");
}

function createChat() {
  const chat = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), title: "Chat baru", messages: [] };
  state.chats.unshift(chat);
  return chat;
}

function openChat(id) {
  stopGeneration();
  state.activeId = id;
  $("sidebar").classList.remove("show");
  renderAll();
}

function newChat() {
  stopGeneration();
  const empty = state.chats.find((c) => !c.messages.length);
  openChat((empty || createChat()).id);
}

function deleteChat(id) {
  if (!confirm("Hapus percakapan ini?")) return;
  stopGeneration();
  state.chats = state.chats.filter((c) => c.id !== id);
  if (state.activeId === id) state.activeId = (state.chats[0] || createChat()).id;
  persistChats();
  renderAll();
}

/* ===== Tampilan ===== */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderSidebar() {
  $("chatList").replaceChildren(...state.chats.map((chat) => {
    const li = el("li", chat.id === state.activeId ? "active" : "");
    const open = el("button", "open", chat.title);
    open.onclick = () => openChat(chat.id);
    const del = el("button", "", "✕");
    del.setAttribute("aria-label", "Hapus chat");
    del.onclick = () => deleteChat(chat.id);
    li.append(open, del);
    return li;
  }));
}

/** Mengisi isi satu gelembung pesan. */
function fillMessage(node, msg, pending) {
  if (msg.role === "user") { node.textContent = msg.content; return; }
  node.innerHTML = Markdown.render(msg.content);
  if (pending && !msg.content) node.append(el("p", "", "永 sedang berpikir…"));
  if (msg.error) node.append(el("div", "error", msg.error));
}

function renderMessages() {
  const wrap = el("div", "wrap");
  const messages = activeChat().messages;
  if (!messages.length) {
    const empty = el("div", "empty");
    empty.append(el("b", "", "永"), el("p", "", state.config.endpoint && state.config.model
      ? "Halo, saya Agent 永. Ada yang bisa dibantu?"
      : "Buka ⚙ Pengaturan untuk mengisi endpoint, API key, dan model."));
    wrap.append(empty);
  }
  messages.forEach((msg, i) => {
    const node = el("div", "msg " + msg.role);
    const pending = Boolean(state.controller) && i === messages.length - 1;
    fillMessage(node, msg, pending);
    if (msg.role === "assistant" && !pending) {
      const tools = el("div", "tools");
      const copy = el("button", "", "Salin");
      copy.onclick = () => copyText(msg.content, copy);
      tools.append(copy);
      if (i === messages.length - 1) {
        const retry = el("button", "", "Ulangi");
        retry.onclick = regenerate;
        tools.append(retry);
      }
      node.append(tools);
    }
    wrap.append(node);
  });
  $("messages").replaceChildren(wrap);
  $("messages").scrollTop = $("messages").scrollHeight;
}

function renderStatusBar() {
  $("modelLabel").textContent = state.config.model || "Belum ada model";
  $("sendBtn").textContent = state.controller ? "Stop" : "Kirim";
}

function renderAll() { renderSidebar(); renderMessages(); renderStatusBar(); }

/** Menyalin teks, dengan cadangan untuk halaman non-HTTPS. */
async function copyText(text, button) {
  let ok = true;
  try { await navigator.clipboard.writeText(text); }
  catch {
    const area = el("textarea");
    area.value = text;
    document.body.append(area);
    area.select();
    ok = document.execCommand("copy");
    area.remove();
  }
  button.textContent = ok ? "Tersalin" : "Gagal";
  setTimeout(() => { button.textContent = "Salin"; }, 1500);
}

/* ===== Alur kirim dan terima ===== */
function stopGeneration() {
  if (!state.controller) return;
  state.controller.abort();
  state.controller = null;
}

/** Meminta jawaban model untuk chat yang aktif. */
async function generate() {
  const chat = activeChat();
  const config = { ...state.config };
  const history = chat.messages.filter((m) => m.content).slice(-MAX_CONTEXT)
    .map(({ role, content }) => ({ role, content }));
  if (config.systemPrompt) history.unshift({ role: "system", content: config.systemPrompt });

  const reply = { role: "assistant", content: "" };
  chat.messages.push(reply);
  const controller = new AbortController();
  state.controller = controller;
  renderAll();

  let timer, frame = 0, timedOut = false;
  const resetTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { timedOut = true; controller.abort(); }, IDLE_TIMEOUT);
  };

  // Render maksimal sekali per frame agar streaming tetap ringan
  const paint = () => {
    frame = 0;
    if (state.controller !== controller) return;
    const box = $("messages");
    const node = box.querySelector(".wrap").lastElementChild;
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    fillMessage(node, reply, true);
    if (nearBottom) box.scrollTop = box.scrollHeight;
  };

  try {
    resetTimer();
    await Api.chat(config, history, controller.signal, (text) => {
      reply.content += text;
      frame ||= requestAnimationFrame(paint);
    }, resetTimer);
    if (!reply.content) reply.error = "Model tidak mengembalikan teks.";
  } catch (err) {
    if (timedOut) reply.error = "Waktu habis: server tidak merespons.";
    else if (err.name !== "AbortError") reply.error = err.message;
    else if (!reply.content) reply.error = "Dihentikan.";
  } finally {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    // Jangan menimpa state bila sudah ada permintaan lain
    if (state.controller === controller || state.controller === null) {
      state.controller = null;
      persistChats();
      renderAll();
    } else persistChats();
  }
}

function sendMessage() {
  const text = $("input").value.trim();
  if (!text || state.controller) return;
  if (!state.config.endpoint || !state.config.model) { openSettings("Isi endpoint dan model terlebih dahulu."); return; }
  const chat = activeChat();
  if (!chat.messages.length) chat.title = text.slice(0, 40);
  chat.messages.push({ role: "user", content: text });
  $("input").value = "";
  resizeInput();
  persistChats();
  generate();
}

function regenerate() {
  if (state.controller) return;
  const messages = activeChat().messages;
  if (messages.at(-1)?.role === "assistant") messages.pop();
  generate();
}

/* ===== Pengaturan ===== */
const TEXT_FIELDS = ["endpoint", "apiKey", "model", "systemPrompt", "temperature"];
const CHECK_FIELDS = ["rememberKey", "stream"];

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
  $("modelSelect").hidden = true;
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

/** Tombol "Muat model": sekaligus menguji koneksi dan API key. */
async function loadModels() {
  const button = $("loadModels");
  button.disabled = true;
  setStatus("Menghubungi server…");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const ids = await Api.models($("endpoint").value, $("apiKey").value.trim(), controller.signal);
    if (!ids.length) throw new Error("Terhubung, tetapi daftar model kosong.");
    const select = $("modelSelect");
    select.replaceChildren(new Option(`Pilih model (${ids.length})`, ""), ...ids.map((id) => new Option(id, id)));
    select.hidden = false;
    $("modelOptions").replaceChildren(...ids.map((id) => new Option(id, id)));
    setStatus("Terhubung. Pilih model lalu tekan Simpan.");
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
  state.activeId = createChat().id;
  closeSettings();
}

/* ===== Event dan inisialisasi ===== */
function resizeInput() {
  const input = $("input");
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight + 2, 160) + "px";
}

function init() {
  $("composer").onsubmit = (e) => {
    e.preventDefault();
    if (state.controller) { state.controller.abort(); return; } // tombol Stop
    sendMessage();
  };
  $("input").oninput = resizeInput;
  // Desktop: Enter mengirim. Layar sentuh: Enter membuat baris baru.
  $("input").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !matchMedia("(pointer:coarse)").matches) {
      e.preventDefault();
      sendMessage();
    }
  };
  // Satu listener untuk semua tombol salin kode (hemat memori)
  $("messages").onclick = (e) => {
    const button = e.target.closest("[data-copy]");
    if (button) copyText(button.closest(".codebox").querySelector("pre").textContent, button);
    $("sidebar").classList.remove("show");
  };
  $("newBtn").onclick = newChat;
  $("menuBtn").onclick = () => $("sidebar").classList.toggle("show");
  $("settingsBtn").onclick = $("headerSettingsBtn").onclick = () => openSettings();
  $("saveBtn").onclick = saveSettings;
  $("backBtn").onclick = closeSettings;
  window.addEventListener("popstate", () => {
    if (location.hash === SETTINGS_HASH) fillSettings();
    route();
  });
  $("loadModels").onclick = loadModels;
  $("wipeBtn").onclick = wipeData;
  $("modelSelect").onchange = (e) => { if (e.target.value) $("model").value = e.target.value; };
  $("toggleKey").onclick = () => {
    const hidden = $("apiKey").type === "password";
    $("apiKey").type = hidden ? "text" : "password";
    $("toggleKey").textContent = hidden ? "Sembunyi" : "Lihat";
  };

  state.activeId = (state.chats[0] || createChat()).id;
  if (location.hash === SETTINGS_HASH) fillSettings();
  route();
}

init();

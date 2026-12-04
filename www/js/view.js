"use strict";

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

/** Menampilkan lampiran sebagai thumbnail atau label nama file. */
function fileList(files, onRemove) {
  const box = el("div", "files");
  files.forEach((file, i) => {
    const chip = el("span", "chip");
    if (file.type === "image" && file.data) {
      const img = el("img");
      img.src = file.data;
      img.alt = "";
      chip.append(img);
    }
    chip.append(el("span", "", file.name));
    if (onRemove) {
      const remove = el("button", "", "✕");
      remove.type = "button";
      remove.setAttribute("aria-label", "Hapus lampiran " + file.name);
      remove.onclick = () => onRemove(i);
      chip.append(remove);
    }
    box.append(chip);
  });
  return box;
}

/** Mengisi isi satu gelembung pesan. */
function fillMessage(node, msg, pending) {
  if (msg.role === "user") {
    node.textContent = msg.content;
    if (msg.files?.length) node.append(fileList(msg.files));
    return;
  }
  node.innerHTML = Markdown.render(msg.content);
  if (pending && !msg.content) node.append(el("p", "", "永 sedang berpikir…"));
  if (pending && msg.status) node.append(el("div", "note", msg.status));
  if (!pending && msg.continued) node.append(el("div", "note", `Disambung otomatis ${msg.continued}×. Periksa kembali kodenya.`));
  if (!pending && msg.error) node.append(el("div", "error", msg.error));
}

function actionButton(label, onClick, className = "") {
  const button = el("button", className, label);
  button.type = "button";
  button.onclick = () => onClick(button);
  return button;
}

function renderMessages() {
  const wrap = el("div", "wrap");
  const messages = activeChat().messages;
  if (!messages.length) {
    const empty = el("div", "empty");
    empty.append(el("b", "", "永"), el("p", "", state.config.endpoint && state.config.combo
      ? "Halo, saya Agent 永. Ada yang bisa dibantu?"
      : "Buka ⚙ Pengaturan untuk mengisi endpoint, API key, dan Combo."));
    wrap.append(empty);
  }
  messages.forEach((msg, i) => {
    const node = el("div", "msg " + msg.role);
    const last = i === messages.length - 1;
    const pending = Boolean(state.controller) && last;
    fillMessage(node, msg, pending);
    if (msg.role === "assistant" && !pending) {
      const tools = el("div", "tools");
      if (last && msg.incomplete && msg.content) tools.append(actionButton("Lanjutkan", resumeReply, "primary"));
      tools.append(actionButton("Salin", (b) => copyText(msg.content, b)));
      if (last) tools.append(actionButton("Ulangi", regenerate));
      node.append(tools);
    }
    wrap.append(node);
  });
  $("messages").replaceChildren(wrap);
  $("messages").scrollTop = $("messages").scrollHeight;
}

function renderPending() {
  $("pending").replaceChildren(...(state.pendingFiles.length
    ? [fileList(state.pendingFiles, (i) => { state.pendingFiles.splice(i, 1); renderPending(); })]
    : []));
}

function renderStatusBar() {
  $("comboLabel").textContent = state.config.combo || "Belum ada Combo";
  $("sendBtn").textContent = state.controller ? "Stop" : "Kirim";
}

function renderAll() { renderSidebar(); renderMessages(); renderStatusBar(); renderPending(); }

/** Pesan singkat di atas kolom input. */
function showNotice(message) {
  $("notice").textContent = message;
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => { $("notice").textContent = ""; }, 6000);
}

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

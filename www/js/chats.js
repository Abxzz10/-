"use strict";

/* ===== Pengelolaan percakapan ===== */
const activeChat = () => state.chats.find((c) => c.id === state.activeId);

function persistChats() {
  if (state.chats.length > MAX_CHATS) state.chats.length = MAX_CHATS;
  if (!Store.save(KEYS.chats, Files.stripImages(state.chats))) showNotice("Penyimpanan penuh: riwayat tidak tersimpan. Hapus chat lama.");
}

function createChat() {
  const chat = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), title: "Chat baru", messages: [] };
  state.chats.unshift(chat);
  return chat;
}

function openChat(id) {
  stopGeneration();
  if (state.activeId !== id) clearPending();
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

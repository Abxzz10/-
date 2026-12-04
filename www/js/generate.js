"use strict";

/* ===== Alur jawaban: kirim, terima, dan lanjutkan otomatis ===== */
function stopGeneration() {
  if (!state.controller) return;
  state.controller.abort();
  state.controller = null;
}

/** Jeda yang bisa dibatalkan oleh tombol Stop. */
function wait(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) { resolve(); return; }
    const done = () => { clearTimeout(timer); signal.removeEventListener("abort", done); resolve(); };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });
}

/** Satu permintaan ke Combo, dengan batas waktu diam tersendiri. */
async function requestSegment(config, messages, parent, onText) {
  const segment = new AbortController();
  const abort = () => segment.abort();
  parent.addEventListener("abort", abort);
  if (parent.aborted) abort();
  let timer, timedOut = false;
  const resetTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { timedOut = true; segment.abort(); }, IDLE_TIMEOUT);
  };
  try {
    resetTimer();
    return await Api.chat(config, messages, segment.signal, onText, resetTimer);
  } catch (err) {
    if (timedOut) throw new Error("Waktu habis: server tidak merespons.");
    throw err;
  } finally {
    clearTimeout(timer);
    parent.removeEventListener("abort", abort);
  }
}

/**
 * Mengisi sebuah jawaban sampai selesai.
 * Bila terputus, meminta sambungan ke Combo yang sama (9router memilih modelnya).
 */
async function completeReply(config, history, reply, signal, onUpdate) {
  const append = (text) => { reply.content += text; onUpdate(); };
  let attempts = 0;

  while (!signal.aborted) {
    const resuming = Boolean(reply.content);
    const messages = resuming
      ? [...history, { role: "assistant", content: reply.content }, { role: "user", content: Continuation.PROMPT }]
      : history;
    const joiner = resuming ? Continuation.createJoiner(reply.content, append) : null;
    let finish = null, failure = null;

    try {
      finish = await requestSegment(config, messages, signal, joiner ? joiner.push : append);
    } catch (err) {
      failure = err;
    } finally {
      joiner?.flush(); // teks yang sudah diterima tidak boleh hilang
    }
    if (signal.aborted) break;

    const reason = failure ? failure.message : Continuation.cutReason(finish, reply.content);
    if (!reply.content) {
      // Belum ada teks sama sekali: fallback sebelum menjawab sudah tugas 9router
      reply.incomplete = false;
      reply.error = reason || "Model tidak mengembalikan teks.";
      return;
    }
    if (!reason) {
      reply.incomplete = false;
      if (finish === "content_filter") reply.error = "Jawaban dihentikan oleh filter konten.";
      return;
    }
    const retryable = !failure || Continuation.isRetryable(failure);
    if (!config.autoContinue || !retryable || attempts >= MAX_CONTINUE) {
      reply.error = `${reason} Tekan Lanjutkan untuk menyambung.`;
      return;
    }
    attempts++;
    reply.continued = (reply.continued || 0) + 1;
    reply.status = `Terputus, melanjutkan otomatis (${attempts}/${MAX_CONTINUE})…`;
    onUpdate();
    if (failure) await wait(attempts * 2000, signal);
  }
  reply.error = reply.content ? "Dihentikan. Tekan Lanjutkan untuk menyambung." : "Dihentikan.";
  reply.incomplete = Boolean(reply.content);
}

/** Menjalankan jawaban untuk chat aktif; resume=true menyambung jawaban terakhir. */
async function generate(resume = false) {
  const chat = activeChat();
  const config = { ...state.config };
  const reply = resume ? chat.messages.at(-1) : { role: "assistant", content: "" };
  const previous = resume ? chat.messages.slice(0, -1) : chat.messages.slice();
  if (!resume) chat.messages.push(reply);

  const history = previous.filter((m) => m.content || m.files?.length)
    .slice(-MAX_CONTEXT).map((m) => Files.toApiMessage(m));
  if (config.instructions) history.unshift({ role: "system", content: config.instructions });

  const controller = new AbortController();
  state.controller = controller;
  delete reply.error;
  reply.incomplete = true; // tetap true bila aplikasi tertutup di tengah jalan
  renderAll();

  let frame = 0, savedAt = Date.now();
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
  const onUpdate = () => {
    frame ||= requestAnimationFrame(paint);
    // Simpan berkala agar kode yang sudah tertulis aman
    if (Date.now() - savedAt > 3000) { savedAt = Date.now(); persistChats(); }
  };

  try {
    await completeReply(config, history, reply, controller.signal, onUpdate);
  } catch (err) {
    console.error(err);
    reply.error = "Terjadi kesalahan: " + err.message;
  } finally {
    cancelAnimationFrame(frame);
    delete reply.status;
    const current = state.controller === controller || state.controller === null;
    if (state.controller === controller) state.controller = null;
    persistChats();
    if (current) renderAll();
  }
}

function sendMessage() {
  const text = $("input").value.trim();
  const files = state.pendingFiles;
  if ((!text && !files.length) || state.controller || state.reading) return;
  if (!state.config.endpoint || !state.config.combo) { openSettings("Isi endpoint dan pilih Combo terlebih dahulu."); return; }
  const chat = activeChat();
  if (!chat.messages.length) chat.title = (text || files[0].name).slice(0, 40);
  const message = { role: "user", content: text || "Periksa file terlampir." };
  if (files.length) message.files = files;
  chat.messages.push(message);
  clearPending();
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

function resumeReply() {
  if (state.controller || !activeChat().messages.at(-1)?.incomplete) return;
  generate(true);
}

/* ===== Lampiran yang menunggu dikirim ===== */
function clearPending() {
  state.pendingFiles = [];
  renderPending();
}

async function addFiles(fileInput) {
  const chosen = [...fileInput.files];
  fileInput.value = ""; // agar file yang sama bisa dipilih lagi
  const target = state.pendingFiles;
  const errors = [];
  state.reading = true;
  try {
    for (const file of chosen) {
      if (target.length >= Files.MAX_COUNT) { errors.push(`Maksimal ${Files.MAX_COUNT} lampiran.`); break; }
      try {
        const item = await Files.read(file);
        if (Files.textSize([...target, item]) > Files.MAX_TOTAL_TEXT) throw new Error(`${file.name}: total file teks maksimal 500 KB.`);
        target.push(item);
      } catch (err) { errors.push(err.message); }
    }
  } finally {
    state.reading = false;
    renderPending();
  }
  if (errors.length) showNotice(errors.join(" "));
}

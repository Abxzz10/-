"use strict";

/* ===== Lampiran: membaca file teks/kode dan gambar ===== */
const Files = {
  MAX_COUNT: 8,
  MAX_TEXT: 200 * 1024,        // per file teks
  MAX_TOTAL_TEXT: 500 * 1024,  // total teks dalam satu pesan
  MAX_IMAGE: 10 * 1024 * 1024, // sebelum diperkecil
  IMAGE_SIDE: 1280,

  /** Mengubah File menjadi lampiran; melempar error dengan pesan yang jelas. */
  async read(file) {
    if (/^image\/(png|jpe?g|webp)$/.test(file.type)) return this.readImage(file);
    if (file.size > this.MAX_TEXT) throw new Error(`${file.name}: file teks maksimal 200 KB.`);
    let text;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); }
    catch { text = null; }
    if (text === null || text.includes("\u0000")) throw new Error(`${file.name}: hanya file teks/kode dan gambar yang didukung.`);
    return { name: file.name, type: "text", data: text };
  },

  /** Memperkecil gambar agar hemat memori dan kuota. */
  async readImage(file) {
    if (file.size > this.MAX_IMAGE) throw new Error(`${file.name}: gambar maksimal 10 MB.`);
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch { throw new Error(`${file.name}: gambar tidak bisa dibaca.`); }
    const scale = Math.min(1, this.IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; // latar untuk gambar transparan
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return { name: file.name, type: "image", data: canvas.toDataURL("image/jpeg", 0.82) };
  },

  /** Total karakter dari lampiran teks. */
  textSize: (list) => list.reduce((n, f) => n + (f.type === "text" ? f.data.length : 0), 0),

  /** Membentuk pesan format OpenAI dari pesan beserta lampirannya. */
  toApiMessage({ role, content, files }) {
    if (!files?.length) return { role, content };
    let text = content;
    const images = [];
    for (const f of files) {
      if (f.type === "text") {
        // Pagar dibuat lebih panjang daripada backtick di dalam file
        const longest = Math.max(2, ...(f.data.match(/`+/g) || []).map((m) => m.length));
        const fence = "`".repeat(longest + 1);
        text += `\n\nFile: ${f.name}\n${fence}\n${f.data}\n${fence}`;
      } else if (f.data) images.push({ type: "image_url", image_url: { url: f.data } });
      else text += `\n\n[Gambar ${f.name} tidak tersimpan; lampirkan ulang bila diperlukan]`;
    }
    return { role, content: images.length ? [{ type: "text", text }, ...images] : text };
  },

  /** Salinan riwayat tanpa data gambar, agar penyimpanan tidak cepat penuh. */
  stripImages: (chats) => chats.map((chat) => ({
    ...chat,
    messages: chat.messages.map((m) => m.files
      ? { ...m, files: m.files.map((f) => f.type === "image" ? { name: f.name, type: f.type } : f) }
      : m)
  }))
};

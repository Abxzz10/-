"use strict";

/* ===== Lanjut otomatis: deteksi jawaban terputus dan penyambungannya ===== */
const Continuation = {
  PROMPT: "Jawabanmu sebelumnya terputus. Lanjutkan tepat dari karakter terakhir. " +
    "Jangan mengulang, jangan memberi pengantar, dan jangan membuka ulang blok kode yang masih terbuka. " +
    "Tetap ikuti instruksi dan gaya yang sama.",
  WINDOW: 800,       // karakter awal sambungan yang ditahan untuk dibersihkan
  MAX_OVERLAP: 600,  // panjang pengulangan maksimum yang dicari

  /** True bila masih ada blok kode yang belum ditutup. */
  hasOpenFence(text) {
    let open = 0; // jumlah backtick pembuka; 0 berarti di luar blok
    for (const [, ticks, info] of text.matchAll(/^[ \t]*(`{3,})(.*)$/gm)) {
      if (!open) open = ticks.length;
      else if (ticks.length >= open && !info.trim()) open = 0;
    }
    return open > 0;
  },

  /** Alasan jawaban dianggap terpotong, atau "" bila sudah selesai. */
  cutReason(finish, text) {
    if (finish === "content_filter") return "";
    if (finish === "length") return "Batas panjang jawaban tercapai.";
    if (!finish) return "Koneksi terputus sebelum jawaban selesai.";
    return this.hasOpenFence(text) ? "Blok kode belum selesai." : "";
  },

  /** Error sementara (limit, server, jaringan) layak dicoba lagi. */
  isRetryable(error) {
    const s = error.status;
    return !s || s === 408 || s === 409 || s === 425 || s === 429 || s >= 500;
  },

  /** Membuang pembuka blok kode ulang dan teks yang terulang di awal sambungan. */
  clean(previous, next) {
    if (this.hasOpenFence(previous)) {
      // Pagar berlabel bahasa saat blok masih terbuka pasti pembukaan ulang
      const reopen = next.slice(0, 300).match(/^[ \t]*`{3,}[ \t]*[\w+#.-]+[ \t]*\r?\n/m);
      if (reopen) next = next.slice(reopen.index + reopen[0].length);
    }
    const max = Math.min(previous.length, next.length, this.MAX_OVERLAP);
    for (let size = max; size >= 8; size--) {
      const start = previous.length - size;
      if (!next.startsWith(previous.slice(start))) continue;
      const solid = previous.slice(start).replace(/\s/g, "").length;
      const atLineStart = start === 0 || previous[start - 1] === "\n";
      // Syarat ketat agar baris pendek yang memang berulang tidak ikut terhapus
      if ((atLineStart && solid >= 8) || (size >= 20 && solid >= 10)) return next.slice(size);
    }
    return next;
  },

  /** Menahan awal sambungan, membersihkannya sekali, lalu meneruskan sisanya. */
  createJoiner(previous, append) {
    let held = "", released = false;
    const flush = () => {
      if (released) return;
      released = true;
      append(this.clean(previous, held));
      held = "";
    };
    return {
      push: (text) => {
        if (released) { append(text); return; }
        held += text;
        if (held.length >= this.WINDOW) flush();
      },
      flush
    };
  }
};

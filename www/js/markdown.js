"use strict";

/* ===== Markdown ringan: teks di-escape dulu agar aman dari XSS ===== */
const Markdown = {
  escape: (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),

  inline(text) {
    // Kode inline dipisah agar isinya tidak ikut diformat
    return this.escape(text).split(/(`[^`\n]+`)/).map((part, i) => i % 2
      ? `<code>${part.slice(1, -1)}</code>`
      : part.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
            .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    ).join("");
  },

  blocks(text) {
    let html = "", list = "";
    const close = () => { if (list) { html += `</${list}>`; list = ""; } };
    for (const line of text.split("\n")) {
      const item = line.match(/^\s*([-*]|\d+\.)\s+(.*)/);
      if (item) {
        const tag = /\d/.test(item[1]) ? "ol" : "ul";
        if (list !== tag) { close(); list = tag; html += `<${tag}>`; }
        html += `<li>${this.inline(item[2])}</li>`;
        continue;
      }
      close();
      const head = line.match(/^#{1,6}\s+(.*)/);
      if (head) html += `<h3>${this.inline(head[1])}</h3>`;
      else if (line.trim()) html += `<p>${this.inline(line)}</p>`;
    }
    close();
    return html;
  },

  render(src) {
    // Indeks ganjil hasil split adalah blok kode
    return src.split(/^\s*```/m).map((part, i) => {
      if (i % 2 === 0) return this.blocks(part);
      const nl = part.indexOf("\n");
      const lang = nl < 0 ? part : part.slice(0, nl);
      const code = nl < 0 ? "" : part.slice(nl + 1).replace(/\n$/, "");
      return `<div class="codebox"><div><span>${this.escape(lang.trim() || "kode")}</span><button type="button" data-copy>Salin</button></div><pre><code>${this.escape(code)}</code></pre></div>`;
    }).join("");
  }
};

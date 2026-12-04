"use strict";

/* ===== API: komunikasi dengan 9router (format OpenAI) ===== */
const Api = {
  /** Merapikan base URL; menambahkan /v1 bila path kosong. */
  normalize(raw) {
    const url = new URL(raw.trim()); // melempar error bila URL tidak valid
    if (!/^https?:$/.test(url.protocol)) throw new Error("Endpoint harus diawali http:// atau https://");
    const path = url.pathname.replace(/\/+$/, "").replace(/\/(chat\/completions|models)$/, "");
    return url.origin + (path || "/v1");
  },

  headers(apiKey) {
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = "Bearer " + apiKey;
    return headers;
  },

  /** fetch dengan pesan error yang mudah dipahami; status HTTP disimpan di error. */
  async request(url, options) {
    let res;
    try { res = await fetch(url, options); }
    catch (err) {
      if (err.name === "AbortError") throw err;
      throw new Error("Tidak bisa terhubung ke server. Periksa endpoint, jaringan, CORS, atau campuran HTTP/HTTPS.");
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      let detail = body;
      try { const j = JSON.parse(body); detail = j.error?.message || j.error || j.message || body; } catch { /* bukan JSON */ }
      const error = new Error(`HTTP ${res.status}: ${String(detail).slice(0, 300) || res.statusText}`);
      error.status = res.status;
      throw error;
    }
    return res;
  },

  /** Mengambil nama Combo saja dari GET /models, dengan urutan asli server. */
  async combos(endpoint, apiKey, signal) {
    const res = await this.request(this.normalize(endpoint) + "/models", { headers: this.headers(apiKey), signal });
    const json = await res.json();
    return (json.data || [])
      .filter((m) => m.owned_by === "combo" && !m.kind) // m.kind = combo web search/fetch
      .map((m) => m.id).filter(Boolean);
  },

  /**
   * Mengirim percakapan ke sebuah Combo.
   * Mengembalikan finishReason; null berarti stream berakhir tanpa penanda selesai.
   */
  async chat(config, messages, signal, onText, onActivity) {
    const body = { model: config.combo, messages, stream: config.stream };
    if (config.temperature !== "") body.temperature = Number(config.temperature);

    const res = await this.request(this.normalize(config.endpoint) + "/chat/completions", {
      method: "POST", headers: this.headers(config.apiKey), body: JSON.stringify(body), signal
    });

    // Respons non-streaming (JSON biasa)
    if (!(res.headers.get("content-type") || "").includes("text/event-stream")) {
      const json = await res.json();
      if (json.error) throw new Error(json.error.message || "Server mengembalikan error");
      const choice = json.choices?.[0];
      onText(choice?.message?.content || "");
      return choice?.finish_reason || "stop";
    }
    return this.readStream(res.body, onText, onActivity);
  },

  /** Membaca Server-Sent Events baris demi baris. */
  async readStream(stream, onText, onActivity) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finish = null;

    // Memproses satu baris; true berarti stream sudah selesai
    const handle = (line) => {
      if (!line.startsWith("data:")) return false;
      const data = line.slice(5).trim();
      if (data === "[DONE]") { finish ??= "stop"; return true; }
      let json;
      try { json = JSON.parse(data); } catch { return false; }
      if (json.error) throw new Error(json.error.message || "Error saat streaming");
      const choice = json.choices?.[0];
      if (choice?.delta?.content) onText(choice.delta.content);
      if (choice?.finish_reason) finish = choice.finish_reason;
      return false;
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        onActivity();
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop(); // simpan baris yang belum lengkap
        if (lines.some(handle)) return finish;
      }
      handle(buffer + decoder.decode());
      return finish;
    } finally {
      reader.cancel().catch(() => {}); // lepaskan koneksi agar tidak bocor
    }
  }
};

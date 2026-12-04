"use strict";

/* ===== Penyimpanan: akses localStorage yang aman ===== */
const Store = {
  /** Membaca data JSON; mengembalikan fallback bila gagal atau kosong. */
  load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  },
  /** Menulis data JSON; mengembalikan false bila penyimpanan penuh/diblokir. */
  save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (err) { console.warn("Gagal menyimpan:", err); return false; }
  },
  remove(key) {
    try { localStorage.removeItem(key); } catch (err) { console.warn(err); }
  }
};

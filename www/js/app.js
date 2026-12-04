"use strict";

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
  $("loadCombos").onclick = loadCombos;
  $("exampleBtn").onclick = () => {
    if (!$("instructions").value.trim() || confirm("Ganti instruksi dengan contoh?")) $("instructions").value = EXAMPLE_INSTRUCTIONS;
  };
  $("attachBtn").onclick = () => $("fileInput").click();
  $("fileInput").onchange = (e) => addFiles(e.target);
  $("wipeBtn").onclick = wipeData;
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

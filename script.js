(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const video = $("cameraVideo");
  const canvas = $("liveCanvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const placeholder = $("cameraPlaceholder");
  const message = $("cameraMessage");
  const startBtn = $("startCameraBtn");
  const shutter = $("shutterBtn");
  const filterStrip = $("filterStrip");
  const toastEl = $("toast");

  let stream = null;
  let facingMode = "environment";
  let running = false;
  let raf = 0;
  let zoom = 1;
  let exposure = 0;
  let currentFilter = "NORMAL";
  let currentMode = "PHOTO";
  let timerSeconds = 0;
  let autoDownload = true;
  let recording = null;
  let recordingChunks = [];
  let gallery = [];
  let toastTimer = 0;

  const filters = [
    ["NORMAL", "none"], ["WARM", "sepia(.22) saturate(1.25)"], ["COOL", "saturate(.85) hue-rotate(12deg)"],
    ["VINTAGE", "sepia(.48) contrast(1.08)"], ["MONO", "grayscale(1)"], ["FADE", "contrast(.82) brightness(1.08) saturate(.75)"],
    ["VIVID", "saturate(1.55) contrast(1.08)"], ["DREAM", "brightness(1.12) saturate(1.2)"]
  ];

  function notify(text) {
    toastEl.textContent = text;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1800);
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function drawFrame() {
    if (!running || video.readyState < 2) {
      raf = requestAnimationFrame(drawFrame);
      return;
    }
    resizeCanvas();
    const w = canvas.width, h = canvas.height;
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) {
      raf = requestAnimationFrame(drawFrame);
      return;
    }

    const coverScale = Math.max(w / vw, h / vh) * zoom;
    const sw = w / coverScale, sh = h / coverScale;
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    const filter = filters.find(f => f[0] === currentFilter)?.[1] || "none";
    const brightness = 1 + exposure / 100;
    ctx.filter = `${filter} brightness(${brightness})`;
    if (facingMode === "user") {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
    ctx.restore();
    raf = requestAnimationFrame(drawFrame);
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      message.textContent = "Browser ini belum mendukung kamera. Buka halaman melalui HTTPS.";
      notify("Kamera membutuhkan HTTPS");
      return;
    }
    try {
      if (stream) stream.getTracks().forEach(track => track.stop());
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      video.srcObject = stream;
      await video.play();
      running = true;
      placeholder.hidden = true;
      $("flashBtn").disabled = true;
      cancelAnimationFrame(raf);
      drawFrame();
      notify("Kamera aktif");
    } catch (err) {
      let msg = "Tidak bisa membuka kamera. Periksa izin kamera browser.";
      if (err?.name === "NotAllowedError") msg = "Izin kamera ditolak. Izinkan kamera dari pengaturan browser.";
      if (err?.name === "NotFoundError") msg = "Kamera tidak ditemukan di perangkat ini.";
      message.textContent = msg;
      placeholder.hidden = false;
      notify(msg);
    }
  }

  function renderFilters() {
    filterStrip.innerHTML = "";
    filters.forEach(([name, css]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-choice" + (name === currentFilter ? " active" : "");
      const preview = document.createElement("div");
      preview.className = "filter-preview";
      preview.style.filter = css;
      const label = document.createElement("span");
      label.textContent = name;
      btn.append(preview, label);
      btn.addEventListener("click", () => {
        currentFilter = name;
        renderFilters();
      });
      filterStrip.appendChild(btn);
    });
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function addToGallery(blob, type) {
    const url = URL.createObjectURL(blob);
    const item = { url, type, blob, name: `linzzcam-${Date.now()}.${type === "video" ? "webm" : "jpg"}` };
    gallery.unshift(item);
    $("galleryCount").textContent = String(gallery.length);
    $("lastThumb").hidden = true;
    $("lastImage").hidden = false;
    if (type === "photo") $("lastImage").src = url;
    renderGallery();
    if (autoDownload) downloadBlob(blob, item.name);
  }

  function takePhoto() {
    if (!running) return notify("Buka kamera dulu");
    canvas.toBlob(blob => {
      if (!blob) return notify("Gagal mengambil foto");
      addToGallery(blob, "photo");
      notify("Foto berhasil diambil");
    }, "image/jpeg", 0.94);
  }

  function renderGallery() {
    const grid = $("galleryGrid");
    grid.innerHTML = "";
    $("gallerySubtitle").textContent = `${gallery.length} media dari sesi ini`;
    if (!gallery.length) {
      const empty = document.createElement("div");
      empty.className = "empty-gallery";
      empty.textContent = "Belum ada foto atau video.";
      grid.appendChild(empty);
      return;
    }
    gallery.forEach((item, index) => {
      const card = document.createElement("div");
      card.className = "media-card";
      const media = document.createElement(item.type === "video" ? "video" : "img");
      media.src = item.url;
      if (item.type === "video") {
        media.controls = true;
        media.playsInline = true;
      } else {
        media.alt = "Foto LinzzCam";
      }
      const save = document.createElement("button");
      save.type = "button";
      save.textContent = "↓";
      save.setAttribute("aria-label", "Simpan media");
      save.addEventListener("click", () => downloadBlob(item.blob, item.name));
      card.append(media, save);
      grid.appendChild(card);
    });
  }

  function openGallery(open) {
    $("galleryPanel").classList.toggle("open", open);
    $("galleryPanel").setAttribute("aria-hidden", String(!open));
  }

  async function toggleRecording() {
    if (!running) return notify("Buka kamera dulu");
    if (recording && recording.state === "recording") {
      recording.stop();
      return;
    }
    if (!canvas.captureStream || !window.MediaRecorder) {
      return notify("Perekaman video tidak didukung browser ini");
    }
    const capture = canvas.captureStream(30);
    recordingChunks = [];
    try {
      recording = new MediaRecorder(capture);
      recording.ondataavailable = e => { if (e.data?.size) recordingChunks.push(e.data); };
      recording.onstop = () => {
        const blob = new Blob(recordingChunks, { type: recording.mimeType || "video/webm" });
        addToGallery(blob, "video");
        capture.getTracks().forEach(t => t.stop());
        shutter.classList.remove("recording");
        notify("Video tersimpan");
      };
      recording.start();
      shutter.classList.add("recording");
      notify("Merekam video… tekan lagi untuk berhenti");
    } catch (e) {
      capture.getTracks().forEach(t => t.stop());
      notify("Tidak dapat memulai rekaman");
    }
  }

  async function captureAction() {
    if (currentMode === "VIDEO") return toggleRecording();
    if (timerSeconds > 0) {
      shutter.disabled = true;
      for (let n = timerSeconds; n > 0; n--) {
        notify(`Foto dalam ${n}…`);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      shutter.disabled = false;
    }
    takePhoto();
  }

  startBtn.addEventListener("click", startCamera);
  shutter.addEventListener("click", captureAction);
  $("switchCameraBtn").addEventListener("click", async () => {
    facingMode = facingMode === "environment" ? "user" : "environment";
    if (running) await startCamera();
    else notify(facingMode === "user" ? "Kamera depan dipilih" : "Kamera belakang dipilih");
  });
  $("gridBtn").addEventListener("click", () => {
    const grid = $("gridOverlay");
    const on = grid.classList.toggle("visible");
    $("gridBtn").textContent = on ? "GRID ON" : "GRID OFF";
  });
  $("resetFilterBtn").addEventListener("click", () => {
    currentFilter = "NORMAL";
    exposure = 0;
    $("exposureRange").value = "0";
    $("exposureValue").textContent = "0.0";
    renderFilters();
    notify("Filter direset");
  });
  $("exposureRange").addEventListener("input", e => {
    exposure = Number(e.target.value);
    $("exposureValue").textContent = (exposure / 10).toFixed(1);
  });
  $("zoomControl").addEventListener("click", e => {
    const btn = e.target.closest("button[data-zoom]");
    if (!btn) return;
    zoom = Number(btn.dataset.zoom);
    $("zoomControl").querySelectorAll("button").forEach(b => b.classList.toggle("active", b === btn));
  });
  $("modeStrip").addEventListener("click", e => {
    const btn = e.target.closest("button[data-mode]");
    if (!btn) return;
    if (recording?.state === "recording" && btn.dataset.mode !== "VIDEO") return notify("Hentikan video dulu");
    currentMode = btn.dataset.mode;
    $("modeStrip").querySelectorAll("button").forEach(b => b.classList.toggle("selected", b === btn));
    shutter.classList.toggle("video", currentMode === "VIDEO");
    shutter.setAttribute("aria-label", currentMode === "VIDEO" ? "Mulai atau hentikan video" : "Ambil foto");
  });
  $("timerBtn").addEventListener("click", () => {
    timerSeconds = timerSeconds === 0 ? 3 : timerSeconds === 3 ? 10 : 0;
    $("timerBtn").textContent = timerSeconds ? `TIMER ${timerSeconds}S` : "TIMER OFF";
  });
  $("saveModeBtn").addEventListener("click", () => {
    autoDownload = !autoDownload;
    $("saveModeBtn").textContent = autoDownload ? "AUTO DOWNLOAD ON" : "AUTO DOWNLOAD OFF";
  });
  $("openGalleryBtn").addEventListener("click", () => openGallery(true));
  $("galleryCountBtn").addEventListener("click", () => openGallery(true));
  $("closeGalleryBtn").addEventListener("click", () => openGallery(false));

  const viewfinder = $("viewfinder");
  viewfinder.addEventListener("click", e => {
    if (!running || e.target.closest("button,input")) return;
    const rect = viewfinder.getBoundingClientRect();
    const box = $("focusBox");
    box.style.left = `${e.clientX - rect.left}px`;
    box.style.top = `${e.clientY - rect.top}px`;
    box.classList.add("visible");
    setTimeout(() => box.classList.remove("visible"), 900);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && recording?.state === "recording") recording.stop();
  });
  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("beforeunload", () => {
    if (stream) stream.getTracks().forEach(track => track.stop());
    gallery.forEach(item => URL.revokeObjectURL(item.url));
  });

  renderFilters();
  renderGallery();
})();

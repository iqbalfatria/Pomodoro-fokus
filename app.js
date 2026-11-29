'use strict';
(() => {
  const $ = (s) => document.getElementById(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };
  const todayKey = new Date().toISOString().slice(0, 10);
  const uid = () => Math.random().toString(36).slice(2, 9);

  // ----- State -----
  // Validasi semua data dari localStorage: data yang rusak atau diubah manual
  // tidak boleh menyisipkan HTML atau membuat halaman macet.
  const int = (v, min, max, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d; };
  const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const isId = (v) => typeof v === "string" && /^[a-z0-9]{1,20}$/i.test(v);
  const arr = (v) => (Array.isArray(v) ? v : []);

  const SAMPLE_TASKS = () => [
    { id: uid(), name: "Contoh: Baca bab 3 untuk rapat Senin", est: 2, done: 0, completed: false },
    { id: uid(), name: "Contoh: Balas email klien", est: 1, done: 1, completed: false },
    { id: uid(), name: "Contoh: Rapikan folder desain", est: 1, done: 1, completed: true }
  ];
  const cleanTask = (t) => (t && isId(t.id) && str(t.name, 140)) ? {
    id: t.id, name: str(t.name, 140), est: int(t.est, 1, 8, 1), done: int(t.done, 0, 999, 0), completed: t.completed === true
  } : null;

  // Dipakai untuk data dari localStorage maupun dari akun (Firestore).
  function cleanState(raw, withSamples) {
    const rs = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
    const s = {
      focus: int(rs.focus, 1, 120, 25),
      short: int(rs.short, 1, 60, 5),
      long: int(rs.long, 1, 90, 15),
      auto: rs.auto === true,
      sound: rs.sound !== false,
      tone: ["custom", "bell", "digital", "soft"].includes(rs.tone) ? rs.tone : "custom",
      volume: int(rs.volume, 10, 100, 70),
      customSoundV1: rs.customSoundV1 === true
    };
    if (!s.customSoundV1) { s.tone = "custom"; s.customSoundV1 = true; }

    let t = Array.isArray(raw.tasks) ? raw.tasks.map(cleanTask).filter(Boolean).slice(0, 500) : null;
    if (!t) t = withSamples ? SAMPLE_TASKS() : [];
    const a = isId(raw.activeId) && t.some(x => x.id === raw.activeId) ? raw.activeId : (t.find(x => !x.completed)?.id || null);
    const rst = raw.stats && typeof raw.stats === "object" ? raw.stats : {};
    const st = rst.day === todayKey
      ? { day: todayKey, pomo: int(rst.pomo, 0, 1e5, 0), min: int(rst.min, 0, 1e7, 0) }
      : { day: todayKey, pomo: 0, min: 0 };
    const h = arr(raw.history).map(x => (x && isId(x.id) && str(x.name, 140)) ? {
      id: x.id, name: str(x.name, 140), pomo: int(x.pomo, 0, 999, 0), est: int(x.est, 1, 8, 1), at: int(x.at, 0, Date.now() + 864e5, Date.now())
    } : null).filter(Boolean).slice(-2000);
    // Catat tugas yang sudah selesai tapi belum ada di riwayat (misalnya data lama)
    t.forEach(x => {
      if (x.completed && !h.some(y => y.id === x.id)) h.push({ id: x.id, name: x.name, pomo: x.done, est: x.est, at: Date.now() });
    });
    return { settings: s, tasks: t, activeId: a, stats: st, history: h };
  }

  let { settings, tasks, activeId, stats, history } = cleanState({
    settings: store.get("fh.settings", {}),
    tasks: store.get("fh.tasks", null),
    activeId: store.get("fh.active", null),
    stats: store.get("fh.stats", {}),
    history: store.get("fh.history", [])
  }, true);
  let filter = "all";
  let newEst = 1;

  let mode = "focus";
  let cycle = 0;             // fokus selesai dalam putaran ini (0..3)
  let remaining = settings.focus * 60;
  let endAt = null;          // timestamp saat berjalan
  let tick = null;

  const getState = () => ({ settings, tasks, activeId, stats, history });
  let silent = false; // true saat menerapkan data dari akun, supaya tidak dikirim balik
  const save = () => {
    store.set("fh.tasks", tasks); store.set("fh.active", activeId); store.set("fh.stats", stats); store.set("fh.settings", settings); store.set("fh.history", history);
    if (!silent) document.dispatchEvent(new CustomEvent("fh:change"));
  };

  function logComplete(t) {
    history = history.filter(h => h.id !== t.id);
    history.push({ id: t.id, name: t.name, pomo: t.done, est: t.est, at: Date.now() });
  }
  function unlogComplete(t) { history = history.filter(h => h.id !== t.id); }

  // ----- Header date -----
  $("today").textContent = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });

  // ----- Timer -----
  const LABEL = { focus: "Fokus", short: "Istirahat", long: "Rehat lama" };
  const R = 54, C = 2 * Math.PI * R;
  const prog = $("prog");
  prog.style.strokeDasharray = C;

  const total = () => settings[mode] * 60;
  const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };

  function renderTimer() {
    const t = fmt(remaining);
    $("time").textContent = t;
    $("modeLabel").textContent = LABEL[mode];
    prog.style.strokeDashoffset = C * (1 - remaining / total());
    $("toggle").textContent = endAt ? "Jeda" : (remaining < total() ? "Lanjut" : "Mulai");
    document.body.classList.toggle("is-rest", mode !== "focus");
    document.querySelectorAll(".modes button").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === mode));
    if (!flashTimer) document.title = endAt ? `${t} · ${LABEL[mode]}` : "Fokus Harian";
    $("dots").innerHTML = Array.from({ length: 4 }, (_, i) => `<span class="${i < cycle ? "on" : ""}"></span>`).join("");
    const a = tasks.find(x => x.id === activeId && !x.completed);
    $("current").innerHTML = mode === "focus"
      ? (a ? `Sedang dikerjakan: <strong>${esc(a.name)}</strong>` : "Pilih tugas di daftar untuk mulai fokus")
      : "Waktunya rehat. Berdiri dan minum air.";
    $("statPomo").textContent = stats.pomo;
    $("statMin").textContent = stats.min;
  }

  function start() {
    unlockAudio();
    endAt = Date.now() + remaining * 1000;
    scheduleAlarm(remaining);
    clearInterval(tick);
    tick = setInterval(step, 250);
    renderTimer();
  }
  function pause() {
    if (endAt) remaining = (endAt - Date.now()) / 1000;
    cancelPending();
    endAt = null; clearInterval(tick); renderTimer();
  }
  function step() {
    remaining = (endAt - Date.now()) / 1000;
    if (remaining <= 0) { remaining = 0; finish(true); return; }
    renderTimer();
  }
  function setMode(m) {
    endAt = null; clearInterval(tick);
    mode = m; remaining = total(); renderTimer();
  }
  function finish(natural) {
    endAt = null; clearInterval(tick);
    if (mode === "focus") {
      if (natural) {
        stats.pomo++; stats.min += settings.focus;
        const a = tasks.find(x => x.id === activeId);
        if (a) a.done++;
        save(); renderTasks();
      }
      cycle++;
      const next = cycle >= 4 ? "long" : "short";
      if (cycle >= 4) cycle = 0;
      if (natural) ringAlarm(next === "long" ? "Waktu fokus habis. 4 sesi selesai, ambil rehat lama." : "Waktu fokus habis. Istirahat sebentar.");
      setMode(next);
    } else {
      if (natural) ringAlarm("Waktu rehat habis. Saatnya fokus lagi.");
      setMode("focus");
    }
    if (natural && settings.auto) start();
  }

  $("toggle").onclick = () => endAt ? pause() : start();
  $("reset").onclick = () => { cancelPending(); stopRinging(); endAt = null; clearInterval(tick); remaining = total(); renderTimer(); };
  $("skip").onclick = () => { cancelPending(); stopRinging(); finish(false); };
  document.querySelectorAll(".modes button").forEach(b => b.onclick = () => { cancelPending(); setMode(b.dataset.mode); });
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !/INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); $("toggle").click(); }
  });

  // ----- Sound -----
  let ctx = null;
  function unlockAudio() { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume(); } catch {} decodeCustom(); }
  document.addEventListener("pointerdown", unlockAudio, true);
  document.addEventListener("keydown", unlockAudio, true);

  // Pola suara: [mulai (detik), frekuensi, durasi, bentuk gelombang, pengali volume]
  const TONES = {
    bell:    { gap: 2.0, notes: [[0, 880, 1.4, "sine"], [0, 1760, 0.6, "sine", .35], [0.5, 1175, 1.4, "sine"], [0.5, 2350, 0.6, "sine", .35]] },
    digital: { gap: 1.4, notes: [[0, 1000, .12, "square"], [.2, 1000, .12, "square"], [.4, 1000, .12, "square"], [.6, 1000, .12, "square"]] },
    soft:    { gap: 2.2, notes: [[0, 523, .9, "triangle"], [.28, 659, .9, "triangle"], [.56, 784, 1.2, "triangle"]] }
  };
  // Suara unggahan (alarm.mp3). Kalau gagal dimuat, alarm memakai Lonceng.
  let customBuf = null, customRaw = null;
  fetch("alarm.mp3").then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(a => { customRaw = a; decodeCustom(); }).catch(() => {});
  function decodeCustom() {
    if (!ctx || !customRaw || customBuf) return;
    const raw = customRaw; customRaw = null;
    ctx.decodeAudioData(raw, (b) => { customBuf = b; reschedule(); }, () => {});
  }
  const useCustom = () => settings.tone === "custom" && customBuf;
  const tone = () => useCustom() ? { gap: customBuf.duration + 0.7 } : (TONES[settings.tone] || TONES.bell);
  const repeats = () => useCustom() ? 4 : 8; // kira-kira 15 detik kalau tidak dimatikan

  function playPattern(at, bucket) {
    if (useCustom()) {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = customBuf; g.gain.value = settings.volume / 100;
      src.connect(g).connect(ctx.destination); src.start(at);
      bucket.push(g); return;
    }
    const vol = (settings.volume / 100) * (settings.tone === "digital" ? .12 : .4);
    tone().notes.forEach(([t, f, d, type, mul = 1]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const s = at + t;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(Math.max(vol * mul, 0.0002), s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, s + d);
      o.connect(g).connect(ctx.destination);
      o.start(s); o.stop(s + d + 0.05);
      bucket.push(g);
    });
  }

  // Alarm dijadwalkan di jam audio saat timer mulai, supaya tetap tepat waktu
  // walau tab sedang di latar belakang dan timer JavaScript diperlambat browser.
  const pending = [], ringing = [];
  const silence = (arr) => { arr.forEach(g => { try { g.disconnect(); } catch {} }); arr.length = 0; };
  function scheduleAlarm(delay) {
    silence(pending);
    if (!settings.sound || !ctx) return;
    const t0 = ctx.currentTime + Math.max(0, delay);
    for (let i = 0; i < repeats(); i++) playPattern(t0 + i * tone().gap, pending);
  }
  const cancelPending = () => silence(pending);
  const reschedule = () => { if (endAt) scheduleAlarm((endAt - Date.now()) / 1000); };

  let flashTimer = null, alarmAuto = null;
  function ringAlarm(msg) {
    if (pending.length) ringing.push(...pending.splice(0));
    else if (settings.sound && ctx) for (let i = 0; i < repeats(); i++) playPattern(ctx.currentTime + 0.05 + i * tone().gap, ringing);
    try { navigator.vibrate && navigator.vibrate([400, 200, 400, 200, 400]); } catch {}
    $("alarmMsg").textContent = msg;
    $("alarm").hidden = false;
    clearInterval(flashTimer);
    let on = false;
    flashTimer = setInterval(() => { on = !on; document.title = on ? "⏰ Waktu habis!" : msg; }, 900);
    document.title = "⏰ Waktu habis!";
    clearTimeout(alarmAuto);
    alarmAuto = setTimeout(stopRinging, (settings.sound ? repeats() * tone().gap : 10) * 1000 + 500);
  }
  function stopRinging() {
    silence(ringing);
    clearInterval(flashTimer); clearTimeout(alarmAuto); flashTimer = null;
    $("alarm").hidden = true;
    renderTimer();
  }
  $("alarmStop").onclick = stopRinging;
  document.addEventListener("pointerdown", (e) => { if (flashTimer && !e.target.closest("#alarm")) stopRinging(); });
  document.addEventListener("keydown", (e) => { if (flashTimer && e.key === "Escape") stopRinging(); });

  // ----- Settings -----
  const bindNum = (id, key) => {
    const el = $(id); el.value = settings[key];
    el.onchange = () => {
      const v = Math.min(+el.max, Math.max(1, Math.round(+el.value || settings[key])));
      el.value = v; settings[key] = v; save();
      if (mode === key && !endAt) { remaining = total(); }
      renderTimer();
    };
  };
  bindNum("setFocus", "focus"); bindNum("setShort", "short"); bindNum("setLong", "long");
  $("setAuto").checked = settings.auto; $("setAuto").onchange = (e) => { settings.auto = e.target.checked; save(); };
  $("setSound").checked = settings.sound; $("setSound").onchange = (e) => { settings.sound = e.target.checked; save(); unlockAudio(); reschedule(); };
  $("setTone").value = settings.tone;
  $("setTone").onchange = (e) => { settings.tone = e.target.value; save(); reschedule(); };
  $("setVol").value = settings.volume;
  $("setVol").oninput = (e) => { settings.volume = +e.target.value; save(); };
  $("setVol").onchange = reschedule;
  $("testSound").onclick = () => { unlockAudio(); if (ctx) { const tmp = []; playPattern(ctx.currentTime + 0.05, tmp); } };

  // ----- Tasks -----
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
  const ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  const ICON_DEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>';

  function pips(t) {
    const n = Math.max(t.est, t.done);
    let h = "";
    for (let i = 0; i < n; i++) h += `<i class="${i < t.done ? (i >= t.est ? "over" : "full") : ""}"></i>`;
    return h;
  }

  function renderTasks() {
    const list = $("list");
    const shown = tasks.filter(t => filter === "all" || (filter === "done" ? t.completed : !t.completed));
    const left = tasks.filter(t => !t.completed).length;
    $("count").textContent = tasks.length ? `${left} tersisa dari ${tasks.length}` : "";
    $("clearDone").hidden = !tasks.some(t => t.completed);

    if (!shown.length) {
      list.innerHTML = `<li class="empty">${tasks.length ? "Tidak ada tugas di sini." : "Belum ada tugas. Tulis satu di kolom atas untuk memulai."}</li>`;
      renderTimer(); return;
    }
    list.innerHTML = shown.map(t => `
      <li class="task ${t.completed ? "done" : ""} ${t.id === activeId && !t.completed ? "active" : ""}" data-id="${esc(t.id)}">
        <button type="button" class="tick" data-act="toggle" aria-label="${t.completed ? "Tandai belum selesai" : "Tandai selesai"}">${ICON_CHECK}</button>
        <div class="body" data-act="select">
          <div class="name">${esc(t.name)}</div>
          <div class="meta"><span class="pips">${pips(t)}</span><span>${t.done}/${t.est} pomodoro</span>${t.id === activeId && !t.completed ? '<span class="tag-active">· fokus</span>' : ""}</div>
        </div>
        <div class="row-actions">
          <button type="button" data-act="edit" aria-label="Ganti nama">${ICON_EDIT}</button>
          <button type="button" class="del" data-act="delete" aria-label="Hapus tugas">${ICON_DEL}</button>
        </div>
      </li>`).join("");
    renderTimer();
  }

  function startEdit(li) {
    const t = tasks.find(x => x.id === li.dataset.id);
    const nameEl = li.querySelector(".name");
    const input = document.createElement("input");
    input.className = "edit-input"; input.value = t.name; input.maxLength = 140; input.id = "edit-" + t.id;
    nameEl.replaceWith(input); input.focus(); input.select();
    let done = false;
    const commit = (keep) => {
      if (done) return; done = true;
      const v = input.value.trim();
      if (keep && v) t.name = v;
      save(); renderTasks();
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") commit(true); if (e.key === "Escape") commit(false); });
    input.addEventListener("blur", () => commit(true));
  }

  let lastDeleted = null;
  $("list").addEventListener("click", (e) => {
    const li = e.target.closest("li.task"); if (!li) return;
    const actEl = e.target.closest("[data-act]"); if (!actEl) return;
    const t = tasks.find(x => x.id === li.dataset.id);
    switch (actEl.dataset.act) {
      case "toggle":
        t.completed = !t.completed;
        t.completed ? logComplete(t) : unlogComplete(t);
        if (t.completed && activeId === t.id) activeId = tasks.find(x => !x.completed)?.id || null;
        break;
      case "select":
        if (e.target.tagName === "INPUT") return;
        if (!t.completed) activeId = t.id;
        break;
      case "edit": startEdit(li); return;
      case "delete":
        lastDeleted = { t, i: tasks.indexOf(t) };
        tasks = tasks.filter(x => x !== t);
        if (activeId === t.id) activeId = tasks.find(x => !x.completed)?.id || null;
        toast("Tugas dihapus", "Batalkan", () => { tasks.splice(lastDeleted.i, 0, lastDeleted.t); save(); renderTasks(); });
        break;
    }
    save(); renderTasks();
  });
  $("list").addEventListener("dblclick", (e) => {
    const body = e.target.closest(".body"); if (body) startEdit(body.closest("li"));
  });

  const renderEst = () => $("estVal").textContent = newEst + " 🍅";
  $("estMinus").onclick = () => { newEst = Math.max(1, newEst - 1); renderEst(); };
  $("estPlus").onclick = () => { newEst = Math.min(8, newEst + 1); renderEst(); };

  $("addForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("newTask").value.trim(); if (!v) return;
    const t = { id: uid(), name: v, est: newEst, done: 0, completed: false };
    tasks.unshift(t);
    if (!tasks.some(x => x.id === activeId && !x.completed)) activeId = t.id;
    $("newTask").value = ""; newEst = 1; renderEst();
    if (filter === "done") setFilter("all");
    save(); renderTasks();
  });

  function setFilter(f) {
    filter = f;
    document.querySelectorAll(".filters [data-filter]").forEach(b => b.setAttribute("aria-pressed", b.dataset.filter === f));
    renderTasks();
  }
  document.querySelectorAll(".filters [data-filter]").forEach(b => b.onclick = () => setFilter(b.dataset.filter));
  $("clearDone").onclick = () => {
    const removed = tasks.filter(t => t.completed);
    tasks = tasks.filter(t => !t.completed); save(); renderTasks();
    toast(`${removed.length} tugas selesai dihapus`, "Batalkan", () => { tasks = tasks.concat(removed); save(); renderTasks(); });
  };

  // ----- Riwayat -----
  const dlg = $("historyDialog");
  const dayKey = (ts) => { const d = new Date(ts); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
  function dayLabel(ts) {
    const k = dayKey(ts);
    if (k === dayKey(Date.now())) return "Hari ini";
    if (k === dayKey(Date.now() - 864e5)) return "Kemarin";
    return new Date(ts).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
  function renderHistory() {
    const items = history.slice().sort((a, b) => b.at - a.at);
    $("hTotal").textContent = items.length;
    $("hWeek").textContent = items.filter(h => h.at > Date.now() - 7 * 864e5).length;
    $("hPomo").textContent = items.reduce((s, h) => s + h.pomo, 0);
    $("clearHistory").hidden = !items.length;
    if (!items.length) {
      $("historyBody").innerHTML = '<p class="empty h-empty">Belum ada tugas yang selesai. Centang tugas di daftar, nanti muncul di sini.</p>';
      return;
    }
    const groups = [];
    items.forEach(h => {
      const k = dayKey(h.at);
      let g = groups[groups.length - 1];
      if (!g || g.k !== k) groups.push(g = { k, label: dayLabel(h.at), list: [] });
      g.list.push(h);
    });
    $("historyBody").innerHTML = groups.map(g => `
      <section class="h-day">
        <h3><span>${g.label}</span><span>${g.list.length} tugas</span></h3>
        <ul>${g.list.map(h => `
          <li>
            <span class="h-time">${new Date(h.at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</span>
            <span class="h-name">${esc(h.name)}</span>
            <span class="h-pomo">${h.pomo} 🍅</span>
          </li>`).join("")}
        </ul>
      </section>`).join("");
  }
  function resetClearBtn() { const b = $("clearHistory"); b.classList.remove("confirm"); b.textContent = "Hapus riwayat"; }
  $("openHistory").onclick = () => { renderHistory(); resetClearBtn(); dlg.showModal(); };
  $("closeHistory").onclick = () => dlg.close();
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  $("clearHistory").onclick = () => {
    const b = $("clearHistory");
    if (!b.classList.contains("confirm")) { b.classList.add("confirm"); b.textContent = "Klik lagi untuk menghapus semua"; return; }
    history = []; save(); renderHistory(); resetClearBtn();
  };

  // ----- Toast -----
  let toastTimer;
  function toast(msg, actionLabel, action) {
    const el = $("toast");
    el.innerHTML = esc(msg) + (actionLabel ? ` <button type="button" class="toast-action">${esc(actionLabel)}</button>` : "");
    el.style.pointerEvents = actionLabel ? "auto" : "none";
    if (actionLabel) el.querySelector("button").onclick = () => { action(); el.classList.remove("show"); };
    el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 4000);
  }

  // ----- Jembatan untuk sinkronisasi akun (sync.js) -----
  function syncSettingsInputs() {
    $("setFocus").value = settings.focus; $("setShort").value = settings.short; $("setLong").value = settings.long;
    $("setAuto").checked = settings.auto; $("setSound").checked = settings.sound;
    $("setTone").value = settings.tone; $("setVol").value = settings.volume;
  }
  function applyState(raw) {
    // Jangan ganggu pengguna yang sedang mengganti nama tugas; coba lagi sebentar lagi.
    if (document.activeElement && document.activeElement.classList.contains("edit-input")) {
      setTimeout(() => applyState(raw), 1500); return;
    }
    const next = cleanState(raw || {}, false);
    if (JSON.stringify(next) === JSON.stringify(getState())) return;
    const oldTotal = total();
    ({ settings, tasks, activeId, stats, history } = next);
    if (!endAt && remaining === oldTotal) remaining = total();
    silent = true; save(); silent = false;
    syncSettingsInputs(); renderTasks();
    if (dlg.open) renderHistory();
    reschedule();
  }
  window.FokusApp = {
    getState: () => JSON.parse(JSON.stringify(getState())),
    applyState,
    sampleNames: SAMPLE_TASKS().map(t => t.name)
  };

  save();
  renderTasks();
  renderTimer();
})();

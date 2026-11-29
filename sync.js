// Sinkronisasi data tugas ke akun (Firestore: users/{uid}).
// Tanpa konfigurasi Firebase, file ini hanya menampilkan tombol "Masuk".
import { isConfigured, loadFirebase, displayName } from "./auth.js";

const App = window.FokusApp;
const box = document.getElementById("account");
const STATUS = {
  loading: "Memuat…",
  saving: "Menyimpan…",
  saved: "Tersimpan di akun",
  offline: "Offline, disimpan nanti",
  error: "Gagal menyimpan"
};
let statusEl = null;

function setStatus(key) {
  if (!statusEl) return;
  statusEl.textContent = STATUS[key];
  statusEl.dataset.state = key;
}

function renderLoggedOut() {
  statusEl = null;
  box.replaceChildren();
  const a = document.createElement("a");
  a.className = "acct-login";
  a.href = "login.html";
  a.textContent = "Masuk";
  box.append(a);
}

function renderUser(user, onSignOut) {
  box.replaceChildren();
  const name = displayName(user);
  const details = document.createElement("details");
  details.className = "acct";
  const summary = document.createElement("summary");
  summary.setAttribute("aria-label", "Menu akun");
  const avatar = document.createElement("span");
  avatar.className = "acct-avatar";
  avatar.textContent = name.charAt(0).toUpperCase();
  statusEl = document.createElement("span");
  statusEl.className = "acct-status";
  summary.append(avatar, statusEl);

  const menu = document.createElement("div");
  menu.className = "acct-menu";
  const n = document.createElement("div");
  n.className = "acct-name";
  n.textContent = user.displayName || "Akun kamu";
  const e = document.createElement("div");
  e.className = "acct-email";
  e.textContent = user.email || "Email disembunyikan";
  const note = document.createElement("p");
  note.className = "acct-note";
  note.textContent = "Tugas, riwayat, dan pengaturan tersimpan di akun ini.";
  const out = document.createElement("button");
  out.type = "button";
  out.className = "acct-signout";
  out.textContent = "Keluar";
  out.addEventListener("click", onSignOut);
  menu.append(n, e, note, out);

  details.append(summary, menu);
  box.append(details);
  document.addEventListener("click", (ev) => { if (!details.contains(ev.target)) details.open = false; });
}

const pick = (s) => ({ tasks: s.tasks, history: s.history, settings: s.settings, stats: s.stats, activeId: s.activeId ?? null });

// Gabungkan data lokal ke akun saat pertama kali login di perangkat ini.
function merge(remote, local) {
  const samples = new Set(App.sampleNames);
  const ids = new Set((remote.tasks || []).map(t => t.id));
  const tasks = [...(remote.tasks || []), ...local.tasks.filter(t => !ids.has(t.id) && !samples.has(t.name))];
  const hids = new Set((remote.history || []).map(h => h.id));
  const history = [...(remote.history || []), ...local.history.filter(h => !hids.has(h.id) && !samples.has(h.name))]
    .sort((a, b) => a.at - b.at);
  const rs = remote.stats || {};
  const stats = rs.day === local.stats.day
    ? { day: rs.day, pomo: Math.max(rs.pomo || 0, local.stats.pomo), min: Math.max(rs.min || 0, local.stats.min) }
    : local.stats;
  return { tasks, history, stats, settings: remote.settings || local.settings, activeId: remote.activeId || local.activeId };
}

function withoutSamples(state) {
  const samples = new Set(App.sampleNames);
  return { ...state, tasks: state.tasks.filter(t => !samples.has(t.name)), history: state.history.filter(h => !samples.has(h.name)) };
}

async function start() {
  let fb;
  try { fb = await loadFirebase(); } catch { renderLoggedOut(); return; }
  const { auth, db, authMod, fsMod } = fb;
  const { doc, onSnapshot, setDoc, serverTimestamp } = fsMod;

  let ref = null, ready = false, unsub = null, timer = null, lastSent = "";

  async function push() {
    if (!ref) return;
    const data = pick(App.getState());
    const json = JSON.stringify(data);
    if (json === lastSent) { setStatus("saved"); return; }
    lastSent = json;
    setStatus(navigator.onLine ? "saving" : "offline");
    try {
      await setDoc(ref, { ...data, updatedAt: serverTimestamp() });
      setStatus("saved");
    } catch {
      lastSent = "";
      setStatus("error");
    }
  }

  document.addEventListener("fh:change", () => {
    if (!ready) return;
    setStatus(navigator.onLine ? "saving" : "offline");
    clearTimeout(timer);
    timer = setTimeout(push, 800);
  });
  window.addEventListener("online", () => { if (ready) push(); });

  async function signOut(ev) {
    const btn = ev && ev.currentTarget;
    if (btn) { btn.disabled = true; btn.textContent = "Keluar…"; }
    clearTimeout(timer);
    try {
      // Simpan perubahan terakhir dulu, tapi jangan menunggu lebih dari 3 detik (misalnya saat offline).
      if (ready) await Promise.race([push(), new Promise(r => setTimeout(r, 3000))]);
      ready = false;
      await authMod.signOut(auth);
      // Hapus data dari browser ini; salinannya tetap aman di akun.
      try { localStorage.removeItem("fh.syncedUid"); } catch {}
      App.applyState({ tasks: [], history: [], settings: App.getState().settings, stats: {} });
    } catch (e) {
      console.error("Gagal keluar dengan bersih:", e);
    } finally {
      location.replace("login.html");
    }
  }

  authMod.onAuthStateChanged(auth, (user) => {
    if (unsub) { unsub(); unsub = null; }
    ready = false; ref = null; lastSent = "";
    if (!user) { renderLoggedOut(); return; }

    renderUser(user, signOut);
    setStatus("loading");
    ref = doc(db, "users", user.uid);
    let first = true;
    unsub = onSnapshot(ref, (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (first) {
        first = false;
        let mergedBefore = false;
        try { mergedBefore = localStorage.getItem("fh.syncedUid") === user.uid; } catch {}
        const local = pick(App.getState());
        if (!snap.exists()) {
          App.applyState(withoutSamples(local));
        } else if (mergedBefore) {
          App.applyState(snap.data());
        } else {
          App.applyState(merge(snap.data(), local));
        }
        try { localStorage.setItem("fh.syncedUid", user.uid); } catch {}
        ready = true;
        push();
        return;
      }
      if (snap.exists()) {
        App.applyState(snap.data());
        setStatus("saved");
      }
    }, () => setStatus("error"));
  });
}

if (!App) {
  console.error("FokusApp belum siap; sinkronisasi dinonaktifkan.");
} else if (!isConfigured) {
  renderLoggedOut();
} else {
  start();
}

import { isConfigured, loadFirebase, displayName } from "./auth.js";

const $ = (id) => document.getElementById(id);
const buttons = { google: $("btnGoogle"), apple: $("btnApple") };
const LABEL = { google: "Lanjutkan dengan Google", apple: "Lanjutkan dengan Apple" };

const ERRORS = {
  "auth/popup-closed-by-user": "Jendela login ditutup sebelum selesai. Coba lagi.",
  "auth/cancelled-popup-request": "Jendela login ditutup sebelum selesai. Coba lagi.",
  "auth/user-cancelled": "Login dibatalkan.",
  "auth/network-request-failed": "Tidak bisa terhubung. Periksa koneksi internet, lalu coba lagi.",
  "auth/unauthorized-domain": "Domain situs ini belum diizinkan di Firebase (Authentication > Settings > Authorized domains).",
  "auth/operation-not-allowed": "Cara login ini belum diaktifkan di Firebase (Authentication > Sign-in method).",
  "auth/account-exists-with-different-credential": "Email ini sudah terdaftar lewat cara login lain. Masuk dengan cara yang pertama kali kamu pakai.",
  "auth/too-many-requests": "Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi."
};

let fb = null;

function showError(msg) {
  $("authError").textContent = msg || "";
  $("authError").hidden = !msg;
}

function setBusy(kind) {
  Object.entries(buttons).forEach(([k, b]) => {
    b.disabled = !fb || Boolean(kind);
    b.querySelector("span").textContent = k === kind ? "Membuka jendela login…" : LABEL[k];
  });
}

function goToApp() { location.replace("./"); }

function signIn(kind) {
  if (!fb) return;
  showError("");
  const { auth, authMod } = fb;
  let provider;
  if (kind === "google") {
    provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
  } else {
    provider = new authMod.OAuthProvider("apple.com");
    provider.addScope("email");
    provider.addScope("name");
    provider.setCustomParameters({ locale: "id_ID" });
  }
  setBusy(kind);
  // signInWithPopup dipanggil langsung dari klik supaya Safari tidak memblokir jendelanya.
  authMod.signInWithPopup(auth, provider)
    .then(goToApp)
    .catch((e) => {
      if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") {
        return authMod.signInWithRedirect(auth, provider);
      }
      showError(ERRORS[e.code] || `Login gagal (${e.code || "kesalahan tidak dikenal"}). Coba lagi.`);
    })
    .finally(() => setBusy(null));
}

buttons.google.addEventListener("click", () => signIn("google"));
buttons.apple.addEventListener("click", () => signIn("apple"));

function showSignedIn(user) {
  $("signedOut").hidden = Boolean(user);
  $("signedIn").hidden = !user;
  if (user) $("whoName").textContent = displayName(user);
}

if (!isConfigured) {
  $("notConfigured").hidden = false;
  setBusy(null);
} else {
  loadFirebase().then((loaded) => {
    fb = loaded;
    setBusy(null);
    const { auth, authMod } = fb;
    authMod.onAuthStateChanged(auth, showSignedIn);
    authMod.getRedirectResult(auth).then((r) => { if (r && r.user) goToApp(); })
      .catch((e) => showError(ERRORS[e.code] || `Login gagal (${e.code}). Coba lagi.`));
    $("btnSignOut").addEventListener("click", async () => {
      await authMod.signOut(auth);
      // Hapus data dari browser ini; salinannya tetap aman di akun.
      try {
        localStorage.removeItem("fh.syncedUid");
        localStorage.setItem("fh.tasks", "[]");
        localStorage.setItem("fh.history", "[]");
        localStorage.removeItem("fh.active");
        localStorage.removeItem("fh.stats");
      } catch {}
    });
  }).catch(() => {
    showError("Layanan login tidak bisa dimuat. Periksa koneksi internet, lalu muat ulang halaman.");
  });
}

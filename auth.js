// Memuat Firebase (Auth + Firestore) hanya kalau sudah dikonfigurasi.
import { firebaseConfig } from "./firebase-config.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";

export const isConfigured = Boolean(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);

let loading = null;
export function loadFirebase() {
  if (!isConfigured) return Promise.resolve(null);
  if (!loading) {
    loading = Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-auth.js`),
      import(`${SDK}/firebase-firestore.js`)
    ]).then(([appMod, authMod, fsMod]) => {
      const app = appMod.initializeApp(firebaseConfig);
      return { auth: authMod.getAuth(app), db: fsMod.getFirestore(app), authMod, fsMod };
    });
  }
  return loading;
}

export function displayName(user) {
  return (user.displayName || user.email || "Akun kamu").trim();
}

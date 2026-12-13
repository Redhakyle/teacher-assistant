// Everything that touches the Firebase SDK in the browser. Loaded with a dynamic import only once sync
// is set up and the teacher signs in, so the app never contacts Google before that (and stays small).
import { initializeApp, deleteApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signOut, type User
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, terminate,
  clearIndexedDbPersistence, type Firestore
} from 'firebase/firestore';

export interface FirebaseHandle {
  fs: Firestore;
  watch(cb: (u: User | null) => void): () => void;
  signIn(email: string, password: string): Promise<User>;
  signUp(email: string, password: string): Promise<User>;
  resetPassword(email: string): Promise<void>;
  signOut(): Promise<void>;
  /** Close Firebase and delete its offline cache from this device. */
  destroy(): Promise<void>;
}

export function boot(config: FirebaseOptions, emulator: boolean): FirebaseHandle {
  const app = initializeApp(config);
  const auth = getAuth(app);
  // Firestore keeps its own offline copy too, so queued writes survive closing the app.
  const fs = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    ignoreUndefinedProperties: true
  });
  if (emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(fs, '127.0.0.1', 8080);
  }
  return {
    fs,
    watch: (cb) => onAuthStateChanged(auth, cb),
    signIn: async (e, p) => (await signInWithEmailAndPassword(auth, e, p)).user,
    signUp: async (e, p) => (await createUserWithEmailAndPassword(auth, e, p)).user,
    resetPassword: (e) => sendPasswordResetEmail(auth, e),
    signOut: () => signOut(auth),
    destroy: async () => {
      await terminate(fs);
      await clearIndexedDbPersistence(fs).catch(() => {});
      await deleteApp(app);
    }
  };
}

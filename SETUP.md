# Setup

Three parts, all free. Do them in order, or only the ones you need:

- **Part A**: put the app online and install it on your phone (about 10 minutes).
- **Part B**: sync between your phone and laptop (about 15 minutes, optional).
- **Part C**: backups (a few seconds, now and then).

The app works fully on one device with no setup at all. For an Android app file (APK), see [APK.md](APK.md).

---

# Part A: put the app online

You need a free GitHub account.

1. Create a new repository on GitHub (for example `teacher-assistant`). It can be **private**.
   *(Free GitHub Pages for a private repository needs a paid plan; if you want to stay 100% free, make the
   repository public. Your students' data is never in the repository: it lives only on your devices
   and in your own Firebase project.)*
2. Upload this project to it (with GitHub Desktop, or `git push`).
3. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Go to the **Actions** tab. The workflow **Deploy to GitHub Pages** runs by itself after each push
   (or click **Run workflow**). It runs the tests, builds the app and publishes it.
5. After 2 to 3 minutes your app is at `https://<your-user-name>.github.io/<repository-name>/`.

## Install it on your phone

1. Open that address in **Chrome** on your Android phone.
2. Tap **⋮ → Add to Home screen → Install**.
3. Open it once while online. From then on it works with airplane mode on.

When a new version is published, the app shows **"A new version is ready"** with an **Update** button.

---

# Part B: sync between your phone and laptop

To keep your **phone and laptop in step**, you need your own free Firebase project. It costs nothing
(the free "Spark" plan is enough for one teacher) and your data goes only to **your** project.

This takes about 15 minutes, once.

## 1. Create the Firebase project

1. Go to <https://console.firebase.google.com> and sign in with your Google account.
2. Click **Create a project**. Name it, for example, `teacher-assistant`.
3. When it asks about **Google Analytics**, turn it **off** (the app uses no analytics).
4. Click **Create project**, then **Continue**.

You stay on the free Spark plan. Never add a billing account: the app doesn't need one.

## 2. Turn on email sign-in

1. In the left menu: **Build → Authentication → Get started**.
2. Under **Sign-in method**, choose **Email/Password**, switch on the first toggle and **Save**.
3. Open the **Settings** tab → **Authorized domains** → **Add domain**, and add your GitHub Pages
   address without `https://`, for example `your-name.github.io`.
   (`localhost` is already in the list.)

## 3. Create the database

1. In the left menu: **Build → Firestore Database → Create database**.
2. Location: pick one close to Algeria, for example **europe-west1 (Belgium)** or **eur3 (Europe)**.
   This can't be changed later.
3. Choose **Start in production mode** and click **Create**.

## 4. Put in the security rules

The rules make sure that **only you**, signed in, can read or write your data. Everyone else is refused.

**Easiest way (no tools):**

1. In **Firestore Database**, open the **Rules** tab.
2. Delete everything there, then copy the whole content of the file `firestore.rules` from this project
   and paste it in.
3. Click **Publish**.

**Or from a computer with this project** (if you have Node.js):

```
npx firebase-tools login
npx firebase-tools use --add          (choose your project)
npm run deploy:rules
```

## 5. Copy your web keys

1. Click the gear icon next to **Project Overview → Project settings**.
2. Under **Your apps**, click the web icon **`</>`**. Give it a nickname (for example `web`).
   Don't tick "Firebase Hosting". Click **Register app**.
3. You'll see a block like `const firebaseConfig = { apiKey: "...", authDomain: "...", ... }`.
   Keep this page open: you need these six values next.

These web keys are not secret passwords: they only say *which* project to talk to. The security
rules from step 4 are what protect your data.

## 6. Add the keys to GitHub (for the online version)

In your GitHub repository: **Settings → Secrets and variables → Actions → New repository secret**.
Add these six secrets, one at a time, with the values from step 5:

| Secret name | Value from Firebase |
|---|---|
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `storageBucket` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
| `VITE_FIREBASE_APP_ID` | `appId` |

Then go to the **Actions** tab, open **Deploy to GitHub Pages** and click **Run workflow**
(or just push a change). After a few minutes the online app has sync.

For running the app on your own computer instead, copy `.env.example` to `.env.local` and fill in the
same six values.

## 7. Sign in on each device

1. On your **phone**, open the app → **More → Settings → Account and sync**.
2. Tap **No account yet? Create one**, enter your email and a password (8+ characters).
   Everything already on the phone is uploaded to your account.
3. On your **laptop**, open the app → Settings → **Account and sync** → **Sign in** with the same
   email and password. Your data arrives in a few seconds.

The chip at the top of the home screen shows the state: **Synced**, **Syncing…**, or
**Offline, N changes waiting**. Offline, keep working as usual: changes are sent by themselves when you
are back online.

---

## How sync behaves (good to know)

- **Taps (+1 / −1) from two devices are always all kept.** Each tap is saved on its own, so tapping the
  same student on the phone and the laptop at the same time loses nothing.
- **Edits to the same thing** (a name, a mark, a setting) on two devices: the **most recent edit wins**.
- **Deleting** something deletes it on the other device too (and can be undone right after).
- **Notifications** are switched on separately on each device.
- **Signing out** keeps your data on the device. "Sign out and remove data from this device" deletes it
  from that device only; it stays in your account.

---

# Part C: backups

Sync keeps a copy in your account, but a **backup file** is a copy you hold yourself.

- **More → Backup and restore → Download a backup** saves one file with everything: both sections,
  settings and photos. Keep it somewhere safe (Google Drive, a USB stick, your email).
- The home screen reminds you gently when your last backup is more than 30 days old.
- To restore: **Choose a backup file**, check what is inside, then pick:
  - **Merge**: adds what is missing; when a record is in both, the newer version wins. Nothing is deleted.
  - **Replace everything**: your data becomes exactly the backup (also on your other devices, if you
    use sync). The app first offers to download a safety backup of your current data.
- If you set a PIN for Private lessons, the backup screen asks for it, because the file contains them.

## Try the app with demo data

**More → Settings → Demo data → Load demo data** adds a sample class of 45 students and one private
student. **Delete demo data** removes all of it in one tap and leaves your own data alone.

---

## For developers: testing with the emulator

The Firebase emulators run on your computer, no real project needed. They need **Java 21+**.

```
npm run test:emulator     # security rules test + two-device sync test
npm run emulators         # just start them (Auth :9099, Firestore :8080)
```

To try the app against the emulators, put `VITE_FIREBASE_EMULATOR=true` in `.env.local`, run
`npm run emulators` in one window and `npm run dev` in another.

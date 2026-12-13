# Making an Android app (APK)

You do not need an APK: installing from Chrome (**⋮ → Add to Home screen**, see [SETUP.md](SETUP.md),
Part A) gives the same app with its own icon, working offline. Make an APK if you want a file you can
install on several phones, keep as a copy, or later publish on Google Play.

Two ways, both free:

| | **A. PWABuilder (recommended)** | **B. Capacitor** |
|---|---|---|
| What it is | A small Android app that opens your online app in Chrome, full screen | Your built app copied inside the APK |
| Updates | Automatic: publish a new version on GitHub Pages and the APK has it | Build and install a new APK each time |
| Exports, backups, notifications | Work exactly as in Chrome | Need extra plugins (see below) |
| Needs | The app online (SETUP.md, Part A) | Android Studio on your computer |

---

## A. PWABuilder (recommended)

Before you start, the app must be online at `https://<your-user-name>.github.io/<repository-name>/`
(SETUP.md, Part A).

1. Open **https://www.pwabuilder.com** on your computer.
2. Paste your app address and press **Start**. PWABuilder reads the app's manifest (name, icons,
   colours, offline support). It should report no blocking issues.
3. Click **Package for stores → Android → Generate package**.
   - **Package ID**: something like `io.github.yourname.teacherassistant` (lowercase, no spaces).
     Keep the same ID forever, or phones will treat a new build as a different app.
   - Leave the other options as they are. **Signing key: Create new**.
4. Download the ZIP. Inside you will find:
   - `*.apk`: the file to install on phones,
   - `*.aab`: only for Google Play,
   - `signing.keystore` and `signing-key-info.txt`: **keep both somewhere safe** (for example in your
     password manager or on a USB stick). You need them to make any future update of the same app.
   - `assetlinks.json`: see "Hide the address bar" below.

### Install the APK on a phone

1. Copy the `.apk` to the phone (USB cable, Google Drive or email).
2. Open it. Android asks to allow installing apps from this source: allow it for that app (Files, Drive…).
3. Tap **Install**, then open **Teacher Assistant**.

### Hide the address bar (optional)

Without this step the app works, but shows a thin bar with the web address at the top. To remove it,
Android needs to see `assetlinks.json` at the root of your site:
`https://<your-user-name>.github.io/.well-known/assetlinks.json`.

Because the app lives in a sub-folder (`/<repository-name>/`), that file must go in a second repository:

1. Create a public repository named exactly `<your-user-name>.github.io`.
2. Add the file `.well-known/assetlinks.json` (the one from the PWABuilder ZIP).
3. Add an empty file named `.nojekyll` at the top level (otherwise GitHub Pages hides folders that start
   with a dot).
4. In that repository: **Settings → Pages → Deploy from a branch → main**.
5. After a few minutes, open the address above in a browser: you should see the JSON text. Reinstall
   the app on the phone: the bar is gone.

### Updates

Nothing to do: the APK always opens the latest version from GitHub Pages, and the app shows
**"A new version is ready"** when one arrives. Make a new APK only if you change the app's name, icon or
package ID (using the **same** `signing.keystore`).

---

## B. Capacitor (app files inside the APK)

Use this only if you want the APK to work without the online address at all. It needs
**Android Studio** (free) and some technical comfort.

```
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "Teacher Assistant" io.github.yourname.teacherassistant --web-dir dist
npm run build
npx cap add android
npx cap sync android
npx cap open android        # opens Android Studio
```

In Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**. The file appears in
`android/app/build/outputs/apk/debug/`. After any change to the app: `npm run build`, then
`npx cap sync android`, then build again.

Honest limits of this route, compared with Chrome and PWABuilder:

- **Exports and backups** are made as browser downloads, which Android's built-in WebView ignores. You
  would need to add `@capacitor/filesystem` and `@capacitor/share` and change `src/lib/export/report.ts`
  (`download()`) to save or share the file.
- **Reminder notifications** come from the service worker, which a Capacitor app does not use. You would
  need `@capacitor/local-notifications`.
- **Sync** works: the app runs at `https://localhost`, which Firebase already allows.

For these reasons PWABuilder is the recommended way for this app.

# How to Build the Installable Android APK (Simple Guide)

All game code, 3D models, textures, engine sounds, all 16 bikes, maps, traffic, settings, and local saving are **100% bundled offline**. There is no online server required to play.

Because this online workspace does not include Java or the Android SDK, the final `.apk` file must be compiled on a computer with **Android Studio** or via **GitHub Actions** (free, no installs needed).

---

## Option 1 — Easiest (No Software to Install — GitHub Actions)

1. Push/sync this project to your GitHub account.
2. Open your repository on GitHub and click the **Actions** tab.
3. Select **Build Android APK** and click **Run workflow**.
4. Wait ~4–5 minutes for the green checkmark.
5. Click the finished run and download **Honda-CG125-Street-Legends-APK** (unzip it to get `app-debug.apk`).
6. Send `app-debug.apk` to your friend via WhatsApp, Drive, or USB. On their phone, tap the file and allow **Install unknown apps** when Android asks.

---

## Option 2 — Build on Your Own Computer (Android Studio)

1. Download and install **Node.js (LTS)** and **Android Studio** (free).
2. Download/extract this project folder onto your computer.
3. Open a terminal inside the project folder and run:
   ```
   npm install
   npm run android:sync
   npm run android:open
   ```
4. Wait for Android Studio to finish loading (Gradle sync).
5. In Android Studio's top menu, click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
6. When it finishes, click **locate** in the bottom-right popup. Your APK file will be at:
   `android/app/build/outputs/apk/debug/app-debug.apk`
   *(For a Play-Store-ready signed release APK, choose **Build → Generate Signed Bundle / APK → APK**.)*

---

## Quick Test Note (Instant Offline Install Without APK)
You can also open the app URL in **Chrome on Android**, tap the **Install Offline** button on the title screen (or Chrome menu → **Add to Home screen / Install app**). After installing once, it opens full-screen and runs offline.

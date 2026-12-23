# Deploy & Build Guide — DNY Wine Hub POS

## 1. Prerequisites
- Firebase project: **`dny-wine-hub`**
- Confirm in [Firebase Console](https://console.firebase.google.com/project/dny-wine-hub/overview):
  - **Authentication → Sign-in method → Email/Password** is **Enabled**.
  - **Firestore Database** is created.

## 2. Deploy Firestore Rules & Indexes
```bash
GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
pnpm --filter @dny/firebase exec firebase deploy --only firestore:rules,firestore:indexes --project dny-wine-hub --non-interactive
```

## 3. Deploy the Owner Dashboard PWA (`apps/dashboard`)
Firebase's recommended hosting for **Next.js App Router** is **Firebase App Hosting** (requires Blaze plan):
1. Push this repo to GitHub (make sure `.env`, `.env.local`, and `*firebase-adminsdk*.json` are **NOT** committed — `.gitignore` already blocks them).
2. In Firebase Console → **App Hosting → Get started**.
3. Connect your GitHub repo and set **Root directory** to `apps/dashboard`.
4. Add environment variables in App Hosting:
   - `NEXT_PUBLIC_FIREBASE_PROJECT_ID=dny-wine-hub`
   - `NEXT_PUBLIC_FIREBASE_API_KEY=...`
   - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=dny-wine-hub.firebaseapp.com`
   - `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=dny-wine-hub.firebasestorage.app`
   - `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...`
   - `NEXT_PUBLIC_FIREBASE_APP_ID=...`
5. Click **Rollout**.
6. On your phone, open the live URL:
   - **iPhone (Safari):** Share → **Add to Home Screen**
   - **Android (Chrome):** Menu (⋮) → **Install app**

## 4. Build the Windows 10/11 Installer (from your MacBook)
Because this app has **zero native Node modules**, you can build the Windows `.exe` installer directly on macOS:
```bash
pnpm --filter @dny/till dist:win
```
Output file:
`apps/till/release/DNY-Wine-Hub-Till-Setup-0.1.0.exe`

*(First confirm the shop's Windows 10 machine is 64-bit: **Settings → System → About → System type** should say "64-bit operating system, x64-based processor".)*

## 5. Install on the Shop's Windows 10 Machine
1. Copy `DNY-Wine-Hub-Till-Setup-0.1.0.exe` onto a USB drive and run it on the shop computer.
2. Plug in the **USB barcode scanner** (no driver needed).
3. Plug in the **thermal receipt printer** and install its Windows driver so it appears in **Windows Settings → Printers & scanners**.
4. Open **DNY Wine Hub Till** from the Desktop shortcut and sign in.
5. Go to **Settings**:
   - Pick the installed printer, select **80mm** or **58mm**, click **Save**, then click **Test print**.
   - Set a **4-digit Screen Lock PIN**.
   - Tick **Open till automatically when computer turns on**.

## 6. Backup / Export All Data
Run anytime from your MacBook:
```bash
GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
FIREBASE_PROJECT_ID=dny-wine-hub \
pnpm backup
```
Saves a full JSON snapshot to `firebase/backups/`.

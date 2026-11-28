# ScanBiz (Android app)

The ShipGlobal business card scanner. Tap **Take photo**, Claude reads the business card, and the lead lands in your Google Sheet:
name, email, phone and mobile in `+91` format, plus company, designation, website and address.
Cards are also kept on the phone, can be edited, and are checked for duplicates.

There are three parts: the app (`www/`), the Sheet receiver (`apps-script/Code.gs`), and the cloud build that turns the app into an APK (`.github/workflows/build-apk.yml`). The app icon files are in `resources/` and are applied automatically during the build.

## 1. Connect your Google Sheet (5 minutes)

1. Open your **Card Leads** sheet. Extensions → Apps Script.
2. Delete the default code, paste in `apps-script/Code.gs`.
3. Change `SECRET` to a long random text and save.
4. Deploy → New deployment → type **Web app** → Execute as **Me** → Who has access **Anyone** → Deploy. Allow the permissions when asked.
5. Copy the **Web app URL** (ends in `/exec`).

## 2. Get the APK (no Android Studio needed)

1. Create a **private** repository on GitHub and upload everything in this folder.
2. Open the repository's **Actions** tab → **Build ScanBiz APK** → **Run workflow**.
3. After about 5 minutes, open the finished run and download **scanbiz-apk**. Unzip it to get `app-debug.apk`.
4. Send the APK to the phone, open it, and allow "install unknown apps" when Android asks.

Building locally instead: install Node 20, JDK 17 and Android Studio, then `npm install`, `npx cap add android`, add the CAMERA permission shown in the workflow to `AndroidManifest.xml`, `npx cap sync android`, `npx cap open android`, and use Build → Build APK.

## 3. First run on the phone

Open the app → **Settings** and fill in:

- **Anthropic API key**: create one at console.anthropic.com. Set a monthly spend limit on it.
- **Apps Script web app URL** and **Shared secret** from step 1. Press **Test Sheet**; it should say it connected to the "Leads" tab.
- **Google Sheet link**: so the Open button works.

Then tap **Take photo**.

## Things to know

- The API key is stored on the phone, not in the APK. Each person who uses the app enters a key. For a wider team, put a small proxy server in front of Claude instead.
- Anyone who has the Apps Script URL and the secret can add rows to the Sheet. Keep both private.
- Edits you make in the app, and deleting a lead in the app, do not change rows already in the Sheet. Fix those in the Sheet.
- The Sheet script also skips a card whose email or mobile is already in the Sheet.
- This builds a **debug** APK, which is fine for installing on your own and your team's phones. Publishing on Google Play needs a signed release build.
- No internet means no card reading. Photos taken offline can be added from the gallery later.

# ScanBiz

Take a photo of a business card on your phone. The photo goes to your Google account, which reads the
text (name, email, phone, mobile in +91 format, company, designation, website, address) and adds a row to
the "Card Leads" Google Sheet. **No API key and no paid service.**

## How it works
Phone app (photo) -> Google Apps Script in your Sheet -> saves the photo in Drive folder "ScanBiz Cards"
-> Google's free OCR reads the text -> row added to the "Leads" tab (with a link to the photo and the raw
card text, so anything misread is easy to fix).

## One-time setup
1. Open the Card Leads sheet -> Extensions -> Apps Script -> paste `apps-script/Code.gs`.
2. Change `SECRET` to your own long random text.
3. Left sidebar: Services (+) -> **Drive API** -> Add. (This turns on the free text reading.)
4. Deploy -> New deployment -> Web app -> Execute as: Me, Who has access: Anyone. Approve permissions.
5. In the app: Settings -> paste the web app URL and the same secret -> Test connection.

## Build the APK
Every push to `main` runs the "Build ScanBiz APK" workflow and publishes the file at
Releases -> latest -> `ScanBiz.apk`.

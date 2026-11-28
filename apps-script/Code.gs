/**
 * ScanBiz -> Google Sheet receiver.
 *
 * Setup: open your "Card Leads" sheet -> Extensions -> Apps Script -> paste this file,
 * change SECRET below, then Deploy -> New deployment -> type "Web app",
 * Execute as: Me, Who has access: Anyone. Copy the /exec URL into the app's Settings.
 */
const SECRET = "CHANGE-THIS-TO-A-LONG-RANDOM-TEXT";
const SHEET_NAME = "Leads";
const HEADERS = ["Added On", "Name", "Email", "Phone (+91)", "Mobile (+91)", "Company", "Designation", "Website", "Address", "Needs Review", "Source File"];

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.token !== SECRET) return out_({ ok: false, error: "bad token" });
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sh = sheet_();
      const data = sh.getDataRange().getValues();
      const emails = new Set(), mobiles = new Set();
      for (let i = 1; i < data.length; i++) {
        const em = String(data[i][2] || "").trim().toLowerCase();
        const mo = String(data[i][4] || "").replace(/\D/g, "").slice(-10);
        if (em) emails.add(em);
        if (mo.length === 10) mobiles.add(mo);
      }
      const toWrite = [];
      let duplicates = 0;
      for (const r of rows) {
        const em = String(r[2] || "").trim().toLowerCase();
        const mo = String(r[4] || "").replace(/\D/g, "").slice(-10);
        if ((em && emails.has(em)) || (mo.length === 10 && mobiles.has(mo))) { duplicates++; continue; }
        if (em) emails.add(em);
        if (mo.length === 10) mobiles.add(mo);
        const row = HEADERS.map((_, c) => String(r[c] == null ? "" : r[c]));
        toWrite.push(row);
      }
      if (toWrite.length) {
        const start = sh.getLastRow() + 1;
        const range = sh.getRange(start, 1, toWrite.length, HEADERS.length);
        range.setNumberFormat("@"); // plain text: keeps +91 numbers and any "=" text from being parsed
        range.setValues(toWrite);
      }
      return out_({ ok: true, added: toWrite.length, duplicates: duplicates });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

// Used by the app's "Test Sheet" button.
function doGet(e) {
  if (!e.parameter || e.parameter.token !== SECRET) return out_({ ok: false, error: "bad token" });
  return out_({ ok: true, sheet: sheet_().getName() });
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
  if (sh.getLastRow() === 0) sh.appendRow(HEADERS);
  return sh;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

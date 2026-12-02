/**
 * ScanBiz -> Google Sheet receiver. No API key needed.
 *
 * The phone app sends each business-card photo here. This script:
 *   1. saves the photo in your Drive (folder "ScanBiz Cards"),
 *   2. reads the text off it with Google's own free OCR,
 *   3. picks out name, email, phone, mobile (+91), company, designation, website, address,
 *   4. adds one row to the "Leads" tab, including who uploaded it (the name set in the app).
 *
 * ONE-TIME SETUP
 *   a. Open your "Card Leads" sheet -> Extensions -> Apps Script -> paste this whole file.
 *   b. Change SECRET below to your own long random text.
 *   c. Left sidebar: Services (+) -> "Drive API" -> Add.   (this turns on the free OCR)
 *   d. Deploy -> New deployment -> type "Web app" -> Execute as: Me, Who has access: Anyone -> Deploy.
 *      Approve the permissions when Google asks. Copy the web app URL into the ScanBiz app's Settings.
 */
const SECRET = "CHANGE-THIS-TO-A-LONG-RANDOM-TEXT";
const SHEET_NAME = "Leads";
const FOLDER_NAME = "ScanBiz Cards";
const HEADERS = ["Added On", "Name", "Email", "Phone (+91)", "Mobile (+91)", "Company", "Designation", "Website", "Address", "Needs Review", "Photo", "Card Text", "Uploaded By"];

/* ---------------- web app entry points ---------------- */

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.token !== SECRET) return out_({ ok: false, error: "bad token" });
    if (!body.image) return out_({ ok: false, error: "no image" });

    const stamp = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyyMMdd-HHmmss");
    const blob = Utilities.newBlob(Utilities.base64Decode(body.image), "image/jpeg", "card-" + stamp + ".jpg");
    const photo = folder_().createFile(blob);

    let text = "", ocrError = "";
    try { text = ocr_(blob, stamp); } catch (err) { ocrError = String(err && err.message ? err.message : err); }

    const lead = parseCard_(text);
    const review = [];
    if (ocrError) review.push("card could not be read");
    else if (!text.trim()) review.push("no text found");
    if (!lead.name) review.push("name");
    if (!lead.email) review.push("email");
    if (!lead.phone && !lead.mobile) review.push("no number");

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    let duplicate = false;
    try {
      const sh = sheet_();
      const data = sh.getDataRange().getValues();
      const mo = digits_(lead.mobile).slice(-10);
      for (let i = 1; i < data.length; i++) {
        const em2 = String(data[i][2] || "").trim().toLowerCase();
        const mo2 = digits_(data[i][4]).slice(-10);
        if ((lead.email && em2 === lead.email) || (mo.length === 10 && mo2 === mo)) { duplicate = true; break; }
      }
      if (!duplicate) {
        const row = [
          Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd HH:mm"),
          lead.name, lead.email, lead.phone, lead.mobile, lead.company, lead.designation, lead.website, lead.address,
          review.length ? "Check: " + review.join(", ") : "",
          photo.getUrl(),
          text.replace(/\s*\n\s*/g, " | ").slice(0, 1500),
          String(body.uploader || "").trim().slice(0, 80)
        ].map(String);
        const r = sh.getRange(sh.getLastRow() + 1, 1, 1, HEADERS.length);
        r.setNumberFormat("@"); // plain text: keeps +91 numbers intact
        r.setValues([row]);
      }
    } finally {
      lock.releaseLock();
    }
    return out_({ ok: true, duplicate: duplicate, lead: lead, review: review, photo: photo.getUrl(), ocrError: ocrError });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

// Used by the app's "Test connection" button.
function doGet(e) {
  if (!e.parameter || e.parameter.token !== SECRET) return out_({ ok: false, error: "bad token" });
  let ocr = true;
  try { if (typeof Drive === "undefined") ocr = false; } catch (err) { ocr = false; }
  return out_({ ok: true, sheet: sheet_().getName(), ocr: ocr });
}

/* ---------------- Drive + OCR ---------------- */

function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("FOLDER_ID");
  if (id) { try { return DriveApp.getFolderById(id); } catch (err) { /* deleted: make a new one */ } }
  const it = DriveApp.getFoldersByName(FOLDER_NAME);
  const f = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
  props.setProperty("FOLDER_ID", f.getId());
  return f;
}

// Google Drive turns an image into a Google Doc with OCR; we read the text and delete the temporary Doc.
function ocr_(blob, stamp) {
  if (typeof Drive === "undefined") throw new Error("Drive API service is not turned on in the Apps Script (Services > Drive API > Add).");
  let docId;
  if (Drive.Files.insert) { // Drive API v2
    docId = Drive.Files.insert({ title: "ocr-" + stamp, mimeType: "application/vnd.google-apps.document" }, blob, { ocr: true }).id;
  } else {                  // Drive API v3
    docId = Drive.Files.create({ name: "ocr-" + stamp, mimeType: "application/vnd.google-apps.document" }, blob).id;
  }
  try {
    return DocumentApp.openById(docId).getBody().getText();
  } finally {
    try { DriveApp.getFileById(docId).setTrashed(true); } catch (err) { /* ignore */ }
  }
}

/* ---------------- reading the card text ---------------- */

const EMAIL_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
const COMPANY_RE = /\b(pvt|private|ltd|limited|llp|llc|inc|corp|corporation|company|co\.|technologies|technology|solutions|industries|industry|enterprises?|exports?|imports?|group|associates|services|systems|labs?|traders?|trading|logistics|consultants?|consultancy|international|global|infotech|software|studio|agency|bank|foundation|institute|university|hospital|clinic|stores?|mart|worldwide|ventures|holdings|networks|media|digital|retail|fashions?|textiles?|handicrafts?)\b/i;
const DESIG_RE = /\b(director|manager|founder|co-?founder|ceo|cto|cfo|coo|cmo|head|executive|officer|partner|proprietor|owner|president|vice|vp|chairman|md|managing|sales|marketing|engineer|consultant|associate|lead|analyst|specialist|supervisor|coordinator|advisor|architect|designer|developer|assistant|representative|operations|business|development|manager|gm|agm)\b/i;
const ADDR_RE = /\b(road|rd\.?|street|st\.|floor|nagar|sector|plot|block|tower|building|colony|marg|lane|park|phase|opp\.?|near|industrial|estate|complex|market|bazaar|chowk|village|district|india)\b/i;

function digits_(s) { return String(s || "").replace(/\D/g, ""); }

// Same rules as the app and the Python tool: strip 0091 / 091 / 91 / 0, then format as +91.
function normIN_(raw) {
  let d = digits_(raw);
  if (!d) return "";
  if (d.length === 14 && d.indexOf("0091") === 0) d = d.slice(4);
  else if (d.length === 13 && d.indexOf("091") === 0) d = d.slice(3);
  else if (d.length === 12 && d.indexOf("91") === 0) d = d.slice(2);
  else if (d.length === 11 && d.charAt(0) === "0") d = d.slice(1);
  if (d.length !== 10) return "";
  return /^[6-9]/.test(d) ? "+91 " + d.slice(0, 5) + " " + d.slice(5) : "+91 " + d;
}

// Metro landlines like "080 2345 6789" or "+91 22 1234 5678" start with a 2-digit STD code that looks like a mobile prefix.
function looksLandline_(raw) {
  const t = String(raw || "").trim();
  if (/^(?:\+?\s*91[\s\-().]*)?\(?0?(?:11|20|22|33|40|44|79|80)\)?[\s\-.]+\d{3,4}[\s\-.]?\d{4}$/.test(t)) return true;
  return /^0(?:11|20|22|33|40|44|79|80)\d{8}$/.test(digits_(t));
}

function titleCase_(s) {
  return s.replace(/\s+/g, " ").trim().split(" ").map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); }).join(" ");
}

function parseCard_(text) {
  const out = { name: "", email: "", phone: "", mobile: "", company: "", designation: "", website: "", address: "" };
  const raw = String(text || "").replace(/\r/g, "");
  const lines = raw.split("\n").map(function (l) { return l.replace(/[ \t]+/g, " ").trim(); })
    .filter(function (l) { return l && /[A-Za-z0-9]/.test(l); });

  // email (OCR sometimes puts spaces around @)
  const em = raw.replace(/\s*@\s*/g, "@").match(EMAIL_RE);
  if (em) out.email = em[0].toLowerCase().replace(/[.,;]+$/, "");

  // website
  const noMail = raw.replace(/[A-Za-z0-9._%+\-]+\s*@\s*[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g, " ");
  let w = noMail.match(/\b(?:https?:\/\/)?www\.[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+[^\s,;|]*/i)
    || noMail.match(/\b[A-Za-z0-9\-]{2,}\.(?:com|in|co\.in|net|org|io|co|biz|info|shop|store)\b[^\s,;|]*/i);
  if (w) out.website = w[0].toLowerCase().replace(/[.,;)]+$/, "").replace(/\/+$/, "");

  // phone numbers: first mobile and first landline, skipping anything marked Fax
  const mobiles = [], landlines = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const fx = line.search(/fax/i);
    if (fx === 0) continue;
    if (fx > 0) line = line.slice(0, fx);
    line = line.replace(EMAIL_RE, " ");
    const found = line.match(/(?:\+|00)?\d[\d\s\-().]{7,}\d/g) || [];
    for (let j = 0; j < found.length; j++) {
      let n = normIN_(found[j]);
      if (!n) continue;
      const land = looksLandline_(found[j]);
      if (land) n = "+91 " + digits_(n).slice(2); // landline: no 5+5 mobile spacing
      if (/^\+91 [6-9]/.test(n) && !land) { if (mobiles.indexOf(n) < 0) mobiles.push(n); }
      else if (landlines.indexOf(n) < 0) landlines.push(n);
    }
  }
  out.mobile = mobiles[0] || "";
  out.phone = landlines[0] || (mobiles.length > 1 ? mobiles[1] : "");

  // classify the remaining text lines
  const isText = function (l) { return !/@/.test(l) && !/\d{5,}/.test(l) && !/www\.|\.com\b|\.in\b/i.test(l); };
  const used = {};
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!out.name && isText(l) && !COMPANY_RE.test(l) && !DESIG_RE.test(l)) {
      const words = l.replace(/^(mr|mrs|ms|dr|shri|smt)\.?\s+/i, "").split(/\s+/);
      if (words.length >= 2 && words.length <= 4 && l.length <= 40 && words.every(function (x) { return /^[A-Za-z][A-Za-z.'\-]*$/.test(x); })) {
        out.name = l === l.toUpperCase() ? titleCase_(words.join(" ")) : words.join(" ");
        used[i] = 1; continue;
      }
    }
  }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (used[i]) continue;
    if (!out.designation && isText(l) && DESIG_RE.test(l) && !COMPANY_RE.test(l) && l.length <= 60) { out.designation = l; used[i] = 1; continue; }
    if (!out.company && isText(l) && COMPANY_RE.test(l) && l.length <= 70) { out.company = l; used[i] = 1; continue; }
  }
  const isAddr = function (l) { return /\b\d{6}\b/.test(l) || ADDR_RE.test(l); };
  if (!out.company) { // no "Pvt/Ltd" style word: take the first leftover plain line
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!used[i] && isText(l) && !isAddr(l) && l.length <= 60 && !/^\W*(tel|ph|mob|fax|cell|email|e-mail|web)\b/i.test(l)) { out.company = l; used[i] = 1; break; }
    }
  }
  const addr = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (used[i] || /@/.test(l) || /www\./i.test(l)) continue;
    if (/\b\d{6}\b/.test(l) || (ADDR_RE.test(l) && !/^\W*(tel|ph|mob|fax|cell|m|t)\b/i.test(l))) addr.push(l);
  }
  out.address = addr.join(", ");
  return out;
}

/* ---------------- sheet helpers ---------------- */

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
  const head = sh.getRange(1, 1, 1, HEADERS.length);
  const cur = head.getValues()[0];
  if (cur.join("") === "" || cur[10] !== "Photo" || cur[11] !== "Card Text" || cur[12] !== "Uploaded By") head.setValues([HEADERS]);
  return sh;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

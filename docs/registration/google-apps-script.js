/**
 * Google Apps Script for the registration form of oradeatango.ro.
 *
 * Paste it once into a Google Sheet (Extensions > Apps Script), then
 * Deploy > New deployment > Web app, "Execute as: Me", "Who has access: Anyone".
 * The "/exec" address you get goes into the admin, field "Link Google Sheet".
 *
 * Each event gets its own tab, created on its first sign-up and named after the
 * event address (slug). The tab is remembered by the event's database id, so:
 * - two events never share a tab, even with the same title or a reused address;
 * - an event whose address changes keeps writing into its first tab;
 * - you may rename a tab by hand: new sign-ups still find it.
 * Only the participant's data is written (COLUMNS below): the event itself is
 * known from the tab. A column can be deleted or moved by hand; columns that are
 * not in COLUMNS (e.g. old event_date) simply stay empty for new sign-ups.
 */

const COLUMNS = ["submitted_at", "name", "email", "phone", "package", "price", "price_tier", "private_lesson"];

function tabFor(book, data) {
  const props = PropertiesService.getDocumentProperties();
  const key = "tab:" + (data.event_id || data.event || "inscrieri");
  const knownId = props.getProperty(key);
  if (knownId) {
    const known = book.getSheets().filter(function (s) {
      return String(s.getSheetId()) === knownId;
    })[0];
    if (known) return known;
  }
  // New event (or its tab was deleted): a new tab, never one of another event.
  const base = String(data.event || "inscrieri").slice(0, 90);
  let name = base;
  for (let n = 2; book.getSheetByName(name); n++) name = base + " (" + n + ")";
  const sheet = book.insertSheet(name);
  props.setProperty(key, String(sheet.getSheetId()));
  return sheet;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const data = JSON.parse(e.postData.contents);
    const sheet = tabFor(SpreadsheetApp.getActiveSpreadsheet(), data);

    let headers = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
    if (headers.length === 0) {
      headers = COLUMNS.slice();
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
      sheet.setFrozenRows(1);
    }
    // A column of COLUMNS that is missing (e.g. deleted by hand) is added back at the end.
    COLUMNS.forEach(function (key) {
      if (headers.indexOf(key) === -1) {
        headers.push(key);
        sheet.getRange(1, headers.length).setValue(key).setFontWeight("bold");
      }
    });

    const row = headers.map(function (key) {
      if (COLUMNS.indexOf(key) === -1) return "";
      if (key === "submitted_at" && data.submitted_at) return new Date(data.submitted_at);
      // A leading "+", "=" etc. (phone numbers, formulas) is kept as plain text.
      const value = data[key] == null ? "" : String(data[key]);
      return /^[=+\-@]/.test(value) ? "'" + value : value;
    });
    sheet.appendRow(row);
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(error) })).setMimeType(
      ContentService.MimeType.JSON,
    );
  } finally {
    lock.releaseLock();
  }
}
